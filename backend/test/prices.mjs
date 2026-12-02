// Bảng giá (30/11/2026): giá lẻ = giá web, giá buôn theo bậc kg/tháng, bậc của khách buôn, nhật ký thay đổi giá.
// Cách chạy: node test/prices.mjs — tự dựng máy chủ và cơ sở dữ liệu riêng.
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (value) => String(JSON.stringify(value)).slice(0, 400);

const app = await fixture();
const { call } = app;
const login = async (identifier, password) => (await call('/auth/login', { method: 'POST', body: { identifier, password } })).data.token;
try {
  const owner = await login(app.env.ADMIN_EMAIL, app.env.ADMIN_PASSWORD);
  const suffix = `6${String(Date.now() % 1e6).padStart(6, '0')}`;
  const phone = (p, n) => `${p}${suffix}${n}`;
  const staff = async (name, n, permissions) => {
    const p = phone('03', n);
    await call('/admin/staff', { method: 'POST', token: owner, body: { full_name: name, phone: p, password: 'nhanvien26', permissions } });
    return login(p, 'nhanvien26');
  };
  const make = async (name, price, unit, weight) => (await call('/admin/products', {
    method: 'POST', token: owner, body: { name: `${name} ${suffix}`, price, cost_price: 1000, unit, weight_kg: weight, stock: 5000 },
  })).data.product;
  const bao = await make('Gạo Bao Buôn', 400000, 'bao 25kg', 25);
  const tui = await make('Gạo Túi Lẻ', 100000, 'túi 5kg', 5);

  const accountant = await staff('Chị Kế Toán Giá', 1, ['orders.view', 'orders.manage', 'orders.create', 'prices.manage']);
  const sales = await staff('Em Bán Hàng Giá', 2, ['orders.view', 'orders.create']);
  const shipper = await staff('Anh Giao Giá', 3, ['delivery']);

  /* ---------- Xem bảng giá ---------- */
  let sheet = await call('/admin/prices', { token: sales });
  const tiers = sheet.data.tiers || [];
  check('Bảng giá có 3 bậc mặc định: Buôn bậc 1 / 2 / 3 từ 100 / 500 / 1.000 kg mỗi tháng', tiers.length === 3 && tiers.map((t) => t.min_kg).join() === '100,500,1000'
    && tiers.map((t) => t.name).join() === 'Buôn bậc 1 (nhà hàng),Buôn bậc 2 (đại lý),Buôn bậc 3', short(tiers));
  const [t1, t2, t3] = tiers;
  const rowOf = (s, id) => s.data.products.find((p) => p.id === id);
  check('Nhân viên tạo đơn xem được bảng giá (không sửa được, không thấy giá vốn)', sheet.status === 200 && sheet.data.can_edit === false
    && !JSON.stringify(sheet.data).includes('cost_price') && rowOf(sheet, bao.id)?.price === 400000);
  check('Chưa đặt giá bậc: giá áp dụng của mọi bậc = giá lẻ', rowOf(sheet, bao.id).tier_effective[t3.id] === 400000 && rowOf(sheet, bao.id).tier_prices[t1.id] === null);
  check('Nhân viên giao hàng không xem bảng giá (403)', (await call('/admin/prices', { token: shipper })).status === 403);
  check('Chưa đăng nhập không xem bảng giá (401)', (await call('/admin/prices')).status === 401);

  /* ---------- Sửa giá ---------- */
  const save = (token, changes, note) => call('/admin/prices', { method: 'PUT', token, body: { changes, ...(note ? { note } : {}) } });
  check('Không có quyền Bảng giá thì không sửa được (403)', (await save(sales, [{ product_id: bao.id, price: 1 }])).status === 403);
  const saved = await save(accountant, [
    { product_id: bao.id, price: 420000, tiers: [{ tier_id: t1.id, price: 400000 }, { tier_id: t2.id, price: 390000 }, { tier_id: t3.id, price: 375000 }] },
    { product_id: tui.id, tiers: [{ tier_id: t1.id, price: 92000 }] },
  ], 'Giá tháng 12');
  check('Kế toán lưu giá lẻ + giá 3 bậc trong một lần', saved.status === 200 && saved.data.saved === 5, short(saved.data));
  check('Đổi giá lẻ là đổi giá web ngay', (await call(`/products/${bao.id}`)).data.product.price === 420000);
  sheet = saved;
  check('Bậc cao chưa đặt giá thì lấy giá bậc thấp hơn gần nhất', rowOf(sheet, tui.id).tier_effective[t3.id] === 92000 && rowOf(sheet, tui.id).tier_effective[t2.id] === 92000);
  check('Lưu lại đúng giá cũ thì không ghi gì thêm', (await save(accountant, [{ product_id: bao.id, price: 420000 }])).data.saved === 0);
  check('Giá 0 / âm bị từ chối (400)', (await save(accountant, [{ product_id: bao.id, price: 0 }])).status === 400);
  // Giá gạch (khuyến mãi) phải cao hơn giá bán: cả lô không lưu gì
  await call(`/admin/products/${tui.id}`, { method: 'PUT', token: owner, body: { original_price: 110000 } });
  const bad = await save(accountant, [{ product_id: bao.id, price: 430000 }, { product_id: tui.id, price: 120000 }]);
  check('Giá lẻ cao hơn giá gạch bị từ chối, cả lô không lưu', bad.status === 400 && /giá gạch/.test(bad.data.message)
    && (await call(`/products/${bao.id}`)).data.product.price === 420000, short(bad.data));

  /* ---------- Nhật ký ---------- */
  await call(`/admin/products/${tui.id}`, { method: 'PUT', token: owner, body: { price: 105000 } });
  let log = (await call('/admin/prices/log', { token: accountant })).data.entries;
  const retailBao = log.find((e) => e.kind === 'retail' && e.product_id === bao.id);
  check('Nhật ký: giá lẻ cũ → mới, người sửa, ghi chú', retailBao?.old_value === 400000 && retailBao.new_value === 420000 && retailBao.actor_name === 'Chị Kế Toán Giá' && retailBao.note === 'Giá tháng 12', short(retailBao));
  check('Nhật ký: giá bậc ghi tên bậc, giá cũ trống → giá mới', log.some((e) => e.kind === 'tier' && e.product_id === bao.id && e.tier_name === t3.name && e.old_value === null && e.new_value === 375000));
  check('Sửa giá ở trang Sản phẩm cũng vào nhật ký giá', log.some((e) => e.kind === 'retail' && e.product_id === tui.id && e.source === 'san-pham' && e.new_value === 105000), short(log.slice(0, 3)));
  check('Lọc nhật ký theo loại gạo', (await call(`/admin/prices/log?product_id=${tui.id}`, { token: accountant })).data.entries.every((e) => e.product_id === tui.id));

  /* ---------- Mốc bậc ---------- */
  const tierSave = await call('/admin/prices/tiers', { method: 'PUT', token: accountant, body: { tiers: [
    { id: t1.id, name: t1.name, min_kg: 100 }, { id: t2.id, name: t2.name, min_kg: 300 }, { id: t3.id, name: t3.name, min_kg: 1000 },
  ] } });
  check('Sửa mốc Buôn bậc 2 thành từ 300 kg/tháng', tierSave.status === 200 && tierSave.data.tiers.find((t) => t.id === t2.id)?.min_kg === 300, short(tierSave.data));
  check('Hai bậc trùng mốc bị từ chối (400)', (await call('/admin/prices/tiers', { method: 'PUT', token: accountant, body: { tiers: [
    { id: t1.id, name: 'A', min_kg: 100 }, { id: t2.id, name: 'B', min_kg: 100 }] } })).status === 400);
  log = (await call('/admin/prices/log?kind=tier_rule', { token: accountant })).data.entries;
  check('Nhật ký ghi đổi mốc bậc', log.some((e) => /5 tạ\/tháng|500 kg → 300 kg/.test(e.detail || '')), short(log));

  /* ---------- Khách buôn theo bậc ---------- */
  const custPhone = phone('09', 1);
  const ws = (await call('/admin/wholesale', { method: 'POST', token: owner, body: { company: 'Bếp Ăn Bậc Giá', contact_name: 'Anh Bậc', phone: custPhone } })).data.customer;
  const order = (items) => call('/admin/orders', { method: 'POST', token: sales, body: {
    receiver_name: 'Anh Bậc', phone: custPhone, home_delivery: true, address: 'KCN Quế Võ, Bắc Ninh', payment_method: 'cod',
    customer_type: 'wholesale', wholesale_customer_id: ws.id, items } });
  const lineOf = (o, id) => o?.items?.find((i) => i.product_id === id);
  // 30/11/2026: bậc do kế toán xếp tay, máy KHÔNG tự cộng dồn kg.
  let info = (await call(`/admin/wholesale/${ws.id}`, { token: sales })).data;
  check('Khách buôn mới: chưa xếp bậc (giá lẻ)', info.tier === null && info.tier_prices.length === 0, short(info));
  const first = await order([{ product_id: bao.id, quantity: 40 }]);   // 1.000 kg
  check('Chưa xếp bậc: tính giá lẻ 420.000 dù mua nhiều', first.status === 201 && lineOf(first.data.order, bao.id)?.price === 420000, short(first.data));
  info = (await call(`/admin/wholesale/${ws.id}`, { token: sales })).data;
  check('Mua 1.000 kg vẫn chưa tự lên bậc (kế toán xếp tay)', info.tier === null, short(info));
  check('Nhân viên bán hàng không xếp bậc được (403)', (await call(`/admin/prices/customers/${ws.id}`, { method: 'PUT', token: sales, body: { price_tier_id: t1.id } })).status === 403);
  const set1 = await call(`/admin/prices/customers/${ws.id}`, { method: 'PUT', token: accountant, body: { price_tier_id: t1.id } });
  check('Kế toán xếp khách vào Buôn bậc 1', set1.status === 200 && set1.data.customer.price_tier_id === t1.id && set1.data.customer.tier_name === 'Buôn bậc 1 (nhà hàng)', short(set1.data));
  info = (await call(`/admin/wholesale/${ws.id}`, { token: sales })).data;
  check('Form tạo đơn nhận bậc và giá bậc của khách', info.tier?.id === t1.id && info.tier_prices.find((x) => x.product_id === bao.id)?.price === 400000, short(info));
  const second = await order([{ product_id: bao.id, quantity: 1 }, { product_id: tui.id, quantity: 2 }]);
  check('Đơn tính giá bậc 1 (bao 400.000, túi 92.000)', lineOf(second.data.order, bao.id)?.price === 400000 && lineOf(second.data.order, tui.id)?.price === 92000, short(second.data.order?.items));
  await call(`/admin/prices/customers/${ws.id}`, { method: 'PUT', token: accountant, body: { price_tier_id: t2.id } });
  const third = await order([{ product_id: bao.id, quantity: 1 }, { product_id: tui.id, quantity: 1, price: 90000 }]);
  check('Bậc 2: bao 390.000; giá nhân viên sửa tay vẫn được giữ', lineOf(third.data.order, bao.id)?.price === 390000 && lineOf(third.data.order, tui.id)?.price === 90000, short(third.data.order?.items));
  // Giá riêng cố định của khách đè lên giá bậc
  await call(`/admin/wholesale/${ws.id}/prices`, { method: 'PUT', token: owner, body: { prices: [{ product_id: bao.id, price: 380000 }] } });
  const fourth = await order([{ product_id: bao.id, quantity: 1 }]);
  check('Giá riêng cố định của khách đè lên giá bậc', lineOf(fourth.data.order, bao.id)?.price === 380000, short(fourth.data.order?.items));
  await call(`/admin/wholesale/${ws.id}/prices`, { method: 'PUT', token: owner, body: { prices: [{ product_id: bao.id, price: null }] } });
  await call(`/admin/prices/customers/${ws.id}`, { method: 'PUT', token: accountant, body: { price_tier_id: t3.id } });
  const fifth = await order([{ product_id: bao.id, quantity: 1 }]);
  check('Bậc 3: bao 375.000', lineOf(fifth.data.order, bao.id)?.price === 375000, short(fifth.data.order?.items));
  const list = (await call('/admin/prices/customers', { token: accountant })).data.customers;
  check('Danh sách khách buôn kèm bậc đã xếp, không có số kg tự cộng', list.some((c) => c.id === ws.id && c.tier_name === 'Buôn bậc 3') && !JSON.stringify(list).includes('month_kg'), short(list));
  const tierLog = (await call('/admin/prices/log?kind=customer_tier', { token: accountant })).data.entries;
  check('Nhật ký ghi đổi bậc của khách (Giá lẻ → Buôn bậc 1 …)', tierLog.some((e) => /Bếp Ăn Bậc Giá: Giá lẻ → Buôn bậc 1 \(nhà hàng\)/.test(e.detail)) && tierLog.some((e) => /Buôn bậc 2 \(đại lý\) → Buôn bậc 3/.test(e.detail)), short(tierLog));
  await call(`/admin/prices/customers/${ws.id}`, { method: 'PUT', token: accountant, body: { price_tier_id: null } });
  const sixth = await order([{ product_id: bao.id, quantity: 1 }]);
  check('Bỏ bậc (về giá lẻ): tính lại giá lẻ', lineOf(sixth.data.order, bao.id)?.price === 420000, short(sixth.data.order?.items));

  /* ---------- Khách lẻ / web không bị ảnh hưởng bởi giá buôn ---------- */
  const retail = await call('/orders/guest', { method: 'POST', body: { receiver_name: 'Khách Lẻ', phone: phone('09', 2), address: 'Số 1 Ngô Gia Tự, Tiền An',
    delivery_area: 'bac-ninh', payment_method: 'cod', items: [{ product_id: bao.id, quantity: 1 }] } });
  check('Khách tự đặt trên web trả giá lẻ mới (420.000)', retail.status === 201 && retail.data.order.items?.[0]?.price === 420000, short(retail.data));
  check('Bỏ giá bậc (để trống) thì quay về giá bậc thấp hơn', (await save(accountant, [{ product_id: bao.id, tiers: [{ tier_id: t3.id, price: null }] }])).data.products
    .find((p) => p.id === bao.id).tier_effective[t3.id] === 390000);
} finally {
  await app.close();
}
console.log(results.join('\n'));
const failed = results.filter((x) => x.startsWith('FAIL')).length;
console.log(`\n${failed ? 'FAIL' : 'PASS'} ${results.length - failed}/${results.length} đạt`);
process.exit(failed ? 1 : 0);
