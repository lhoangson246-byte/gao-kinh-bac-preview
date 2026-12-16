import { moneyInWords } from '../../moneyWords.js';

/*
 * Công thức đơn giản trong bảng của văn bản (16/12/2026), gọi ô như Excel: dòng tiêu đề là dòng 1, cột A, B, C…
 *   =B2*C2   =SUM(D2:D6)   =ROUND(D7*8%;0)   =BANGCHU(D9)
 * Tự đọc từng ký tự, không dùng eval. Số gõ kiểu Việt Nam: 1.250 là một nghìn hai trăm năm mươi, 12,5 là mười hai phẩy năm.
 */
export const colName = (index) => String.fromCharCode(65 + index);
export const cellText = (cell) => (typeof cell === 'string' ? cell : (cell?.r || []).map((run) => run.s).join(''));
export const cellRuns = (cell) => (typeof cell === 'string' ? (cell ? [{ s: cell }] : []) : cell?.r || []);
export const isFormula = (text) => /^\s*=\s*\S/.test(text);

class FormulaError extends Error {}
const fail = () => { throw new FormulaError(); };

function plainNumber(raw) {
  let s = raw;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return s !== '' && Number.isFinite(n) ? n : NaN;
}
/** Chữ trong ô → số: "13.872", "12,5", "8%", "25 kg", "150.000 đ". Không phải số thì null. */
export function numberIn(text) {
  const match = /^([-−]?)\s*([\d.,]*\d)\s*(%|[^\d\s.,%=+*/()-][^\d]{0,11})?$/.exec(String(text).trim());
  if (!match) return null;
  const n = plainNumber(match[2]);
  if (Number.isNaN(n)) return null;
  return (match[1] ? -n : n) / (match[3] === '%' ? 100 : 1);
}

const NAMES = { TONG: 'SUM', TRUNGBINH: 'AVERAGE', AVG: 'AVERAGE', LAMTRON: 'ROUND', TICH: 'PRODUCT', DEM: 'COUNT' };
const FUNCTIONS = {
  SUM: (list) => list.reduce((a, b) => a + b, 0),
  PRODUCT: (list) => (list.length ? list.reduce((a, b) => a * b, 1) : 0),
  AVERAGE: (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : fail()),
  MIN: (list) => (list.length ? Math.min(...list) : 0),
  MAX: (list) => (list.length ? Math.max(...list) : 0),
  COUNT: (list) => list.length,
};
const roundTo = (n, digits) => {
  const scale = 10 ** Math.max(-9, Math.min(6, Math.trunc(digits)));
  return (Math.sign(n) * Math.round(Math.abs(n) * scale + 1e-9)) / scale;
};

