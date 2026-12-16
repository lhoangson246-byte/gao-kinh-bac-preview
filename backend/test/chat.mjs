// Khung chat tư vấn cho khách (12/12/2026): POST /api/chat.
//  - Chưa có ANTHROPIC_API_KEY → chế độ cơ bản (trả lời theo từ khoá, gợi ý hàng khớp tên).
//  - Có khoá → gọi Claude; ở đây dùng máy chủ Anthropic GIẢ trên máy (ANTHROPIC_BASE_URL), không tốn tiền,
//    để kiểm lời nhắc không chứa giá nhập / tồn chính xác, mã [[sp:ID]] lạ bị bỏ, hạn mức ngày, lỗi → cơ bản.
// Cách chạy: node test/chat.mjs (thêm TEST_TURSO=1 để chạy qua Turso giả).
import http from 'node:http';
import { once } from 'node:events';
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (v) => String(JSON.stringify(v)).slice(0, 400);
const ask = (call, text, extra = {}) => call('/chat', { method: 'POST', body: { messages: [{ role: 'user', content: text }], ...extra } });

/* ---------- 1. Chế độ cơ bản ---------- */
let app = await fixture({ ANTHROPIC_API_KEY: '', CHAT_MODEL: '' });
try {
  const { call } = app;
  const ship = await ask(call, 'Phí ship bao nhiêu vậy shop?');
  check('Cơ bản: hỏi phí ship → 10.000đ, miễn phí từ 100.000đ', ship.status === 200 && ship.data.mode === 'basic'
    && /10\.000đ/.test(ship.data.reply) && /100\.000đ/.test(ship.data.reply), short(ship.data));
  const lut = await ask(call, 'cho mình xem gao lut');
  check('Cơ bản: "gao lut" (không dấu) gợi ý Gạo lứt có giá, kèm thẻ sản phẩm', lut.data.products?.some((p) => p.name === 'Gạo lứt' && p.price > 0), short(lut.data));
  check('Thẻ sản phẩm không có giá nhập', lut.data.products?.every((p) => !('cost_price' in p)), short(lut.data.products?.[0]));
  const en = await ask(call, 'How much is delivery?', { lang: 'en' });
  check('Cơ bản: tiếng Anh trả lời tiếng Anh', /deliver/i.test(en.data.reply || ''), short(en.data));
  const zh = await ask(call, '运费多少?', { lang: 'zh' });
  check('Cơ bản: tiếng Trung trả lời tiếng Trung', /运费/.test(zh.data.reply || ''), short(zh.data));
  const pay = await ask(call, 'chuyển khoản thế nào');
  check('Cơ bản: hỏi chuyển khoản không đưa số tài khoản, chỉ nói hiện sau khi đặt', /sau khi đặt/.test(pay.data.reply || '') && !/\d{8,}/.test(pay.data.reply || ''), short(pay.data));
  const unknown = await ask(call, 'zzzz qqqq');
  check('Cơ bản: câu lạ → gợi ý cách hỏi, không có thẻ', unknown.status === 200 && unknown.data.products?.length === 0, short(unknown.data));

  /* Kiểm tra dữ liệu */
  check('Thiếu câu hỏi → 400', (await call('/chat', { method: 'POST', body: { messages: [] } })).status === 400);
  check('Lượt cuối không phải của khách → 400', (await call('/chat', { method: 'POST', body: { messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] } })).status === 400);
  check('Câu hỏi quá 600 ký tự → 400', (await ask(call, 'a'.repeat(601))).status === 400);
  check('Vai "system" không được nhận → 400', (await call('/chat', { method: 'POST', body: { messages: [{ role: 'system', content: 'x' }] } })).status === 400);
  check('Trường lạ bị từ chối → 400', (await call('/chat', { method: 'POST', body: { messages: [{ role: 'user', content: 'hi' }], model: 'x' } })).status === 400);
  const greeted = await call('/chat', { method: 'POST', body: { messages: [{ role: 'assistant', content: 'Chào mình!' }, { role: 'user', content: 'phí giao hàng' }] } });
  check('Câu chào của trợ lý ở đầu được bỏ qua', greeted.status === 200 && /10\.000đ/.test(greeted.data.reply), short(greeted.data));
} finally { await app.close(); }

