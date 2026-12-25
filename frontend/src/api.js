import { getActiveLang, getLocale } from './i18n/state.js';
import { translateServerErrors, translateServerMessage } from './i18n/server.js';
import { readHoneypot } from './components/Honeypot.jsx';
import { toDataUrl } from './image-shrink.js';

const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

// Cùng tên miền là cấu hình bình thường trên Vercel và bản preview local.
async function request(path, { method = 'GET', body, auth = false, signal } = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Session-Mode': 'cookie', 'X-CSRF-Protection': '1' };

  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers,
      credentials: 'include',
      signal,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    // Mất mạng hoặc máy chủ không phản hồi.
    const err = new Error(translateServerMessage('Không kết nối được tới cửa hàng. Vui lòng kiểm tra kết nối mạng và thử lại.', getActiveLang()));
    err.status = 0;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Máy chủ luôn trả tiếng Việt; dịch những câu khách hay gặp theo ngôn ngữ đang chọn.
    const lang = getActiveLang();
    const err = new Error(translateServerMessage(data.message || 'Có lỗi xảy ra. Vui lòng thử lại.', lang));
    err.errors = translateServerErrors(data.errors, lang);
    err.status = res.status;
    // Yêu cầu cần đăng nhập bị từ chối vì hết phiên: báo cho AuthProvider đưa về trang đăng nhập.
    if (res.status === 401 && auth) window.dispatchEvent(new Event('gao:session-expired'));
    throw err;
  }
  return data;
}

/**
 * Tải ảnh sản phẩm lên. Gửi thẳng nội dung tệp (không phải JSON) nên không
 * dùng chung hàm request() ở trên.
 */
