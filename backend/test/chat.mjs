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

/* ---------- 2. Chế độ AI với máy chủ Anthropic giả ---------- */
const seen = [];
let behaviour = 'ok';
const fake = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body || '{}') });
  res.setHeader('content-type', 'application/json');
  if (behaviour === 'error') { res.statusCode = 529; return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'busy' } })); }
  const parsed = JSON.parse(body);
  const ids = [...parsed.system.map((b) => b.text).join('\n').matchAll(/\[\[sp:(\d+)\]\][^\n|]*\| (\d[\d.]*)đ[^\n]*còn hàng/g)].map((m) => m[1]);
  const text = behaviour === 'refusal' ? '' : `Dạ em gợi ý [[sp:${ids[0]}]] và [[sp:${ids[1]}]] ạ. [[sp:999999]]`;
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

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