function tokenize(text) {
  const tokens = [];
  let rest = text.replace(/^\s*=/, '');
  while ((rest = rest.trimStart())) {
    let m;
    if ((m = /^\$?([A-Za-z])\$?(\d{1,3})(?![\dA-Za-z(])/.exec(rest))) tokens.push({ ref: [Number(m[2]) - 1, m[1].toUpperCase().charCodeAt(0) - 65] });
    else if ((m = /^[A-Za-z]+(?=\s*\()/.exec(rest))) tokens.push({ fn: m[0].toUpperCase() });
    else if ((m = /^\d[\d.]*(,\d+)?/.exec(rest))) { const n = plainNumber(m[0]); if (Number.isNaN(n)) fail(); tokens.push({ num: n }); }
    else if ((m = /^[-+*/():;,%^×x−]/.exec(rest))) tokens.push({ op: { '×': '*', x: '*', '−': '-', ',': ';' }[m[0]] || m[0] });
    else fail();
    rest = rest.slice(m[0].length);
  }
  return tokens;
}

/** read(r, c) trả về chữ đã tính của ô, hoặc null nếu ngoài bảng. */
function compute(text, read) {
  const tokens = tokenize(text);
  let at = 0;
  const peek = (op) => tokens[at]?.op === op;
  const take = (op) => { if (!peek(op)) fail(); at += 1; };
  const single = ([r, c]) => {
    const value = read(r, c);
    if (value === null) fail();
    if (!value.trim()) return 0;
    return numberIn(value) ?? fail();
  };
  const args = () => {
    const list = [];
    take('(');
    while (!peek(')')) {
      const first = tokens[at];
      if (first?.ref && tokens[at + 1]?.op === ':' && tokens[at + 2]?.ref) {
        const [a, b] = [first.ref, tokens[at + 2].ref];
        at += 3;
        // Trong một vùng, ô chữ và ô trống được bỏ qua như Excel.
        for (let r = Math.min(a[0], b[0]); r <= Math.max(a[0], b[0]); r += 1) {
          for (let c = Math.min(a[1], b[1]); c <= Math.max(a[1], b[1]); c += 1) {
            const n = numberIn(read(r, c) ?? fail());
            if (n !== null) list.push(n);
          }
        }
      } else list.push(sum());
      if (!peek(')')) take(';');
    }
    take(')');
    return list;
  };
  function atom() {
    const token = tokens[at];
    if (!token) fail();
    at += 1;
    if (token.num !== undefined) return token.num;
    if (token.ref) return single(token.ref);
    if (token.fn) {
      const name = NAMES[token.fn] || token.fn;
      const list = args();
      if (name === 'ROUND') return list.length ? roundTo(list[0], list[1] ?? 0) : fail();
      if (name === 'ABS') return Math.abs(list[0] ?? fail());
      return Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name](list) : fail();
    }
    if (token.op === '(') { const n = sum(); take(')'); return n; }
    return fail();
  }
  function percent() { let n = atom(); while (peek('%')) { at += 1; n /= 100; } return n; }
  function power() { const n = percent(); if (!peek('^')) return n; at += 1; return n ** unary(); }
  function unary() { if (peek('-')) { at += 1; return -unary(); } if (peek('+')) { at += 1; return unary(); } return power(); }
  function product() {
    let n = unary();
    while (peek('*') || peek('/')) { const op = tokens[at].op; at += 1; const m = unary(); if (op === '/' && m === 0) fail(); n = op === '*' ? n * m : n / m; }
    return n;
  }
  function sum() {
    let n = product();
    while (peek('+') || peek('-')) { const op = tokens[at].op; at += 1; const m = product(); n = op === '+' ? n + m : n - m; }
    return n;
  }
  // BANGCHU(…) đọc số tiền thành chữ, chỉ dùng một mình trong ô.
  if (tokens[0]?.fn === 'BANGCHU') {
    at = 1;
    const list = args();
    if (at !== tokens.length || list.length !== 1 || list[0] < 0) fail();
    return moneyInWords(Math.round(list[0]));
  }
  const result = sum();
  if (at !== tokens.length || !Number.isFinite(result)) fail();
  return result;
}

export const ERROR_TEXT = '#LỖI';
const format = (value) => (typeof value === 'string' ? value : (Math.abs(value) < 5e-7 ? 0 : value).toLocaleString('vi-VN', { maximumFractionDigits: 3 }));

/** Chữ hiện trong ô: công thức thì trả kết quả, công thức sai thì "#LỖI". */
export function cellValue(table, r, c, path = []) {
  const row = r === 0 ? table.head : table.rows[r - 1];
  if (!row || c >= row.length) return null;
  const text = cellText(row[c]);
  if (!isFormula(text)) return text;
  const key = `${r}:${c}`;
  if (path.includes(key) || path.length > 40) return ERROR_TEXT;   // công thức gọi vòng lại chính nó
  try { return format(compute(text, (r2, c2) => cellValue(table, r2, c2, [...path, key]))); } catch (err) { if (err instanceof FormulaError) return ERROR_TEXT; throw err; }
}

/** Phép tính không dùng ô, cho ô số trên phiếu: "=25*12" → 300. Sai thì 0. */
export function calculate(text) {
  try { const n = compute(text, () => null); return typeof n === 'number' && n > 0 ? Math.round(n * 1000) / 1000 : 0; } catch { return 0; }
}

/**
 * Thêm (delta 1) hoặc xoá (delta -1) một dòng / cột ở vị trí `at`: sửa lại tên ô trong mọi công thức. Vùng kết thúc ngay
 * trước dòng mới thì kéo dài thêm, để dòng hàng thêm ở cuối vẫn nằm trong tổng.
 */
export function shiftFormulas(cell, axis, at, delta) {
  const text = cellText(cell);
  if (!isFormula(text)) return cell;
  const name = (r, c) => `${colName(c)}${r + 1}`;
  const next = text.replace(/\$?([A-Za-z])\$?(\d{1,3})(?![\dA-Za-z(])(?::\$?([A-Za-z])\$?(\d{1,3}))?/g, (_, c1, r1, c2, r2) => {
    const a = [Number(r1) - 1, c1.toUpperCase().charCodeAt(0) - 65];
    const i = axis === 'row' ? 0 : 1;
    if (!c2) {
      if (delta < 0 && a[i] === at) return '#REF';
      if (a[i] >= at) a[i] += delta;
      return name(...a);
    }
    const b = [Number(r2) - 1, c2.toUpperCase().charCodeAt(0) - 65];
    if (delta > 0) {
      const extend = axis === 'row' && b[0] === at - 1 && b[0] >= a[0];
      if (a[i] >= at) a[i] += 1;
      if (b[i] >= at || extend) b[i] += 1;
    } else {
      if (a[i] === at && b[i] === at) return '#REF';
      if (a[i] > at) a[i] -= 1;
      if (b[i] >= at) b[i] -= 1;
    }
    return `${name(...a)}:${name(...b)}`;
  });
  return typeof cell === 'string' ? next : { ...cell, r: [{ ...cell.r[0], s: next }] };
}
