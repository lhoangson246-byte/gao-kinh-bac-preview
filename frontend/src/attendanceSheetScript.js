/**
 * Đoạn Google Apps Script chủ cửa hàng dán vào file Google Sheet chấm công (01/12/2026). Quản trị → CẬP NHẬT hiện đoạn
 * này kèm sẵn mã bí mật để chép. Script nhận bảng công từ web (POST JSON) và ghi vào trang tính "Chấm công MM-YYYY";
 * tháng hiện tại ghi thêm vào trang "Chấm công tháng này" (tên cố định để công thức lương ở trang khác tham chiếu).
 * Cột "Công tính lương" là công thức trong Sheet: trên 27 công thì phần vượt ×1,5.
 */
export const SHEET_SCRIPT = String.raw`/**
 * Gạo Kinh Bắc — nhận bảng chấm công từ web và ghi vào file Google Sheet này.
 * Cài một lần: Tiện ích mở rộng → Apps Script → xoá hết, dán đoạn này → Lưu (biểu tượng đĩa mềm)
 *   → Triển khai → Tùy chọn triển khai mới → Chọn loại: Ứng dụng web
 *   → Thực thi với tư cách: Tôi · Người có quyền truy cập: Bất kỳ ai → Triển khai → Cho phép quyền truy cập
 *   → chép "URL ứng dụng web" (kết thúc bằng /exec) dán vào web: Quản trị → CẬP NHẬT → Google Sheet chấm công.
 * Không chia sẻ mã bí mật bên dưới cho người ngoài.
 */
const SECRET = '__SECRET__';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!body || body.secret !== SECRET) return reply({ ok: false, error: 'Sai mã bí mật' });
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const name = 'Chấm công ' + body.month_label;
      writeMonth(ss, name, body);
      if (body.is_current_month) writeMonth(ss, 'Chấm công tháng này', body);
      return reply({ ok: true, sheet: name, rows: body.staff.length });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

function writeMonth(ss, name, body) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  const days = Number(body.days_in_month) || 31;
  const header = ['STT', 'Nhân viên', 'Chức vụ'];
  for (let d = 1; d <= days; d++) header.push(d);
  header.push('Tổng công', 'Công tính lương');
  const totalCol = header.length - 1;
  const rows = body.staff.map(function (p, i) {
    const r = [i + 1, p.name, p.title || ''];
    for (let d = 1; d <= days; d++) {
      const v = p.days[String(d)];
      r.push(v === undefined || v === null ? '' : v);
    }
    const n = i + 2;
    const total = colName(totalCol) + n;
    r.push('=SUM(' + colName(4) + n + ':' + colName(3 + days) + n + ')');
    r.push('=IF(' + total + '<=' + body.threshold + ',' + total + ',' + body.threshold + '+(' + total + '-' + body.threshold + ')*' + body.over_rate + ')');
    return r;
  });
  sh.clearContents();
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, header.length).setValues(rows);
  sh.getRange(rows.length + 3, 1).setValue('Tháng ' + body.month_label + ' · cập nhật từ web lúc '
    + Utilities.formatDate(new Date(body.sent_at), 'Asia/Ho_Chi_Minh', 'HH:mm dd/MM/yyyy')
    + '. Công: 1 = cả ngày, 0,5 = nửa ngày, 0 = nghỉ. Trên ' + body.threshold + ' công/tháng: phần vượt tính x' + body.over_rate
    + '. Không sửa tay trang này (lần đồng bộ sau ghi đè) — công thức lương đặt ở trang khác và tham chiếu sang đây.');
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
}

function colName(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;

export const scriptWithSecret = (secret) => SHEET_SCRIPT.replace('__SECRET__', secret || 'CHUA_CO_MA');
