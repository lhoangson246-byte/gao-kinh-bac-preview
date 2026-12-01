// Trả / đổi hàng đơn online đã giao, kho bán online của từng sản phẩm, thứ tự bảng tồn kho (19/11/2026).
// Cách chạy: node test/returns.mjs — tự dựng máy chủ và cơ sở dữ liệu riêng.
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (value) => String(JSON.stringify(value)).slice(0, 300);

const app = await fixture();
const { call } = app;
const login = async (identifier, password) => (await call('/auth/login', { method: 'POST', body: { identifier, password } })).data.token;
try {
  const owner = await login(app.env.ADMIN_EMAIL, app.env.ADMIN_PASSWORD);
  const suffix = `6${String(Date.now() % 1e6).padStart(6, '0')}`;   // chữ số thứ ba luôn là 6 → đầu số di động hợp lệ
  const phone = (p, n) => `${p}${suffix}${n}`;
  const make = async (name, stock, price = 100000) => (await call('/admin/products', {
    method: 'POST', token: owner, body: { name: `${name} ${suffix}`, price, cost_price: 70000, unit: 'túi 5kg', stock },
  })).data.product;
  const inv = (path = '', options = {}) => call(`/admin/inventory${path}`, { token: owner, ...options });
  const row = async (id) => (await inv()).data.products.find((p) => p.id === id);
  const pub = async (id) => (await call(`/products/${id}`)).data.product;
  const staff = async (name, n, permissions) => {
    const p = phone('03', n);
    await call('/admin/staff', { method: 'POST', token: owner, body: { full_name: name, phone: p, password: 'nhanvien26', permissions } });
    return login(p, 'nhanvien26');
  };
  const guestOrder = (items, n, extra = {}) => call('/orders/guest', { method: 'POST', body: {
    receiver_name: `Khách Trả ${n}`, phone: phone('09', n), address: 'Số 1, đường Ngô Gia Tự, phường Tiền An', delivery_area: 'bac-ninh',
    payment_method: 'cod', items, ...extra } });
  const complete = async (id) => { for (const status of ['confirmed', 'shipping', 'completed']) await call(`/admin/orders/${id}/status`, { method: 'PATCH', token: owner, body: { status } }); };
  const adminOrder = async (id) => (await call('/admin/orders?limit=300', { token: owner })).data.orders.find((o) => o.id === id);

  /* ---------- Đơn web trừ Kho Bồ Sơn; Bồ Sơn hết → "chưa trừ kho", lệnh chuyển từ cửa hàng (01/12/2026) ---------- */
  const a = await make('Gạo bán ở cửa hàng', 0);
  const b = await make('Gạo bán ở kho', 50);
  await inv('/count', { method: 'POST', body: { warehouse: 'KH_NC', kind: 'opening', items: [{ product_id: a.id, counted: 30 }, { product_id: b.id, counted: 5 }] } });
  let r = await row(a.id);
  check('Bồ Sơn hết, cửa hàng còn 30: web vẫn thấy tổng 30, cảnh báo theo tổng (đủ hàng)', (await pub(a.id)).stock === 30 && r.status.code === 'ok', short(r));
  const viewer = await staff('Em Xem Kho', 1, ['inventory.view']);
  const seller = await staff('Em Bán Quầy', 2, ['retail.sell']);
  const accountant = await staff('Chị Kế Toán', 3, ['orders.view', 'orders.manage', 'inventory.view', 'inventory.transfer']);

  const mixed = await guestOrder([{ product_id: a.id, quantity: 2 }, { product_id: b.id, quantity: 3 }], 1);
  let ra = await row(a.id); const rb = await row(b.id);
  check('Món Bồ Sơn còn: trừ thẳng Bồ Sơn (47); món Bồ Sơn hết: không trừ, giữ chỗ 2 túi ở cửa hàng', mixed.status === 201 && ra.stock_bs === 0 && ra.stock_nc === 30 && ra.pending_bs === 2
    && rb.stock_bs === 47 && rb.stock_nc === 5, short({ s: mixed.status, m: mixed.data.message, ra, rb }));
  let o = await adminOrder(mixed.data.order?.id);
  check('Từng dòng của đơn web ghi kho Bồ Sơn', o?.warehouse === 'KH_BS' && o.items.every((i) => i.warehouse === 'KH_BS'), short(o?.items));
  check('Thẻ đơn báo: Bồ Sơn hết, chưa trừ 2 túi (10 kg), cửa hàng còn 150 kg; món đủ hàng không báo', o?.stock_warnings?.length === 1 && o.stock_warnings[0].pending === true
    && o.stock_warnings[0].product_name === a.name && o.stock_warnings[0].short === 2 && o.stock_warnings[0].short_kg === 10 && o.stock_warnings[0].other_kg === 150, short(o?.stock_warnings));
  check('Web trừ phần đang giữ (28)', (await pub(a.id)).stock === 28);
  const sell29 = await call('/retail/invoices', { method: 'POST', token: owner, body: { items: [{ product_id: a.id, quantity: 29 }] } });
  check('Quầy không bán phần đang giữ cho đơn web (còn bán được 28)', sell29.status === 400 && /chỉ còn 28/.test(sell29.data.message || '') && /đang giữ 2/.test(sell29.data.message || ''), short(sell29.data));
  await call(`/admin/orders/${o.id}/status`, { method: 'PATCH', token: owner, body: { status: 'confirmed' } });
  check('Chưa trừ đủ kho thì chưa giao (400)', (await call(`/admin/orders/${o.id}/status`, { method: 'PATCH', token: owner, body: { status: 'shipping' } })).status === 400);
  const noFulfil = await call(`/admin/inventory/orders/${o.id}/fulfill`, { method: 'POST', token: accountant, body: {} });
  check('Bấm "Trừ kho ngay" khi Bồ Sơn chưa có hàng: báo tạo lệnh chuyển (400)', noFulfil.status === 400 && /lệnh chuyển/.test(noFulfil.data.message || ''), short(noFulfil.data));

  const transfer = (token, body) => call('/admin/inventory/transfers', { method: 'POST', token, body });
  check('Chỉ xem kho / bán quầy không tạo được lệnh chuyển (403)', (await transfer(viewer, { from: 'KH_NC', to: 'KH_BS', order_id: o.id, items: [{ product_id: a.id, quantity: 2 }] })).status === 403
    && (await transfer(seller, { from: 'KH_NC', to: 'KH_BS', order_id: o.id, items: [{ product_id: a.id, quantity: 2 }] })).status === 403);
  const moved = await transfer(accountant, { from: 'KH_NC', to: 'KH_BS', order_id: o.id, items: [{ product_id: a.id, quantity: 2 }], note: 'Chuyển cho đơn' });
  check('Kế toán tạo lệnh chuyển Cửa hàng → Bồ Sơn gắn với đơn: cửa hàng trừ 2 (28), đang chuyển', moved.status === 201 && moved.data.transfer?.order_code === o.code
    && (await row(a.id)).stock_nc === 28 && (await row(a.id)).moving_to_bs === 2, short(moved.data.transfer));
  o = await adminOrder(o.id);
  check('Thẻ đơn hiện lệnh chuyển đang trên đường', o.stock_transfers?.[0]?.code === moved.data.transfer.code && o.stock_transfers[0].status === 'in_transit', short(o.stock_transfers));
  const got = await call(`/admin/inventory/transfers/${moved.data.transfer.id}/receive`, { method: 'POST', token: accountant, body: {} });
  ra = await row(a.id);
  check('Bồ Sơn nhận hàng: máy tự trừ cho đơn (Bồ Sơn 0, hết giữ chỗ, cửa hàng 28)', got.status === 200 && ra.stock_bs === 0 && ra.pending_bs === 0 && ra.stock_nc === 28, short({ s: got.status, ra }));
  o = await adminOrder(o.id);
  check('Thẻ đơn hết cảnh báo, dòng đơn hết "chưa trừ kho"', !o.stock_warnings?.length && o.items.every((i) => !i.pending_qty) && o.stock_transfers[0].status === 'received', short(o.stock_warnings));
  const ledger = (await inv(`/movements?product_id=${a.id}&warehouse=KH_BS&limit=50`)).data.movements;
  check('Nhật ký Bồ Sơn: nhận hàng theo lệnh (+2) rồi trừ cho đơn (−2) kèm mã đơn', ledger.some((m) => m.kind === 'transfer_in' && m.quantity === 2)
    && ledger.some((m) => m.kind === 'order' && m.quantity === -2 && m.ref_code === o.code && /DC\d{6}/.test(m.note || '')), short(ledger.slice(0, 3)));
  check('Trừ đủ rồi thì giao được', (await call(`/admin/orders/${o.id}/status`, { method: 'PATCH', token: owner, body: { status: 'shipping' } })).status === 200);

  // Nhập kho vào Bồ Sơn: tự trừ cho đơn đang chờ
  const second = await guestOrder([{ product_id: a.id, quantity: 1 }], 2);
  check('Đơn thứ hai: Bồ Sơn hết → chưa trừ 1 túi', second.status === 201 && (await row(a.id)).pending_bs === 1, short(second.data));
  const rec = await inv('/receipts', { method: 'POST', body: { kind: 'cong-gao', items: [{ product_id: a.id, quantity_bs: 5 }] } });
  check('Nhập 5 túi vào Bồ Sơn: tự trừ 1 cho đơn đang chờ (Bồ Sơn 4, hết giữ chỗ)', rec.status === 201 && (await row(a.id)).stock_bs === 4 && (await row(a.id)).pending_bs === 0, short(await row(a.id)));
  await call(`/admin/orders/${second.data.order.id}/status`, { method: 'PATCH', token: owner, body: { status: 'cancelled' } });
  check('Huỷ đơn đã trừ: hoàn về Bồ Sơn (5)', (await row(a.id)).stock_bs === 5);
  // Đơn chờ rồi huỷ: chỉ bỏ giữ chỗ
  await inv('/count', { method: 'POST', body: { warehouse: 'KH_BS', kind: 'count', items: [{ product_id: a.id, counted: 0 }] } });
  const third = await guestOrder([{ product_id: a.id, quantity: 3 }], 3);
  await call(`/admin/orders/${third.data.order.id}/status`, { method: 'PATCH', token: owner, body: { status: 'cancelled' } });
  check('Huỷ đơn còn chưa trừ kho: không hoàn gì, bỏ giữ chỗ', (await row(a.id)).stock_bs === 0 && (await row(a.id)).stock_nc === 28 && (await row(a.id)).pending_bs === 0);
  await call(`/admin/orders/${mixed.data.order.id}/status`, { method: 'PATCH', token: owner, body: { status: 'cancelled' } });
  check('Huỷ đơn đã giao đi: hàng đã trừ trả về Kho Bồ Sơn (a 2, b 50)', (await row(a.id)).stock_bs === 2 && (await row(b.id)).stock_bs === 50);
  const over = await guestOrder([{ product_id: a.id, quantity: 31 }], 4);
  check('Vượt tổng hai nơi (30): đơn web bị từ chối', over.status === 400, short(over.data));

  /* ---------- Thứ tự bảng tồn kho ---------- */
  const before = (await inv()).data.products.map((p) => p.id);
  const webBefore = (await call('/products')).data.products.map((p) => p.id);
  const wanted = [b.id, a.id, ...before.filter((id) => id !== a.id && id !== b.id)];
  const sorted = await inv('/order', { method: 'PUT', body: { ids: wanted } });
  check('Kéo thả thứ tự bảng tồn: lưu đúng thứ tự mới', sorted.status === 200 && JSON.stringify(sorted.data.products.map((p) => p.id)) === JSON.stringify(wanted));
  check('Thứ tự trên web không đổi', JSON.stringify((await call('/products')).data.products.map((p) => p.id)) === JSON.stringify(webBefore));
  check('Quyền xem kho không xếp thứ tự được (403)', (await call('/admin/inventory/order', { method: 'PUT', token: viewer, body: { ids: wanted } })).status === 403);

  /* ---------- Trả / đổi hàng đơn đã giao ---------- */
  const sale = await guestOrder([{ product_id: b.id, quantity: 4 }], 4);
  const saleId = sale.data.order.id;
  const early = await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner, body: { return_type: 'return', reason: 'Khách đổi ý', items: [{ order_item_id: 1, quantity: 1 }] } });
  check('Đơn chưa giao xong không trả hàng được (400)', early.status === 400, short(early.data));
  await complete(saleId);
  o = await adminOrder(saleId);
  const item = o.items[0];
  const stockBefore = (await row(b.id)).stock_bs;
  const closingBefore = (await call('/admin/closing?location=KH_BS', { token: owner })).data.figures.totals;
  const revBefore = (await call('/admin/revenue', { token: owner })).data;
  const sales = await staff('Em Bán Hàng', 2, ['orders.view', 'orders.create']);
  check('Nhân viên chỉ xem đơn không trả hàng được (403)', (await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: sales,
    body: { return_type: 'return', reason: 'Khách đổi ý', items: [{ order_item_id: item.id, quantity: 1 }] } })).status === 403);
  check('Thiếu lý do (400)', (await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: '', items: [{ order_item_id: item.id, quantity: 1 }] } })).status === 400);
  check('Trả nhiều hơn đã mua (400)', (await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: 'Khách đổi ý', items: [{ order_item_id: item.id, quantity: 5 }] } })).status === 400);
  const ret = await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: 'Gạo bị ẩm', refund_method: 'cash', items: [{ order_item_id: item.id, quantity: 1 }] } });
  check('Trả 1 túi, hoàn tiền mặt: mã phiếu TD, tiền hoàn = giá 1 túi', ret.status === 201 && /^TD\d{6}$/.test(ret.data.return?.code || '')
    && ret.data.return.refund_amount === item.price && ret.data.return.restock === true, short(ret.data));
  r = await row(b.id);
  const led = (await inv(`/movements?product_id=${b.id}&warehouse=KH_BS&limit=5`)).data.movements[0];
  check('Nhập lại kho đã xuất (Bồ Sơn) +1, nhật ký ghi "Khách trả hàng"', r.stock_bs === stockBefore + 1 && led.kind === 'order_return' && led.quantity === 1
    && led.ref_code === ret.data.return.code, short(led));
  o = await adminOrder(saleId);
  check('Thẻ đơn có phiếu trả và số đã trả của từng món', o.returns?.length === 1 && o.returns[0].code === ret.data.return.code && o.items[0].returned === 1);
  const closingAfter = (await call('/admin/closing?location=KH_BS', { token: owner })).data;
  check('Đóng ngày (kho): tiền mặt và doanh thu giảm đúng tiền hoàn, có dòng chi "Trả hàng đơn …"', closingAfter.figures.totals.cash === closingBefore.cash - item.price
    && closingAfter.figures.totals.revenue === closingBefore.revenue - item.price && closingAfter.figures.details.cash_out.some((x) => x.code === ret.data.return.code),
    short(closingAfter.figures.details.cash_out));
  const revAfter = (await call('/admin/revenue', { token: owner })).data;
  check('Doanh thu trừ tiền hoàn', revAfter.refunds === revBefore.refunds + item.price && revAfter.total.revenue === revBefore.total.revenue - item.price, short({ a: revAfter.refunds, b: revBefore.refunds }));
  const tooMuch = await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: 'Khách đổi ý', refund_method: 'transfer', refund_amount: o.total, items: [{ order_item_id: item.id, quantity: 1 }] } });
  check('Tổng tiền hoàn vượt tiền khách đã trả (400)', tooMuch.status === 400 && !!tooMuch.data.errors?.refund_amount, short(tooMuch.data));
  const stockMid = (await row(b.id)).stock_bs;
  const swap = await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'exchange', reason: 'Đổi bao bị rách', restock: false, items: [{ order_item_id: item.id, quantity: 1 }] } });
  check('Đổi hàng cùng loại, không nhập lại kho: không hoàn tiền, tồn giữ nguyên', swap.status === 201 && swap.data.return.refund_amount === 0
    && swap.data.return.refund_method === 'none' && (await row(b.id)).stock_bs === stockMid, short(swap.data));
  const toStore = await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: 'Khách trả bớt', refund_method: 'transfer', warehouse: 'KH_NC', items: [{ order_item_id: item.id, quantity: 2 }] } });
  check('Trả nốt 2 túi, hoàn chuyển khoản, nhập về cửa hàng', toStore.status === 201 && (await row(b.id)).stock_nc === 7, short(toStore.data));
  check('Đã trả / đổi hết 4 túi: không trả thêm được (400)', (await call(`/admin/orders/${saleId}/returns`, { method: 'POST', token: owner,
    body: { return_type: 'return', reason: 'Khách đổi ý', items: [{ order_item_id: item.id, quantity: 1 }] } })).status === 400);
  const transferRows = (await call('/admin/closing?location=KH_BS', { token: owner })).data.figures.details.transfers;
  check('Đóng ngày: hoàn chuyển khoản trừ ở bảng chuyển khoản', transferRows.some((x) => x.code === toStore.data.return.code && x.amount < 0), short(transferRows));
} finally {
  await app.close();
}
console.log(results.join('\n'));
const failed = results.filter((x) => x.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} đạt`);
process.exit(failed ? 1 : 0);
