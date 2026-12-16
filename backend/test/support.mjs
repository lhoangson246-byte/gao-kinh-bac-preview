// Chat giữa khách và nhân viên chăm sóc khách hàng (14/12/2026): mã bí mật của khách, quyền 'support.chat' của kế toán,
// chưa đọc / đã đọc, đóng / mở lại, giới hạn lượt.
// Cách chạy: node test/support.mjs (thêm TEST_TURSO=1 để chạy qua Turso giả).
import path from 'node:path';
import { fixture, run } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (v) => String(JSON.stringify(v)).slice(0, 400);

let app = await fixture({ SUPPORT_THREADS_PER_10M: '1000' });
try {
  const { call } = app;
  const post = (route, body, token) => call(route, { method: 'POST', body, token });
  const owner = (await post('/auth/login', { identifier: app.env.ADMIN_EMAIL, password: app.env.ADMIN_PASSWORD })).data.token;
  const presets = (await call('/admin/staff', { token: owner })).data.presets;
  const hire = async (name, phone, permissions) => {
    await post('/admin/staff', { full_name: name, phone, password: 'nhanvien2026', permissions }, owner);
    return (await post('/auth/login', { identifier: phone, password: 'nhanvien2026' })).data.token;
  };
  check('Mẫu quyền Kế toán có "Chat với khách"; giao hàng và bán hàng thì không', presets['ke-toan'].permissions.includes('support.chat')
    && !presets['giao-hang'].permissions.includes('support.chat') && !presets['ban-hang'].permissions.includes('support.chat'), short(presets));
  const accountant = await hire('Chị Kế Toán', '0981112223', presets['ke-toan'].permissions);
  const shipper = await hire('Anh Giao Hàng', '0981112224', presets['giao-hang'].permissions);
  const customer = (await post('/auth/register', { full_name: 'Khách Thường', phone: '0981112225', password: 'khachthuong26' })).data.token;

  /* Khách mở cuộc chat */
  const opened = await post('/support/threads', { name: 'Chị Lan', phone: '0912 345 678', message: 'Quán em cần\n5 bao ST25', context: 'Khách: gạo cho quán\nBé Gạo: dạ' });
  const { id, token } = opened.data;
  check('Khách (chưa đăng nhập) mở cuộc chat → 201, có mã bí mật', opened.status === 201 && /^[a-f0-9]{48}$/.test(token || ''), short(opened));
  check('Khách thấy đúng tin của mình, giữ xuống dòng, không gửi lại đoạn trò chuyện với trợ lý', opened.data.messages?.length === 1 && opened.data.messages[0].body === 'Quán em cần\n5 bao ST25', short(opened.data));
  const ref = { id, token };
  check('Thiếu tên → 400, báo đúng ô', await post('/support/threads', { name: ' ', message: 'a' }).then((r) => r.status === 400 && !!r.data.errors?.name));
  check('Số điện thoại sai → 400, báo đúng ô', await post('/support/threads', { name: 'Lan', phone: '123', message: 'a' }).then((r) => r.status === 400 && !!r.data.errors?.phone));
  check('Tin trống / quá 1000 ký tự → 400', (await post('/support/messages', { ...ref, message: '   ' })).status === 400 && (await post('/support/messages', { ...ref, message: 'a'.repeat(1001) })).status === 400);
  check('Trường lạ (giả làm nhân viên) → 400', (await post('/support/messages', { ...ref, message: 'x', sender: 'staff' })).status === 400);

  /* Người khác không đọc được */
  const other = (await post('/support/threads', { name: 'Anh Nam', message: 'Hỏi giá gạo nếp' })).data;
  check('Mã bí mật của cuộc chat khác không mở được (404)', (await post('/support/sync', { id, token: other.token })).status === 404);
  check('Mã sai định dạng → 400; không có mã → 400', (await post('/support/sync', { id, token: 'abc' })).status === 400 && (await post('/support/sync', { id })).status === 400);
  check('Không gửi tin vào cuộc chat của người khác (404)', (await post('/support/messages', { id, token: other.token, message: 'chen ngang' })).status === 404);

  /* Quyền phía nhân viên */
  const guarded = [['/admin/support/unread'], ['/admin/support/threads'], [`/admin/support/threads/${id}`], [`/admin/support/threads/${id}/messages`, { message: 'x' }],
    [`/admin/support/threads/${id}/read`, { up_to: 1 }], [`/admin/support/threads/${id}/status`, { status: 'closed' }]];
  const codes = async (who) => Promise.all(guarded.map(([route, body]) => call(route, { method: body ? 'POST' : 'GET', body, token: who }).then((r) => r.status)));
  check('Chưa đăng nhập: mọi đường dẫn nhân viên đều 401', (await codes(undefined)).every((s) => s === 401));
  check('Khách thường: đều 403', (await codes(customer)).every((s) => s === 403));
  check('Nhân viên giao hàng (không có quyền): đều 403', (await codes(shipper)).every((s) => s === 403));

  /* Ảnh trong cuộc chat (16/12/2026) */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const photo = png.toString('base64');
  const pic = (await post('/support/threads', { name: 'Khách Ảnh', message: '', image: photo })).data;
  const imageId = pic.messages?.[0]?.image_id;
  check('Mở cuộc chat chỉ bằng ảnh, không cần chữ', imageId > 0 && pic.messages[0].body === '', short(pic));
  const view = (route, init = {}) => fetch(`${app.base}/api${route}`, init).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), bytes: Buffer.from(await r.arrayBuffer()) }));
  const askImage = (body) => view('/support/image', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify(body) });
  const seen = await askImage({ id: pic.id, token: pic.token, image_id: imageId });
  check('Khách xem lại ảnh của mình, chỉ lưu đệm riêng', seen.status === 200 && seen.type === 'image/png' && /^private/.test(seen.cache) && seen.bytes.equals(png), short(seen));
  check('Cuộc chat khác / mã sai không xem được ảnh (404)', (await askImage({ id, token, image_id: imageId })).status === 404 && (await askImage({ id: pic.id, token, image_id: imageId })).status === 404);
  const staffImage = (who, thread = pic.id) => view(`/admin/support/threads/${thread}/images/${imageId}`, { headers: who ? { Authorization: `Bearer ${who}` } : {} });
  check('Nhân viên được giao xem được; chưa đăng nhập 401, khách và giao hàng 403, sai cuộc chat 404', (await staffImage(accountant)).bytes.equals(png) && (await staffImage()).status === 401 && (await staffImage(customer)).status === 403 && (await staffImage(shipper)).status === 403 && (await staffImage(accountant, id)).status === 404);
  check('Tệp không phải ảnh bị từ chối', (await post('/support/messages', { id: pic.id, token: pic.token, message: 'x', image: Buffer.from('<svg onload=alert(1)>').toString('base64') })).status === 400);
  check('Ảnh quá nặng bị từ chối', (await post('/support/messages', { id: pic.id, token: pic.token, message: 'x', image: Buffer.concat([png, Buffer.alloc(720 * 1024)]).toString('base64') })).status === 413);
  const photoReply = await post(`/admin/support/threads/${pic.id}/messages`, { message: '', image: photo }, accountant);
  check('Nhân viên gửi ảnh cho khách', photoReply.status === 201 && photoReply.data.messages.at(-1).image_id > 0 && (await askImage({ id: pic.id, token: pic.token, image_id: photoReply.data.messages.at(-1).image_id })).status === 200, short(photoReply.data));
  check('Danh sách chat ghi "Hình ảnh" khi tin cuối chỉ có ảnh', (await call('/admin/support/threads', { token: accountant })).data.threads.find((x) => x.id === pic.id)?.last_body === '📷 Hình ảnh');
  let imageStop = 0;
  for (let i = 0; i < 45 && !imageStop; i += 1) { const r = await post(`/admin/support/threads/${pic.id}/messages`, { message: '', image: photo }, owner); if (r.status !== 201) imageStop = r.status; }
  check('Mỗi cuộc chat tối đa 40 ảnh', imageStop === 400, String(imageStop));
  const lastPhoto = (await call(`/admin/support/threads/${pic.id}`, { token: accountant })).data.messages.at(-1).id;
  await post(`/admin/support/threads/${pic.id}/read`, { up_to: lastPhoto }, accountant);

  /* Kế toán nhận và trả lời */
  const unread = await call('/admin/support/unread', { token: accountant });
  const mine = unread.data.threads?.find((t) => t.id === id);
  check('Kế toán thấy 2 cuộc chat chưa đọc, mới nhất trước', unread.status === 200 && unread.data.threads.length === 2 && unread.data.threads[0].id === other.id, short(unread.data));
  check('Có tên, số điện thoại đã chuẩn hoá, tin cuối, số tin chưa đọc', mine?.customer_name === 'Chị Lan' && mine.customer_phone === '0912345678' && mine.last_sender === 'customer' && mine.unread === 1, short(mine));
  check('Không lộ mã bí mật / bản băm cho nhân viên', !/token/.test(JSON.stringify(unread.data)));
  const detail = await call(`/admin/support/threads/${id}`, { token: accountant });
  check('Nhân viên đọc được cả đoạn khách gửi kèm (đánh dấu context)', detail.data.messages?.map((m) => m.sender).join() === 'context,customer', short(detail.data));
  check('Chỉ mở xem thì chưa tính là đã đọc', (await call('/admin/support/unread', { token: accountant })).data.threads.length === 2);

  const upTo = detail.data.thread.last_message_id;
  await post('/support/messages', { ...ref, message: 'Giao chiều nay nhé' });
  const read = await post(`/admin/support/threads/${id}/read`, { up_to: upTo }, accountant);
  check('Đánh dấu đã đọc tới tin đang thấy; tin tới sau vẫn chưa đọc', read.data.thread?.unread === 1, short(read.data));
  await post(`/admin/support/threads/${id}/read`, { up_to: 999999 }, accountant);
  await post('/support/messages', { ...ref, message: 'Còn đó không shop' });
  check('Đánh dấu vượt quá tin cuối không làm mất báo tin sau', (await call('/admin/support/unread', { token: accountant })).data.threads.some((t) => t.id === id));

  const replied = await post(`/admin/support/threads/${id}/messages`, { message: 'Dạ em lên đơn cho chị ạ', after: upTo }, accountant);
  check('Trả lời: có tên nhân viên, chỉ trả tin sau mốc, hết chưa đọc', replied.status === 201 && replied.data.messages.at(-1).staff_name === 'Chị Kế Toán'
    && replied.data.messages.every((m) => m.id > upTo) && replied.data.thread.unread === 0, short(replied.data));
  const synced = await post('/support/sync', { ...ref, after: opened.data.messages[0].id });
  check('Khách nhận được trả lời, không có mã nhân viên', synced.data.messages?.at(-1)?.body === 'Dạ em lên đơn cho chị ạ' && synced.data.messages.at(-1).sender === 'staff' && !/staff_id/.test(JSON.stringify(synced.data)), short(synced.data));
  check('Hỏi lại với mốc mới nhất: không có tin trùng', (await post('/support/sync', { ...ref, after: synced.data.messages.at(-1).id })).data.messages.length === 0);

  /* Đóng / mở lại */
  await post(`/admin/support/threads/${id}/status`, { status: 'closed' }, accountant);
  check('Kế toán bấm Xong → khách thấy đã kết thúc', (await post('/support/sync', ref)).data.status === 'closed');
  await post('/support/messages', { ...ref, message: 'Cho em hỏi thêm' });
  check('Khách nhắn tiếp → cuộc chat mở lại và báo chưa đọc', (await call('/admin/support/unread', { token: accountant })).data.threads.some((t) => t.id === id && t.status === 'open' && t.unread === 1));
  check('Chủ cửa hàng cũng trả lời được', (await post(`/admin/support/threads/${other.id}/messages`, { message: 'Chào anh' }, owner)).status === 201);
  check('Cuộc chat không có → 404', (await call('/admin/support/threads/9999', { token: accountant })).status === 404 && (await post('/admin/support/threads/9999/messages', { message: 'x' }, accountant)).status === 404);
  const html = await post('/support/messages', { ...ref, message: '<img src=x onerror=alert(1)>' });
  check('Thẻ HTML lưu nguyên dạng chữ', html.data.messages?.at(-1)?.body === '<img src=x onerror=alert(1)>', short(html));
  check('Ký tự điều khiển (\\u0000) bị từ chối', (await post('/support/messages', { ...ref, message: 'a\u0000b' })).status === 400);

  /* Cấp quyền một lần cho kế toán đang có */
  const staffNow = (await call('/admin/staff', { token: owner })).data.staff;
  const accId = staffNow.find((s) => s.phone === '0981112223').id;
  const kept = presets['ke-toan'].permissions.filter((p) => p !== 'support.chat');
  await call(`/admin/staff/${accId}`, { method: 'PUT', token: owner, body: { permissions: kept } });
  check('Bỏ quyền → chặn ngay (403)', (await call('/admin/support/unread', { token: accountant })).status === 403);
  const again = await run(path.join('src', 'migrate-cli.js'), app.env);
  check('Chạy lại cập nhật cơ sở dữ liệu không tự cấp lại quyền chủ cửa hàng đã bỏ', again.code === 0 && (await call('/admin/support/unread', { token: accountant })).status === 403, again.output.slice(-300));

  // Giả lập trang đang chạy từ trước 14/12/2026 (chưa có dấu "đã cấp"): kế toán được thêm quyền, người khác không.
  // Sửa thẳng tệp SQLite nên chỉ chạy ở chế độ thường.
  if (!process.env.TEST_TURSO && !process.env.TEST_LIBSQL) {
    const { default: Database } = await import('better-sqlite3');
    const file = new Database(path.join(app.directory, 'app.db'));
    file.prepare("DELETE FROM app_migrations WHERE name = 'support-chat-ke-toan-2026-12-14'").run();
    file.close();
    await run(path.join('src', 'migrate-cli.js'), app.env);
    const after = (await call('/admin/staff', { token: owner })).data.staff;
    const perms = (phone) => after.find((s) => s.phone === phone).permissions;
    check('Lần cập nhật đầu: kế toán đang có được thêm quyền chat, giữ nguyên các quyền khác', perms('0981112223').length === kept.length + 1 && perms('0981112223').includes('support.chat'), short(perms('0981112223')));
    check('Lần cập nhật đầu: nhân viên giao hàng không được thêm quyền', perms('0981112224').join() === presets['giao-hang'].permissions.join(), short(perms('0981112224')));
  }

  /* Giới hạn lượt: 8 cuộc mới / giờ / IP */
  let last;
  for (let i = 0; i < 9; i++) last = await post('/support/threads', { name: 'Bot', message: 'spam' });
  check('Mở quá nhiều cuộc chat từ một IP → 429', last.status === 429, short(last));
} finally { await app.close(); }

app = await fixture({ SUPPORT_THREADS_PER_10M: '2' });
try {
  const open = () => app.call('/support/threads', { method: 'POST', body: { name: 'Khách', message: 'hỏi' } }).then((r) => r.status);
  const codes = [await open(), await open(), await open()];
  check('Cầu dao toàn hệ thống: quá ngưỡng trong 10 phút → 429', codes.join() === '201,201,429', codes.join());
} finally { await app.close(); }

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
