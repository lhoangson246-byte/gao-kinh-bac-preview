// Giấy tờ nội bộ (14/12/2026): quyền, tệp riêng tư, biểu mẫu, phiếu xuất kho / hợp đồng, số tiền bằng chữ.
// Cách chạy: node test/documents.mjs — tự dựng máy chủ và cơ sở dữ liệu riêng.
import { fixture } from './fixture.mjs';
import { moneyInWords } from '../../frontend/src/moneyWords.js';
import { calculate, cellText, cellValue, numberIn, shiftFormulas } from '../../frontend/src/components/docs/formula.js';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (value) => String(JSON.stringify(value)).slice(0, 400);

// Số tiền bằng chữ (dùng cho phiếu xuất kho và hoá đơn quầy).
for (const [value, expected] of [
  [860064, 'Tám trăm sáu mươi nghìn, không trăm sáu mươi bốn đồng chẵn.'],
  [0, 'Không đồng.'], [5, 'Năm đồng chẵn.'], [10, 'Mười đồng chẵn.'], [15, 'Mười lăm đồng chẵn.'], [21, 'Hai mươi mốt đồng chẵn.'],
  [105, 'Một trăm linh năm đồng chẵn.'], [111, 'Một trăm mười một đồng chẵn.'], [24500, 'Hai mươi tư nghìn, năm trăm đồng chẵn.'],
  [145000, 'Một trăm bốn mươi lăm nghìn đồng chẵn.'], [1000000, 'Một triệu đồng chẵn.'],
  [1005000, 'Một triệu, không trăm linh năm nghìn đồng chẵn.'], [2000000000, 'Hai tỷ đồng chẵn.'],
  [1250300001, 'Một tỷ, hai trăm năm mươi triệu, ba trăm nghìn, không trăm linh một đồng chẵn.'],
]) check(`Đọc số ${value}`, moneyInWords(value) === expected, moneyInWords(value));

// Công thức trong bảng (16/12/2026).
const sheet = { head: ['Hàng', 'SL', 'Giá', 'Tiền'], rows: [['A', '25', '13.872', '=B2*C2'], ['B', '12,5', '20.000', '=B3*C3'], ['', '', 'Cộng', '=SUM(D2:D3)'], ['', '', '8%', '=ROUND(D4*C5;-3)']] };
const at = (text) => cellValue({ ...sheet, rows: [...sheet.rows, [text, '', '', '']] }, 5, 0);
check('Nhân, cộng cột, làm tròn, phần trăm', cellValue(sheet, 1, 3) === '346.800' && cellValue(sheet, 2, 3) === '250.000' && cellValue(sheet, 3, 3) === '596.800' && cellValue(sheet, 4, 3) === '48.000', cellValue(sheet, 4, 3));
for (const [text, expected] of [
  ['=(2+3)*4-6/2', '17'], ['=2,5*4', '10'], ['=1.000+1', '1.001'], ['=1.5*2', '3'], ['=100*8%', '8'], ['=-2^2', '-4'], ['=AVERAGE(B2:B3)', '18,75'], ['=MAX(B2;B3)', '25'], ['=MIN(B2,B3)', '12,5'],
  ['=count(a2:d3)', '6'], ['=b2 x c2', '346.800'], ['=BANGCHU(D4)', 'Năm trăm chín mươi sáu nghìn, tám trăm đồng chẵn.'], ['=B9', '#LỖI'], ['=1/0', '#LỖI'], ['=A2*2', '#LỖI'], ['=A6', '#LỖI'], ['=alert(1)', '#LỖI'],
  ['=constructor(1)', '#LỖI'], ['=B2*', '#LỖI'], ['=SUM(B2:B3', '#LỖI'], ['không phải', 'không phải'],
]) check(`Công thức ${text}`, at(text) === expected, at(text));
check('Đọc số trong ô', numberIn('25 kg') === 25 && numberIn('150.000 đ') === 150000 && numberIn('-3') === -3 && numberIn('8%') === 0.08 && numberIn('') === null && numberIn('Gạo 25') === null && numberIn('12/2026') === null);
const move = (text, ...args) => cellText(shiftFormulas(text, ...args));
check('Thêm dòng ngay dưới vùng cộng thì vùng kéo dài theo', move('=SUM(D2:D3)', 'row', 3, 1) === '=SUM(D2:D4)' && move('=SUM(D2:D3)', 'row', 1, 1) === '=SUM(D3:D4)' && move('=B2*C2', 'row', 3, 1) === '=B2*C2');
check('Xoá dòng, thêm / xoá cột: tên ô đổi theo', move('=SUM(D2:D4)', 'row', 3, -1) === '=SUM(D2:D3)' && move('=B2*C2', 'col', 1, 1) === '=C2*D2' && move('=B2*C2', 'col', 0, -1) === '=A2*B2' && move('=B2*C2', 'col', 1, -1) === '=#REF*B2');
check('Phép tính trong ô số trên phiếu', calculate('=25*12') === 300 && calculate('=1.250+0,5') === 1250.5 && calculate('=B2') === 0 && calculate('=5-9') === 0);

