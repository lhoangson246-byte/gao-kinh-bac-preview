import db from './db.js';

/**
 * Hai kho (13/11/2026, đổi vai 18/11/2026).
 *  - KH_BS  Kho Bồ Sơn: kho bán online. Tồn nằm ở `products.stock_bs` — đây là số khách thấy trên web;
 *    đơn khách đặt trên web và đơn nhân viên tạo (mặc định) đều trừ ở đây. Nhận công gạo, xuất bán sỉ.
 *  - KH_NC  Cửa hàng Nguyễn Cao: chỉ bán cho khách tới mua tại cửa hàng. Tồn nằm ở `products.stock` —
 *    hoá đơn bán tại quầy trừ ở đây.
 *
 * MỌI thay đổi tồn kho đi qua `moveStock`, hàm này vừa đổi số tồn vừa ghi một dòng vào
 * `stock_movements` (ai, lúc nào, kho nào, bao nhiêu, tồn sau đó). Nhờ vậy:
 *    tồn hiện tại của một kho = tổng `quantity` của mọi dòng nhật ký thuộc kho đó
 * tức đúng công thức: tồn đầu kỳ + nhập + chuyển đến − chuyển đi − bán.
 */
export const STORE = 'KH_NC';
export const MAIN = 'KH_BS';
export const WAREHOUSES = [
  { code: STORE, name: 'Cửa hàng Nguyễn Cao', short: 'Nguyễn Cao', kind: 'store' },
  { code: MAIN, name: 'Kho Bồ Sơn', short: 'Bồ Sơn', kind: 'main' },
];
const COLUMN = { [STORE]: 'stock', [MAIN]: 'stock_bs' };
/** Kho bán online MẶC ĐỊNH: số tồn khách thấy trên web và kho đơn web trừ hàng (18/11/2026: Kho Bồ Sơn). */
export const ONLINE = MAIN;
export const ONLINE_COLUMN = COLUMN[ONLINE];
/**
 * Từng sản phẩm chọn được kho bán online (19/11/2026, cột products.online_warehouse): hàng đã chuyển sang
 * Cửa hàng Nguyễn Cao mà vẫn muốn khách mua trên web thì đặt KH_NC.
 *  - onlineWarehouseOf(product): 'KH_BS' | 'KH_NC'
 *  - ONLINE_STOCK_SQL: biểu thức SQL tồn bán online (dùng được với bí danh bảng qua onlineStockSql('p.')).
 */
// 25/11/2026: bỏ cột "Đơn web trừ ở" — đơn khách đặt trên web LUÔN trừ ở Kho Bồ Sơn (cột online_warehouse cũ không
// còn dùng). Kho hết thì vẫn nhận đơn; kế toán tạo "lệnh lấy hàng ở cửa hàng" cho đơn (store_pickups bên dưới).
export const onlineWarehouseOf = () => MAIN;
/**
 * 24/11/2026: khách thấy trên web TỔNG tồn của cả hai nơi (cửa hàng + kho). Đơn vẫn trừ ở kho của sản phẩm
 * (cột "Bán web từ", mặc định Kho Bồ Sơn) hoặc kho nhân viên chọn khi tạo đơn; kho đó thiếu thì vẫn nhận đơn
 * (tồn kho đó âm) và thẻ đơn báo kế toán điều chuyển từ nơi kia sang / để shipper qua cửa hàng lấy.
 */
// 01/12/2026: trừ phần hàng đang giữ cho đơn chờ chuyển về Kho Bồ Sơn (pending_bs) — không bán trùng.
export const onlineStockSql = (prefix = '') => `(MAX(${prefix}stock, 0) + MAX(${prefix}stock_bs, 0) - ${prefix}pending_bs)`;
export const ONLINE_STOCK_SQL = onlineStockSql();

export const isWarehouse = (code) => Object.hasOwn(COLUMN, code);

/*
 * Số lượng trong kho được phép lẻ (18/11/2026): kho nhập bao to rồi đóng ra túi, nên nhập theo kg — ví dụ
 * 582 kg gạo bao 10kg = 58,2 bao. Giữ tối đa 3 chữ số thập phân, làm tròn mọi phép cộng trừ để không lệch.
 */
