import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { can, requirePermission, requireStaff } from '../permissions.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, cleanText, toInteger } from '../validate.js';
import { localDate } from '../constants.js';
import { writeAdminAudit } from '../audit.js';
import { activeTiers, allTiers, effectiveTierPrices, logPriceChange, tierOfCustomer, tierPriceTable } from '../pricing.js';

/**
 * /api/admin/prices — BẢNG GIÁ (30/11/2026). Kế toán nhập tay giá lẻ (= giá web, giá bán tại quầy) và giá buôn
 * theo bậc kg/tháng; dựa vào đó tạo đơn xuất kho cho khách lẻ / khách buôn. Mọi thay đổi ghi nhật ký price_changes.
 *  - Xem: người tạo đơn, bán quầy, quản lý sản phẩm / khách buôn / kho, người sửa bảng giá. Không có giá vốn.
 *  - Sửa giá, sửa mốc bậc: quyền `prices.manage` (chủ cửa hàng luôn có). Kiểm tra ở máy chủ.
 */
const router = Router();
router.use(requireAuth, requireStaff, validateRoutes('prices'));

const VIEW = ['prices.manage', 'products.manage', 'wholesale.manage', 'orders.create', 'orders.manage', 'retail.sell', 'inventory.view'];
const canView = requirePermission(...VIEW);
const canEdit = requirePermission('prices.manage');
const newBatch = () => randomBytes(6).toString('hex');
const kgText = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')} kg`;

function priceSheet() {
  const tiers = activeTiers();
  const table = tierPriceTable();
  const products = db.prepare(`
    SELECT id, name, unit, weight_kg, category, is_active, price, original_price, sort_order
    FROM products WHERE COALESCE(is_reward, 0) = 0 ORDER BY is_active DESC, sort_order, id
  `).all();
  const effective = new Map(tiers.map((t) => [t.id, effectiveTierPrices(t.id, tiers, table)]));
  return {
    tiers,
    all_tiers: allTiers(),
    products: products.map((p) => ({
      ...p,
      // Giá đã đặt của từng bậc (null = chưa đặt) và giá áp dụng thật (đã tính lấy bậc thấp hơn / giá lẻ).
      tier_prices: Object.fromEntries(tiers.map((t) => [t.id, table.get(t.id)?.get(p.id) ?? null])),
      tier_effective: Object.fromEntries(tiers.map((t) => [t.id, effective.get(t.id).get(p.id)?.price ?? p.price])),
    })),
    last_change: db.prepare('SELECT created_at, actor_name FROM price_changes ORDER BY id DESC LIMIT 1').get() || null,
  };
}

/** GET /api/admin/prices — bảng giá: các bậc, mọi loại hàng (trừ quà đổi điểm) với giá lẻ và giá từng bậc. */
router.get('/', canView, (req, res) => {
  res.json({ ...priceSheet(), can_edit: can(req.user, 'prices.manage') });
});

/**
 * PUT /api/admin/prices { changes: [{ product_id, price?, tiers?: [{ tier_id, price | null }] }], note? }
 * Lưu nhiều ô một lần (một transaction): giá lẻ đổi là giá web và giá quầy đổi ngay; giá bậc null = bỏ giá bậc đó.
 */
