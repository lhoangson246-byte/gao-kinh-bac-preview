// 25/12/2026: việc cần làm của nhân viên (giao người, hạn chót, tick), gợi ý khách khi tạo đơn (họ tên đăng ký,
// số điện thoại, địa chỉ đã giao) và thuế GTGT tách trên hoá đơn (khách công nợ có tên công ty thì không tách).
// Cách chạy: node test/staff-tasks.mjs (thêm TEST_TURSO=1 để chạy qua Turso giả).
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (v) => String(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 400);
const jpeg = (seed) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`anh-${seed}-${Math.random()}`.padEnd(40, 'x')), Buffer.from([0xff, 0xd9])]);

const app = await fixture();
const { call } = app;
try {
  const owner = (await call('/auth/login', { method: 'POST', body: { identifier: app.env.ADMIN_EMAIL, password: app.env.ADMIN_PASSWORD } })).data.token;
  const suffix = `6${String(Date.now() % 1e6).padStart(6, '0')}`;
  let n = 0;
  const phone = (p) => `${p}${suffix}${n++ % 10}`;
  const mk = async (name, perms, title) => {
    const ph = phone('08');
    const r = await call('/admin/staff', { method: 'POST', token: owner, body: { full_name: name, phone: ph, password: 'nhanvien26', permissions: perms, ...(title ? { staff_title: title } : {}) } });
    const token = (await call('/auth/login', { method: 'POST', body: { identifier: ph, password: 'nhanvien26' } })).data.token;
    return { token, id: r.data.staff?.find((s) => s.phone === ph)?.id };
  };
  const keeper = await mk('Anh Thủ Kho', ['inventory.view'], 'Thủ kho');
  const seller = await mk('Em Bán Hàng', ['orders.view', 'orders.create']);
  const shipper = await mk('Chú Giao Hàng', ['delivery']);
  const customerPhone = phone('09');
  const customer = (await call('/auth/register', { method: 'POST', body: { full_name: 'Trần Thị Đăng Ký', phone: customerPhone, password: 'khachhang26' } })).data.token;

  /* ---------- Việc cần làm ---------- */
  check('Chưa đăng nhập: không xem việc (401)', (await call('/staff-tasks')).status === 401);
  check('Khách hàng: không xem việc (403)', (await call('/staff-tasks', { token: customer })).status === 403);
  const list0 = await call('/staff-tasks', { token: keeper.token });
  check('Nhân viên nào cũng xem được; có danh sách người (kèm chức danh Thủ kho)', list0.status === 200
    && list0.data.people.some((p) => p.full_name === 'Anh Thủ Kho' && p.staff_title === 'Thủ kho') && list0.data.me === keeper.id, short(list0.data.people));
  check('Danh sách người không lộ mật khẩu / số điện thoại', !/password|phone/.test(JSON.stringify(list0.data.people)));

  const created = await call('/staff-tasks', { method: 'POST', token: seller.token, body: {
    title: '  Lấy 10 bao ST25 cho đơn chị Hoa  ', note: 'Bao 25kg\nĐể ở cửa sau', due_at: '2026-12-26T09:30', assignee_id: keeper.id,
  } });
  const task = created.data.task;
  check('Thêm việc: giao cho thủ kho, có hạn, giữ xuống dòng ghi chú', created.status === 201 && task.title === 'Lấy 10 bao ST25 cho đơn chị Hoa'
    && task.assignee_name === 'Anh Thủ Kho' && task.assignee_title === 'Thủ kho' && task.note === 'Bao 25kg\nĐể ở cửa sau'
    && task.due_at === '2026-12-26T09:30' && task.creator_name === 'Em Bán Hàng', short(created.data));
  check('Việc trống bị từ chối (400)', (await call('/staff-tasks', { method: 'POST', token: seller.token, body: { title: '   ' } })).status === 400);
  check('Hạn chót sai bị từ chối (400)', (await call('/staff-tasks', { method: 'POST', token: seller.token, body: { title: 'x', due_at: '2026-02-30' } })).status === 400);
  check('Giao cho khách hàng (không phải nhân viên) bị từ chối (400)', (await call('/staff-tasks', { method: 'POST', token: seller.token, body: { title: 'x', assignee_id: 1_000_000 } })).status === 400);
  check('Trường lạ bị từ chối (400)', (await call('/staff-tasks', { method: 'POST', token: seller.token, body: { title: 'x', done_by: 1 } })).status === 400);

  const tick = await call(`/staff-tasks/${task.id}`, { method: 'PATCH', token: keeper.token, body: { done: true } });
  check('Thủ kho (không phải người tạo) tick xong được; ghi tên người tick', tick.status === 200 && tick.data.task.done_at && tick.data.task.done_by_name === 'Anh Thủ Kho', short(tick.data));
  check('Người không tạo việc không sửa được nội dung (403)', (await call(`/staff-tasks/${task.id}`, { method: 'PATCH', token: keeper.token, body: { title: 'Đổi tên' } })).status === 403);
  check('Người không tạo việc không xoá được (403)', (await call(`/staff-tasks/${task.id}`, { method: 'DELETE', token: shipper.token })).status === 403);
  const untick = await call(`/staff-tasks/${task.id}`, { method: 'PATCH', token: seller.token, body: { done: false, due_at: '2026-12-27', title: 'Lấy 12 bao ST25' } });
  check('Người tạo bỏ tick và sửa hạn (chỉ ngày), nội dung', untick.status === 200 && !untick.data.task.done_at && untick.data.task.due_at === '2026-12-27' && untick.data.task.title === 'Lấy 12 bao ST25', short(untick.data));
  const ownerEdit = await call(`/staff-tasks/${task.id}`, { method: 'PATCH', token: owner, body: { assignee_id: null } });
  check('Chủ cửa hàng sửa được việc của người khác (bỏ giao)', ownerEdit.status === 200 && ownerEdit.data.task.assignee_id === null);
  const all = await call('/staff-tasks', { token: shipper.token });
  check('Mọi nhân viên thấy chung danh sách', all.data.tasks.some((t) => t.id === task.id));
  check('Người tạo xoá được', (await call(`/staff-tasks/${task.id}`, { method: 'DELETE', token: seller.token })).status === 200
    && !(await call('/staff-tasks', { token: seller.token })).data.tasks.some((t) => t.id === task.id));

  /* ---------- Gợi ý khách khi tạo đơn ---------- */
  const product = (await call('/admin/products', { method: 'POST', token: owner, body: { name: `Gạo thuế ${suffix}`, price: 145000, cost_price: 120000, unit: 'túi 5kg', stock: 100 } })).data.product;
  check('Khách hàng không tra được khách (403)', (await call('/admin/customer-profiles/search?q=tran', { token: customer })).status === 403);
  check('Nhân viên không có quyền tạo đơn không tra được (403)', (await call('/admin/customer-profiles/search?q=tran', { token: keeper.token })).status === 403);
  const byName = await call('/admin/customer-profiles/search?q=tran thi dang ky', { token: seller.token });
  check('Tra theo họ tên đăng ký tài khoản (không dấu)', byName.status === 200 && byName.data.results.some((r) => r.kind === 'account' && r.phone === customerPhone), short(byName.data));

  const orderRes = await call('/admin/orders', { method: 'POST', token: seller.token, body: {
    receiver_name: 'Chị Hoa', phone: customerPhone, address: '12 Lý Thái Tổ, Suối Hoa', items: [{ product_id: product.id, quantity: 1 }],
  } });
  check('Tạo đơn cho khách đó', orderRes.status === 201, short(orderRes.data));
  const byPhone = await call(`/admin/customer-profiles/search?q=${customerPhone.slice(0, 6)}`, { token: seller.token });
  const hit = byPhone.data.results.find((r) => r.phone === customerPhone);
  check('Gõ vài số điện thoại: ra khách kèm địa chỉ đã giao và tên đăng ký', hit?.address?.startsWith('12 Lý Thái Tổ, Suối Hoa') && hit.alt_name === 'Trần Thị Đăng Ký', short(byPhone.data));
  check('Tên đăng ký vẫn tìm ra dòng có địa chỉ (không lặp dòng không địa chỉ)', (await call('/admin/customer-profiles/search?q=dang ky', { token: seller.token })).data.results
    .filter((r) => r.phone === customerPhone).every((r) => r.address), short(byName.data));
  check('Câu tìm quá dài bị từ chối (400)', (await call(`/admin/customer-profiles/search?q=${'a'.repeat(81)}`, { token: seller.token })).status === 400);

  /* ---------- Thuế GTGT trên hoá đơn ---------- */
  const business = (await call('/admin/settings/business', { token: owner })).data;
  check('Mặc định tách thuế GTGT 5%', business.invoice?.vat_percent === 5, short(business.invoice));
  const put = await call('/admin/settings/business', { method: 'PUT', token: owner, body: { invoice: { ...business.invoice, vat_percent: 8 } } });
  check('Đổi thuế 8%: trang khách nhận được', put.status === 200 && (await call('/settings/storefront')).data.settings.invoice.vat_percent === 8, short(put.data));
  check('Thuế 11% bị từ chối (400)', (await call('/admin/settings/business', { method: 'PUT', token: owner, body: { invoice: { ...business.invoice, vat_percent: 11 } } })).status === 400);
  check('Nhân viên không sửa được thuế (403)', (await call('/admin/settings/business', { method: 'PUT', token: seller.token, body: { invoice: { ...business.invoice, vat_percent: 0 } } })).status === 403);
  await call('/admin/settings/business', { method: 'PUT', token: owner, body: { invoice: { ...business.invoice, vat_percent: 5 } } });

  const orders = async () => (await call('/admin/orders', { token: owner })).data.orders || [];
  const plain = (await orders()).find((o) => o.id === orderRes.data.order.id);
  check('Khách lẻ chưa có công ty: đơn không có debt_company (hoá đơn tách thuế)', plain && !plain.debt_company, short(plain));

  // Khách nợ có tên công ty → các đơn của số này không tách thuế.
  const shipperId = (await call('/admin/shippers', { token: owner })).data.shippers.find((s) => s.full_name === 'Chú Giao Hàng').id;
  const debtOrder = (await call('/admin/orders', { method: 'POST', token: owner, body: {
    receiver_name: 'Chị Hoa', phone: customerPhone, address: '12 Lý Thái Tổ, Suối Hoa', items: [{ product_id: product.id, quantity: 2 }], shipper_id: shipperId,
  } })).data.order;
  await call(`/delivery/orders/${debtOrder.id}/status`, { method: 'PATCH', token: shipper.token, body: { status: 'shipping' } });
  const upload = async () => (await (await fetch(`${app.base}/api/proofs`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-CSRF-Protection': '1', Authorization: `Bearer ${shipper.token}` }, body: jpeg(n++) })).json()).id;
  const debt = await call(`/delivery/orders/${debtOrder.id}/debt`, { method: 'POST', token: shipper.token, body: { delivered_photo: await upload(), invoice_photo: await upload(), company: 'Công ty TNHH Hoa Sen' } });
  check('Giao hàng ghi khách nợ có tên công ty', debt.status === 200 || debt.status === 201, short(debt.data));
  const after = await orders();
  check('Đơn nợ và đơn cũ cùng số điện thoại: có debt_company (hoá đơn không tách thuế)',
    after.find((o) => o.id === debtOrder.id)?.debt_company === 'Công ty TNHH Hoa Sen' && after.find((o) => o.id === orderRes.data.order.id)?.debt_company === 'Công ty TNHH Hoa Sen', short(after.slice(0, 2)));

  // Hoá đơn tại quầy của khách nợ có công ty: danh sách và xem lại đều báo debt_company (chạy trong transaction: Turso).
  await call('/admin/inventory/count', { method: 'POST', token: owner, body: { warehouse: 'KH_NC', kind: 'count', items: [{ product_id: product.id, counted: 20 }] } });
  const sale = await call('/retail/invoices', { method: 'POST', token: owner, body: { phone: customerPhone, items: [{ product_id: product.id, quantity: 1 }], payment_method: 'cash' } });
  const invId = sale.data.invoice?.id;
  const invList = await call(`/retail/invoices?q=${customerPhone}`, { token: owner });
  const one = invId && await call(`/retail/invoices/${invId}`, { token: owner });
  check('Hoá đơn tại quầy của khách nợ có công ty: không tách thuế (debt_company)', sale.status === 201
    && sale.data.invoice.debt_company === 'Công ty TNHH Hoa Sen' && invList.data.invoices?.find((i) => i.id === invId)?.debt_company === 'Công ty TNHH Hoa Sen'
    && one.data.invoice.debt_company === 'Công ty TNHH Hoa Sen', short([sale.status, sale.data, invList.status]));
} finally {
  await app.close();
}

const failed = results.filter((r) => r.startsWith('FAIL'));
for (const r of results) console.log(`  ${r}`);
console.log(`${results.length - failed.length} PASS · ${failed.length} FAIL`);
process.exit(failed.length ? 1 : 0);
