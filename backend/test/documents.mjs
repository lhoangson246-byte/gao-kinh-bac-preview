// Giấy tờ nội bộ (14/12/2026): quyền, tệp riêng tư, biểu mẫu, phiếu xuất kho / hợp đồng, số tiền bằng chữ.
// Cách chạy: node test/documents.mjs — tự dựng máy chủ và cơ sở dữ liệu riêng.
import { fixture } from './fixture.mjs';
import { moneyInWords } from '../../frontend/src/moneyWords.js';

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
