import db from './db.js';
import { DEBT_COMPANY_SQL } from './tax-exempt.js';
import { localDate } from './constants.js';
import { ORDER_STATUSES } from './constants.js';
import { distanceFromWarehouse } from './route-plan.js';

export function attachItems(rows, items, foreignKey) {
  const groups = new Map();
  for (const item of items) {
    const key = item[foreignKey];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return rows.map(row => ({ ...row, items: groups.get(row.id) || [] }));
}

// Đơn chuyển khoản khách đã gửi ảnh, cửa hàng chưa xác nhận nhận tiền.
const TRANSFER_PENDING = "payment_method = 'bank' AND transfer_reported_at IS NOT NULL AND transfer_confirmed_at IS NULL AND status <> 'cancelled'";

/**
 * Ngày của một đơn khi lọc theo ngày (18/11/2026): đơn Hoàn thành tính theo ngày giao xong, đơn Đã huỷ theo
 * ngày huỷ, đơn đang xử lý theo ngày đặt. Nhờ vậy chọn "Hôm nay" ở mục Hoàn thành thấy đúng các đơn giao xong
 * hôm nay, kể cả đơn đặt từ hôm trước. Đơn cũ chưa ghi giờ hoàn thành / huỷ thì dùng ngày đặt.
 */
export const orderDaySql = (prefix = '') => `CASE ${prefix}status WHEN 'completed' THEN COALESCE(${prefix}completed_at, ${prefix}created_at)
  WHEN 'cancelled' THEN COALESCE(${prefix}cancelled_at, ${prefix}created_at) ELSE ${prefix}created_at END`;

/** Giờ tải lên của các ảnh chứng từ: Map id → created_at. */
export function proofTimes(ids) {
  const list = [...new Set(ids.filter((id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)))];
  if (!list.length) return new Map();
  return new Map(db.prepare(`SELECT id, created_at FROM proof_photos WHERE id IN (${list.map(() => '?').join(',')})`)
    .all(...list).map((r) => [r.id, r.created_at]));
}

export function listAdminOrders({ status, from = null, to = null, limit = 30, offset = 0, transferPending = false } = {}) {
  // Trang và dòng hàng phải cùng snapshot khi có đơn mới tới đồng thời.
  return db.transaction(() => {
  const range = from && to ? [`${localDate(`(${orderDaySql()})`)} BETWEEN ? AND ?`] : [];
  const rangeArgs = from && to ? [from, to] : [];
  const where = [...(status ? ['status = ?'] : []), ...range, ...(transferPending ? [TRANSFER_PENDING] : [])];
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const args = [...(status ? [status] : []), ...rangeArgs, limit, offset];
  const page = `SELECT id FROM orders ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`;
  const rows = db.prepare(`SELECT o.*, u.email AS user_email, u.full_name AS user_name, s.full_name AS shipper_name,
           w.code AS wholesale_code, w.company AS wholesale_company, tc.full_name AS transfer_confirmed_name,
           ${DEBT_COMPANY_SQL} AS debt_company
    FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN users s ON s.id = o.shipper_id
    LEFT JOIN users tc ON tc.id = o.transfer_confirmed_by
    LEFT JOIN wholesale_customers w ON w.id = o.wholesale_customer_id
    WHERE o.id IN (${page}) ORDER BY o.id DESC`).all(...args);
  const photoTime = proofTimes(rows.flatMap((r) => [r.delivery_photo, r.transfer_proof]));
  // Mã băm bí mật của đơn mua nhanh không cần lộ ra, kể cả với quản trị.
  for (const row of rows) {
    delete row.guest_token_hash;
    // Ảnh chứng từ chỉ xem được khi đăng nhập (GET /api/proofs/:id).
    // Giờ chụp (giờ tải ảnh lên) để rê chuột vào trạng thái xem ảnh + giờ chụp + giờ hoàn thành (25/11/2026).
    row.delivery_photo_at = row.delivery_photo ? photoTime.get(row.delivery_photo) || null : null;
    row.transfer_proof_at = row.transfer_proof ? photoTime.get(row.transfer_proof) || null : null;
    if (row.delivery_photo) row.delivery_photo = `/api/proofs/${row.delivery_photo}`;
    if (row.transfer_proof) row.transfer_proof = `/api/proofs/${row.transfer_proof}`;
    // Khoảng cách đường chim bay từ Kho Bồ Sơn (20/11/2026), null khi chưa có định vị.
    row.distance_km = row.fulfillment === 'pickup' ? null : distanceFromWarehouse(row);
  }
  const items = db.prepare(`SELECT * FROM order_items WHERE order_id IN (${page})
    ORDER BY order_id, id`).all(...args);
  // Trả / đổi hàng (19/11/2026): số đã trả của từng dòng và danh sách phiếu của từng đơn.
  const returned = new Map(db.prepare(`
    SELECT ri.order_item_id AS id, SUM(ri.quantity) AS q FROM order_return_items ri JOIN order_returns r ON r.id = ri.return_id
    WHERE r.order_id IN (${page}) GROUP BY ri.order_item_id
  `).all(...args).map((r) => [r.id, r.q]));
  for (const item of items) item.returned = returned.get(item.id) || 0;
  const returns = db.prepare(`
    SELECT order_id, code, return_type, refund_amount, refund_method, restock, warehouse, reason, actor_name, created_at
    FROM order_returns WHERE order_id IN (${page}) ORDER BY id
  `).all(...args);
  for (const row of rows) row.returns = returns.filter((r) => r.order_id === row.id);
  // Lệnh lấy hàng ở Cửa hàng Nguyễn Cao cho đơn (25/11/2026).
  const pickups = db.prepare(`SELECT id, code, order_id, status, actor_name, created_at, handler_name, handled_at, handle_note FROM store_pickups WHERE order_id IN (${page}) ORDER BY id`).all(...args);
  const pickupItems = pickups.length ? db.prepare(`SELECT pickup_id, product_id, product_name, unit, weight_kg, quantity FROM store_pickup_items WHERE pickup_id IN (${pickups.map(() => '?').join(',')})`).all(...pickups.map((p) => p.id)) : [];
  for (const row of rows) row.pickups = pickups.filter((p) => p.order_id === row.id).map((p) => ({ ...p, items: pickupItems.filter((i) => i.pickup_id === p.id) }));
  // Kho xuất đang thiếu hàng (24/11/2026): web bán theo tổng hai nơi nên đơn vẫn nhận khi kho của đơn đã hết; tồn
  // kho đó âm. Báo trên thẻ đơn đang xử lý để kế toán điều chuyển từ nơi kia sang / shipper qua cửa hàng lấy.
  const productIds = [...new Set(items.filter((i) => i.product_id).map((i) => i.product_id))];
  const stocks = productIds.length ? new Map(db.prepare(`SELECT id, stock, stock_bs, weight_kg FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`)
    .all(...productIds).map((p) => [p.id, p])) : new Map();
  // Số đã có lệnh lấy hàng được cửa hàng nhận, theo đơn + loại hàng.
  const picked = new Map();
  if (rows.length) {
    for (const r of db.prepare(`
      SELECT s.order_id, i.product_id, SUM(i.quantity) AS q FROM store_pickups s JOIN store_pickup_items i ON i.pickup_id = s.id
      WHERE s.status = 'accepted' AND s.order_id IN (${rows.map(() => '?').join(',')}) GROUP BY s.order_id, i.product_id
    `).all(...rows.map((r) => r.id))) picked.set(`${r.order_id}:${r.product_id}`, r.q);
  }
  // Lệnh chuyển Cửa hàng → Kho Bồ Sơn tạo từ thẻ đơn (01/12/2026).
  const linked = rows.length ? db.prepare(`SELECT id, code, status, order_id FROM stock_transfers WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY id`)
    .all(...rows.map((r) => r.id)) : [];
  for (const row of rows) {
    row.stock_warnings = [];
    row.stock_transfers = linked.filter((t) => t.order_id === row.id).map(({ id, code, status }) => ({ id, code, status }));
    if (!['pending', 'confirmed', 'shipping'].includes(row.status)) continue;
    for (const item of items) {
      if (item.order_id !== row.id || !item.product_id) continue;
      const p = stocks.get(item.product_id);
      if (!p) continue;
      const warehouse = item.warehouse || row.warehouse || 'KH_BS';
      const here = warehouse === 'KH_NC' ? p.stock : p.stock_bs;
      // 01/12/2026: kho của đơn thiếu thì phần thiếu đã trừ ngay ở nơi kia (other_qty) — nhắc kế toán gửi lệnh để
      // shipper qua đó lấy, tới khi cửa hàng nhận lệnh. Đơn cũ (trước 01/12) còn cách cũ: kho của đơn bị âm.
      // 01/12/2026 (tối): phần "chưa trừ kho" — Kho Bồ Sơn hết, chờ chuyển từ cửa hàng về.
      const pendingQty = Number(item.pending_qty) || 0;
      if (pendingQty > 0) {
        const kg = (n) => (p.weight_kg > 0 ? Math.round(n * p.weight_kg * 10) / 10 : null);
        row.stock_warnings.push({
          product_id: item.product_id, product_name: item.product_name, unit: item.unit, warehouse, pending: true,
          short: pendingQty, short_kg: kg(pendingQty), bs_stock: p.stock_bs, bs_kg: kg(Math.max(p.stock_bs, 0)),
          other_warehouse: 'KH_NC', other_stock: p.stock, other_kg: kg(Math.max(p.stock, 0)), can_fulfill: p.stock_bs >= pendingQty,
        });
        continue;
      }
      const otherQty = Number(item.other_qty) || 0;
      const pickedQty = picked.get(`${row.id}:${item.product_id}`) || 0;
      const short = otherQty > 0 ? Math.round((otherQty - pickedQty) * 1000) / 1000 : here < 0 ? Math.min(item.quantity, -here) : 0;
      if (short <= 0) continue;
      row.stock_warnings.push({
        product_name: item.product_name, unit: item.unit, warehouse, short, short_kg: p.weight_kg > 0 ? Math.round(short * p.weight_kg * 10) / 10 : null,
        taken: otherQty > 0,   // true = phần thiếu đã trừ sẵn ở nơi kia
        other_warehouse: warehouse === 'KH_NC' ? 'KH_BS' : 'KH_NC', other_stock: warehouse === 'KH_NC' ? p.stock_bs : p.stock,
        other_kg: p.weight_kg > 0 ? Math.round((warehouse === 'KH_NC' ? p.stock_bs : p.stock) * p.weight_kg * 10) / 10 : null,
      });
    }
  }
  const counts = Object.fromEntries(ORDER_STATUSES.map(s => [s, 0]));
  const countClause = range.length ? `WHERE ${range[0]}` : '';
  for (const row of db.prepare(`SELECT status, COUNT(*) AS n FROM orders ${countClause} GROUP BY status`).all(...rangeArgs)) counts[row.status] = row.n;
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0);
  const transferCount = db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE ${TRANSFER_PENDING}`).get().n;
  const total = transferPending
    ? db.prepare(`SELECT COUNT(*) AS n FROM orders ${clause}`).get(...args.slice(0, -2)).n
    : status ? counts[status] : counts.all;
  return { orders: attachItems(rows, items, 'order_id'), total, counts, transfer_pending: transferCount, limit, offset };
  })();
}