const app = await fixture();
const { call } = app;
const D = '/admin/documents';
try {
  const login = async (identifier, password) => (await call('/auth/login', { method: 'POST', body: { identifier, password } })).data.token;
  const owner = await login(app.env.ADMIN_EMAIL, app.env.ADMIN_PASSWORD);
  const catalog = (await call('/admin/staff', { token: owner })).data;
  check('Mẫu quyền Kế toán có "Giấy tờ nội bộ"; giao hàng và bán hàng thì không', catalog.presets['ke-toan'].permissions.includes('documents.manage')
    && !catalog.presets['giao-hang'].permissions.includes('documents.manage') && !catalog.presets['ban-hang'].permissions.includes('documents.manage'));
  const staff = async (phone, permissions) => {
    await call('/admin/staff', { method: 'POST', token: owner, body: { full_name: `NV ${phone.slice(-2)}`, phone, password: 'nhanvien26', permissions } });
    return login(phone, 'nhanvien26');
  };
  const accountant = await staff('0912000011', ['documents.manage', 'orders.view']);
  const second = await staff('0912000012', ['documents.manage']);
  const sales = await staff('0912000013', ['orders.view', 'retail.sell', 'debt.accounting']);
  await call('/auth/register', { method: 'POST', body: { full_name: 'Khách', phone: '0912000014', password: 'khachhang26' } });
  const customer = await login('0912000014', 'khachhang26');

  /* ---------- Quyền ---------- */
  const paths = ['/files', '/templates', '/templates/1', '/forms', '/forms/1', `/files/${'a'.repeat(32)}/content`, '/source/DH000001'];
  const codes = async (token) => Promise.all(paths.map(async (path) => (await call(D + path, token ? { token } : {})).status));
  check('Chưa đăng nhập: 401 ở mọi đường dẫn', (await codes(null)).every((s) => s === 401));
  check('Khách: 403 ở mọi đường dẫn', (await codes(customer)).every((s) => s === 403));
  check('Nhân viên chưa được giao quyền: 403 ở mọi đường dẫn', (await codes(sales)).every((s) => s === 403));

  /* ---------- Biểu mẫu ---------- */
  const list = (await call(`${D}/templates`, { token: accountant })).data;
  const slip = list.templates.find((x) => x.layout === 'slip');
  const paper = list.templates.find((x) => x.layout === 'paper');
  check('Có sẵn Phiếu xuất kho và Hợp đồng nguyên tắc', slip?.name === 'Phiếu xuất kho' && paper?.name === 'Hợp đồng nguyên tắc' && list.can_edit === false, short(list));
  const slipT = (await call(`${D}/templates/${slip.id}`, { token: accountant })).data;
  const paperT = (await call(`${D}/templates/${paper.id}`, { token: accountant })).data;
  const year = slipT.today.slice(0, 4);
  check('Phiếu xuất kho: đúng tiêu đề, cột, thông tin công ty; người nhận để trống', slipT.data.labels.title === 'PHIẾU XUẤT KHO' && slipT.data.labels.col_quantity === 'Số lượng xuất kho'
    && slipT.data.tax_code === '2300754410' && slipT.data.receiver === '' && slipT.next_number === '' && slipT.number_hint === `…/${year}`, short(slipT));
  const plain = JSON.stringify(paperT.data);
  check('Hợp đồng: đủ 8 điều, hai bảng, chỗ ký; ô bên mua để trống', [1, 2, 3, 4, 5, 6, 7, 8].every((n) => plain.includes(`Điều ${n}`)) && paperT.data.blocks.filter((b) => b.k === 'table').length === 2
    && paperT.data.blocks.at(-1).k === 'sign' && Object.keys(paperT.data.fields).length === 0);
  check('Kế toán không sửa / thêm / xoá được biểu mẫu (403)', (await call(`${D}/templates/${slip.id}`, { method: 'PUT', token: accountant, body: { name: 'X', data: slipT.data } })).status === 403
    && (await call(`${D}/templates`, { method: 'POST', token: accountant, body: { name: 'X' } })).status === 403 && (await call(`${D}/templates/${slip.id}`, { method: 'DELETE', token: accountant })).status === 403);

  const newSlip = { ...slipT.data, sign_right: 'Người lập mẫu', labels: { ...slipT.data.labels, sign_right: 'THỦ KHO' } };
  const savedT = await call(`${D}/templates/${slip.id}`, { method: 'PUT', token: owner, body: { name: 'Phiếu xuất kho', data: newSlip } });
  check('Chủ cửa hàng sửa mẫu: lần lập sau dùng mẫu mới', savedT.status === 200 && (await call(`${D}/templates/${slip.id}`, { token: accountant })).data.data.labels.sign_right === 'THỦ KHO', short(savedT.data));
  const withParty = { ...paperT.data, fields: { party: 'Công ty Khách Cụ Thể' } };
  const savedP = await call(`${D}/templates/${paper.id}`, { method: 'PUT', token: owner, body: { name: paper.name, data: withParty } });
  check('Lưu mẫu hợp đồng không giữ thông tin của một khách', savedP.status === 200 && Object.keys(savedP.data.data.fields).length === 0, short(savedP.data.message));
  const reset = await call(`${D}/templates/${slip.id}`, { method: 'DELETE', token: owner });
  check('Khôi phục mẫu gốc', reset.status === 200 && reset.data.data.labels.sign_right === 'NGƯỜI LẬP PHIẾU' && reset.data.template.customized === false);
  const custom = await call(`${D}/templates`, { method: 'POST', token: owner, body: { name: 'Biên bản giao nhận', from: paper.id } });
  check('Thêm mẫu mới từ mẫu có sẵn', custom.status === 201 && custom.data.template.builtin === false && custom.data.data.blocks.length === paperT.data.blocks.length, short(custom.data));
  check('Thêm mẫu trắng', (await call(`${D}/templates`, { method: 'POST', token: owner, body: { name: 'Trang trắng' } })).data.data?.blocks?.length === 1);

  /* ---------- Phiếu xuất kho ---------- */
  const rows = [{ name: 'Gạo thử 25kg', unit: 'kg', quantity: 62, price: 13872 }, { name: 'Gạo lẻ', unit: 'kg', quantity: 12.5, price: 20000 }];
  const body = { template_id: slip.id, number: `3430/${year}`, doc_date: `${year}-12-11`, data: { ...slipT.data, receiver: 'Công ty Thử Nghiệm Đỏ', rows } };
  const stockBefore = (await call('/products')).data.products.map((x) => [x.id, x.stock]);
  const made = await call(`${D}/forms`, { method: 'POST', token: accountant, body });
  const form = made.data.form;
  check('Kế toán lập phiếu; máy chủ tự tính tổng (62 × 13.872 + 12,5 × 20.000)', made.status === 201 && form.total === 860064 + 250000 && form.party === 'Công ty Thử Nghiệm Đỏ', short(made.data));
  check('Phiếu in không trừ tồn kho', JSON.stringify((await call('/products')).data.products.map((x) => [x.id, x.stock])) === JSON.stringify(stockBefore));
  check('Gửi kèm tổng tiền từ trình duyệt bị từ chối (400)', (await call(`${D}/forms`, { method: 'POST', token: accountant, body: { ...body, number: `1/${year}`, total: 1 } })).status === 400);
  check('Số phiếu kế tiếp tự tăng', (await call(`${D}/templates/${slip.id}`, { token: accountant })).data.next_number === `3431/${year}`);
  check('Trùng số phiếu bị từ chối (409)', (await call(`${D}/forms`, { method: 'POST', token: second, body })).status === 409);
  check('Thiếu số phiếu / sai ngày / số lượng âm bị từ chối (400)', (await Promise.all([
    { ...body, number: ' ' }, { ...body, number: `9/${year}`, doc_date: `${year}-02-31` }, { ...body, number: `9/${year}`, data: { ...body.data, rows: [{ ...rows[0], quantity: -1 }] } },
  ].map((b) => call(`${D}/forms`, { method: 'POST', token: accountant, body: b })))).every((r) => r.status === 400));
  const edited = await call(`${D}/forms/${form.id}`, { method: 'PUT', token: second, body: { number: form.number, doc_date: form.doc_date, version: form.version, data: { ...form.data, receiver: 'Công ty Đã Sửa' } } });
  check('Người khác có quyền sửa được, ghi tên người sửa', edited.status === 200 && edited.data.form.party === 'Công ty Đã Sửa' && edited.data.form.updated_name === 'NV 12' && edited.data.form.version === 2, short(edited.data));
  check('Lưu đè lên bản cũ bị báo (409)', (await call(`${D}/forms/${form.id}`, { method: 'PUT', token: accountant, body: { number: form.number, doc_date: form.doc_date, version: 1, data: form.data } })).status === 409);
  check('Tìm không dấu theo tên khách, theo số phiếu', (await call(`${D}/forms?q=${encodeURIComponent('cong ty da sua')}`, { token: accountant })).data.total === 1
    && (await call(`${D}/forms?q=3430`, { token: accountant })).data.total === 1 && (await call(`${D}/forms?q=${encodeURIComponent('%')}`, { token: accountant })).data.total === 0);

  /* ---------- Hợp đồng ---------- */
  const contract = { template_id: paper.id, number: `47/${year}/HĐLV`, doc_date: `${year}-12-01`, data: { ...paperT.data, fields: { party: 'CÔNG TY THỬ HỢP ĐỒNG', party_tax: '0100000000' } } };
  contract.data.blocks = [...contract.data.blocks, { k: 'text', a: 'j', d: 1, z: 'n', runs: [{ s: '<script>alert(1)</script> ', b: true }, { s: 'giữ khoảng trắng' }] }];
  const madeC = await call(`${D}/forms`, { method: 'POST', token: accountant, body: contract });
  const last = madeC.data.form?.data.blocks.at(-1);
  check('Lập hợp đồng, giữ nguyên chữ và định dạng (chữ giống mã HTML chỉ là chữ)', madeC.status === 201 && madeC.data.form.total === null && madeC.data.form.party === 'CÔNG TY THỬ HỢP ĐỒNG'
    && last.runs[0].s === '<script>alert(1)</script> ' && last.runs[0].b === true && last.runs[1].b === undefined, short(madeC.data));
  check('Số hợp đồng kế tiếp', (await call(`${D}/templates/${paper.id}`, { token: accountant })).data.next_number === `48/${year}/HĐLV`);
  check('Khối lạ bị từ chối (400)', (await call(`${D}/forms`, { method: 'POST', token: accountant, body: { ...contract, number: 'x', data: { fields: {}, blocks: [{ k: 'html', html: '<b>x</b>' }] } } })).status === 400);
  check('Danh sách không kèm nội dung dài', (await call(`${D}/forms`, { token: accountant })).data.forms.every((x) => x.data === undefined));

  check('Không xoá được phiếu người khác lập (403)', (await call(`${D}/forms/${form.id}`, { method: 'DELETE', token: second })).status === 403);
  check('Người lập xoá được phiếu của mình', (await call(`${D}/forms/${form.id}`, { method: 'DELETE', token: accountant })).status === 200 && (await call(`${D}/forms/${form.id}`, { token: accountant })).status === 404);
  const dup = await call(`${D}/forms`, { method: 'POST', token: accountant, body: { ...contract, template_id: custom.data.template.id } });
  check('Xoá mẫu tự thêm: phiếu đã lập theo mẫu đó vẫn mở được', dup.status === 201 && (await call(`${D}/templates/${custom.data.template.id}`, { method: 'DELETE', token: owner })).status === 200
    && (await call(`${D}/forms/${dup.data.form.id}`, { token: accountant })).data.form?.data.blocks.length > 10, short(dup.data));

  /* ---------- Lấy từ đơn hàng ---------- */
  const product = (await call('/products')).data.products.find((x) => x.stock > 10 && x.price > 0);
  const order = (await call('/admin/orders', { method: 'POST', token: owner, body: { receiver_name: 'Anh Nhận', phone: '0912000099', home_delivery: true, address: 'Số 1 Lý Thái Tổ, Suối Hoa', payment_method: 'cod', items: [{ product_id: product.id, quantity: 2 }] } })).data.order;
  const source = await call(`${D}/source/${order.code}`, { token: accountant });
  check('Lấy người nhận và hàng từ đơn hàng, không có giá vốn', source.status === 200 && source.data.party === 'Anh Nhận' && source.data.items[0].quantity === 2 && source.data.items[0].price > 0 && !JSON.stringify(source.data).includes('cost'), short(source.data));
  check('Không có quyền xem đơn thì không lấy được (403); mã sai 400; mã không có 404', (await call(`${D}/source/${order.code}`, { token: second })).status === 403
    && (await call(`${D}/source/abc`, { token: owner })).status === 400 && (await call(`${D}/source/DH999999`, { token: owner })).status === 404);

  /* ---------- Tệp tải lên ---------- */
  const upload = (token, bytes, meta, type = 'application/pdf') => fetch(`${app.base}/api${D}/files`, {
    method: 'POST', body: bytes, headers: { 'Content-Type': type, 'X-CSRF-Protection': '1', Authorization: `Bearer ${token}`, ...(meta ? { 'X-Document-Meta': encodeURIComponent(JSON.stringify(meta)) } : {}) },
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF thử');
  const meta = { title: 'Giấy phép "kinh doanh"', category: 'giay-phep', note: 'Bản 2026', file_name: 'giay phep.pdf' };
  check('Kế toán không tải tệp lên được (403)', (await upload(accountant, pdf, meta)).status === 403);
  const up = await upload(owner, pdf, meta);
  check('Chủ cửa hàng tải PDF lên', up.status === 201 && up.data.file.mime === 'application/pdf' && up.data.file.bytes === undefined, short(up.data));
  check('Tệp giả PDF / HTML bị từ chối (400)', (await upload(owner, Buffer.from('<html><script>alert(1)</script></html>'), meta)).status === 400);
  check('Thiếu tên (400), trùng tệp (409), quá 4MB (413)', (await upload(owner, Buffer.concat([pdf, Buffer.from('x')]), { title: ' ' })).status === 400
    && (await upload(owner, pdf, meta)).status === 409 && (await upload(owner, Buffer.concat([pdf, Buffer.alloc(4 * 1024 * 1024)]), meta)).status === 413);
  const open = (token) => fetch(`${app.base}/api${D}/files/${up.data.file.id}/content`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const opened = await open(accountant);
  const back = Buffer.from(await opened.arrayBuffer());
  check('Kế toán mở xem ngay trên trình duyệt, đúng nội dung, không lưu bộ nhớ đệm', opened.status === 200 && back.equals(pdf) && opened.headers.get('content-type') === 'application/pdf'
    && opened.headers.get('content-disposition').startsWith('inline;') && opened.headers.get('cache-control').includes('no-store') && opened.headers.get('content-security-policy').includes("default-src 'none'"), `${opened.status} ${opened.headers.get('content-disposition')}`);
  check('Người ngoài không mở được tệp (401 / 403)', (await open(null)).status === 401 && (await open(customer)).status === 403 && (await open(sales)).status === 403
    && (await fetch(`${app.base}/api/images/${up.data.file.id}.jpg`)).status === 404);
  check('Sửa tên, nhóm', (await call(`${D}/files/${up.data.file.id}`, { method: 'PUT', token: owner, body: { title: 'Tên mới', category: 'khac', note: '' } })).data.file?.title === 'Tên mới');
  check('Kế toán không sửa / xoá tệp (403)', (await call(`${D}/files/${up.data.file.id}`, { method: 'PUT', token: accountant, body: { title: 'x', category: 'khac' } })).status === 403
    && (await call(`${D}/files/${up.data.file.id}`, { method: 'DELETE', token: accountant })).status === 403);
  /* ---------- Word, Excel, tệp tới 50 MB (16/12/2026) ---------- */
  const zipLike = (inner, size = 400) => { const buf = Buffer.alloc(size, 7); buf.writeUInt32LE(0x04034b50, 0); buf.write(inner, size - 120, 'latin1'); return buf; };
  const raw = (path, { method = 'POST', token, body, headers = {} }) => fetch(`${app.base}/api${D}${path}`, { method, body, headers: { Authorization: `Bearer ${token}`, 'X-CSRF-Protection': '1', 'Content-Type': 'application/octet-stream', ...headers } })
    .then(async (res) => ({ status: res.status, data: await res.json().catch(() => ({})) }));
  const send = (buf, name, token = owner) => raw('/files', { token, body: buf, headers: { 'X-Document-Meta': encodeURIComponent(JSON.stringify({ title: name, category: 'khac', file_name: name })) } });
  const word = await send(zipLike('word/document.xml'), 'Công bố.docx');
  const excel = await send(zipLike('xl/workbook.xml'), 'Bảng giá.xlsx');
  const oldWord = await send(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(300)]), 'Mẫu cũ.doc');
  check('Nhận tệp Word, Excel, Word đời cũ', [word, excel, oldWord].every((x) => x.status === 201) && /wordprocessing/.test(word.data.file.mime) && /spreadsheet/.test(excel.data.file.mime) && oldWord.data.file.mime === 'application/msword', short([word, excel, oldWord]));
  check('Tệp nén khác, tệp chạy đổi đuôi: từ chối', (await send(zipLike('evil/run.js'), 'x.docx')).status === 400 && (await send(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300)]), 'x.docx')).status === 400
    && (await send(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(301)]), 'x.msi')).status === 400);
  const wordFile = await fetch(`${app.base}/api${D}/files/${word.data.file.id}/content`, { headers: { Authorization: `Bearer ${accountant}` } });
  check('Word lưu về máy (attachment), không chạy trong trang', wordFile.status === 200 && wordFile.headers.get('content-disposition').startsWith('attachment;') && wordFile.headers.get('x-content-type-options') === 'nosniff');

  const PART = 3 * 1024 * 1024;
  const big = zipLike('word/document.xml', PART * 2 + 50);   // danh sách tên nằm vắt giữa hai phần cuối
  big[PART + 5] = 99;
  const openUpload = (size, token = owner, name = 'Hồ sơ lớn.docx') => call(`${D}/uploads`, { method: 'POST', token, body: { title: 'Hồ sơ lớn', category: 'khac', file_name: name, size } });
  const part = (id, i, buf, token = owner) => raw(`/uploads/${id}/parts/${i}`, { method: 'PUT', token, body: buf });
  const finish = (id, token = owner) => call(`${D}/uploads/${id}/finish`, { method: 'POST', token, body: {} });
  const u = (await openUpload(big.length)).data;
  check('Tệp lớn: chia 3 phần', u.parts === 3 && u.part_bytes === PART, short(u));
  check('Phần sai cỡ / sai số thứ tự bị từ chối', (await part(u.id, 0, big.subarray(0, 100))).status === 400 && (await part(u.id, 3, big.subarray(0, PART))).status === 400);
  await part(u.id, 0, big.subarray(0, PART));
  check('Chưa gửi đủ thì chưa lưu', (await finish(u.id)).status === 400 && !(await call(`${D}/files`, { token: owner })).data.files.some((f) => f.id === u.id));
  await part(u.id, 1, big.subarray(PART, PART * 2)); await part(u.id, 1, big.subarray(PART, PART * 2));   // gửi lại phần bị lỗi mạng
  await part(u.id, 2, big.subarray(PART * 2));
  const done = await finish(u.id);
  check('Gửi đủ thì lưu', done.status === 201 && done.data.file.parts === 3 && done.data.file.size === big.length && /wordprocessing/.test(done.data.file.mime), short(done));
  const getPart = (i, token = accountant) => fetch(`${app.base}/api${D}/files/${u.id}/parts/${i}`, { headers: { Authorization: `Bearer ${token}` } });
  const joined = Buffer.concat(await Promise.all([0, 1, 2].map(async (i) => Buffer.from(await (await getPart(i)).arrayBuffer()))));
  check('Lấy về ghép lại đúng từng byte', joined.equals(big));
  check('Người ngoài không lấy được từng phần', (await getPart(0, sales)).status === 403 && (await getPart(0, customer)).status === 403 && (await getPart(9)).status === 404);
  const again = (await openUpload(big.length)).data;
  for (let i = 0; i < 3; i += 1) await part(again.id, i, big.subarray(i * PART, (i + 1) * PART));
  check('Tải lại đúng tệp cũ: báo đã có', (await finish(again.id)).status === 409 && (await finish(again.id)).status === 404);
  check('Quá 50 MB, sai đuôi, kế toán tải lên: từ chối', (await openUpload(50 * 1024 * 1024 + 1)).status === 400 && (await openUpload(1000, owner, 'a.exe')).status === 400 && (await openUpload(1000, accountant)).status === 403
    && (await part(again.id, 0, big.subarray(0, PART), accountant)).status === 403);
  const fake = (await openUpload(500)).data;
  await part(fake.id, 0, Buffer.alloc(500, 1));
  check('Tệp lớn giả đuôi .docx: từ chối và dọn', (await finish(fake.id)).status === 400 && (await finish(fake.id)).status === 404);
  check('Xoá tệp lớn: mất cả các phần', (await call(`${D}/files/${u.id}`, { method: 'DELETE', token: owner })).status === 200 && (await getPart(0, owner)).status === 404);

  /* ---------- Mẫu lấy từ tệp, ô bảng có định dạng ---------- */
  const imported = { fields: {}, blocks: [
    { k: 'text', a: 'c', d: 0, z: 'n', fs: 15, runs: [{ s: 'BẢN TỰ CÔNG BỐ', b: true }] },
    { k: 'table', width: 100, w: [50, 50], a: ['l', 'r'], fs: 11, nb: true, nh: true, head: [{ r: [{ s: 'Đậm', b: true }], a: 'c' }, 'x'], rows: [['25', '=A2*2'], [{ r: [{ s: 'thường' }] }, '']] },
    ...Array.from({ length: 500 }, (_, i) => ({ k: 'text', a: 'j', d: 1, z: 'n', runs: [{ s: `Đoạn ${i} — nội dung văn bản dài để vượt mức 100 KB của các trang khác. `.repeat(3) }] })),
  ] };
  const fromFile = await call(`${D}/templates`, { method: 'POST', token: owner, body: { name: 'Bản tự công bố', data: imported } });
  const t2 = fromFile.data.data?.blocks[1];
  check('Tạo mẫu từ nội dung tệp: giữ cỡ chữ, bảng không kẻ, ô đậm, công thức; nhận văn bản dài', fromFile.status === 201 && fromFile.data.data.blocks.length === 502 && fromFile.data.data.blocks[0].fs === 15 && t2.nb === true && t2.nh === true && t2.fs === 11
    && t2.head[0].r[0].b === true && t2.head[0].a === 'c' && t2.rows[0][1] === '=A2*2' && t2.rows[1][0] === 'thường', short(fromFile.data.data?.blocks.slice(0, 2) || fromFile));
  check('Cỡ chữ ngoài khoảng, khoá lạ trong ô: từ chối', (await call(`${D}/templates`, { method: 'POST', token: owner, body: { name: 'x', data: { fields: {}, blocks: [{ ...imported.blocks[0], fs: 99 }] } } })).status === 400
    && (await call(`${D}/templates`, { method: 'POST', token: owner, body: { name: 'x', data: { fields: {}, blocks: [{ ...imported.blocks[1], head: [{ html: '<b>' }, ''] }] } } })).status === 400);
  await call(`${D}/templates/${fromFile.data.template.id}`, { method: 'DELETE', token: owner });

  check('Xoá tệp', (await call(`${D}/files/${up.data.file.id}`, { method: 'DELETE', token: owner })).status === 200 && (await open(owner)).status === 404);
  const log = JSON.stringify((await call('/admin/activity', { token: owner })).data.audit || []);
  check('Nhật ký có ghi phiếu, mẫu, tệp', log.includes('document_form') && log.includes('document_template') && log.includes('document_file'));

  /* ---------- Mã số thuế trên hoá đơn ---------- */
  const settings = (await call('/settings/storefront')).data.settings;
  check('Hoá đơn có mã số thuế mặc định', settings.invoice.tax_code === '2300754410');
  const { tax_code: _tax, ...oldClient } = settings.invoice;
  check('Trang quản trị bản cũ lưu hoá đơn không làm mất mã số thuế', (await call('/admin/settings/business', { method: 'PUT', token: owner, body: { invoice: oldClient } })).data.invoice?.tax_code === '2300754410');
  check('Mã số thuế sai bị từ chối (400)', (await call('/admin/settings/business', { method: 'PUT', token: owner, body: { invoice: { ...settings.invoice, tax_code: 'abc' } } })).status === 400);
} catch (err) {
  check('Chạy hết bài kiểm thử', false, err.stack);
} finally {
  await app.close();
}
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} đạt.`);
process.exitCode = failed ? 1 : 0;
