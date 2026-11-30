import db from './db.js';
import { REPORT_TIME_SHIFT, localMonth, parseWeightKg } from './constants.js';

/**
 * Bảng giá (30/11/2026).
 *  - Giá lẻ = products.price: giá khách thấy trên web và giá bán tại quầy.
 *  - Giá buôn theo BẬC: mỗi bậc có mốc "từ X kg mỗi tháng" và giá riêng cho từng loại gạo (tier_prices).
 *    Bậc cao chưa đặt giá cho một loại thì dùng giá của bậc thấp hơn gần nhất, không có nữa thì dùng giá lẻ.
 *  - Bậc của khách buôn: cửa hàng cố định (wholesale_customers.price_tier_id) hoặc TỰ XẾP theo số kg khách đã mua:
 *    lấy số lớn hơn giữa tháng trước và tháng này (tính đến trước đơn đang tạo), để khách mới mua nhiều ngay
 *    tháng đầu cũng lên bậc, còn khách quen không bị tụt bậc đầu tháng.
 *  - Thứ tự giá của một dòng trong đơn khách buôn do nhân viên tạo: giá nhân viên sửa tay → giá riêng cố định
 *    của khách (wholesale_prices) → giá bậc → giá lẻ.
 */

/** Các bậc đang dùng, mốc kg tăng dần. */
export function activeTiers() {
  return db.prepare('SELECT id, name, min_kg, is_active FROM price_tiers WHERE is_active = 1 ORDER BY min_kg, id').all();
}
export function allTiers() {
  return db.prepare('SELECT id, name, min_kg, is_active FROM price_tiers ORDER BY is_active DESC, min_kg, id').all();
}

/** Giá đã đặt của mọi bậc: Map tierId → Map productId → giá. */
export function tierPriceTable() {
  const table = new Map();
  for (const row of db.prepare('SELECT tier_id, product_id, price FROM tier_prices').all()) {
    if (!table.has(row.tier_id)) table.set(row.tier_id, new Map());
    table.get(row.tier_id).set(row.product_id, row.price);
  }
  return table;
}

/**
 * Giá áp dụng của một bậc cho mọi loại gạo (đã tính "bậc chưa có giá thì lấy bậc thấp hơn"): Map productId →
 * { price, from_tier_id }. Không có giá bậc nào thì loại đó không có trong Map (dùng giá lẻ).
 */
export function effectiveTierPrices(tierId, tiers = activeTiers(), table = tierPriceTable()) {
  const result = new Map();
  const index = tiers.findIndex((t) => t.id === tierId);
  if (index < 0) return result;
  for (let i = 0; i <= index; i++) {
    for (const [productId, price] of table.get(tiers[i].id) || []) result.set(productId, { price, from_tier_id: tiers[i].id });
  }
  return result;
}

/** Số kg khách buôn đã mua (đơn chưa huỷ) tháng này và tháng trước (tháng theo giờ Việt Nam). */
export function monthlyKg(customer) {
  const { thisMonth, lastMonth } = db.prepare(`SELECT strftime('%Y-%m', 'now', '${REPORT_TIME_SHIFT}') AS thisMonth,
    strftime('%Y-%m', 'now', '${REPORT_TIME_SHIFT}', 'start of month', '-1 month') AS lastMonth`).get();
  const rows = db.prepare(`
    SELECT ${localMonth('o.created_at')} AS month, i.quantity, i.unit, p.weight_kg
    FROM orders o JOIN order_items i ON i.order_id = o.id LEFT JOIN products p ON p.id = i.product_id
    WHERE o.status <> 'cancelled' AND (o.wholesale_customer_id = ? OR (? IS NOT NULL AND o.user_id = ?))
      AND ${localMonth('o.created_at')} IN (?, ?)
  `).all(customer.id, customer.user_id ?? null, customer.user_id ?? null, thisMonth, lastMonth);
  const kg = { [thisMonth]: 0, [lastMonth]: 0 };
  for (const r of rows) kg[r.month] += (Number(r.weight_kg) || parseWeightKg(r.unit) || 0) * r.quantity;
  const round = (v) => Math.round(v * 10) / 10;
  return { this_month: round(kg[thisMonth]), last_month: round(kg[lastMonth]), this_month_key: thisMonth, last_month_key: lastMonth };
}

/** Bậc giá của một khách buôn: { tier | null, mode: 'auto' | 'fixed', basis_kg, this_month, last_month }. */
export function tierOfCustomer(customer, tiers = activeTiers()) {
  const kg = monthlyKg(customer);
  const basis = Math.max(kg.this_month, kg.last_month);
  const fixed = customer.price_tier_id ? tiers.find((t) => t.id === customer.price_tier_id) : null;
  const auto = [...tiers].reverse().find((t) => basis >= t.min_kg) || null;
  return { tier: fixed || auto, mode: fixed ? 'fixed' : 'auto', auto_tier: auto, basis_kg: basis, ...kg };
}

/**
 * Giá mặc định cho đơn khách buôn (chưa tính giá nhân viên sửa tay): Map productId → giá.
 * Giá riêng cố định của khách đè lên giá bậc.
 */
export function wholesalePriceMap(customer) {
  const tiers = activeTiers();
  const { tier } = tierOfCustomer(customer, tiers);
  const map = new Map();
  if (tier) for (const [productId, { price }] of effectiveTierPrices(tier.id, tiers)) map.set(productId, price);
  for (const row of db.prepare('SELECT product_id, price FROM wholesale_prices WHERE customer_id = ?').all(customer.id)) map.set(row.product_id, row.price);
  return map;
}

/** Ghi một dòng nhật ký giá. Gọi BÊN TRONG transaction. */
export function logPriceChange(entry, actor) {
  db.prepare(`
    INSERT INTO price_changes (batch_id, kind, product_id, product_name, unit, tier_id, tier_name, old_value, new_value, detail, note, source, actor_id, actor_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(entry.batch_id ?? null, entry.kind, entry.product_id ?? null, entry.product_name ?? null, entry.unit ?? null,
    entry.tier_id ?? null, entry.tier_name ?? null, entry.old_value ?? null, entry.new_value ?? null, entry.detail ?? null,
    entry.note ?? null, entry.source ?? null, actor?.id ?? null, actor?.full_name ?? null);
}
