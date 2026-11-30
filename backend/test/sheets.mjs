// Chấm công → Google Sheet (01/12/2026): công tính lương (trên 27 công ×1,5), gửi bảng công sang Apps Script.
// Cách chạy: node test/sheets.mjs — tự dựng máy chủ, cơ sở dữ liệu riêng và một "Google Sheet giả" trên 127.0.0.1.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (v) => String(JSON.stringify(v)).slice(0, 400);

// Google Sheet giả: ghi lại mọi lần web gửi sang; `reply` đổi được để thử lỗi.
const received = [];
let reply = (body) => ({ ok: true, sheet: `Chấm công ${body.month_label}`, rows: body.staff.length });
const mock = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    received.push(body);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply(body)));
  });
});
mock.listen(0, '127.0.0.1');
await once(mock, 'listening');
const endpoint = `http://127.0.0.1:${mock.address().port}/exec`;

const app = await fixture({ ATTENDANCE_TEST_NOW: '18:00', SHEETS_TEST_ENDPOINT: endpoint });
const { call } = app;
const login = async (identifier, password) => (await call('/auth/login', { method: 'POST', body: { identifier, password } })).data.token;
try {
  const owner = await login(app.env.ADMIN_EMAIL, app.env.ADMIN_PASSWORD);
  const suffix = `6${String(Date.now() % 1e6).padStart(6, '0')}`;
  const make = async (name, n, permissions) => {
    const p = `03${suffix}${n}`;
    const r = await call('/admin/staff', { method: 'POST', token: owner, body: { full_name: name, phone: p, password: 'chamcong26', permissions } });
    return { id: r.data.staff.find((s) => s.phone === p)?.id, token: await login(p, 'chamcong26'), phone: p };
  };
  const worker = await make('Anh Làm Nhiều', 1, ['delivery']);
  const accountant = await make('Chị Kế Toán Công', 2, ['attendance.manage']);
  const seller = await make('Em Bán Hàng', 3, ['retail.sell']);

  // Tháng trước (chủ cửa hàng được chấm ngày cũ để đính chính).
  const now = new Date(Date.now() + 7 * 3600_000);
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const month = prev.toISOString().slice(0, 7);
  const day = (d) => `${month}-${String(d).padStart(2, '0')}`;

  let board = (await call(`/attendance/month?month=${month}`, { token: accountant.token })).data;
  check('Bảng công có quy tắc lương: trên 27 công ×1,5; chưa nối Google Sheet', board.pay_rule?.threshold === 27 && board.pay_rule.over_rate === 1.5 && board.sheet?.configured === false, short(board.sheet));
  check('Chưa nối Sheet: bấm đồng bộ báo cần nối (400)', (await call('/attendance/sync', { method: 'POST', token: accountant.token, body: { month } })).status === 400);

  // Chủ cửa hàng nối Google Sheet ở CẬP NHẬT
  const business = (body, token = owner) => call('/admin/settings/business', { method: 'PUT', token, body });
  check('Nhân viên không xem / sửa được cài đặt Google Sheet (403)', (await call('/admin/settings/business', { token: accountant.token })).status === 403
    && (await business({ sheets_new_secret: true }, accountant.token)).status === 403);
  const gen = await business({ sheets_new_secret: true });
  const secret = gen.data.sheets?.secret;
  check('Tạo mã bí mật cho script', gen.status === 200 && typeof secret === 'string' && secret.length >= 20, short(gen.data.sheets));
  check('Đường dẫn không phải Apps Script bị từ chối (400)', (await business({ sheets_url: 'https://evil.example/exec' })).status === 400
    && (await business({ sheets_url: 'http://script.google.com/macros/s/AKfycbxTEST1234567890abcdef/exec' })).status === 400);
  const saved = await business({ sheets_url: 'https://script.google.com/macros/s/AKfycbxTEST1234567890abcdef/exec' });
  check('Lưu đường dẫn ứng dụng web Apps Script', saved.status === 200 && saved.data.sheets.url.endsWith('/exec') && saved.data.sheets.secret === secret, short(saved.data.sheets));

  // Chấm 29 công tháng trước → công tính lương 27 + 2 × 1,5 = 30
  for (let d = 1; d <= 29; d++) {
    const r = await call('/attendance/mark', { method: 'PUT', token: owner, body: { user_id: worker.id, work_date: day(d), units: 1 } });
    if (r.status !== 200) { check(`Chấm ngày ${d}`, false, short(r.data)); break; }
  }
  const half = await call('/attendance/mark', { method: 'PUT', token: owner, body: { user_id: worker.id, work_date: day(30), units: 0.5 } });
  check('Chấm công xong thì tự gửi sang Google Sheet (kèm trạng thái)', half.status === 200 && half.data.sheet_sync?.ok === true, short(half.data.sheet_sync));
  board = (await call(`/attendance/month?month=${month}`, { token: accountant.token })).data;
  const row = board.staff.find((p) => p.id === worker.id);
  check('Bảng công: 29,5 công → công tính lương 27 + 2,5 × 1,5 = 30,75', row?.totals.cong === 29.5 && row.payable === 30.75, short({ t: row?.totals, p: row?.payable }));
  const last = received.at(-1);
  const sent = last?.staff?.find((p) => p.name === 'Anh Làm Nhiều');
  check('Dữ liệu gửi sang Sheet: đúng mã bí mật, tháng, số ngày, quy tắc', last?.secret === secret && last.month === month && last.month_label === `${month.slice(5)}-${month.slice(0, 4)}`
    && last.threshold === 27 && last.over_rate === 1.5 && last.days_in_month === board.days_in_month && last.is_current_month === false, short({ ...last, staff: undefined }));
  check('Mỗi người: công từng ngày, tổng 29,5, công tính lương 30,75', sent?.days?.['1'] === 1 && sent.days['30'] === 0.5 && sent.total === 29.5 && sent.payable === 30.75, short(sent));
  check('Không gửi số điện thoại hay dữ liệu riêng tư', !JSON.stringify(last).includes(worker.phone) && !/password|phone/i.test(JSON.stringify(last.staff)), short(last.staff?.[0]));

  // Đồng bộ tay
  const before = received.length;
  const sync = await call('/attendance/sync', { method: 'POST', token: accountant.token, body: { month } });
  check('Kế toán bấm "Đồng bộ Google Sheet": gửi lại cả tháng', sync.status === 200 && sync.data.sheet_sync.ok && received.length === before + 1, short(sync.data));
  check('Nhân viên không có quyền chấm công không đồng bộ được (403)', (await call('/attendance/sync', { method: 'POST', token: seller.token, body: { month } })).status === 403);
  check('Tháng sai bị từ chối (400)', (await call('/attendance/sync', { method: 'POST', token: accountant.token, body: { month: '2026-13' } })).status === 400);

  // Sheet báo lỗi: chấm công vẫn lưu, báo lỗi để biết
  reply = () => ({ ok: false, error: 'Sai mã bí mật' });
  const bad = await call('/attendance/mark', { method: 'PUT', token: owner, body: { user_id: worker.id, work_date: day(30), units: 1 } });
  check('Sheet lỗi: công vẫn lưu, trả về lỗi của Sheet', bad.status === 200 && bad.data.changed === 1 && bad.data.sheet_sync?.ok === false && /Sai mã bí mật/.test(bad.data.sheet_sync.message), short(bad.data.sheet_sync));
  const badSync = await call('/attendance/sync', { method: 'POST', token: accountant.token, body: { month } });
  check('Đồng bộ tay khi Sheet lỗi: báo lỗi (502)', badSync.status === 502 && /Sai mã bí mật/.test(badSync.data.message), short(badSync.data));
  board = (await call(`/attendance/month?month=${month}`, { token: accountant.token })).data;
  check('Trang chấm công hiện lần gửi gần nhất bị lỗi', board.sheet.configured === true && board.sheet.last?.ok === false, short(board.sheet));
  check('Trang chấm công không lộ đường dẫn / mã bí mật', !JSON.stringify(board).includes(secret) && !JSON.stringify(board).includes('script.google.com'));

  // Ngắt
  reply = (body) => ({ ok: true, sheet: `Chấm công ${body.month_label}` });
  await business({ sheets_url: '' });
  const n = received.length;
  await call('/attendance/mark', { method: 'PUT', token: owner, body: { user_id: worker.id, work_date: day(30), units: 0.5 } });
  check('Ngắt Google Sheet: chấm công không gửi đi nữa', received.length === n);
} finally {
  await app.close();
  mock.close();
}
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} đạt`);
process.exit(failed ? 1 : 0);
