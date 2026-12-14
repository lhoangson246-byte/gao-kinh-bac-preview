/**
 * Cuộc chat với nhân viên của khách trên máy này (14/12/2026): { id, token, seen, at }.
 * Giữ trong localStorage để khách đóng web rồi quay lại vẫn xem được trả lời. `token` là mã bí mật của riêng cuộc chat.
 */
const KEY = 'gao_support';
/** Bỏ dò tin mới ngoài nền sau từng này thời gian không hoạt động. */
const QUIET_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export function readSupport() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Number.isInteger(v.id) && /^[a-f0-9]{48}$/.test(v.token) ? { seen: 0, at: 0, ...v } : null;
  } catch { return null; }
}
export function saveSupport(value) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch { /* trình duyệt chặn lưu: chat vẫn dùng được tới khi đóng khung */ }
}
export const isQuiet = (s) => !s || Date.now() - (s.at || 0) > QUIET_AFTER_MS;