router.put('/', canEdit, (req, res, next) => {
  try {
    const note = cleanText(req.body.note, 300);
    const batch = newBatch();
    const tiers = new Map(activeTiers().map((t) => [t.id, t]));
    const errors = {};
    let count = 0;
    const before = {};
    db.transaction(() => {
      const getProduct = db.prepare('SELECT id, name, unit, price, original_price, is_reward FROM products WHERE id = ?');
      const getTierPrice = db.prepare('SELECT price FROM tier_prices WHERE tier_id = ? AND product_id = ?');
      const upsert = db.prepare(`
        INSERT INTO tier_prices (tier_id, product_id, price, updated_by) VALUES (?, ?, ?, ?)
        ON CONFLICT (tier_id, product_id) DO UPDATE SET price = excluded.price, updated_by = excluded.updated_by, updated_at = datetime('now')
      `);
      const remove = db.prepare('DELETE FROM tier_prices WHERE tier_id = ? AND product_id = ?');
      const setRetail = db.prepare('UPDATE products SET price = ? WHERE id = ?');
      for (const change of req.body.changes) {
        const product = getProduct.get(change.product_id);
        if (!product || product.is_reward) { errors[`product_${change.product_id}`] = 'Không tìm thấy loại hàng. Vui lòng tải lại trang.'; continue; }
        const base = { batch_id: batch, product_id: product.id, product_name: product.name, unit: product.unit, note, source: 'bang-gia' };
        if (change.price !== undefined && change.price !== product.price) {
          if (product.original_price > 0 && product.original_price <= change.price) {
            errors[`price_${product.id}`] = `${product.name}: giá gạch (giá gốc khuyến mãi) đang là ${product.original_price.toLocaleString('vi-VN')}đ, phải cao hơn giá bán. Sửa hoặc bỏ giá gạch ở trang Sản phẩm trước.`;
            continue;
          }
          before[`${product.id}:retail`] = product.price;
          setRetail.run(change.price, product.id);
          logPriceChange({ ...base, kind: 'retail', old_value: product.price, new_value: change.price }, req.user);
          count++;
        }
        for (const t of change.tiers || []) {
          const tier = tiers.get(t.tier_id);
          if (!tier) { errors[`tier_${t.tier_id}`] = 'Bậc giá không còn dùng. Vui lòng tải lại trang.'; continue; }
          const old = getTierPrice.get(tier.id, product.id)?.price ?? null;
          if (old === t.price) continue;
          if (t.price == null) remove.run(tier.id, product.id);
          else upsert.run(tier.id, product.id, t.price, req.user.id);
          before[`${product.id}:${tier.id}`] = old;
          logPriceChange({ ...base, kind: 'tier', tier_id: tier.id, tier_name: tier.name, old_value: old, new_value: t.price }, req.user);
          count++;
        }
      }
      if (Object.keys(errors).length) throw new HttpError(400, Object.values(errors)[0], errors);
    })();
    if (count) writeAdminAudit(req, { action: 'prices', entityType: 'price_list', entityId: null, before, after: { batch, changes: req.body.changes, note } });
    res.json({ ...priceSheet(), can_edit: true, saved: count, batch_id: batch });
  } catch (err) { next(err); }
});

/**
 * PUT /api/admin/prices/tiers { tiers: [{ id?, name, min_kg, is_active? }] } — sửa mốc bậc (vd. "Từ 5 tạ/tháng",
 * 500 kg), thêm bậc, ngừng bậc. Giá đã nhập của bậc ngừng dùng vẫn giữ (mở lại là có lại).
 */
router.put('/tiers', canEdit, (req, res, next) => {
  try {
    const note = cleanText(req.body.note, 300);
    const batch = newBatch();
    const current = new Map(allTiers().map((t) => [t.id, t]));
    const incoming = req.body.tiers.map((t) => ({ ...t, name: cleanText(t.name, 60), min_kg: Math.round(Number(t.min_kg) * 10) / 10, is_active: t.is_active === undefined ? 1 : t.is_active ? 1 : 0 }));
    const errors = {};
    incoming.forEach((t, i) => { if (!t.name) errors[`name_${i}`] = 'Nhập tên bậc.'; if (t.id && !current.has(t.id)) errors[`id_${i}`] = 'Bậc không còn. Vui lòng tải lại trang.'; });
    const activeKg = incoming.filter((t) => t.is_active).map((t) => t.min_kg);
    if (new Set(activeKg).size !== activeKg.length) errors.min_kg = 'Hai bậc đang dùng không được trùng mốc kg.';
    if (Object.keys(errors).length) throw new HttpError(400, Object.values(errors)[0], errors);
    db.transaction(() => {
      const insert = db.prepare('INSERT INTO price_tiers (name, min_kg, is_active) VALUES (?, ?, ?)');
      const update = db.prepare("UPDATE price_tiers SET name = ?, min_kg = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?");
      for (const t of incoming) {
        const old = t.id ? current.get(t.id) : null;
        if (!old) {
          const id = Number(insert.run(t.name, t.min_kg, t.is_active).lastInsertRowid);
          logPriceChange({ batch_id: batch, kind: 'tier_rule', tier_id: id, tier_name: t.name, new_value: t.min_kg, detail: `Thêm bậc "${t.name}" từ ${kgText(t.min_kg)}/tháng`, note, source: 'bang-gia' }, req.user);
          continue;
        }
        if (old.name === t.name && old.min_kg === t.min_kg && old.is_active === t.is_active) continue;
        update.run(t.name, t.min_kg, t.is_active, old.id);
        const parts = [];
        if (old.name !== t.name) parts.push(`đổi tên "${old.name}" → "${t.name}"`);
        if (old.min_kg !== t.min_kg) parts.push(`mốc ${kgText(old.min_kg)} → ${kgText(t.min_kg)}/tháng`);
        if (old.is_active !== t.is_active) parts.push(t.is_active ? 'dùng lại' : 'ngừng dùng');
        logPriceChange({ batch_id: batch, kind: 'tier_rule', tier_id: old.id, tier_name: t.name, old_value: old.min_kg, new_value: t.min_kg, detail: `Bậc "${t.name}": ${parts.join(', ')}`, note, source: 'bang-gia' }, req.user);
      }
      if (!db.prepare('SELECT 1 FROM price_tiers WHERE is_active = 1').get()) throw new HttpError(400, 'Cần ít nhất một bậc giá buôn đang dùng.');
    })();
    writeAdminAudit(req, { action: 'price_tiers', entityType: 'price_list', entityId: null, before: [...current.values()], after: allTiers() });
    res.json({ ...priceSheet(), can_edit: true });
  } catch (err) { next(err); }
});

