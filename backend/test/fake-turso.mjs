/**
 * Máy chủ "Turso giả" cho kiểm thử (09/12/2026): nói giao thức Hrana v3 qua HTTP (POST /v3/pipeline, JSON) như
 * Turso, phía sau là một tệp SQLite (better-sqlite3). Mỗi "stream" (baton) có kết nối riêng, nên transaction
 * tương tác chạy đúng như trên Turso: mỗi câu lệnh là một lượt gọi mạng, câu "describe" khi db.prepare().
 * Dùng để bắt lỗi chỉ xảy ra trên web thật mà driver libSQL ở chế độ tệp không lộ ra.
 *
 *   node test/fake-turso.mjs <đường-dẫn-tệp.db> [cổng]     → in "listening <cổng>"
 *   TEST_TURSO_URL=http://127.0.0.1:<cổng> node test/inventory.mjs
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';

const file = process.argv[2];
const port = Number(process.argv[3] || 0);
if (!file) { console.error('Cần đường dẫn tệp SQLite.'); process.exit(2); }

const streams = new Map();   // baton → { db, sql: Map }
const open = () => {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  return { db, sql: new Map() };
};

const toValue = (v) => {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'bigint') return { type: 'integer', value: String(v) };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  if (Buffer.isBuffer(v)) return { type: 'blob', base64: v.toString('base64') };
  return { type: 'text', value: String(v) };
};
const fromValue = (v) => {
  switch (v?.type) {
    case 'null': return null;
    case 'integer': { const n = BigInt(v.value); return n >= BigInt(Number.MIN_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n; }
    case 'float': return Number(v.value);
    case 'text': return v.value;
    case 'blob': return Buffer.from(v.base64 || '', 'base64');
    default: throw new Error(`Giá trị không hỗ trợ: ${JSON.stringify(v)}`);
  }
};
const sqlOf = (s, stream) => (s.sql != null ? s.sql : stream.sql.get(s.sql_id));

function execute(stream, stmt) {
  const sql = sqlOf(stmt, stream);
  const prepared = stream.db.prepare(sql);
  const args = (stmt.args || []).map(fromValue);
  const named = Object.fromEntries((stmt.named_args || []).map((a) => [a.name.replace(/^[:@$]/, ''), fromValue(a.value)]));
  const params = Object.keys(named).length ? [named] : args;
  if (prepared.reader) {
    const cols = prepared.columns().map((c) => ({ name: c.name, decltype: c.type }));
    const rows = prepared.raw(true).all(...params).map((r) => r.map(toValue));
    return { cols, rows, affected_row_count: 0, last_insert_rowid: null, replication_index: null, rows_read: rows.length, rows_written: 0, query_duration_ms: 0 };
  }
  const info = prepared.run(...params);
  return {
    cols: [], rows: [], affected_row_count: info.changes, last_insert_rowid: info.lastInsertRowid == null ? null : String(info.lastInsertRowid),
    replication_index: null, rows_read: 0, rows_written: info.changes, query_duration_ms: 0,
  };
}

function condition(c, results, errors, stream) {
  if (!c) return true;
  switch (c.type) {
    case 'ok': return results[c.step] != null;
    case 'error': return errors[c.step] != null;
    case 'not': return !condition(c.cond, results, errors, stream);
    case 'and': return c.conds.every((x) => condition(x, results, errors, stream));
    case 'or': return c.conds.some((x) => condition(x, results, errors, stream));
    case 'is_autocommit': return !stream.db.inTransaction;
    default: throw new Error(`Điều kiện không hỗ trợ: ${c.type}`);
  }
}

function handle(stream, r) {
  switch (r.type) {
    case 'execute': return { type: 'execute', result: execute(stream, r.stmt) };
    case 'describe': {
      const prepared = stream.db.prepare(sqlOf(r, stream));
      return { type: 'describe', result: {
        params: [], cols: prepared.reader ? prepared.columns().map((c) => ({ name: c.name, decltype: c.type })) : [],
        is_explain: false, is_readonly: prepared.readonly,
      } };
    }
    case 'batch': {
      const results = []; const errors = [];
      r.batch.steps.forEach((step, i) => {
        results[i] = null; errors[i] = null;
        if (!condition(step.condition, results, errors, stream)) return;
        try { results[i] = execute(stream, step.stmt); } catch (err) { errors[i] = { message: err.message, code: err.code || 'SQLITE_ERROR' }; }
      });
      return { type: 'batch', result: { step_results: results, step_errors: errors, replication_index: null } };
    }
    case 'sequence': { stream.db.exec(sqlOf(r, stream)); return { type: 'sequence' }; }
    case 'get_autocommit': return { type: 'get_autocommit', is_autocommit: !stream.db.inTransaction };
    case 'store_sql': stream.sql.set(r.sql_id, r.sql); return { type: 'store_sql' };
    case 'close_sql': stream.sql.delete(r.sql_id); return { type: 'close_sql' };
    case 'close': return { type: 'close' };
    default: throw new Error(`Yêu cầu không hỗ trợ: ${r.type}`);
  }
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (req.method === 'GET') { res.writeHead(200); return res.end(); }
    if (req.url === '/v3/cursor') {
      // Cursor: chạy một batch, trả từng dòng kết quả (JSON mỗi dòng một bản ghi).
      const input = JSON.parse(body || '{}');
      let stream = input.baton && streams.get(input.baton);
      if (input.baton && !stream) { res.writeHead(400); return res.end(); }
      if (!stream) stream = open();
      if (input.baton) streams.delete(input.baton);
      const baton = randomUUID();
      streams.set(baton, stream);
      const lines = [{ baton, base_url: null }];
      const results = []; const errors = [];
      input.batch.steps.forEach((step, i) => {
        results[i] = null; errors[i] = null;
        if (!condition(step.condition, results, errors, stream)) return;
        try {
          const r = execute(stream, step.stmt);
          results[i] = r;
          lines.push({ type: 'step_begin', step: i, cols: r.cols });
          for (const row of r.rows) lines.push({ type: 'row', row });
          lines.push({ type: 'step_end', affected_row_count: r.affected_row_count, last_insert_rowid: r.last_insert_rowid });
        } catch (err) {
          if (process.env.FAKE_TURSO_LOG) console.error('ERR cursor', String(err.message).slice(0, 200), (step.stmt?.sql || '').slice(0, 160));
          errors[i] = { message: err.message, code: err.code || 'SQLITE_ERROR' };
          lines.push({ type: 'step_error', step: i, error: errors[i] });
        }
      });
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end(lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    }
    if (!/^\/v[23]\/pipeline$/.test(req.url)) {
      if (process.env.FAKE_TURSO_LOG) console.error('404', req.method, req.url, body.slice(0, 300));
      res.writeHead(404); return res.end();
    }
    const input = JSON.parse(body || '{}');
    let baton = input.baton;
    let stream = baton && streams.get(baton);
    if (baton && !stream) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ message: 'Stream không còn (baton hết hạn).' })); }
    if (!stream) stream = open();
    if (baton) streams.delete(baton);
    let closed = false;
    const results = (input.requests || []).map((r) => {
      try {
        const response = handle(stream, r);
        if (r.type === 'close') closed = true;
        return { type: 'ok', response };
      } catch (err) {
        if (process.env.FAKE_TURSO_LOG) console.error('ERR', r.type, String(err.message).slice(0, 200), (r.stmt?.sql || r.sql || '').slice(0, 160));
        return { type: 'error', error: { message: err.message, code: err.code || 'SQLITE_ERROR' } };
      }
    });
    if (closed) { if (stream.db.inTransaction) stream.db.exec('ROLLBACK'); stream.db.close(); baton = null; }
    else { baton = randomUUID(); streams.set(baton, stream); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ baton, base_url: null, results }));
  });
});
server.listen(port, '127.0.0.1', () => console.log(`listening ${server.address().port}`));
