// Remote libSQL regressions, enforced locally by the strict fixture guard.
import assert from 'node:assert/strict';
import { backend, fixture, run } from './fixture.mjs';
const app = await fixture();
let passed = 0;
const check = (name, ok) => { assert.ok(ok, name); passed++; console.log('PASS ' + name); };
try {
  const login = await app.call('/auth/login', { method: 'POST', body: {
    identifier: app.env.ADMIN_EMAIL, password: app.env.ADMIN_PASSWORD,
  } });
  assert.equal(login.status, 200);
  const token = login.data.token;
  const created = await app.call('/admin/products', { method: 'POST', token, body: {
    name: 'Gạo kiểm tra tham số', description: 'Mô tả gốc', origin: 'Bắc Ninh',
    price: 12500, cost_price: 9000, unit: 'kg', weight_kg: 1, stock: 10,
  } });
  check('Product insert binds every value', created.status === 201 && created.data.product.description === 'Mô tả gốc' && created.data.product.cost_price === 9000);
  const id = created.data.product.id;
  const description = "Mô tả mới có dấu, 'nháy', @tên và %";
  const changed = await app.call('/admin/products/' + id, { method: 'PUT', token, body: { description } });
  check('Partial save returns the updated description', changed.status === 200 && changed.data.product.description === description);
  const products = await app.call('/admin/products', { token });
  const fresh = products.data.products.find(p => p.id === id);
  check('Fresh GET verifies persistence and untouched fields', fresh.description === description && fresh.name === created.data.product.name && fresh.price === 12500 && fresh.stock_bs === 10);   // tồn nhập ở trang Sản phẩm vào Kho Bồ Sơn (20/11/2026)
  const unknown = await app.call('/admin/products/999999999', { method: 'PUT', token, body: { description } });
  check('Unknown product never reports successful save', unknown.status === 404);
  const guard = await run('--input-type=module', app.env, ['--eval', `
    import assert from 'node:assert/strict';
    import db from './src/db.js';
    assert.throws(() => db.prepare('SELECT @value AS value').get({value: 5}), /positional SQL bindings/);
    assert.equal(db.prepare('SELECT ? AS value').get(5).value, 5);
    const outside = db.prepare('SELECT 1');
    assert.throws(() => db.transaction(() => outside.get())(), /transaction/);
    db.prepare("UPDATE products SET weight_kg = 0 WHERE id = ?").run(${id});
    db.close();
  `]);
  check('Strict guard rejects named bindings and cross-transaction statements', guard.code === 0);
  if (guard.code) console.log(guard.output);
  const migrated = await run('src/migrate-cli.js', app.env);
  check('Existing product weight backfill uses its transaction session', migrated.code === 0);
  if (migrated.code) console.log(migrated.output);
  // 09/12/2026: tên cột đặt bằng từ khoá SQL (vd. `AS current`) bị driver Turso trả về chữ HOA ("CURRENT") →
  // row.current = undefined; kiểm kê trên web thật hỏng mà ở máy không lộ. Quét mã nguồn để không lặp lại.
  const KEYWORDS = /\bAS\s+(current|order|key|action|end|row|rows|range|group|values|first|last|filter|window|over|plan|query|temp|view|index|match|replace|release|exclude|others|ties|nothing|do|full|natural|outer|left|right|cross|inner|abort|fail|ignore|conflict|cast|collate|default|deferred|immediate|exclusive|instead|recursive|rename|restrict|unbounded|preceding|following|partition|generated|always|offset|limit|returning|regexp|glob|like|escape|case|when|then|else|exists|unique|primary|references|check|constraint|table|column|add|alter|drop|create|delete|insert|update|select|from|where|having|by|asc|desc|union|all|distinct|except|intersect|into|on|set|join|using|null|not|and|or|to|transaction|begin|commit|rollback|trigger|before|after|each|for|of|if|vacuum|virtual|with|without|attach|detach|database|analyze|explain|pragma|no|initially|deferrable|cascade|current_date|current_time|current_timestamp)\b(?!\s*\()/i;
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []));
  const offenders = walk(join(backend, 'src')).flatMap((file) => readFileSync(file, 'utf8').split('\n')
    .map((line, i) => ({ file, line: i + 1, text: line.trim() }))
    .filter((l) => /\b(SELECT|RETURNING)\b|`/.test(l.text) && KEYWORDS.test(l.text) && !/^\s*(\/\/|\*)/.test(l.text)));
  check('No SQL column alias is an SQL keyword (Turso uppercases it)', offenders.length === 0);
  if (offenders.length) console.log(offenders.map((o) => `${o.file}:${o.line} ${o.text.slice(0, 120)}`).join('\n'));
} finally { await app.close(); }
console.log(passed + ' binding checks passed.');