/** GET /api/admin/prices/log?from=&to=&product_id=&kind= — nhật ký thay đổi giá (mới nhất trước). */
router.get('/log', canView, (req, res) => {
  const where = [];
  const args = [];
  if (req.query.from) { where.push(`${localDate('c.created_at')} >= ?`); args.push(req.query.from); }
  if (req.query.to) { where.push(`${localDate('c.created_at')} <= ?`); args.push(req.query.to); }
  if (req.query.product_id) { where.push('c.product_id = ?'); args.push(Number(req.query.product_id)); }
  if (req.query.kind) { where.push('c.kind = ?'); args.push(req.query.kind); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = toInteger(req.query.limit, { min: 1, max: 1000 }) ?? 200;
  const offset = toInteger(req.query.offset, { min: 0, max: 100000 }) ?? 0;
  const entries = db.prepare(`
    SELECT c.id, c.batch_id, c.kind, c.product_id, c.product_name, c.unit, c.tier_id, c.tier_name, c.old_value, c.new_value,
           c.detail, c.note, c.source, c.actor_name, c.created_at
    FROM price_changes c ${clause} ORDER BY c.id DESC LIMIT ? OFFSET ?
  `).all(...args, limit, offset);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM price_changes c ${clause}`).get(...args).n;
  res.json({ entries, total, limit, offset });
});

/** Khách buôn đang hoạt động kèm số kg tháng này / tháng trước và bậc giá đang áp dụng. */
function customerTiers() {
  const tiers = activeTiers();
  return db.prepare(`SELECT id, code, company, contact_name, phone, user_id, price_tier_id FROM wholesale_customers WHERE is_active = 1 ORDER BY company COLLATE NOCASE`)
    .all().map((c) => {
      const info = tierOfCustomer(c, tiers);
      return {
        id: c.id, code: c.code, company: c.company, contact_name: c.contact_name, phone: c.phone,
        price_tier_id: c.price_tier_id || null, mode: info.mode,
        tier_id: info.tier?.id ?? null, tier_name: info.tier?.name ?? null, auto_tier_id: info.auto_tier?.id ?? null,
        this_month_kg: info.this_month, last_month_kg: info.last_month, basis_kg: info.basis_kg,
      };
    });
}

router.get('/customers', canView, (req, res) => {
  res.json({ tiers: activeTiers(), customers: customerTiers(), can_edit: can(req.user, 'prices.manage') || can(req.user, 'wholesale.manage') });
});

/** PUT /api/admin/prices/customers/:id { price_tier_id | null } — cố định bậc cho khách buôn (null = tự xếp theo kg). */
router.put('/customers/:id', requirePermission('prices.manage', 'wholesale.manage'), (req, res, next) => {
  try {
    const id = toInteger(req.params.id, { min: 1 });
    const customer = id && db.prepare('SELECT id, code, company, price_tier_id FROM wholesale_customers WHERE id = ?').get(id);
    if (!customer) throw new HttpError(404, 'Không tìm thấy khách buôn.');
    const tierId = req.body.price_tier_id ?? null;
    const tiers = activeTiers();
    const tier = tierId ? tiers.find((t) => t.id === tierId) : null;
    if (tierId && !tier) throw new HttpError(400, 'Bậc giá không còn dùng. Vui lòng tải lại trang.');
    if ((customer.price_tier_id || null) !== tierId) {
      const oldTier = customer.price_tier_id ? allTiers().find((t) => t.id === customer.price_tier_id) : null;
      db.transaction(() => {
        db.prepare("UPDATE wholesale_customers SET price_tier_id = ?, updated_at = datetime('now') WHERE id = ?").run(tierId, id);
        logPriceChange({
          batch_id: newBatch(), kind: 'customer_tier', tier_id: tierId, tier_name: tier?.name ?? null, source: 'khach-buon',
          detail: `Khách buôn ${customer.code} · ${customer.company}: ${oldTier ? `cố định "${oldTier.name}"` : 'tự xếp theo kg'} → ${tier ? `cố định "${tier.name}"` : 'tự xếp theo kg'}`,
        }, req.user);
      })();
      writeAdminAudit(req, { action: 'price_tier', entityType: 'wholesale_customer', entityId: id, before: { price_tier_id: customer.price_tier_id }, after: { price_tier_id: tierId } });
    }
    res.json({ customer: customerTiers().find((c) => c.id === id) });
  } catch (err) { next(err); }
});

export default router;
