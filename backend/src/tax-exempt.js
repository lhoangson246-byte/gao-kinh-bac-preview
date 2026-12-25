import db from './db.js';

/**
 * Hoá đơn không tách thuế GTGT (25/12/2026): khách buôn (đơn gắn khách buôn) và khách công nợ có tên
 * công ty. Khách công nợ nhận theo số điện thoại, nên đơn sau của cùng khách cũng không tách thuế.
 */
export const DEBT_COMPANY_SQL = `(SELECT a.company FROM debt_accounts a
  WHERE a.phone = o.phone AND TRIM(COALESCE(a.company, '')) <> '' LIMIT 1)`;

/**
 * Tên công ty của khách công nợ có số điện thoại này, hoặc null. Chuẩn bị câu lệnh ngay lúc gọi (không để sẵn
 * ở đầu tệp): Turso từ chối câu lệnh chuẩn bị trước BEGIN khi hàm này chạy trong transaction.
 */
export function debtCompanyFor(phone) {
  if (!phone) return null;
  return db.prepare(`SELECT company FROM debt_accounts
    WHERE phone = ? AND TRIM(COALESCE(company, '')) <> '' LIMIT 1`).get(phone)?.company || null;
}
