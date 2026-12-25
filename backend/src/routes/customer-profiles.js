import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { can, requireStaff } from '../permissions.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, cleanText, normalizePhone, phoneKey, toInteger } from '../validate.js';
import { LIMITS } from '../constants.js';
import { writeAdminAudit } from '../audit.js';
import { parseMapLink, splitAddressMap } from '../map-link.js';
import { saveCustomer, shapeProfile } from '../customer-profiles.js';
import { attachItems } from '../order-lists.js';
import { searchCustomers } from '../customer-search.js';

/**
 * /api/admin/customer-profiles — hồ sơ khách tự lưu từ các đơn (18/11/2026).
 *  - GET /lookup?phone= : nhân viên tạo đơn gõ số điện thoại thì điền sẵn tên, địa chỉ, định vị.
 *  - GET /search?q=     : gợi ý khi gõ họ tên (kể cả họ tên đăng ký tài khoản) hoặc vài số điện thoại (25/12/2026).
 *  - GET /?q=&offset=   : danh sách ở Quản trị → Khách hàng.
 *  - GET /orders?phone= : các đơn khách này đã đặt (19/11/2026), bấm vào khách trong danh sách để xem.
 *  - POST /            : lưu khách không cần tạo đơn (16/12/2026); số đã có hồ sơ thì phải gửi `update: true`.
 * Cần quyền tạo đơn hoặc quản lý khách hàng (kiểm tra ở máy chủ).
 */
const router = Router();
router.use(requireAuth, requireStaff, validateRoutes('customer-profiles'));
router.use((req, res, next) => (can(req.user, 'orders.create') || can(req.user, 'customers.manage')
  ? next()
  : res.status(403).json({ message: 'Tài khoản của bạn chưa được cấp quyền này. Vui lòng hỏi chủ cửa hàng.' })));

const SELECT = `SELECT p.*, o.code AS last_order_code FROM customer_profiles p LEFT JOIN orders o ON o.id = p.last_order_id`;
const fold = (value) => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
const PAGE = 30;

router.get('/lookup', (req, res) => {
  const phone = phoneKey(req.query.phone);
  res.json({ profile: phone ? shapeProfile(db.prepare(`${SELECT} WHERE p.phone = ?`).get(phone)) : null });
});

router.get('/search', (req, res) => {
  res.json({ results: searchCustomers(String(req.query.q || ''), { includeNoAddress: true }) });
});

const getProfile = (phone) => shapeProfile(db.prepare(`${SELECT} WHERE p.phone = ?`).get(phone));

router.post('/', (req, res, next) => {
  try {
    const body = req.body || {};
    const errors = {};
    const phone = normalizePhone(body.phone);
    if (!phone) errors.phone = 'Số điện thoại không hợp lệ (10 số, ví dụ 0912345678).';
    const name = cleanText(body.full_name, LIMITS.name);
    if (!name || name.length < 2) errors.receiver_name = 'Nhập họ tên khách.';
    // Link Google Maps dán thẳng vào ô địa chỉ: tách ra làm định vị (nếu ô định vị đang trống).
    const pasted = splitAddressMap(body.address);
    const address = cleanText(pasted ? pasted.address : body.address);
    if (address && address.length > LIMITS.address) errors.address = `Địa chỉ dài quá ${LIMITS.address} ký tự.`;
    const map = parseMapLink(body.map_url?.trim() ? body.map_url : pasted?.url);
    if (map.error) errors.map_url = map.error;
    if (Object.keys(errors).length) throw new HttpError(400, 'Thông tin khách chưa hợp lệ.', errors);

    const before = db.transaction(() => {
      const old = getProfile(phone);
      if (old && !body.update) {
        throw new HttpError(409, 'Số điện thoại này đã có trong danh sách khách.', { phone: `Số này đã lưu cho khách ${old.full_name || 'chưa có tên'}. Bấm "Cập nhật khách" nếu muốn sửa.` });
      }
      saveCustomer({ phone, name, address, mapUrl: map.url });
      return old;
    })();
    const profile = getProfile(phone);
    writeAdminAudit(req, { action: before ? 'update' : 'create', entityType: 'customer_profile', entityId: phone, before, after: profile });
    res.status(before ? 200 : 201).json({ profile, created: !before });
  } catch (err) { next(err); }
});

const ORDER_LIMIT = 100;
router.get('/orders', (req, res) => {
  const phone = phoneKey(req.query.phone);
  if (!phone) return res.json({ orders: [], total: 0 });
  const orders = db.prepare(`
    SELECT o.id, o.code, o.status, o.created_at, o.completed_at, o.cancelled_at, o.receiver_name, o.address, o.fulfillment,
           o.delivery_slot, o.payment_method, o.payment_status, o.transfer_confirmed_at, o.subtotal, o.discount, o.shipping_fee,
           o.total, o.note, o.warehouse, s.full_name AS shipper_name, w.company AS wholesale_company
    FROM orders o LEFT JOIN users s ON s.id = o.shipper_id LEFT JOIN wholesale_customers w ON w.id = o.wholesale_customer_id
    WHERE o.phone = ? ORDER BY o.id DESC LIMIT ?
  `).all(phone, ORDER_LIMIT);
  // Không trả giá vốn cho nhân viên bán hàng.
  const items = orders.length ? db.prepare(`
    SELECT order_id, product_name, unit, price, quantity, is_reward, promo FROM order_items
    WHERE order_id IN (${orders.map(() => '?').join(',')}) ORDER BY order_id, id
  `).all(...orders.map((o) => o.id)) : [];
  const total = db.prepare('SELECT COUNT(*) AS n FROM orders WHERE phone = ?').get(phone).n;
  res.json({ orders: attachItems(orders, items, 'order_id'), total, limit: ORDER_LIMIT });
});

router.get('/', (req, res) => {
  const q = fold(String(req.query.q || '').trim());
  const digits = String(req.query.q || '').replace(/\D/g, '');
  const offset = toInteger(req.query.offset, { min: 0, max: 100000 }) ?? 0;
  // Số khách vài nghìn: lọc không dấu ở đây cho "ly thai to" ra "Lý Thái Tổ".
  const rows = db.prepare(`${SELECT} ORDER BY COALESCE(p.last_order_at, p.updated_at) DESC, p.rowid DESC LIMIT 5000`).all()
    .filter((r) => !q || (digits.length >= 3 && r.phone.includes(digits)) || fold(`${r.full_name} ${r.address}`).includes(q));
  res.json({ profiles: rows.slice(offset, offset + PAGE).map(shapeProfile), total: rows.length, offset, limit: PAGE });
});

export default router;