export const QTY_DECIMALS = 3;
export const roundQty = (n) => Math.round(n * 10 ** QTY_DECIMALS) / 10 ** QTY_DECIMALS;
/** "58,2" / "58.2" / 58.2 → 58.2; sai dạng, âm hoặc ngoài khoảng → null. */
export function toQty(value, { min = 0, max = 1_000_000 } = {}) {
  if (value === '' || value == null) return null;
  const text = typeof value === 'number' ? String(value) : String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = roundQty(Number(text));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
export const warehouseName = (code) => WAREHOUSES.find((w) => w.code === code)?.name || code;
/** Tên cột tồn của một kho. Chỉ trả về tên trong danh sách cố định ở trên. */
export function stockColumn(code) {
  if (!isWarehouse(code)) throw new Error(`Kho không hợp lệ: ${code}`);
  return COLUMN[code];
}

/** Từ mức này trở xuống, bảng tồn kho báo "Sắp hết". */
export const LOW_STOCK_AT = 20;

export const MOVEMENT_KINDS = {
  opening: 'Tồn đầu kỳ',
  receipt: 'Nhập kho',
  transfer_out: 'Chuyển đi',
  transfer_in: 'Nhận hàng chuyển đến',
  transfer_cancel: 'Huỷ lệnh chuyển, trả về kho xuất',
  order: 'Đơn hàng',
  order_wholesale: 'Đơn khách buôn',
  order_cancel: 'Huỷ đơn, hoàn kho',
  counter: 'Bán tại quầy',
  count: 'Kiểm kê',
  edit: 'Sửa tồn ở trang Sản phẩm',
  order_return: 'Khách trả hàng, nhập lại kho',
  pickup_out: 'Xuất cho đơn giao (shipper lấy tại cửa hàng)',
  pickup_cover: 'Bù hàng thiếu cho đơn (lấy ở cửa hàng)',
  fix_negative: 'Sửa tồn âm cũ (bù từ nơi kia / về 0)',
};
/** Nhóm để lọc nhật ký kho. */
export const MOVEMENT_GROUPS = {
  in: ['opening', 'receipt'],
  transfer: ['transfer_out', 'transfer_in', 'transfer_cancel', 'pickup_out', 'pickup_cover'],
  sale: ['order', 'order_wholesale', 'order_cancel', 'counter', 'order_return'],
  count: ['count', 'edit', 'fix_negative'],
};

/**
 * Đổi tồn của một sản phẩm ở một kho và ghi nhật ký. PHẢI gọi bên trong `db.transaction()`.
 *
 * 01/12/2026: tồn KHÔNG BAO GIỜ ÂM (chỉ 0 hoặc số dương, được lẻ). Khi xuất (`delta < 0`) mà kho không đủ hàng thì
 * không đổi gì và trả về false, để nơi gọi báo lỗi / huỷ cả giao dịch. (`strict`, `totalGuard` cũ không còn tác dụng.)
 */
export function moveStock({ productId, warehouse, delta, kind, ref = null, note = null, actor = null }) {
  const column = stockColumn(warehouse);
  if (!Number.isFinite(delta)) throw new Error('Số lượng thay đổi tồn không hợp lệ.');
  delta = roundQty(delta);
  if (!Object.hasOwn(MOVEMENT_KINDS, kind)) throw new Error(`Loại biến động kho không hợp lệ: ${kind}`);
  let changed = 1;
  if (delta < 0) {
    changed = db.prepare(`UPDATE products SET ${column} = ROUND(${column} - ?, ${QTY_DECIMALS}) WHERE id = ? AND ${column} >= ?`)
      .run(-delta, productId, -delta).changes;
  } else if (delta !== 0) {
    changed = db.prepare(`UPDATE products SET ${column} = ROUND(${column} + ?, ${QTY_DECIMALS}) WHERE id = ?`).run(delta, productId).changes;
  }
  if (!changed) return false;
  db.prepare(`
    INSERT INTO stock_movements
      (product_id, product_name, unit, warehouse, kind, quantity, balance_after, ref_type, ref_id, ref_code,
       note, created_by, actor_name)
    SELECT id, name, unit, ?, ?, ?, ${column}, ?, ?, ?, ?, ?, ? FROM products WHERE id = ?
  `).run(warehouse, kind, delta, ref?.type ?? null, ref?.id ?? null, ref?.code ?? null, note,
    actor?.id ?? null, actor?.full_name ?? null, productId);
  return true;
}

/**
 * Kiểm kê nhiều dòng một lần (04/12/2026): đặt tồn = số đếm được và ghi nhật ký cho MỌI dòng (dòng khớp ghi ±0).
 * Phải gọi trong db.transaction(). Trên Turso mỗi câu lệnh là một lượt gọi mạng và transaction dài bị huỷ
 * (~5 giây), nên gộp lại: 1 câu đọc + 1 câu sửa tồn + 1 câu ghi nhật ký cho mỗi lô 150 dòng, thay vì 3 câu mỗi dòng.
 * rows: [{ productId, counted }] (counted ≥ 0, mỗi sản phẩm một lần). Trả về [{ id, name, before, after, delta }].
 */
export function applyStockCount({ warehouse, kind, rows, note = null, matchNote = null, actor = null }) {
  const column = stockColumn(warehouse);
  if (!Object.hasOwn(MOVEMENT_KINDS, kind)) throw new Error(`Loại biến động kho không hợp lệ: ${kind}`);
  const result = [];
  for (let start = 0; start < rows.length; start += 150) {
    const chunk = rows.slice(start, start + 150);
    const marks = chunk.map(() => '?').join(',');
    // KHÔNG đặt tên cột là `current` (09/12/2026): là từ khoá SQL, driver Turso trả về thành "CURRENT" (chữ hoa)
    // → p.current = undefined → chênh lệch NaN → web thật báo "Lỗi máy chủ" / không cập nhật. Ở máy không lộ ra.
    const found = new Map(db.prepare(`SELECT id, name, ${column} AS on_hand FROM products WHERE id IN (${marks})`)
      .all(...chunk.map((r) => r.productId)).map((p) => [p.id, p]));
    const lines = chunk.map((r) => {
      const product = found.get(r.productId);
      if (!product) return null;
      const before = Number(product.on_hand);
      if (!Number.isFinite(before)) throw new Error('Không đọc được tồn hiện tại khi kiểm kê.');
      const after = roundQty(r.counted);
      return { id: product.id, name: product.name, before, after, delta: roundQty(after - before) };
    });
    if (lines.some((line) => !line)) return null;   // có loại hàng không còn: để route báo lỗi, transaction không ghi gì
    const changed = lines.filter((line) => line.delta !== 0);
    if (changed.length) {
      db.prepare(`UPDATE products SET ${column} = CASE id ${changed.map(() => 'WHEN ? THEN ?').join(' ')} END
                  WHERE id IN (${changed.map(() => '?').join(',')})`)
        .run(...changed.flatMap((line) => [line.id, line.after]), ...changed.map((line) => line.id));
    }
    db.prepare(`
      WITH v(pid, delta, note) AS (VALUES ${lines.map(() => '(?, ?, ?)').join(', ')})
      INSERT INTO stock_movements
        (product_id, product_name, unit, warehouse, kind, quantity, balance_after, ref_type, ref_id, ref_code, note, created_by, actor_name)
      SELECT p.id, p.name, p.unit, ?, ?, v.delta, p.${column}, NULL, NULL, NULL, v.note, ?, ?
      FROM v JOIN products p ON p.id = v.pid
    `).run(...lines.flatMap((line) => [line.id, line.delta, line.delta ? note : matchNote]), warehouse, kind, actor?.id ?? null, actor?.full_name ?? null);
    result.push(...lines);
  }
  return result;
}

/** Số lượng đang trên đường (lệnh chuyển chưa xác nhận nhận), theo sản phẩm và kho nhận. */
export function inTransitByProduct() {
  const rows = db.prepare(`
    SELECT i.product_id, t.to_warehouse AS warehouse, SUM(i.quantity) AS quantity
    FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id
    WHERE t.status = 'in_transit' AND i.product_id IS NOT NULL
    GROUP BY i.product_id, t.to_warehouse
  `).all();
  const map = new Map();
  for (const row of rows) {
    const entry = map.get(row.product_id) || { [STORE]: 0, [MAIN]: 0 };
    entry[row.warehouse] = row.quantity;
    map.set(row.product_id, entry);
  }
  return map;
}

/**
 * Trạng thái cảnh báo của một dòng trong bảng tồn kho (24/11/2026): tính theo TỔNG cửa hàng + kho — đúng số khách
 * thấy trên web. Riêng một nơi bị âm (đơn đã nhận khi nơi đó thiếu) thì báo điều chuyển từ nơi kia sang.
 */
export function stockStatus({ stock_nc: nc, stock_bs: bs, moving_to_nc: toNc = 0, moving_to_bs: toBs = 0 }) {
  const total = nc + bs;
  if (total <= 0) return { level: 'red', code: 'out', label: toNc + toBs > 0 ? 'Hết hàng, đang chuyển về' : 'Hết hàng, cần nhập' };
  if (nc < 0 || bs < 0) {
    // Âm do đơn đã nhận khi nơi đó thiếu, hoặc quầy bán khi số trên máy chưa khớp hàng thật.
    return { level: 'red', code: 'negative', label: `${nc < 0 ? 'Cửa hàng' : 'Bồ Sơn'} âm kho — điều chuyển từ ${nc < 0 ? 'Bồ Sơn' : 'cửa hàng'} hoặc kiểm kê` };
  }
  if (total <= LOW_STOCK_AT) return { level: 'yellow', code: 'low', label: 'Sắp hết' };
  return { level: 'green', code: 'ok', label: 'Đủ hàng' };
}

/**
 * Trừ phần "chưa trừ kho" của các đơn ở Kho Bồ Sơn khi Bồ Sơn đã có hàng (01/12/2026). Gọi BÊN TRONG transaction.
 * - `orderId`: chỉ đơn đó (lệnh chuyển gắn với đơn, nút "Trừ kho ngay"); không có thì các đơn chờ theo thứ tự cũ trước.
 * - `productId` / `limit`: chỉ loại hàng đó, tối đa bao nhiêu (số vừa nhận về).
 * Trả về số đã trừ. Đơn đã huỷ / đã xong thì bỏ qua.
 */
export function fulfillPending({ orderId = null, productId = null, limit = Infinity, actor = null, note = null }) {
  const where = ["i.pending_qty > 0", "o.status IN ('pending', 'confirmed', 'shipping')"];
  const args = [];
  if (orderId) { where.push('i.order_id = ?'); args.push(orderId); }
  if (productId) { where.push('i.product_id = ?'); args.push(productId); }
  const lines = db.prepare(`SELECT i.id, i.order_id, i.product_id, i.pending_qty, o.code FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE ${where.join(' AND ')} ORDER BY i.order_id, i.id`).all(...args);
  const getBs = db.prepare('SELECT stock_bs FROM products WHERE id = ?');
  const setLine = db.prepare(`UPDATE order_items SET pending_qty = ROUND(pending_qty - ?, ${QTY_DECIMALS}) WHERE id = ?`);
  const setProduct = db.prepare(`UPDATE products SET pending_bs = MAX(0, ROUND(pending_bs - ?, ${QTY_DECIMALS})) WHERE id = ?`);
  let done = 0;
  for (const line of lines) {
    if (!line.product_id) continue;
    const bs = Math.max(0, Number(getBs.get(line.product_id)?.stock_bs) || 0);
    const take = roundQty(Math.min(line.pending_qty, bs, limit - done));
    if (take <= 0) continue;
    if (!moveStock({ productId: line.product_id, warehouse: MAIN, delta: -take, kind: 'order', ref: { type: 'order', id: line.order_id, code: line.code },
      note: note || 'Trừ kho cho đơn khi hàng đã về Kho Bồ Sơn', actor })) continue;
    setLine.run(take, line.id);
    setProduct.run(take, line.product_id);
    done = roundQty(done + take);
    if (done >= limit) break;
  }
  return done;
}

/** Tổng số còn chưa trừ kho của một đơn (đơn chưa được giao khi còn số này). */
export const pendingOfOrder = (orderId) => Number(db.prepare('SELECT COALESCE(SUM(pending_qty), 0) AS q FROM order_items WHERE order_id = ?').get(orderId)?.q) || 0;

export const receiptCode = (id) => `NK${String(id).padStart(6, '0')}`;
export const transferCode = (id) => `DC${String(id).padStart(6, '0')}`;
export const pickupCode = (id) => `LH${String(id).padStart(6, '0')}`;