async function uploadImage(blob, path = '/admin/images', extraHeaders = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method: 'POST',
      // Cùng cách xác thực bằng cookie phiên như request() ở trên.
      headers: {
        'Content-Type': blob.type || 'image/jpeg',
        'X-Session-Mode': 'cookie',
        'X-CSRF-Protection': '1',
        ...extraHeaders,
      },
      credentials: 'include',
      body: blob,
    });
  } catch {
    const err = new Error('Không gửi được ảnh lên cửa hàng. Vui lòng kiểm tra kết nối mạng.');
    err.status = 0;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      res.status === 413
        ? 'Ảnh quá nặng. Vui lòng chọn ảnh khác nhẹ hơn.'
        : data.message || 'Chưa tải được ảnh lên. Vui lòng thử lại.'
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Đường dẫn mở một giấy tờ nội bộ ngay trên trình duyệt (cần đăng nhập và có quyền). */
export const documentFileUrl = (id) => `${BASE}/api/admin/documents/files/${id}/content`;

/** Gửi một phần tệp dạng nhị phân; mạng chập chờn thì thử lại tối đa 3 lần. */
async function sendBytes(method, path, blob, headers = {}) {
  for (let attempt = 1; ; attempt += 1) {
    let res = null;
    try {
      res = await fetch(`${BASE}/api${path}`, {
        method, body: blob, credentials: 'include',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Session-Mode': 'cookie', 'X-CSRF-Protection': '1', ...headers },
      });
    } catch { /* mất mạng: thử lại bên dưới */ }
    if (res?.ok) return res.json();
    if (attempt < 3 && (!res || res.status >= 500)) { await new Promise((resolve) => { setTimeout(resolve, 800 * attempt); }); continue; }
    const data = res ? await res.json().catch(() => ({})) : {};
    const err = new Error(data.message || (res?.status === 413 ? 'Tệp quá nặng.' : 'Chưa tải được tệp lên. Vui lòng kiểm tra mạng rồi thử lại.'));
    err.status = res?.status || 0;
    throw err;
  }
}
const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/** Tải một tệp (Excel) từ API rồi lưu về máy. */
async function downloadFile(path, fallbackName) {
  let response;
  try {
    response = await fetch(`${BASE}/api${path}`, {
      credentials: 'include', headers: { 'X-Session-Mode': 'cookie', 'X-CSRF-Protection': '1' },
    });
  } catch { throw new Error('Không kết nối được tới cửa hàng. Vui lòng thử tải lại.'); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || 'Chưa tạo được tệp. Vui lòng thử lại.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  // Kèm ô bẫy bot "website" (người thật luôn để trống) — 21/11/2026.
  register: (payload) => request('/auth/register', { method: 'POST', body: { ...payload, website: readHoneypot() } }),
  /** Gia hạn phiên đăng nhập (trang đang mở gọi khoảng 15 phút/lần). */
  refreshSession: () => request('/auth/refresh', { method: 'POST', auth: true }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/auth/logout', { method: 'POST', auth: true }),
  changePassword: (payload) => request('/auth/password', { method: 'PUT', body: payload, auth: true }),
  me: () => request('/auth/me', { auth: true }),
  updateMe: (payload) => request('/auth/me', { method: 'PUT', body: payload, auth: true }),

  addresses: () => request('/addresses', { auth: true }),
  createAddress: (payload) => request('/addresses', { method: 'POST', body: payload, auth: true }),
  updateAddress: (id, payload) => request(`/addresses/${id}`, { method: 'PUT', body: payload, auth: true }),
  deleteAddress: (id) => request(`/addresses/${id}`, { method: 'DELETE', auth: true }),
  setDefaultAddress: (id) => request(`/addresses/${id}/default`, { method: 'PATCH', auth: true }),

  products: (q = '', { inStockOnly = false, group = '', signal } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (inStockOnly) params.set('in_stock', '1');
    if (group) params.set('group', group);
    const query = params.toString();
    return request(`/products${query ? `?${query}` : ''}`, { signal });
  },
  product: (id) => request(`/products/${id}`),
  /** Khung chat tư vấn (mascot): { messages: [{ role, content }], lang } → { reply, products, mode }. */
  chat: (payload, { signal } = {}) => request('/chat', { method: 'POST', body: payload, signal }),
  /** Chat với nhân viên (14/12/2026). Mã bí mật nằm trong thân yêu cầu, không nằm trên đường dẫn. */
  supportOpen: (body) => request('/support/threads', { method: 'POST', body }),
  supportSend: (body) => request('/support/messages', { method: 'POST', body }),
  /** Ảnh trong cuộc chat: data URL (trang khách không cho phép địa chỉ blob:). */
  supportImage: async (body) => {
    const res = await fetch(`${BASE}/api/support/image`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('image');
    return toDataUrl(await res.blob());
  },
  adminSupportImageUrl: (thread, image) => `${BASE}/api/admin/support/threads/${thread}/images/${image}`,
  supportSync: (body, { signal } = {}) => request('/support/sync', { method: 'POST', body, signal }),
  adminSupportUnread: () => request('/admin/support/unread', { auth: true }),
  adminSupportThreads: () => request('/admin/support/threads', { auth: true }),
  adminSupportThread: (id, after = 0) => request(`/admin/support/threads/${id}${after ? `?after=${after}` : ''}`, { auth: true }),
  adminSupportReply: (id, message, after = 0, image = undefined) => request(`/admin/support/threads/${id}/messages`, { method: 'POST', auth: true, body: { message, after, image } }),
  adminSupportRead: (id, upTo) => request(`/admin/support/threads/${id}/read`, { method: 'POST', auth: true, body: { up_to: upTo } }),
  adminSupportStatus: (id, status) => request(`/admin/support/threads/${id}/status`, { method: 'POST', auth: true, body: { status } }),
  /** Ảnh banner trang chủ và các cài đặt công khai khác. */
  storefront: () => request('/settings/storefront'),
  adminBusiness: () => request('/admin/settings/business', { auth: true }),
  adminSaveBusiness: (body) => request('/admin/settings/business', { method: 'PUT', auth: true, body }),
  adminUpdateStorefront: (payload) =>
    request('/admin/settings/storefront', { method: 'PUT', body: payload, auth: true }),

  createOrder: (payload) => request('/orders', { method: 'POST', body: { ...payload, website: readHoneypot() }, auth: true }),
  /** Đặt hàng nhanh không cần tài khoản. */
  createGuestOrder: (payload) => request('/orders/guest', { method: 'POST', body: { ...payload, website: readHoneypot() } }),
  checkDiscountCode: (code, subtotal) => request('/orders/discount-code', { method: 'POST', body: { code, subtotal } }),
  adminDiscountCodes: () => request('/admin/discount-codes', { auth: true }),
  // Tài khoản nhân viên (chủ cửa hàng) và giao hàng.
  adminStaff: () => request('/admin/staff', { auth: true }),
  adminCreateStaff: (body) => request('/admin/staff', { method: 'POST', auth: true, body }),
  adminUpdateStaff: (id, body) => request(`/admin/staff/${id}`, { method: 'PUT', auth: true, body }),
  adminLockStaff: (id, isLocked) => request(`/admin/staff/${id}/lock`, { method: 'PATCH', auth: true, body: { is_locked: isLocked } }),
  adminResetStaffPassword: (id, password) => request(`/admin/staff/${id}/reset-password`, { method: 'POST', auth: true, body: { password } }),
  /** Việc cần làm của nhân viên (khung góc màn hình quản trị). */
  staffTasks: () => request('/staff-tasks', { auth: true }),
  staffTaskCreate: (body) => request('/staff-tasks', { method: 'POST', auth: true, body }),
  staffTaskUpdate: (id, body) => request(`/staff-tasks/${id}`, { method: 'PATCH', auth: true, body }),
  staffTaskDelete: (id) => request(`/staff-tasks/${id}`, { method: 'DELETE', auth: true }),
  adminShippers: () => request('/admin/shippers', { auth: true }),
  adminCreateOrder: (body) => request('/admin/orders', { method: 'POST', auth: true, body }),
  adminWholesaleList: ({ all = false } = {}) => request(`/admin/wholesale${all ? '?all=1' : ''}`, { auth: true }),
  adminWholesaleGet: (id) => request(`/admin/wholesale/${id}`, { auth: true }),
  adminWholesaleOrders: (id) => request(`/admin/wholesale/${id}/orders`, { auth: true }),
  adminWholesaleCreate: (body) => request('/admin/wholesale', { method: 'POST', body, auth: true }),
  adminWholesaleUpdate: (id, body) => request(`/admin/wholesale/${id}`, { method: 'PUT', body, auth: true }),
  adminWholesalePrices: (id, prices) => request(`/admin/wholesale/${id}/prices`, { method: 'PUT', body: { prices }, auth: true }),
  // Kho hàng: Cửa hàng Nguyễn Cao và Kho Bồ Sơn.
  inventory: () => request('/admin/inventory', { auth: true }),
  inventoryStock: () => request('/admin/inventory/stock', { auth: true }),
  inventoryMovements: (params = {}) => request(`/admin/inventory/movements?${new URLSearchParams(params)}`, { auth: true }),
  /** Lệnh lấy hàng ở Cửa hàng Nguyễn Cao cho đơn giao (25/11/2026). */
  inventoryPickups: (params = {}) => request(`/admin/inventory/pickups?${new URLSearchParams(params)}`, { auth: true }),
  inventoryCreatePickup: (body) => request('/admin/inventory/pickups', { method: 'POST', auth: true, body }),
  inventoryAcceptPickup: (id, note = null) => request(`/admin/inventory/pickups/${id}/accept`, { method: 'POST', auth: true, body: { note } }),
  inventoryRejectPickup: (id, note = null) => request(`/admin/inventory/pickups/${id}/reject`, { method: 'POST', auth: true, body: { note } }),
  /** Thêm mặt hàng mới ngay trong phiếu nhập (ẩn trên web) — 24/11/2026. */
  inventoryNewProduct: (body) => request('/admin/inventory/products', { method: 'POST', auth: true, body }),
  inventoryReceive: (body) => request('/admin/inventory/receipts', { method: 'POST', body, auth: true }),
  inventoryTransfer: (body) => request('/admin/inventory/transfers', { method: 'POST', body, auth: true }),
  inventoryFulfillOrder: (orderId) => request(`/admin/inventory/orders/${orderId}/fulfill`, { method: 'POST', body: {}, auth: true }),
  inventoryTransferReceive: (id, body) => request(`/admin/inventory/transfers/${id}/receive`, { method: 'POST', body, auth: true }),
  inventoryTransferCancel: (id, body) => request(`/admin/inventory/transfers/${id}/cancel`, { method: 'POST', body, auth: true }),
  inventoryCount: (body) => request('/admin/inventory/count', { method: 'POST', body, auth: true }),
  adminAssignShipper: (orderId, shipperId) => request(`/admin/orders/${orderId}/shipper`, { method: 'PATCH', auth: true, body: { shipper_id: shipperId } }),
  deliveryOrders: () => request('/delivery/orders', { auth: true }),
  /** Vị trí thật từ điện thoại nhân viên giao (21/11/2026). */
  deliveryLocation: (latitude, longitude, accuracy) => request('/delivery/location', { method: 'POST', auth: true, body: { latitude, longitude, accuracy } }),
  deliveryStopLocation: () => request('/delivery/location', { method: 'DELETE', auth: true }),
  /** Gom đơn và lộ trình giao từ Kho Bồ Sơn (20/11/2026). */
  adminRoutes: ({ radius = '2', split = true } = {}) => request(`/admin/routes?${new URLSearchParams({ radius: String(radius), split: split ? '1' : '0' })}`, { auth: true }),
  /** Bản đồ điều phối: đơn đã xác nhận / đang giao + shipper (21/11/2026). */
  adminDispatch: () => request('/admin/dispatch', { auth: true }),
  // Bảng giá (30/11/2026): giá lẻ + giá buôn theo bậc kg/tháng, nhật ký thay đổi giá.
  priceSheet: () => request('/admin/prices', { auth: true }),
  priceSave: (changes, note) => request('/admin/prices', { method: 'PUT', auth: true, body: { changes, ...(note ? { note } : {}) } }),
  priceTiersSave: (tiers, note) => request('/admin/prices/tiers', { method: 'PUT', auth: true, body: { tiers, ...(note ? { note } : {}) } }),
  priceLog: (params = {}) => request(`/admin/prices/log?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))}`, { auth: true }),
  priceCustomers: () => request('/admin/prices/customers', { auth: true }),
  priceSetCustomerTier: (id, tierId) => request(`/admin/prices/customers/${id}`, { method: 'PUT', auth: true, body: { price_tier_id: tierId } }),
  /** Tự tìm định vị (chạy ngầm) cho vài đơn chưa có (22/11/2026). */
  adminLocateOrders: () => request('/admin/orders/locate', { method: 'POST', auth: true }),
  adminAssignTrip: (orderIds, shipperId) => request('/admin/routes/assign', { method: 'POST', auth: true, body: { order_ids: orderIds, shipper_id: shipperId } }),
  adminSetOrderLocation: (orderId, mapUrl) => request(`/admin/orders/${orderId}/location`, { method: 'PATCH', auth: true, body: { map_url: mapUrl } }),
  /** Tìm khách / địa chỉ để chỉ đường, kể cả khách không có đơn giao cho mình. */
  deliverySearch: (q, signal) => request(`/delivery/search?${new URLSearchParams({ q })}`, { auth: true, signal }),
  attendanceMe: (month) => request(`/attendance/me${month ? `?month=${encodeURIComponent(month)}` : ''}`, { auth: true }),
  attendanceMonth: (month) => request(`/attendance/month?month=${encodeURIComponent(month)}`, { auth: true }),
  /** Quản lý tích công: { user_ids, work_date, units: 1 | 0.5 | 0 | null, note?, only_empty? }. */
  attendanceMark: (payload) => request('/attendance/mark', { method: 'PUT', body: payload, auth: true }),
  attendanceSync: (month) => request('/attendance/sync', { method: 'POST', body: { month }, auth: true }),
  /** Hồ sơ khách tự lưu theo số điện thoại. */
  customerProfileLookup: (phone, signal) => request(`/admin/customer-profiles/lookup?${new URLSearchParams({ phone })}`, { auth: true, signal }),
  customerSearch: (q, signal) => request(`/admin/customer-profiles/search?${new URLSearchParams({ q })}`, { auth: true, signal }),
  /** Lưu khách không cần tạo đơn; số đã có hồ sơ thì phải gửi update: true. */
  customerProfileSave: (body) => request('/admin/customer-profiles', { method: 'POST', auth: true, body }),
  customerProfiles: ({ q = '', offset = 0 } = {}) => request(`/admin/customer-profiles?${new URLSearchParams({ ...(q ? { q } : {}), ...(offset ? { offset } : {}) })}`, { auth: true }),
  deliverySetStatus: (orderId, status, photo, paidBy, transferPhoto) => request(`/delivery/orders/${orderId}/status`, { method: 'PATCH', auth: true, body: { status, ...(photo ? { photo } : {}), ...(transferPhoto ? { transfer_photo: transferPhoto } : {}), ...(paidBy ? { paid_by: paidBy } : {}) } }),
  adminOrderReturn: (orderId, body) => request(`/admin/orders/${orderId}/returns`, { method: 'POST', auth: true, body }),
  inventorySetOnline: (productId, warehouse) => request(`/admin/inventory/products/${productId}/online`, { method: 'PUT', auth: true, body: { warehouse } }),
  inventoryReorder: (ids) => request('/admin/inventory/order', { method: 'PUT', auth: true, body: { ids } }),
  customerOrders: (phone) => request(`/admin/customer-profiles/orders?${new URLSearchParams({ phone })}`, { auth: true }),
  deliveryDebt: (orderId, body) => request(`/delivery/orders/${orderId}/debt`, { method: 'POST', auth: true, body }),
  // Ảnh chứng từ (giao hàng, hoá đơn nợ): riêng tư, chỉ người trong cửa hàng xem được.
  uploadProof: (blob) => uploadImage(blob, '/proofs'),
  /** Khách gửi ảnh đã chuyển khoản; đơn mua nhanh kèm mã bí mật nhận lúc đặt. */
  uploadTransferProof: (orderId, blob, guestToken) =>
    uploadImage(blob, `/orders/${orderId}/transfer-proof`, guestToken ? { 'X-Guest-Token': guestToken } : {}),
  adminConfirmTransfer: (id) => request(`/admin/orders/${id}/transfer`, { method: 'PATCH', body: { confirmed: true }, auth: true }),
  // Công nợ và đóng ngày.
  debts: (scope = 'open') => request(`/debts?scope=${scope}`, { auth: true }),
  debtAction: (id, action, body = {}, scope = 'open') => request(`/debts/${id}/${action}?scope=${scope}`, { method: 'POST', auth: true, body }),
  debtAccount: (id, body, scope = 'open') => request(`/debts/accounts/${id}?scope=${scope}`, { method: 'PUT', auth: true, body }),
  closing: (day, location) => request(`/admin/closing?${new URLSearchParams({ ...(day ? { day } : {}), ...(location ? { location } : {}) })}`, { auth: true }),
  saveClosing: (body) => request('/admin/closing', { method: 'POST', auth: true, body }),
  adminCreateDiscountCode: (body) => request('/admin/discount-codes', { method: 'POST', auth: true, body }),
  adminUpdateDiscountCode: (id, body) => request(`/admin/discount-codes/${id}`, { method: 'PUT', auth: true, body }),
  myOrders: () => request('/orders', { auth: true }),
  cancelOrder: (id) => request(`/orders/${id}/cancel`, { method: 'PATCH', auth: true }),
  orderDiscount: () => request('/orders/discount', { auth: true }),

  adminStats: () => request('/admin/stats', { auth: true }),
  /** Đơn mới nhất + số đơn chờ, để báo chuông khi có đơn. */
  adminLatestOrder: () => request('/admin/orders/latest', { auth: true }),
  // Thông báo đẩy báo đơn mới khi máy quản trị tắt màn hình (Web Push).
  pushConfig: () => request('/push/config', { auth: true }),
  pushSubscribe: (subscription, oldEndpoint) => request('/push/subscribe', {
    method: 'POST', auth: true, body: { ...subscription, ...(oldEndpoint ? { old_endpoint: oldEndpoint } : {}) },
  }),
  pushUnsubscribe: (endpoint) => request('/push/unsubscribe', { method: 'DELETE', auth: true, body: { endpoint } }),
  pushTest: (endpoint) => request('/push/test', { method: 'POST', auth: true, body: { endpoint } }),
  // Khách tra cứu đơn bằng SĐT + mã đơn (không cần đăng nhập).
  trackOrder: (phone, code) => request('/orders/track', { method: 'POST', body: { phone, code } }),
  // Trang "Về chúng tôi".
  about: () => request('/about'),
  aboutReviews: () => request('/about/reviews'),
  adminAbout: () => request('/admin/about', { auth: true }),
  adminAboutIntro: (intro) => request('/admin/about/intro', { method: 'PUT', auth: true, body: { intro } }),
  adminAboutCreateDocument: (doc) => request('/admin/about/documents', { method: 'POST', auth: true, body: doc }),
  adminAboutUpdateDocument: (id, doc) => request(`/admin/about/documents/${id}`, { method: 'PUT', auth: true, body: doc }),
  adminAboutDeleteDocument: (id) => request(`/admin/about/documents/${id}`, { method: 'DELETE', auth: true }),
  adminAboutReorderDocuments: (ids) => request('/admin/about/documents/reorder', { method: 'POST', auth: true, body: { ids } }),
  adminAboutCreateReview: (review) => request('/admin/about/reviews', { method: 'POST', auth: true, body: review }),
  adminAboutUpdateReview: (id, review) => request(`/admin/about/reviews/${id}`, { method: 'PUT', auth: true, body: review }),
  adminAboutDeleteReview: (id) => request(`/admin/about/reviews/${id}`, { method: 'DELETE', auth: true }),
  /** Giấy tờ nội bộ (14/12/2026): biểu mẫu, phiếu / hợp đồng đã lập, tệp tải lên. */
  documentTemplates: () => request('/admin/documents/templates', { auth: true }),
  documentTemplate: (id) => request(`/admin/documents/templates/${id}`, { auth: true }),
  documentTemplateCreate: (body) => request('/admin/documents/templates', { method: 'POST', auth: true, body }),
  documentTemplateSave: (id, body) => request(`/admin/documents/templates/${id}`, { method: 'PUT', auth: true, body }),
  documentTemplateDelete: (id) => request(`/admin/documents/templates/${id}`, { method: 'DELETE', auth: true }),
  documentForms: ({ q = '', template = '', limit = 20, offset = 0 } = {}) =>
    request(`/admin/documents/forms?${new URLSearchParams({ limit: String(limit), offset: String(offset), ...(q ? { q } : {}), ...(template ? { template: String(template) } : {}) })}`, { auth: true }),
  documentForm: (id) => request(`/admin/documents/forms/${id}`, { auth: true }),
  documentFormCreate: (body) => request('/admin/documents/forms', { method: 'POST', auth: true, body }),
  documentFormUpdate: (id, body) => request(`/admin/documents/forms/${id}`, { method: 'PUT', auth: true, body }),
  documentFormDelete: (id) => request(`/admin/documents/forms/${id}`, { method: 'DELETE', auth: true }),
  documentSource: (code) => request(`/admin/documents/source/${encodeURIComponent(code)}`, { auth: true }),
  documentFiles: () => request('/admin/documents/files', { auth: true }),
  /** Giấy tờ: tới 3 MB gửi một lượt; lớn hơn (tới 50 MB) cắt từng phần. onProgress(0 – 1). */
  documentFileUpload: async (blob, meta, onProgress) => {
    if (blob.size <= 3 * 1024 * 1024) return sendBytes('POST', '/admin/documents/files', blob, { 'X-Document-Meta': encodeURIComponent(JSON.stringify(meta)) });
    const { id, parts, part_bytes: size } = await request('/admin/documents/uploads', { method: 'POST', auth: true, body: { ...meta, size: blob.size } });
    for (let i = 0; i < parts; i += 1) {
      onProgress?.(i / parts);
      await sendBytes('PUT', `/admin/documents/uploads/${id}/parts/${i}`, blob.slice(i * size, (i + 1) * size));
    }
    onProgress?.(1);
    return request(`/admin/documents/uploads/${id}/finish`, { method: 'POST', auth: true, body: {} });
  },
  /** Lấy nội dung một giấy tờ; tệp lớn thì lấy từng phần rồi ghép. */
  documentFileBlob: async (row, onProgress) => {
    const chunks = [];
    for (let i = 0; i < (row.parts || 1); i += 1) {
      onProgress?.(i / (row.parts || 1));
      const res = await fetch(row.parts ? `${BASE}/api/admin/documents/files/${row.id}/parts/${i}` : documentFileUrl(row.id), { credentials: 'include', headers: { 'X-Session-Mode': 'cookie' } }).catch(() => null);
      if (!res?.ok) throw new Error((await res?.json().catch(() => ({})))?.message || 'Chưa lấy được tệp. Vui lòng kiểm tra mạng rồi thử lại.');
      chunks.push(await res.blob());
    }
    return new Blob(chunks, { type: row.mime });
  },
  documentFileSave: async (row, onProgress) => saveBlob(await api.documentFileBlob(row, onProgress), row.file_name || row.title),
  documentFileUpdate: (id, body) => request(`/admin/documents/files/${id}`, { method: 'PUT', auth: true, body }),
  documentFileDelete: (id) => request(`/admin/documents/files/${id}`, { method: 'DELETE', auth: true }),
  /** Bảng tin (13/12/2026). */
  news: (category = '') => request(`/news${category ? `?category=${encodeURIComponent(category)}` : ''}`),
  newsToday: () => request('/news/gia-gao-hom-nay'),
  newsPost: (slug) => request(`/news/${encodeURIComponent(slug)}`),
  adminNews: () => request('/admin/news', { auth: true }),
  adminNewsCreate: (post) => request('/admin/news', { method: 'POST', auth: true, body: post }),
  adminNewsUpdate: (id, post) => request(`/admin/news/${id}`, { method: 'PUT', auth: true, body: post }),
  /** Trình thiết kế Bảng tin (16/12/2026): bản nháp, đăng, các bản cũ; tệp cho khách tải. */
  // page: news (Bảng tin), about (Giới thiệu & giấy tờ), reviews (Khách đánh giá).
  adminNewsLayout: (page = 'news') => request(`/admin/news/layout?page=${page}`, { auth: true }),
  adminNewsOriginal: (page = 'news') => request(`/admin/news/layout/original?page=${page}`, { auth: true }),
  adminNewsVersion: (id, page = 'news') => request(`/admin/news/layout/versions/${id}?page=${page}`, { auth: true }),
  adminNewsDraft: (layout, page = 'news') => request('/admin/news/layout/draft', { method: 'PUT', auth: true, body: { page, layout } }),
  adminNewsDropDraft: (page = 'news') => request(`/admin/news/layout/draft?page=${page}`, { method: 'DELETE', auth: true }),
  adminNewsPublish: (layout, page = 'news') => request('/admin/news/layout/publish', { method: 'POST', auth: true, body: { page, layout } }),
  adminNewsBlockSave: (name, node) => request('/admin/news/blocks', { method: 'POST', auth: true, body: { name, node } }),
  adminNewsBlockDelete: (id) => request(`/admin/news/blocks/${id}`, { method: 'DELETE', auth: true }),
  adminNewsFileUpload: async (file, onProgress = () => {}) => {
    const { id, parts, part_bytes: size } = await request('/admin/news/files', { method: 'POST', auth: true, body: { file_name: file.name, size: file.size } });
    for (let i = 0; i < parts; i += 1) {
      onProgress(Math.round((i / parts) * 100));
      await sendBytes('PUT', `/admin/news/files/${id}/parts/${i}`, file.slice(i * size, (i + 1) * size));
    }
    return (await request(`/admin/news/files/${id}/finish`, { method: 'POST', auth: true })).file;
  },
  newsFileUrl: (id) => `${BASE}/api/news/files/${id}`,
  newsFileSave: async ({ file, name, parts }) => {
    const chunks = [];
    for (let i = 0; i < parts; i += 1) {
      const res = await fetch(`${BASE}/api/news/files/${file}/${i}`);
      if (!res.ok) throw new Error('download');
      chunks.push(await res.blob());
    }
    saveBlob(new Blob(chunks), name);
  },
  adminNewsDelete: (id) => request(`/admin/news/${id}`, { method: 'DELETE', auth: true }),
  adminOrders: (status, { limit = 30, offset = 0, from = '', to = '', transfer = '' } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (transfer) params.set('transfer', transfer);
    if (status && status !== 'all') params.set('status', status);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return request(`/admin/orders?${params}`, { auth: true });
  },
  adminSetOrderStatus: (id, status) =>
    request(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status }, auth: true }),
  adminProducts: () => request('/admin/products', { auth: true }),
  /** Nhóm gạo trên bộ lọc trang chủ (công khai). */
  productGroups: () => request('/products/groups'),
  adminGroups: () => request('/admin/groups', { auth: true }),
  adminCreateGroup: (name) => request('/admin/groups', { method: 'POST', body: { name }, auth: true }),
  adminUpdateGroup: (id, payload) => request(`/admin/groups/${id}`, { method: 'PUT', body: payload, auth: true }),
  adminReorderGroups: (ids) => request('/admin/groups/reorder', { method: 'POST', body: { ids }, auth: true }),
  adminReorderProducts: (ids) => request('/admin/products/order', { method: 'POST', body: { ids }, auth: true }),
  /** Sản phẩm mua kèm (upsale) ở giỏ hàng khách, theo thứ tự. */
  adminSetUpsell: (ids) => request('/admin/upsell', { method: 'PUT', body: { ids }, auth: true }),
  adminReorderGroupProducts: (id, productIds) => request(`/admin/groups/${id}/order`, { method: 'POST', body: { product_ids: productIds }, auth: true }),
  adminDeleteGroup: (id) => request(`/admin/groups/${id}`, { method: 'DELETE', auth: true }),
  adminCreateProduct: (payload) => request('/admin/products', { method: 'POST', body: payload, auth: true }),
  adminUpdateProduct: (id, payload) =>
    request(`/admin/products/${id}`, { method: 'PUT', body: payload, auth: true }),
  adminDeleteProduct: (id) => request(`/admin/products/${id}`, { method: 'DELETE', auth: true }),
  /** Xoá hẳn khỏi cơ sở dữ liệu, khác với adminDeleteProduct chỉ ẩn đi. */
  adminDestroyProduct: (id) => request(`/admin/products/${id}/permanent`, { method: 'DELETE', auth: true }),
  adminUploadImage: uploadImage,
  adminImageLibrary: () => request('/admin/images', { auth: true }),
  /* --- Quản lý tài khoản khách --- */
  adminCustomers: ({ q = '', locked = '', segment = '', limit = 20, offset = 0 } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (locked !== '') params.set('locked', locked);
    if (segment) params.set('segment', segment);
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    return request(`/admin/customers?${params}`, { auth: true });
  },
  adminCustomer: (id) => request(`/admin/customers/${id}`, { auth: true }),
  adminRenameCustomer: (id, full_name) =>
    request(`/admin/customers/${id}`, { method: 'PUT', body: { full_name }, auth: true }),
  adminResetPassword: (id, password) =>
    request(`/admin/customers/${id}/reset-password`, { method: 'POST', body: { password }, auth: true }),
  /** Xoá hẳn tài khoản khách. Máy chủ từ chối nếu khách đã từng đặt đơn. */
  adminDeleteCustomer: (id) => request(`/admin/customers/${id}`, { method: 'DELETE', auth: true }),
  adminLockCustomer: (id, is_locked) =>
    request(`/admin/customers/${id}/lock`, { method: 'PATCH', body: { is_locked }, auth: true }),
  adminSetCustomerSegment: (id, segment) =>
    request(`/admin/customers/${id}/segment`, { method: 'PATCH', body: { segment }, auth: true }),

  /* --- Nhập kho --- */
  adminReceiveStock: (id, payload) =>
    request(`/admin/products/${id}/stock`, { method: 'POST', body: payload, auth: true }),
  adminStockHistory: (id) => request(`/admin/products/${id}/stock`, { auth: true }),
  adminStockEntries: (limit = 30) => request(`/admin/stock-entries?limit=${limit}`, { auth: true }),

  adminRevenue: (filters) => {
    const params = new URLSearchParams(filters);
    return request(`/admin/revenue?${params}`, { auth: true });
  },
  adminExportOrders: (filters = {}) => downloadFile(`/admin/export/orders?${new URLSearchParams(filters)}`, 'don-hang.xlsx'),
  closingHistory: () => request('/admin/closing/history', { auth: true }),
  downloadClosing: (day, location = 'KH_BS') => downloadFile(`/admin/closing/export?day=${day}&location=${location}`,
    `dong-ngay-${day}-${location === 'ALL' ? 'gop' : location === 'KH_BS' ? 'kho-bo-son' : 'cua-hang-nguyen-cao'}.xlsx`),
  adminActivity: (limit = 50) => request(`/admin/activity?limit=${limit}`, { auth: true }),

  /* --- Bán lẻ tại quầy --- */
  retailPolicy: () => request('/retail/policy', { auth: true }),
  retailStats: () => request('/retail/stats', { auth: true }),
  retailFindCustomer: (phone) =>
    request(`/retail/customers?phone=${encodeURIComponent(phone)}`, { auth: true }),
  retailUpdateCustomer: (id, payload) =>
    request(`/retail/customers/${id}`, { method: 'PUT', body: payload, auth: true }),
  retailCreateAccount: (payload) =>
    request('/retail/customers/account', { method: 'POST', body: payload, auth: true }),
  retailCreateInvoice: (payload) =>
    request('/retail/invoices', { method: 'POST', body: payload, auth: true }),
  retailInvoices: ({ q = '', from = '', to = '', limit = 20, offset = 0 } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    return request(`/retail/invoices?${params}`, { auth: true });
  },
  retailInvoice: (id) => request(`/retail/invoices/${encodeURIComponent(id)}`, { auth: true }),
  retailReturns: (limit = 30) => request(`/retail/returns?limit=${limit}`, { auth: true }),
  retailCreateReturn: (payload) =>
    request('/retail/returns', { method: 'POST', body: payload, auth: true }),
};

/* ---- Hằng số và kiểm tra dùng chung với máy chủ ---- */

/**
 * Giảm giá đơn online: mỗi tài khoản được giảm 20.000đ cho ĐƠN ĐẦU TIÊN.
 * Chỉ để hiển thị trước cho khách — máy chủ luôn tự quyết khi tạo đơn.
 * Mua tại quầy dùng chính sách khác (giảm % khi hoá đơn từ 50kg).
 */
export const FIRST_ORDER_DISCOUNT = 20000;

/*
 * Khách cũ (13/11/2026): máy này đã từng đặt hàng thì không quảng cáo "đơn đầu tiên giảm 20.000đ" nữa.
 * Chỉ dùng để ẩn lời mời; máy chủ vẫn tự quyết ai được giảm theo số điện thoại / tài khoản.
 */
const RETURNING_KEY = 'gao_returning';
export function isReturningCustomer() {
  try {
    return localStorage.getItem(RETURNING_KEY) === '1' || !!localStorage.getItem('gao_quick_info');
  } catch {
    return false;
  }
}
export function markReturningCustomer() {
  try { localStorage.setItem(RETURNING_KEY, '1'); } catch { /* chế độ riêng tư */ }
}

/** 1.000đ khách trả = 1 điểm tích luỹ. Giống nhau ở cả đơn online và mua tại quầy. */
export const VND_PER_POINT = 1000;

/** Số điểm khách được cộng khi trả `amountPaid` đồng. */
export function pointsFor(amountPaid) {
  return Math.floor(Math.max(0, amountPaid) / VND_PER_POINT);
}

/**
 * Điểm theo từng loại gạo, giống hệt pointsForSale ở máy chủ: loại có điểm riêng
 * tính theo túi/bao, loại còn lại theo tiền khách thực trả (1.000đ = 1 điểm).
 * lines: [{ price, quantity, points_per_unit }]. Chỉ để hiển thị trước.
 */
export function pointsForLines(lines, amountPaid) {
  let subtotal = 0;
  let fixed = 0;
  let byMoney = 0;
  for (const line of lines) {
    const value = Math.max(0, line.price) * Math.max(0, line.quantity);
    subtotal += value;
    if (line.points_per_unit === null || line.points_per_unit === undefined || line.points_per_unit === '') byMoney += value;
    else fixed += Math.max(0, Math.floor(Number(line.points_per_unit) || 0)) * line.quantity;
  }
  const ratio = subtotal > 0 ? Math.min(1, Math.max(0, amountPaid) / subtotal) : 0;
  return fixed + Math.floor((byMoney * ratio) / VND_PER_POINT);
}

/** Nhóm khách, cùng mã với máy chủ. */
export const CUSTOMER_SEGMENTS = [
  ['thuong', 'Khách thường'],
  ['nha-hang', 'Khách nhà hàng'],
  ['dai-ly', 'Khách buôn · đại lý'],
];

/** Link Google Maps tới một toạ độ, hoặc '' nếu chưa có. */
export function mapLink(lat, lng) {
  if (lat == null || lng == null || lat === '' || lng === '') return '';
  return `https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}`;
}

/**
 * Định vị nhân viên dán vào (link Google Maps, kể cả dán kèm chữ, hoặc toạ độ "21.18,106.07"): trả về
 * link mở được, hoặc '' nếu chưa đúng. Cùng quy tắc với backend/src/map-link.js; máy chủ kiểm tra lại.
 */
const MAP_URL_RE = /https?:\/\/[^\s<>]+/i;
const mapCoordsUrl = (lat, lng) => (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '');

export function pastedMapLink(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 2000) return '';
  const coords = /^(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(text);
  if (coords) return mapCoordsUrl(Number(coords[1]), Number(coords[2]));
  // Toạ độ dạng độ-phút-giây Google Maps hiển thị: 21°17'27.6"N 106°12'04.4"E
  const dms = /^(\d{1,2})\s*°\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|'')?\s*([NS])[\s,;+]*(\d{1,3})\s*°\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|'')?\s*([EW])$/i.exec(text);
  if (dms) {
    const part = (deg, min, sec, negative) => {
      if (Number(min) >= 60 || Number(sec) >= 60) return NaN;
      const value = Number(deg) + Number(min) / 60 + Number(sec) / 3600;
      return Number((negative ? -value : value).toFixed(6));
    };
    return mapCoordsUrl(part(dms[1], dms[2], dms[3], /s/i.test(dms[4])), part(dms[5], dms[6], dms[7], /w/i.test(dms[8])));
  }
  // Link chép từ thanh địa chỉ có dấu ' và " trong toạ độ nên link chỉ kết thúc ở khoảng trắng.
  const found = MAP_URL_RE.exec(text);
  if (!found) return '';
  try {
    const url = new URL(found[0].replace(/[.,;:!?)\]"'”’]+$/, ''));
    url.protocol = 'https:';
    const host = url.hostname.toLowerCase();
    const path = url.pathname;
    const ok = host === 'maps.app.goo.gl' ? path.length > 1
      : host === 'goo.gl' ? path.startsWith('/maps/')
      : /^(www\.|maps\.)?google\.com(\.vn)?$/.test(host) && (host.startsWith('maps.') || path === '/maps' || path.startsWith('/maps/'));
    if (!ok || url.username || url.password || url.port) return '';
    const href = url.href.replace(/'/g, '%27');
    if (href.length <= 1000) return href;
    // Link đầy đủ quá dài: giữ lại đúng điểm ghim nằm trong link.
    const pin = /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/.exec(href) || /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(href);
    return pin ? mapCoordsUrl(Number(pin[1]), Number(pin[2])) : '';
  } catch {
    return '';
  }
}

/**
 * Dán link Google Maps thẳng vào ô địa chỉ: tách link ra khỏi phần chữ.
 * Trả về `{ address, link }`, hoặc null khi đoạn văn bản không chứa link Google Maps hợp lệ.
 */
export function splitAddressMap(raw) {
  const text = String(raw || '');
  const found = MAP_URL_RE.exec(text);
  const link = found ? pastedMapLink(found[0]) : '';
  if (!link) return null;
  const address = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`
    .replace(/\s+/g, ' ').replace(/^[\s,;:|–-]+|[\s,;:|(–-]+$/g, '');
  return { address, link };
}

export const DELIVERY_AREA_CODE = 'bac-ninh';
export const DELIVERY_AREA_LABEL = 'Bắc Ninh';

/** Phí giao hàng, chỉ để xem trước; số tiền thật do máy chủ tính (backend/src/constants.js). */
export const SHIPPING_FEE = 10000;
export const FREE_SHIPPING_MIN = 100000;
export const shippingFeeFor = (subtotal) => (subtotal >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE);

/**
 * Khung giờ giao trong ngày (18/11/2026): [mã, buổi, giờ, phút bắt đầu, phút kết thúc] theo giờ Việt Nam.
 * Sáng 07h00–09h30, 09h30–11h30; chiều 13h30–15h00, 15h00–17h30, 17h30–18h40. Giống backend/src/constants.js.
 */
export const DELIVERY_SLOTS = [
  ['sang1', 'sang', '07h00 – 09h30', 7 * 60, 9 * 60 + 30],
  ['sang2', 'sang', '09h30 – 11h30', 9 * 60 + 30, 11 * 60 + 30],
  ['chieu1', 'chieu', '13h30 – 15h00', 13 * 60 + 30, 15 * 60],
  ['chieu2', 'chieu', '15h00 – 17h30', 15 * 60, 17 * 60 + 30],
  ['chieu3', 'chieu', '17h30 – 18h40', 17 * 60 + 30, 18 * 60 + 40],
];
/** Hai buổi, theo thứ tự hiện trên trang đặt hàng. */
export const SLOT_SESSIONS = ['sang', 'chieu'];
// Khung cũ trên các đơn đặt trước 18/11/2026 — chỉ để hiện lại cho đúng.
const LEGACY_SLOTS = [
  ['sang', 'sang', '07h00 – 11h30', 7 * 60, 11 * 60 + 30],
  ['chieu', 'chieu', '13h30 – 18h00', 13 * 60 + 30, 18 * 60],
];
const SLOT_INFO = Object.fromEntries([...DELIVERY_SLOTS.map((s) => [...s, false]), ...LEGACY_SLOTS.map((s) => [...s, true])]
  .map(([code, session, time, start, end, legacy]) => [code, { code, session, time, start, end, legacy }]));
/** { code, session: 'sang' | 'chieu', time, start, end, legacy } của một mã khung giờ, hoặc null. */
export const slotInfo = (code) => SLOT_INFO[code] || null;
/** Khung giờ phải còn ít nhất chừng này phút thì mới giao trong hôm nay. */
export const SLOT_LEAD_MIN = 60;

/**
 * Giờ làm việc của cửa hàng (phút trong ngày, giờ Việt Nam):
 * sáng 07h00–11h30, nghỉ trưa 11h30–13h30, chiều 13h30–18h40 (khung giao cuối 17h30–18h40), nghỉ từ 18h40.
 * Hạn nhận đơn giao trong ngày: 17h30 (cửa hàng chốt 13/11/2026). Đặt sau 17h30 thì giao sáng hôm sau,
 * hoặc khách ghé cửa hàng lấy.
 */
export const SHOP_HOURS = { open: 7 * 60, lunchStart: 11 * 60 + 30, lunchEnd: 13 * 60 + 30, cutoff: 17 * 60 + 30, close: 18 * 60 + 40 };
const VN_OFFSET_MIN = 7 * 60;

/*
 * Đồng hồ theo máy chủ. Điện thoại/máy tính của khách có thể đặt sai giờ; khi đó trang sẽ
 * báo sai giờ giao. Trang hỏi giờ chuẩn của máy chủ một lần (GET /api/time) rồi bù chênh lệch.
 * Lệch dưới 30 giây thì bỏ qua.
 */
let clockOffset = 0;
let clockSync = null;
const clockListeners = new Set();

/** Thời điểm hiện tại đã bù theo giờ máy chủ. */
export const shopNow = () => new Date(Date.now() + clockOffset);

/** Báo khi đã đồng bộ xong với máy chủ; trả về hàm huỷ đăng ký. */
export function onShopClock(listener) {
  clockListeners.add(listener);
  return () => clockListeners.delete(listener);
}

export function syncShopClock() {
  if (clockSync) return clockSync;
  clockSync = (async () => {
    try {
      const sentAt = Date.now();
      const { now } = await request('/time');
      const receivedAt = Date.now();
      const server = Date.parse(now);
      if (!Number.isFinite(server)) return;
      const offset = server - (sentAt + receivedAt) / 2;
      clockOffset = Math.abs(offset) < 30_000 ? 0 : Math.round(offset);
      clockListeners.forEach((listener) => listener());
    } catch {
      clockSync = null;   // mạng lỗi: dùng giờ máy, lần sau thử lại
    }
  })();
  return clockSync;
}

/** Phút trong ngày theo giờ Việt Nam, dù máy của khách đặt múi giờ nào. */
const vietnamMinutes = (date) => (date.getUTCHours() * 60 + date.getUTCMinutes() + VN_OFFSET_MIN) % 1440;

/** "10:05" theo giờ Việt Nam. */
export function vietnamClock(date = shopNow()) {
  const m = vietnamMinutes(date);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Đơn đặt vào thời điểm `date` được giao lúc nào:
 *  - trước 07h00: buổi sáng hôm nay
 *  - 07h00–11h30: trong buổi sáng
 *  - 11h30–13h30 (nghỉ trưa): buổi chiều, từ 13h30
 *  - 13h30–17h30: trong buổi chiều
 *  - 17h30–18h40 (hết nhận đơn giao trong ngày, cửa hàng còn mở): sáng hôm sau, hoặc ghé cửa hàng lấy
 *  - từ 18h40: sáng hôm sau
 * `slot`: khung chọn sẵn = khung sớm nhất còn giao được hôm nay, hết thì khung đầu sáng mai.
 */
export function deliveryPlan(date = shopNow()) {
  const m = vietnamMinutes(date);
  const slot = DELIVERY_SLOTS.find(([code]) => slotDay(code, date) === 'today')?.[0] || DELIVERY_SLOTS[0][0];
  if (m < SHOP_HOURS.open) return { phase: 'early', slot };
  if (m < SHOP_HOURS.lunchStart) return { phase: 'morning', slot };
  if (m < SHOP_HOURS.lunchEnd) return { phase: 'lunch', slot };
  if (m < SHOP_HOURS.cutoff) return { phase: 'afternoon', slot };
  if (m < SHOP_HOURS.close) return { phase: 'late', slot };
  return { phase: 'closed', slot };
}

/** Ngày theo giờ Việt Nam (YYYY-MM-DD) của thời điểm `date`. */
export function vietnamDate(date = shopNow()) {
  return new Date(date.getTime() + VN_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

/** Khuyến mãi đang diễn ra ('active'), sắp diễn ra ('upcoming') hay không (null), theo giờ VN. */
export function promoStatus(promotion, date = shopNow()) {
  if (!promotion) return null;
  const today = vietnamDate(date);
  if (today > promotion.end) return null;
  return today >= promotion.start ? 'active' : 'upcoming';
}

/** Số kg trong tên quy cách: "bao 25kg" → 25. */
export const unitKg = (unit) => {
  const match = String(unit || '').match(/(\d+(?:[.,]\d+)?)\s*kg/i);
  return match ? Number(match[1].replace(',', '.')) : 0;
};

/** Tổng kg GẠO (không tính đồ khô) của các dòng giỏ hàng, giống cách máy chủ tính. */
export function riceKg(items) {
  return items.reduce((sum, item) => {
    if (item.category && item.category !== 'gao') return sum;
    if (!(item.stock > 0) && item.stock !== undefined) return sum;
    const kg = Number(item.weight_kg) || unitKg(item.unit);
    return sum + kg * (Number(item.quantity) || 0);
  }, 0);
}

/** Số kg quà: mỗi min_kg được 1kg, tối đa max_gift_kg. */
/** Số kg quà theo bậc [kg tối thiểu, kg quà] (15→1, 30→2, 50→3); giống máy chủ. */
export function promoGiftKg(kg, promotion) {
  if (!promotion) return 0;
  const tiers = promotion.tiers || [[promotion.min_kg, 1]];
  let gift = 0;
  for (const [minKg, giftKg] of tiers) if (kg + 1e-9 >= minKg) gift = giftKg;
  return gift;
}

/** Bậc kế tiếp chưa đạt [kg tối thiểu, kg quà], hoặc null nếu đã ở bậc cao nhất. */
export function promoNextTier(kg, promotion) {
  if (!promotion) return null;
  const tiers = promotion.tiers || [[promotion.min_kg, 1]];
  return tiers.find(([minKg]) => kg + 1e-9 < minKg) || null;
}

/**
 * Chọn khung `slot` lúc `date` thì giao hôm nay hay ngày mai. Sau 17h30 mọi khung là ngày mai;
 * trước đó khung còn ít nhất 1 tiếng thì giao hôm nay. Khung cũ (sáng/chiều) giữ đúng cách tính cũ.
 */
export function slotDay(slot, date = shopNow()) {
  const m = vietnamMinutes(date);
  if (m >= SHOP_HOURS.cutoff) return 'tomorrow';
  const info = slotInfo(slot);
  if (!info) return 'today';
  const today = info.legacy ? m < info.end : m + SLOT_LEAD_MIN <= info.end;
  return today ? 'today' : 'tomorrow';
}

/**
 * Ngày giao (dd/mm, giờ Việt Nam) của một đơn đã đặt, suy từ giờ đặt và khung giờ khách chọn.
 * created_at của máy chủ là giờ UTC dạng "YYYY-MM-DD HH:MM:SS".
 */
export function deliveryDateLabel(createdAt, slot) {
  const placed = new Date(String(createdAt).replace(' ', 'T') + (/[zZ+]/.test(String(createdAt)) ? '' : 'Z'));
  if (Number.isNaN(placed.getTime()) || !slot) return '';
  const vn = new Date(placed.getTime() + VN_OFFSET_MIN * 60_000);
  if (slotDay(slot, placed) === 'tomorrow') vn.setUTCDate(vn.getUTCDate() + 1);
  return `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}`;
}
/** Giờ đặt của đơn (chuỗi từ máy chủ, giờ UTC) → Date. */
export function parseServerTime(value) {
  if (!value) return null;
  const date = new Date(String(value).replace(' ', 'T') + (/[zZ+]/.test(String(value)) ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Lời hẹn giao cho đơn vừa đặt (24/10/2026). Đặt trong giờ làm, còn ít nhất 1 tiếng rưỡi trước giờ
 * nghỉ (và khách không chọn buổi khác) thì giao trong 1 – 1 tiếng rưỡi: { fast: true }. Còn lại hẹn
 * { fast: false, slot, date }: đặt trưa hoặc chiều trước 17h30 → chiều nay, sau 17h30 → sáng mai.
 */
export function deliveryEta(createdAt, chosenSlot = null) {
  const placed = parseServerTime(createdAt) || shopNow();
  const m = vietnamMinutes(placed);
  const current = m >= SHOP_HOURS.open && m < SHOP_HOURS.lunchStart ? 'sang'
    : m >= SHOP_HOURS.lunchEnd && m < SHOP_HOURS.cutoff ? 'chieu' : null;
  const sessionEnd = current === 'sang' ? SHOP_HOURS.lunchStart : SHOP_HOURS.close;
  const planned = deliveryPlan(placed).slot;
  // Giao nhanh khi khách để khung chọn sẵn (khung sớm nhất); khách chọn khung muộn hơn thì hẹn đúng khung đó.
  if (current && m + 90 <= sessionEnd && (!chosenSlot || chosenSlot === planned || chosenSlot === current)) return { fast: true };
  const slot = chosenSlot || planned;
  return { fast: false, slot, date: deliveryDateLabel(placed.toISOString(), slot) };
}

const SESSION_NAME = { sang: 'Buổi sáng', chieu: 'Buổi chiều' };
/** "Buổi sáng (07h00 – 09h30)" — cho trang nhân viên (tiếng Việt), gồm cả khung cũ trên đơn cũ. */
export const DELIVERY_SLOT_LABEL = Object.fromEntries(
  Object.values(SLOT_INFO).map(({ code, session, time }) => [code, `${SESSION_NAME[session]} (${time})`])
);

const OTHER_PROVINCES = [
  'hà nội', 'ha noi', 'hanoi', 'hồ chí minh', 'ho chi minh', 'sài gòn', 'sai gon',
  'hải phòng', 'hai phong', 'đà nẵng', 'da nang', 'cần thơ', 'can tho',
  'bắc giang', 'bac giang', 'hưng yên', 'hung yen', 'hải dương', 'hai duong',
  'vĩnh phúc', 'vinh phuc', 'thái nguyên', 'thai nguyen', 'quảng ninh', 'quang ninh',
  'lạng sơn', 'lang son', 'nam định', 'nam dinh', 'hà nam', 'ha nam',
  'thái bình', 'thai binh', 'ninh bình', 'ninh binh', 'thanh hoá', 'thanh hóa', 'thanh hoa',
  'nghệ an', 'nghe an', 'hà tĩnh', 'ha tinh', 'phú thọ', 'phu tho', 'hoà bình', 'hòa bình',
];

/** true nếu địa chỉ nhắc tới một tỉnh/thành khác Bắc Ninh. */
export function mentionsOtherProvince(address) {
  const text = String(address || '').toLowerCase();
  return OTHER_PROVINCES.some((province) => text.includes(province));
}

/**
 * Đưa số điện thoại về dạng "0xxxxxxxxx" giống hệt quy tắc của máy chủ.
 * Trả về chuỗi rỗng nếu không hợp lệ.
 */
export const normalizePhone = (value) => {
  const raw = String(value ?? '').replace(/[\s.\-()]/g, '');
  if (!raw) return '';
  const normalized = raw.startsWith('+84') ? `0${raw.slice(3)}`
    : raw.startsWith('84') && raw.length >= 11 ? `0${raw.slice(2)}`
    : raw;
  return /^0\d{9}$/.test(normalized) ? normalized : '';
};

export const isPhone = (value) => normalizePhone(value) !== '';

/**
 * Tiền đồng theo ngôn ngữ đang chọn. Quan trọng với khách đọc tiếng Anh/Trung:
 * "105.000₫" kiểu Việt dễ bị đọc nhầm thành 105 đồng, nên đổi sang "105,000₫".
 */
const currencyFormatters = new Map();
export const formatVND = (n) => {
  const locale = getLocale();
  if (!currencyFormatters.has(locale)) currencyFormatters.set(locale, new Intl.NumberFormat(locale));
  return currencyFormatters.get(locale).format(Number(n) || 0) + '₫';
};

/** Số theo ngôn ngữ đang chọn trong ứng dụng (3.000 / 3,000), không theo cài đặt của máy. */
export const formatNumber = (n) => {
  const locale = getLocale();
  if (!currencyFormatters.has(locale)) currencyFormatters.set(locale, new Intl.NumberFormat(locale));
  return currencyFormatters.get(locale).format(Number(n) || 0);
};

/** Nhóm hàng cửa hàng chọn cho từng sản phẩm; khớp PRODUCT_CATEGORIES ở máy chủ. */
export const PRODUCT_CATEGORIES = [
  ['gao', 'Gạo'],
  ['do-kho', 'Thực phẩm khô'],
];

/**
 * Phần trăm giảm của một sản phẩm, 0 nếu không giảm. Giảm khi cửa hàng nhập
 * giá gốc cao hơn giá bán; khách luôn trả đúng giá bán.
 */
export function salePercent(product) {
  const price = Number(product?.price) || 0;
  const original = Number(product?.original_price) || 0;
  if (price <= 0 || original <= price) return 0;
  return Math.max(1, Math.round(((original - price) / original) * 100));
}

const dateFormatters = new Map();
export const formatDateTime = (value) => {
  if (!value) return '';
  // SQLite trả về "YYYY-MM-DD HH:MM:SS" theo giờ UTC.
  const normalized = String(value).includes('T') ? value : `${String(value).replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  const locale = getLocale();
  if (!dateFormatters.has(locale)) {
    dateFormatters.set(locale, new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }));
  }
  return dateFormatters.get(locale).format(date);
};

/** Tồn bán online của một sản phẩm (danh sách quản trị): kho bán web của sản phẩm, mặc định Kho Bồ Sơn (19/11/2026). */
// 24/11/2026: khách thấy TỔNG cửa hàng + kho (sản phẩm công khai chỉ có `stock` = tổng; trang quản trị có thêm stock_bs).
export const webStock = (p) => (Number(p?.stock) || 0) + (Number(p?.stock_bs) || 0);
export const webPlace = (p) => (p?.online_warehouse === 'KH_NC' ? 'Nguyễn Cao' : 'Bồ Sơn');

export const STATUS_LABEL = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  completed: 'Hoàn thành',
  cancelled: 'Đã huỷ',
};