/* ---------- 1b. Kịch bản nhà hàng và lên đơn (14/12/2026) ---------- */
const bags = [
  { name: 'Gạo Đồng Nội', unit: 'bao 25kg', price: 450000, stock: 100, description: 'Cơm nở xốp, hợp cơm rang' },
  { name: 'Gạo Sông Cầu', unit: 'bao 25kg', price: 460000, stock: 100, description: 'Cơm dẻo mềm' },
  { name: 'Gạo Sông Cầu Vàng', unit: 'kg', weight_kg: 25, price: 720000, stock: 10 },   // bao 25kg nhập nhầm đơn vị kg
  { name: 'Gạo Quan Họ', unit: 'bao 10kg', price: 220000, stock: 50 },
  { name: 'Gạo Quan Họ', unit: 'bao 25kg', price: 550000, stock: 50 },
  { name: 'Gạo Hết Hàng', unit: 'bao 25kg', price: 400000, stock: 0 },
  { name: 'Đậu Đen Lòng Xanh', unit: 'bao 25kg', price: 900000, stock: 20 },
];
const makeBags = async (call, env) => {
  const token = (await call('/auth/login', { method: 'POST', body: { identifier: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD } })).data.token;
  const made = [];
  for (const p of bags) made.push((await call('/admin/products', { method: 'POST', token, body: { cost_price: 100000, ...p } })).data.product);
  return made;
};
const talk = (call, ...said) => call('/chat', { method: 'POST', body: { messages: said.flatMap((content, i) => (i ? [{ role: 'assistant', content: 'Dạ' }] : []).concat({ role: 'user', content })) } }).then((r) => r.data);
const picked = (r) => (r.products || []).filter((p) => p.suggested_quantity).map((p) => `${p.name} (${p.pack}) x${p.suggested_quantity}`).join('; ');
app = await fixture({ ANTHROPIC_API_KEY: '', CHAT_MODEL: '' });
try {
  const { call } = app;
  const made = await makeBags(call, app.env);
  check('Tạo đủ hàng để thử', made.every((p) => p?.id), short(made));

  const inn = await talk(call, 'Gạo cho nhà hàng, quán ăn (bao 25kg)');
  check('Nhà hàng → gợi ý bao 25kg còn hàng, có hỏi kiểu cơm, có nút chat nhân viên', inn.products.length >= 3 && inn.products.every((p) => p.pack === 'bao 25kg' && p.stock > 0) && /dẻo mềm hay nở xốp/.test(inn.reply) && inn.handoff === true && inn.draft === false, short(inn));
  check('Nhà hàng: không gợi ý đậu, hàng hết, bao 10kg', !inn.products.some((p) => /Đậu|Hết Hàng/.test(p.name)), short(inn.products.map((p) => p.name)));
  check('Bao nhập đơn vị "kg" hiện đúng "bao 25kg"', inn.products.some((p) => p.name === 'Gạo Sông Cầu Vàng' && p.pack === 'bao 25kg'), short(inn.products.map((p) => [p.name, p.pack])));
  const puffy = await talk(call, 'mình mua cho quán cơm', 'cần loại nở xốp');
  check('Nhớ khách là quán: "nở xốp" → đúng loại có ghi nở xốp', puffy.products.length === 1 && puffy.products[0].name === 'Gạo Đồng Nội', short(puffy.products.map((p) => p.name)));
  const cheap = await talk(call, 'nhà hàng mình', 'loại nào rẻ nhất');
  check('Nhớ khách là quán: "rẻ nhất" → xếp theo giá mỗi kg', cheap.products[0]?.name === 'Gạo Đồng Nội', short(cheap.products.map((p) => p.name)));
  const ship = await talk(call, 'quán em lấy gạo có ship không');
  check('Hỏi gạo cho quán kèm phí giao → trả lời cả hai', /10\.000đ/.test(ship.reply) && ship.products.length > 0, short(ship));

  const order = await talk(call, 'Lấy cho chị 5 bao gạo đồng nội và 2 bao sông cầu');
  check('"5 bao … và 2 bao …" → đơn nháp đúng loại, đúng số', order.draft === true && picked(order) === 'Gạo Đồng Nội (bao 25kg) x5; Gạo Sông Cầu (bao 25kg) x2', picked(order));
  check('Không dấu, chữ số viết bằng chữ: "hai bao dong noi"', picked(await talk(call, 'cho em hai bao dong noi')) === 'Gạo Đồng Nội (bao 25kg) x2');
  check('"100kg gạo đồng nội" → 4 bao 25kg', picked(await talk(call, 'lấy 100kg gạo đồng nội')) === 'Gạo Đồng Nội (bao 25kg) x4');
  check('Cùng một loại nhắc hai lần → cộng lại', picked(await talk(call, '2 bao đồng nội, 3 bao đồng nội')) === 'Gạo Đồng Nội (bao 25kg) x5');
  const two = await talk(call, 'lấy 3 bao quan họ');
  check('Có hai cỡ bao → hỏi lại, không tự chọn; điền sẵn số lượng', two.draft === false && two.products.length === 2 && two.products.every((p) => p.hint_quantity === 3 && !p.suggested_quantity), short(two));
  check('Nói rõ cỡ → chọn đúng cỡ', picked(await talk(call, 'lấy 3 bao quan họ 10kg')) === 'Gạo Quan Họ (bao 10kg) x3');
  check('Khách là quán → "3 bao quan họ" hiểu là bao 25kg', picked(await talk(call, 'mình mở quán phở', 'lấy 3 bao quan họ')) === 'Gạo Quan Họ (bao 25kg) x3');
  const much = await talk(call, 'lấy 500 bao đồng nội');
  check('Quá số hàng sẵn → không tự giảm số, mời chat nhân viên', much.draft === false && much.handoff === true && much.products.length === 0, short(much));
  const part = await talk(call, '2 bao đồng nội, 3 bao xyzabc');
  check('Có món không nhận ra → vẫn lên món kia và nói rõ', part.draft === true && /chưa nhận ra/.test(part.reply), short(part));
  const price = await talk(call, 'gạo đồng nội 25kg giá bao nhiêu');
  check('Hỏi giá thì không tự lên đơn', price.draft === false && price.products.length === 1 && price.products[0].name === 'Gạo Đồng Nội', short(price));
  for (const text of ['giá sỉ thế nào', 'cho gặp nhân viên', 'giao thiếu hàng rồi', 'xuất hoá đơn giúp', 'can I talk to a real person', '我要投诉']) {
    const r = await talk(call, text);
    check(`"${text}" → mời chat với nhân viên`, r.handoff === true && r.products.length === 0, short(r));
  }
  check('Không lộ giá nhập trong mọi thẻ', ![inn, order, two, price].some((r) => /cost_price/.test(JSON.stringify(r))));
  const today = await call('/news/gia-gao-hom-nay');
  check('Trang giá gạo: bao nhập đơn vị "kg" cũng ghi đúng "bao 25kg"', /"name":"Gạo Sông Cầu Vàng","unit":"bao 25kg"/.test(JSON.stringify(today.data)), short(today.data));
} finally { await app.close(); }

