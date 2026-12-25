import db from './db.js';
import { MAP_ONLY_ADDRESS } from './map-link.js';
import { clearCustomerSearchCache } from './customer-search.js';

/**
 * Hồ sơ khách tự lưu (18/11/2026): mỗi số điện thoại một hồ sơ gồm tên, địa chỉ giao, định vị (link Google
 * Maps nhân viên dán, hoặc vị trí khách tự ghim lúc đặt) và số lần đặt. Mỗi đơn mới (web, mua nhanh, nhân
 * viên tạo) tự cập nhật hồ sơ trong cùng transaction với đơn.
 *
 * Quy tắc cập nhật: tên luôn lấy theo đơn mới nhất; địa chỉ mới thay địa chỉ cũ (đơn lấy tại cửa hàng thì
 * giữ địa chỉ cũ); định vị mới thay định vị cũ; đổi sang địa chỉ khác mà không gửi định vị thì bỏ định vị
 * cũ (định vị cũ là của địa chỉ cũ).
 */
const PICKUP = 'Khách lấy tại cửa hàng';
const coordsUrl = (lat, lng) => (lat != null && lng != null ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null);

/** Gọi BÊN TRONG transaction tạo đơn. */
export function rememberCustomer({ phone, name, address, mapUrl = null, lat = null, lng = null, orderId }) {
  clearCustomerSearchCache();   // gợi ý khách ở form Tạo đơn thấy ngay khách / địa chỉ vừa đặt
  if (!phone) return;
  const realAddress = address && address !== PICKUP && address !== MAP_ONLY_ADDRESS ? address : null;
  const hasPin = !!mapUrl || (lat != null && lng != null);
  db.prepare(`
    INSERT INTO customer_profiles (phone, full_name, address, map_url, lat, lng, order_count, first_order_at, last_order_at, last_order_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'), ?, datetime('now'))
    ON CONFLICT (phone) DO UPDATE SET
      full_name = COALESCE(excluded.full_name, customer_profiles.full_name),
      map_url = CASE WHEN ? THEN excluded.map_url
                     WHEN excluded.address IS NOT NULL AND excluded.address <> COALESCE(customer_profiles.address, '') THEN NULL
                     ELSE customer_profiles.map_url END,
      lat = CASE WHEN ? THEN excluded.lat
                 WHEN excluded.address IS NOT NULL AND excluded.address <> COALESCE(customer_profiles.address, '') THEN NULL
                 ELSE customer_profiles.lat END,
      lng = CASE WHEN ? THEN excluded.lng
                 WHEN excluded.address IS NOT NULL AND excluded.address <> COALESCE(customer_profiles.address, '') THEN NULL
                 ELSE customer_profiles.lng END,
      address = COALESCE(excluded.address, customer_profiles.address),
      order_count = customer_profiles.order_count + 1,
      first_order_at = COALESCE(customer_profiles.first_order_at, excluded.first_order_at),
      last_order_at = excluded.last_order_at, last_order_id = excluded.last_order_id, updated_at = excluded.updated_at
  `).run(phone, name || null, realAddress, mapUrl, lat, lng, orderId, hasPin ? 1 : 0, hasPin ? 1 : 0, hasPin ? 1 : 0);
}

/**
 * Nhân viên lưu khách khi chưa có đơn (16/12/2026), hoặc sửa hồ sơ đã có. Không đụng số đơn và ngày đặt.
 * Địa chỉ / định vị để trống thì giữ cái đã lưu; đổi địa chỉ mà không có định vị thì bỏ định vị cũ (như khi có đơn).
 * Gọi BÊN TRONG transaction.
 */
export function saveCustomer({ phone, name, address = null, mapUrl = null }) {
  clearCustomerSearchCache();
  const before = db.prepare('SELECT * FROM customer_profiles WHERE phone = ?').get(phone);
  if (!before) {
    db.prepare("INSERT INTO customer_profiles (phone, full_name, address, map_url, order_count, updated_at) VALUES (?, ?, ?, ?, 0, datetime('now'))")
      .run(phone, name, address, mapUrl);
    return;
  }
  const moved = !!address && address !== before.address;
  // Link gửi lên trùng vị trí khách đã ghim thì giữ nguyên toạ độ ghim.
  const samePin = mapUrl && mapUrl === (before.map_url || coordsUrl(before.lat, before.lng));
  const keep = samePin || (!mapUrl && !moved);
  db.prepare("UPDATE customer_profiles SET full_name = ?, address = ?, map_url = ?, lat = ?, lng = ?, updated_at = datetime('now') WHERE phone = ?")
    .run(name, address || before.address, keep ? before.map_url : mapUrl, keep ? before.lat : null, keep ? before.lng : null, phone);
}

/** Hồ sơ đọc ra cho nhân viên: thêm `location` = link mở bản đồ (link dán hoặc toạ độ ghim). */
export const shapeProfile = (row) => (!row ? null : {
  phone: row.phone, full_name: row.full_name, address: row.address, map_url: row.map_url,
  lat: row.lat, lng: row.lng, location: row.map_url || coordsUrl(row.lat, row.lng),
  order_count: row.order_count, first_order_at: row.first_order_at, last_order_at: row.last_order_at,
  last_order_code: row.last_order_code || null,
});
