import { randomBytes } from 'node:crypto';
import db from './db.js';

/**
 * Đồng bộ bảng chấm công sang Google Sheet của cửa hàng (01/12/2026).
 *
 * Cách nối không cần tài khoản Google Cloud: chủ cửa hàng dán một đoạn Google Apps Script (docs/google-sheet-cham-cong.gs,
 * cũng hiện sẵn ở Quản trị → CẬP NHẬT) vào chính file Google Sheet, triển khai thành "Ứng dụng web", rồi dán đường dẫn
 * ".../exec" vào CẬP NHẬT. Mỗi lần quản lý chấm công (và khi bấm "Đồng bộ Google Sheet"), máy chủ gửi cả bảng công của
 * tháng đó sang; script ghi vào trang tính "Chấm công MM-YYYY" và tự tính "Công tính lương".
 *
 * Quy tắc lương: làm TRÊN 27 công một tháng thì phần vượt tính ×1,5 — công tính lương = 27 + (công − 27) × 1,5.
 * Chỉ gửi tên, chức vụ và số công (không gửi số điện thoại, mật khẩu…). Mã bí mật để script biết đúng là web của cửa hàng.
 */
export const PAY_THRESHOLD = 27;
export const OVER_RATE = 1.5;
export const payableCong = (cong) => {
  const c = Number(cong) || 0;
  return Math.round((c <= PAY_THRESHOLD ? c : PAY_THRESHOLD + (c - PAY_THRESHOLD) * OVER_RATE) * 100) / 100;
};

/** Chỉ nhận đường dẫn ứng dụng web Apps Script (không gửi dữ liệu đi nơi khác). */
export const SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
const TIMEOUT_MS = 8000;

const read = (key) => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value || '';
const write = (key, value) => db.prepare(`
  INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`).run(key, value);

export function sheetsConfig() {
  let last = null;
  try { last = JSON.parse(read('sheets_last') || 'null'); } catch { last = null; }
  return { url: read('sheets_url'), secret: read('sheets_secret'), last };
}
export const newSheetsSecret = () => randomBytes(18).toString('base64url');

/**
 * Gửi bảng công một tháng sang Google Sheet. Không ném lỗi (chấm công vẫn lưu dù Sheet lỗi): trả về
 * { ok, configured, message, at } và ghi lại lần gửi gần nhất để trang Chấm công hiện trạng thái.
 */
export async function pushAttendanceMonth(sheet) {
  const { url, secret } = sheetsConfig();
  if (!url || !secret) return { ok: false, configured: false, message: 'Chưa nối Google Sheet (Quản trị → CẬP NHẬT).' };
  const payload = {
    secret,
    month: sheet.month,
    month_label: `${sheet.month.slice(5)}-${sheet.month.slice(0, 4)}`,
    days_in_month: sheet.days_in_month,
    is_current_month: sheet.month === new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7),
    threshold: PAY_THRESHOLD,
    over_rate: OVER_RATE,
    sent_at: new Date().toISOString(),
    staff: sheet.staff.map((p) => ({
      name: p.full_name,
      title: p.staff_title || '',
      days: Object.fromEntries(Object.entries(p.days).map(([d, r]) => [d, r.cong])),
      total: p.totals.cong,
      payable: p.payable,
    })),
  };
  // Chỉ để kiểm thử: gửi tới máy chủ giả trên chính máy (127.0.0.1), không bao giờ ra ngoài.
  const testTarget = /^http:\/\/127\.0\.0\.1:\d+\//.test(process.env.SHEETS_TEST_ENDPOINT || '') ? process.env.SHEETS_TEST_ENDPOINT : null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let result;
  try {
    const res = await fetch(testTarget || url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      redirect: 'follow', signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    if (res.ok && data?.ok) result = { ok: true, message: `Đã cập nhật trang tính "${data.sheet || `Chấm công ${payload.month_label}`}" (${payload.staff.length} người).` };
    else result = { ok: false, message: data?.error ? `Google Sheet báo lỗi: ${String(data.error).slice(0, 200)}` : `Google Sheet không nhận dữ liệu (mã ${res.status}). Kiểm tra lại đường dẫn và quyền "Bất kỳ ai" khi triển khai.` };
  } catch (err) {
    result = { ok: false, message: err.name === 'AbortError' ? 'Google Sheet không trả lời trong 8 giây. Thử "Đồng bộ" lại sau.' : 'Không gửi được tới Google Sheet. Kiểm tra lại đường dẫn ứng dụng web.' };
  } finally {
    clearTimeout(timer);
  }
  const status = { ...result, configured: true, month: sheet.month, at: new Date().toISOString() };
  try { write('sheets_last', JSON.stringify(status)); } catch { /* không chặn chấm công */ }
  return status;
}