/* ---------- 1c. Hỏi giá buôn (phiên riêng để không chạm giới hạn số câu) ---------- */
app = await fixture({ ANTHROPIC_API_KEY: '', CHAT_MODEL: '' });
try {
  const { call } = app;
  await makeBags(call, app.env);
  const bulk = await talk(call, 'báo giá buôn gạo đồng nội bao 25kg');
  check('Hỏi giá buôn một loại → cho giá bán lẻ trên web, giá buôn để nhân viên báo', bulk.handoff === true && bulk.draft === false && bulk.products.length === 1 && bulk.products[0].price === 450000 && /giá bán lẻ/.test(bulk.reply) && !/wholesale|tier/.test(JSON.stringify(bulk.products)), short(bulk));
} finally { await app.close(); }

/* ---------- 2. Chế độ AI với máy chủ Anthropic giả ---------- */
const seen = [];
let behaviour = 'ok';
let script = null;      // câu trả lời AI đặt sẵn cho bài kiểm lên đơn
const fake = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body || '{}') });
  res.setHeader('content-type', 'application/json');
  if (behaviour === 'error') { res.statusCode = 529; return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'busy' } })); }
  const parsed = JSON.parse(body);
  const ids = [...parsed.system.map((b) => b.text).join('\n').matchAll(/\[\[sp:(\d+)\]\][^\n|]*\| (\d[\d.]*)đ[^\n]*còn hàng/g)].map((m) => m[1]);
  const text = script ? script(ids) : behaviour === 'refusal' ? '' : `Dạ em gợi ý [[sp:${ids[0]}]] và [[sp:${ids[1]}]] ạ. [[sp:999999]]`;
  res.end(JSON.stringify({
    id: 'msg_test', type: 'message', role: 'assistant', model: parsed.model,
    content: text ? [{ type: 'text', text }] : [], stop_reason: behaviour === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  }));
});
fake.listen(0, '127.0.0.1');
await once(fake, 'listening');
app = await fixture({ ANTHROPIC_API_KEY: 'sk-test-not-real', ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`, CHAT_DAILY_LIMIT: '3', CHAT_MODEL: '' });
try {
  const { call } = app;
  const r = await call('/chat', { method: 'POST', body: { lang: 'en', messages: [{ role: 'assistant', content: 'Hello!' }, { role: 'user', content: 'Which rice is soft?' }] } });
  const req0 = seen[0]?.body || {};
  const prompt = (req0.system || []).map((b) => b.text).join('\n');
  check('AI: trả lời chế độ ai, 2 thẻ sản phẩm thật, mã lạ 999999 bị bỏ', r.status === 200 && r.data.mode === 'ai' && r.data.products?.length === 2 && !/\[\[|999999/.test(r.data.reply), short(r.data));
  check('AI: mã [[sp:ID]] trong chữ được thay bằng tên hàng', r.data.products?.every((p) => r.data.reply.includes(p.name)), r.data.reply);
  check('AI: gọi mô hình claude-opus-5-5, effort low, có fallbacks mặc định', req0.model === 'claude-opus-5-5' && req0.output_config?.effort === 'low' && req0.fallbacks === 'default'
    && /server-side-fallback-2026-07-01/.test(seen[0]?.headers['anthropic-beta'] || ''), short({ model: req0.model, oc: req0.output_config, fb: req0.fallbacks, beta: seen[0]?.headers['anthropic-beta'] }));
  check('AI: lời nhắc có giá bán, phí giao 10.000đ, đánh dấu còn hàng', /250\.000đ/.test(prompt) && /10\.000đ/.test(prompt) && /còn hàng/.test(prompt), prompt.slice(0, 300));
  check('AI: lời nhắc KHÔNG có giá nhập / số tồn / số tài khoản', !/cost_price|giá nhập \d|stock_bs|tồn \d/i.test(prompt) && !/\b\d{9,}\b/.test(prompt.replace(/0\d{3}\.\d{3}\.\d{3}/g, '')), prompt.slice(-300));
  check('AI: phần danh mục được đánh dấu lưu đệm; ghi chú ngôn ngữ nằm sau', req0.system?.[1]?.cache_control?.type === 'ephemeral' && /English/.test(req0.system?.[2]?.text || ''), short(req0.system?.map((b) => [b.text.slice(0, 20), b.cache_control])));
  check('AI: câu chào của trợ lý ở đầu không gửi đi, lượt đầu là của khách', req0.messages?.[0]?.role === 'user' && req0.messages.length === 1, short(req0.messages));
  check('AI: khoá API không lộ ra câu trả lời', !JSON.stringify(r.data).includes('sk-test'));

  behaviour = 'refusal';
  const refused = await ask(call, 'phí ship');
  check('AI từ chối (refusal) → khách vẫn nhận trả lời cơ bản', refused.data.mode === 'basic' && /10\.000đ/.test(refused.data.reply), short(refused.data));
  behaviour = 'error';
  const failed = await ask(call, 'gạo lứt');
  check('Dịch vụ AI lỗi → trả lời cơ bản, không lỗi máy chủ', failed.status === 200 && failed.data.mode === 'basic', short(failed.data));
  behaviour = 'ok';
  const before = seen.length;
  const capped = await ask(call, 'phí ship');
  check('Hết hạn mức ngày (CHAT_DAILY_LIMIT=3) → chế độ cơ bản, không gọi AI nữa', capped.data.mode === 'basic' && seen.length === before, short({ capped: capped.data, calls: seen.length - before }));
} finally { await app.close(); fake.close(); }

/* ---------- 3. AI lên đơn và chuyển nhân viên ---------- */
fake.listen(0, '127.0.0.1');
await once(fake, 'listening');
app = await fixture({ ANTHROPIC_API_KEY: 'sk-test-not-real', ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`, CHAT_DAILY_LIMIT: '50', CHAT_MODEL: '' });
try {
  const { call } = app;
  const made = await makeBags(call, app.env);
  const id = (name, unit) => made.find((p) => p.name === name && (!unit || p.unit === unit)).id;
  script = () => `Dạ em lên 5 bao [[sp:${id('Gạo Đồng Nội')} x5]] và [[sp:${id('Gạo Sông Cầu')}]] để mình tham khảo ạ.`;
  const ok = await talk(call, 'quán lấy 5 bao đồng nội');
  const prompt = (seen.at(-1).body.system || []).map((b) => b.text).join('\n');
  check('AI: [[sp:ID x5]] → đơn nháp 5 bao; mã không có số chỉ là gợi ý', ok.mode === 'ai' && ok.draft === true && picked(ok) === 'Gạo Đồng Nội (bao 25kg) x5' && ok.products.length === 2 && !/\[\[/.test(ok.reply), short(ok));
  check('AI: lời nhắc có kịch bản nhà hàng, ghi "bao lớn", quy cách đúng cho bao nhập "kg"', /Kịch bản khách nhà hàng/.test(prompt) && /Gạo Đồng Nội \| 450\.000đ\/bao 25kg \| bao lớn/.test(prompt) && /Gạo Sông Cầu Vàng \| 720\.000đ\/bao 25kg/.test(prompt), prompt.match(/.*Sông Cầu Vàng.*/)?.[0]);
  check('AI: đậu và bao 10kg không bị ghi "bao lớn"', !/Đậu Đen Lòng Xanh[^\n]*bao lớn/.test(prompt) && !/Quan Họ \| 220[^\n]*bao lớn/.test(prompt));
  script = () => `Dạ [[sp:${id('Gạo Đồng Nội')} x9999]] ạ.`;
  const over = await talk(call, 'lấy 9999 bao');
  check('AI viết số lượng quá tồn kho → bỏ số, mời chat nhân viên', over.draft === false && over.handoff === true && !over.products[0]?.suggested_quantity, short(over));
  script = () => 'Dạ giá sỉ để nhân viên báo mình ạ. [[nhanvien]]';
  const staff = await talk(call, 'giá sỉ?');
  check('AI: [[nhanvien]] → hiện nút chat nhân viên, không lộ mã ra chữ', staff.handoff === true && !/nhanvien/.test(staff.reply), short(staff));

  /* Khách gửi ảnh (16/12/2026) */
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const send = (messages) => call('/chat', { method: 'POST', body: { lang: 'vi', messages } });
  script = () => 'Dạ hạt trong ảnh dài và trong ạ.';
  const looked = await send([
    { role: 'user', content: 'ảnh 1', image }, { role: 'assistant', content: 'dạ' }, { role: 'user', content: '', image }, { role: 'assistant', content: 'dạ' }, { role: 'user', content: 'gạo này là gì', image },
  ]);
  const turns = seen.at(-1).body.messages;
  const pictures = turns.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((b) => b.type === 'image') : []));
  check('AI: ảnh gửi kèm đúng dạng, chỉ hai ảnh mới nhất', looked.data.mode === 'ai' && pictures.length === 2 && turns[0].content === 'ảnh 1' && turns.at(-1).content[0].source.media_type === 'image/png' && turns.at(-1).content[0].source.data === image && turns.at(-1).content.at(-1).text === 'gạo này là gì', short(turns));
  check('AI: tệp giả ảnh bị từ chối; trợ lý không được kèm ảnh', (await send([{ role: 'user', content: 'x', image: Buffer.from('khong phai anh').toString('base64') }])).status === 400
    && (await send([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b', image }, { role: 'user', content: 'c' }])).status === 200 && seen.at(-1).body.messages.every((m) => typeof m.content === 'string'));
} finally { await app.close(); fake.close(); }

/* ---------- 4. Chưa bật AI mà khách gửi ảnh ---------- */
app = await fixture({ ANTHROPIC_API_KEY: '', CHAT_MODEL: '' });
try {
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const sendPhoto = (lang) => app.call('/chat', { method: 'POST', body: { lang, messages: [{ role: 'user', content: '', image }] } });
  const basic = await sendPhoto('vi');
  check('Chưa bật AI: nhận ảnh, nói thật và mời chuyển cho nhân viên', basic.status === 200 && basic.data.mode === 'basic' && basic.data.handoff === true && /nhân viên/.test(basic.data.reply), short(basic.data));
  check('Câu trả lời theo ngôn ngữ của khách', /staff/.test((await sendPhoto('en')).data.reply) && /店员/.test((await sendPhoto('zh')).data.reply));
} finally { await app.close(); }

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
