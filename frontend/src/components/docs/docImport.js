import { cellText } from './formula.js';

/*
 * Đưa nội dung từ ngoài vào văn bản (16/12/2026): tệp Word .docx, Excel .xlsx, và nội dung dán từ Word / Excel / trang web.
 * Tất cả đọc ngay trên máy người dùng và chỉ lấy chữ, căn lề, đậm / nghiêng / gạch chân, cỡ chữ, bảng → thành các khối của
 * PaperSheet. Không bao giờ chèn HTML gốc vào trang.
 */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
export const MAX_BLOCKS = 600;
export const MAX_ROWS = 300;
export const MAX_COLS = 15;
const MAX_XML = 60 * 1024 * 1024;

const sameMarks = (a, b) => !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u;
export function mergeRuns(runs) {
  const out = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (run.f) out.push(run);
    else if (run.s) {
      if (last && !last.f && sameMarks(last, run)) out[out.length - 1] = { ...last, s: last.s + run.s };
      else out.push(run);
    }
  }
  return out;
}
const marksOf = ({ b, i, u }) => ({ ...(b ? { b: true } : {}), ...(i ? { i: true } : {}), ...(u ? { u: true } : {}) });
const runsText = (runs) => runs.map((run) => run.s || '').join('');
/** Bỏ khoảng trắng đầu, cuối đoạn. */
function trimRuns(runs) {
  const out = mergeRuns(runs).map((run) => ({ ...run }));
  while (out.length && !out[0].f && !(out[0].s = out[0].s.trimStart())) out.shift();
  while (out.length && !out.at(-1).f && !(out.at(-1).s = out.at(-1).s.trimEnd())) out.pop();
  return out;
}
const fitSize = (pt, min = 8) => (pt ? { fs: Math.min(36, Math.max(min, Math.round(pt))) } : {});
/** Cỡ chữ của đoạn = cỡ của phần chữ dài nhất. */
function mainSize(sizes) {
  const count = new Map();
  for (const [pt, length] of sizes) if (pt && length) count.set(pt, (count.get(pt) || 0) + length);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}

/** Ô bảng gọn nhất: chữ trơn thì chuỗi, có định dạng hoặc căn riêng thì { r, a }. */
function makeCell(runs, align, columnAlign) {
  let left = 1000;
  const kept = trimRuns(runs).map((run) => { const s = (run.s || '').slice(0, left); left -= s.length; return { s, ...marksOf(run) }; }).filter((run) => run.s);
  const own = align && align !== columnAlign ? { a: align } : {};
  return own.a || kept.some((run) => run.b || run.i || run.u) ? { r: kept, ...own } : runsText(kept);
}

/**
 * cells: [[{ runs, a }]] → khối bảng. Dòng đầu toàn chữ đậm (hoặc đánh dấu là tiêu đề) thì thành dòng tiêu đề.
 * Trả null khi bảng trống.
 */
function makeTable(cells, { widths = [], width = 100, header = null, borderless = false, sizePt = 0, keepBlank = false }, notes) {
  const cols = Math.min(MAX_COLS, Math.max(0, ...cells.map((row) => row.length)));
  const filledRow = (row) => row.some((cell) => runsText(cell.runs).trim());
  // Word: dòng trống ở giữa bảng là chỗ để ký / để điền, giữ lại (tối đa 4 dòng liền nhau); dòng trống ở đầu, cuối thì bỏ.
  let blanks = 0;
  const first = cells.findIndex(filledRow);
  const last = cells.findLastIndex(filledRow);
  const rows = keepBlank ? cells.slice(first, last + 1).filter((row) => { blanks = filledRow(row) ? 0 : blanks + 1; return blanks <= 4; }) : cells.filter(filledRow);
  if (!cols || !rows.length) return null;
  if (cells.some((row) => row.length > MAX_COLS)) notes.add(`Bảng có hơn ${MAX_COLS} cột: chỉ lấy ${MAX_COLS} cột đầu.`);
  if (rows.length > MAX_ROWS) notes.add(`Bảng có hơn ${MAX_ROWS} dòng: chỉ lấy ${MAX_ROWS} dòng đầu.`);
  const grid = rows.slice(0, MAX_ROWS).map((row) => Array.from({ length: cols }, (_, c) => row[c] || { runs: [], a: '' }));
  const filled = grid[0].filter((cell) => runsText(cell.runs).trim());
  const bold = filled.length > 1 && filled.every((cell) => cell.runs.every((run) => run.b || !run.s.trim()));
  const isHeader = !borderless && grid.length > 1 && (header ?? bold);
  const a = Array.from({ length: cols }, (_, c) => {
    const list = (isHeader ? grid.slice(1) : grid).map((row) => row[c]).filter((cell) => cell.runs.length).map((cell) => (cell.a === 'c' || cell.a === 'r' ? cell.a : 'l'));
    return ['r', 'c', 'l'].find((x) => list.filter((y) => y === x).length * 2 > list.length) || 'l';
  });
  const total = widths.slice(0, cols).reduce((x, y) => x + y, 0);
  const w = Array.from({ length: cols }, (_, c) => Math.max(4, Math.round(total && widths[c] ? (widths[c] / total) * 100 : 100 / cols)));
  const line = (row, head) => row.map((cell, c) => makeCell(head ? cell.runs.map((run) => ({ ...run, b: false })) : cell.runs, head ? '' : cell.a || 'l', a[c]));
  return {
    k: 'table', width: Math.min(100, Math.max(20, Math.round(width))), w, a, head: line(grid[0], isHeader), rows: grid.slice(1).map((row) => line(row, false)),
    ...fitSize(sizePt, 6), ...(isHeader ? {} : { nh: true }), ...(borderless ? { nb: true } : {}),
  };
}

/** Cắt cho vừa giới hạn của máy chủ và báo phần bị bỏ. */
function finish(blocks, notes) {
  let out = blocks;
  while (out.length && out[0].k === 'text' && !out[0].runs.length) out = out.slice(1);
  while (out.length && out.at(-1).k === 'text' && !out.at(-1).runs.length) out = out.slice(0, -1);
  if (out.length > MAX_BLOCKS) { out = out.slice(0, MAX_BLOCKS); notes.add(`Văn bản quá dài: chỉ lấy ${MAX_BLOCKS} đoạn đầu.`); }
  out = out.map((block) => (block.k !== 'text' ? block : {
    ...block, runs: block.runs.flatMap((run) => (!run.s || run.s.length <= 5000 ? [run] : run.s.match(/[\s\S]{1,5000}/g).map((s) => ({ ...run, s })))).slice(0, 200),
  }));
  return { blocks: out, notes: [...notes] };
}

/* ---------- Đọc tệp nén (.docx, .xlsx là tệp zip) ---------- */
async function unzip(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const broken = () => { throw new Error('Tệp bị hỏng hoặc không phải Word (.docx) / Excel (.xlsx).'); };
  let end = bytes.length - 22;
  const lowest = Math.max(0, end - 65535);
  while (end >= lowest && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < lowest || end < 0) broken();
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0 && at + 46 <= bytes.length; i -= 1) {
    if (view.getUint32(at, true) !== 0x02014b50) broken();
    const nameLength = view.getUint16(at + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), { flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    async xml(name) {
      const entry = entries.get(name);
      if (!entry) return null;
      if (entry.flags & 1) throw new Error('Tệp đang đặt mật khẩu. Bỏ mật khẩu rồi thử lại.');
      const from = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true);
      const data = bytes.subarray(from, from + entry.size);
      let text;
      if (entry.method === 0) text = new TextDecoder().decode(data);
      else {
        if (entry.method !== 8) broken();
        if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt này quá cũ để đọc tệp. Hãy cập nhật Chrome, Edge hoặc Safari.');
        const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        const decoder = new TextDecoder();
        const chunks = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > MAX_XML) throw new Error('Nội dung chữ trong tệp quá lớn để mở trên web.');
          chunks.push(decoder.decode(value, { stream: true }));
        }
        text = chunks.join('') + decoder.decode();
      }
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) broken();
      return doc;
    },
  };
}
const kids = (el, name) => (el ? [...el.children].filter((child) => child.localName === name) : []);
const kid = (el, name) => kids(el, name)[0] || null;
const attr = (el, name) => (el ? el.getAttribute(`w:${name}`) ?? el.getAttribute(name) : null);
const isOn = (el) => !!el && !['0', 'false', 'off', 'none'].includes(attr(el, 'val') || '1');

/* ---------- Word ---------- */
const JC = { center: 'c', right: 'r', end: 'r', both: 'j', distribute: 'j', left: 'l', start: 'l' };
function paragraphProps(pPr) {
  const out = {};
  if (!pPr) return out;
  const jc = JC[attr(kid(pPr, 'jc'), 'val')];
  if (jc) out.a = jc;
  const ind = kid(pPr, 'ind');
  if (ind) {
    const left = attr(ind, 'left') ?? attr(ind, 'start');
    if (left !== null) out.left = Number(left) || 0;
    if (attr(ind, 'firstLine') !== null) out.first = Number(attr(ind, 'firstLine')) || 0;
    if (attr(ind, 'hanging') !== null) out.first = 0;
  }
  const numPr = kid(pPr, 'numPr');
  if (numPr) { if (kid(numPr, 'numId')) out.num = attr(kid(numPr, 'numId'), 'val'); out.level = Number(attr(kid(numPr, 'ilvl'), 'val') || 0); }
  if (kid(pPr, 'pageBreakBefore')) out.pageBreak = isOn(kid(pPr, 'pageBreakBefore'));
  return out;
}
function runProps(rPr) {
  const out = {};
  if (!rPr) return out;
  for (const key of ['b', 'i', 'u', 'caps', 'vanish']) if (kid(rPr, key)) out[key] = isOn(kid(rPr, key));
  const sz = Number(attr(kid(rPr, 'sz'), 'val'));
  if (sz) out.pt = sz / 2;
  return out;
}
const hasBorder = (el) => !!el && [...el.children].some((side) => !['nil', 'none', ''].includes(attr(side, 'val') || ''));

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const roman = (n) => { let out = ''; let rest = n; for (const [value, sign] of ROMAN) while (rest >= value) { out += sign; rest -= value; } return out; };
function countText(n, format) {
  if (format === 'upperRoman') return roman(n);
  if (format === 'lowerRoman') return roman(n).toLowerCase();
  if (format === 'upperLetter' || format === 'lowerLetter') { const s = String.fromCharCode(65 + ((n - 1) % 26)); return format === 'upperLetter' ? s : s.toLowerCase(); }
  if (format === 'decimalZero') return String(n).padStart(2, '0');
  return String(n);
}
/** Số thứ tự tự động của Word ("1.", "a)", "•") không nằm trong phần chữ nên phải đếm lại. */
function numberer(doc) {
  const abstracts = new Map();
  const nums = new Map();
  for (const el of kids(doc?.documentElement, 'abstractNum')) {
    abstracts.set(attr(el, 'abstractNumId'), new Map(kids(el, 'lvl').map((lvl) => [Number(attr(lvl, 'ilvl')), {
      start: Number(attr(kid(lvl, 'start'), 'val') ?? 1), format: attr(kid(lvl, 'numFmt'), 'val') || 'decimal', text: attr(kid(lvl, 'lvlText'), 'val') || '',
    }])));
  }
  for (const el of kids(doc?.documentElement, 'num')) nums.set(attr(el, 'numId'), attr(kid(el, 'abstractNumId'), 'val'));
  const counters = new Map();
  return (numId, level) => {
    const levels = abstracts.get(nums.get(numId));
    const own = levels?.get(level);
    if (!own || own.format === 'none') return '';
    if (own.format === 'bullet') return `${/^[-–+*]$/.test(own.text) ? own.text : '•'} `;
    if (!counters.has(numId)) counters.set(numId, []);
    const count = counters.get(numId);
    count[level] = (count[level] ?? own.start - 1) + 1;
    count.length = level + 1;
    const label = own.text.replace(/%(\d)/g, (_, d) => { const i = d - 1; const lv = levels.get(i); return countText(count[i] ?? lv?.start ?? 1, lv?.format); });
    return label ? `${label} ` : '';
  };
}

/**
 * Công thức Word trong ô bảng ('=D2*E2 \# "#,##0"') → công thức web '=D2*E2'. Bỏ phần định dạng số sau dấu \.
 * LEFT / ABOVE… (tính theo hướng) không đổi được thì trả '' để giữ kết quả Word đã tính.
 */
export function wordFormula(instr) {
  const text = String(instr || '').replace(/\\[#@*!].*$/s, '').trim();
  if (!/^=\s*\S/.test(text) || text.length > 300 || /\b(LEFT|RIGHT|ABOVE|BELOW)\b/i.test(text)) return '';
  return text.replace(/\s+/g, '');
}

async function readDocx(zip) {
  const notes = new Set();
  const doc = await zip.xml('word/document.xml');
  const [stylesXml, numberingXml] = [await zip.xml('word/styles.xml'), await zip.xml('word/numbering.xml')];
  const styles = new Map();
  let defaultStyle = null;
  for (const el of kids(stylesXml?.documentElement, 'style')) {
    const id = attr(el, 'styleId');
    styles.set(id, { base: attr(kid(el, 'basedOn'), 'val'), p: paragraphProps(kid(el, 'pPr')), r: runProps(kid(el, 'rPr')), border: hasBorder(kid(kid(el, 'tblPr'), 'tblBorders')) });
    if (attr(el, 'type') === 'paragraph' && attr(el, 'default') === '1') defaultStyle = id;
  }
  const docDefaults = runProps(kid(kid(kid(stylesXml?.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr'));
  const styleOf = (id) => {
    const chain = [];
    for (let cur = id; cur && styles.has(cur) && chain.length < 12; cur = styles.get(cur).base) chain.unshift(styles.get(cur));
    return { p: Object.assign({}, ...chain.map((s) => s.p)), r: Object.assign({}, ...chain.map((s) => s.r)), border: chain.some((s) => s.border) };
  };
  const label = numberer(numberingXml);

  /** Một đoạn Word → danh sách khối (ngắt trang nằm giữa đoạn thì tách đôi). inCell: đoạn nằm trong ô bảng (công thức Word thành công thức web). */
  const paragraph = (p, inCell = false) => {
    const pPr = kid(p, 'pPr');
    const style = styleOf(attr(kid(pPr, 'pStyle'), 'val') || defaultStyle);
    const props = { ...style.p, ...paragraphProps(pPr) };
    const out = [];
    let runs = [];
    let sizes = [];
    const flush = () => {
      const fixed = mergeRuns(runs);
      out.push({ k: 'text', a: props.a || 'l', d: props.left > 280 ? 2 : props.first > 200 ? 1 : 0, z: 'n', ...fitSize(mainSize(sizes)), runs: runsText(fixed).trim() ? fixed : [] });
      runs = [];
      sizes = [];
    };
    const add = (s, mark) => { if (s) { runs.push({ s: mark.caps ? s.toUpperCase() : s, ...marksOf(mark) }); sizes.push([mark.pt, s.trim().length]); } };
    const base = { ...docDefaults, ...style.r };
    if (props.num && props.num !== '0') add(label(props.num, props.level || 0), base);
    // Trường Word (Chèn → Công thức trong bảng): { =D2*E2 }. Trong ô bảng thì lấy công thức, bỏ kết quả lưu sẵn.
    const field = { depth: 0, instr: '', skip: false };
    const walk = (el) => {
      for (const node of el.children) {
        if (node.localName === 'fldSimple' && inCell) {
          const formula = wordFormula(attr(node, 'instr'));
          if (formula) { add(formula, { ...base, ...runProps(kid(kid(node, 'r'), 'rPr')) }); continue; }
          walk(node);
        } else if (node.localName === 'r') {
          const rPr = kid(node, 'rPr');
          const mark = { ...base, ...styleOf(attr(kid(rPr, 'rStyle'), 'val')).r, ...runProps(rPr) };
          if (mark.vanish) continue;
          const fieldChar = attr(kid(node, 'fldChar'), 'fldCharType');
          if (fieldChar === 'begin') { field.depth += 1; if (field.depth === 1) { field.instr = ''; field.skip = false; } continue; }
          if (fieldChar === 'separate' && field.depth === 1) {
            const formula = inCell && wordFormula(field.instr);
            if (formula) { add(formula, mark); field.skip = true; }
            continue;
          }
          if (fieldChar === 'end') { field.depth = Math.max(0, field.depth - 1); if (!field.depth) field.skip = false; continue; }
          if (field.depth === 1 && kid(node, 'instrText')) { field.instr += kid(node, 'instrText').textContent; continue; }
          if (field.skip) continue;
          for (const part of node.children) {
            if (part.localName === 't') add(part.textContent.replace(/ /g, ' '), mark);
            else if (part.localName === 'tab' || part.localName === 'ptab') add('\t', mark);
            else if (part.localName === 'noBreakHyphen') add('-', mark);
            else if (part.localName === 'cr') add('\n', mark);
            else if (part.localName === 'br') { if (attr(part, 'type') === 'page') { flush(); out.push({ k: 'break' }); } else add('\n', mark); }
          }
        } else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'moveTo', 'customXml'].includes(node.localName)) walk(node);
      }
    };
    if (props.pageBreak) out.push({ k: 'break' });
    walk(p);
    flush();
    return out.length > 1 ? out.filter((block) => block.k !== 'text' || block.runs.length) : out;
  };

  const sect = [...doc.getElementsByTagName('w:sectPr')].at(-1);
  const pageWidth = (Number(attr(kid(sect, 'pgSz'), 'w')) || 11906) - (Number(attr(kid(sect, 'pgMar'), 'left')) || 1440) - (Number(attr(kid(sect, 'pgMar'), 'right')) || 1440);
  const flat = (el, name) => [...el.children].flatMap((child) => (child.localName === name ? [child] : ['sdt', 'sdtContent', 'customXml', 'ins'].includes(child.localName) ? flat(child, name) : []));
  const table = (tbl) => {
    const tblPr = kid(tbl, 'tblPr');
    const widths = kids(kid(tbl, 'tblGrid'), 'gridCol').map((col) => Number(attr(col, 'w')) || 0);
    const sizes = [];
    let border = hasBorder(kid(tblPr, 'tblBorders')) || (!kid(tblPr, 'tblBorders') && styleOf(attr(kid(tblPr, 'tblStyle'), 'val')).border);
    let header = null;
    const cells = flat(tbl, 'tr').map((tr, r) => {
      if (r === 0 && kid(kid(tr, 'trPr'), 'tblHeader')) header = isOn(kid(kid(tr, 'trPr'), 'tblHeader'));
      return flat(tr, 'tc').flatMap((tc) => {
        const tcPr = kid(tc, 'tcPr');
        if (hasBorder(kid(tcPr, 'tcBorders'))) border = true;
        const merged = kid(tcPr, 'vMerge');
        // Bảng lồng trong ô: lấy phần chữ.
        const parts = merged && attr(merged, 'val') !== 'restart' ? [] : [...tc.getElementsByTagName('w:p')].flatMap((p) => paragraph(p, true)).filter((block) => block.k === 'text' && block.runs.length);
        for (const part of parts) sizes.push([part.fs, runsText(part.runs).length]);
        const runs = parts.flatMap((part, i) => (i ? [{ s: '\n' }, ...part.runs] : part.runs));
        const span = Math.min(MAX_COLS, Number(attr(kid(tcPr, 'gridSpan'), 'val')) || 1);
        return [{ runs, a: parts[0]?.a === 'j' ? 'l' : parts[0]?.a || '' }, ...Array.from({ length: span - 1 }, () => ({ runs: [], a: '' }))];
      });
    });
    return makeTable(cells, { widths, width: (widths.reduce((x, y) => x + y, 0) / pageWidth) * 100 || 100, header, borderless: !border, sizePt: mainSize(sizes), keepBlank: true }, notes);
  };

  const blocks = [];
  let blank = 0;
  const body = (el) => {
    for (const node of el.children) {
      if (node.localName === 'p') {
        for (const block of paragraph(node)) {
          blank = block.k === 'text' && !block.runs.length ? blank + 1 : 0;
          if (blank <= 4) blocks.push(block);
        }
      } else if (node.localName === 'tbl') { const block = table(node); if (block) blocks.push(block); blank = 0; }
      else if (['sdt', 'sdtContent', 'customXml', 'ins'].includes(node.localName)) body(node);
    }
  };
  body(doc.getElementsByTagName('w:body')[0]);
  const pictures = new Set([...doc.getElementsByTagName('a:blip')].map((el) => el.getAttribute('r:embed'))).size;
  if (pictures) notes.add(`${pictures} hình trong tệp Word không lấy được (chỉ lấy chữ và bảng).`);
  if ([...doc.getElementsByTagName('w:txbxContent')].some((el) => el.textContent.trim())) notes.add('Chữ nằm trong khung vẽ (text box) không lấy được, cần gõ thêm.');
  return finish(blocks, notes);
}

/* ---------- Excel ---------- */
const colIndex = (ref) => [...ref.replace(/\d+$/, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);
const serialDate = (n) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/');
function formatNumber(raw, code) {
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n)) return raw;
  const decimals = /\.(0+)/.exec(code)?.[1].length;
  if (code.includes('%')) return `${(n * 100).toLocaleString('vi-VN', { maximumFractionDigits: decimals ?? 0, minimumFractionDigits: decimals ?? 0 })}%`;
  // Số không có dấu phân nghìn (mã số thuế, số điện thoại…) giữ nguyên như trong Excel.
  const grouped = /#[.,]##0/.test(code);
  return n.toLocaleString('vi-VN', { useGrouping: grouped, maximumFractionDigits: decimals ?? (grouped ? 0 : 6), minimumFractionDigits: Math.min(decimals ?? 0, 6) });
}

async function readXlsx(zip) {
  const notes = new Set();
  const workbook = await zip.xml('xl/workbook.xml');
  const rels = new Map([...((await zip.xml('xl/_rels/workbook.xml.rels'))?.getElementsByTagName('Relationship') || [])].map((el) => [el.getAttribute('Id'), el.getAttribute('Target')]));
  const strings = kids((await zip.xml('xl/sharedStrings.xml'))?.documentElement, 'si').map((si) => [...si.getElementsByTagName('*')].filter((el) => el.localName === 't' && el.parentElement.localName !== 'rPh').map((el) => el.textContent).join(''));
  const stylesRoot = (await zip.xml('xl/styles.xml'))?.documentElement;
  const codes = new Map(kids(kid(stylesRoot, 'numFmts'), 'numFmt').map((el) => [Number(el.getAttribute('numFmtId')), el.getAttribute('formatCode') || '']));
  const fonts = kids(kid(stylesRoot, 'fonts'), 'font').map((font) => ({ b: !!kid(font, 'b'), i: !!kid(font, 'i'), u: !!kid(font, 'u') }));
  const formats = kids(kid(stylesRoot, 'cellXfs'), 'xf').map((xf) => {
    const id = Number(xf.getAttribute('numFmtId') || 0);
    const code = codes.get(id) ?? ({ 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%' }[id] || '');
    const align = { center: 'c', right: 'r', left: 'l', centerContinuous: 'c' }[kid(xf, 'alignment')?.getAttribute('horizontal')] || '';
    return { code, align, date: DATE_IDS.has(id) || (codes.has(id) && /[dy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"|\\./g, ''))), font: fonts[Number(xf.getAttribute('fontId') || 0)] || {} };
  });
  const blocks = [];
  const sheets = kids(kid(workbook.documentElement, 'sheets'), 'sheet').filter((el) => !/hidden/i.test(el.getAttribute('state') || ''));
  let used = 0;
  for (const sheet of sheets) {
    const target = rels.get(sheet.getAttribute('r:id')) || '';
    const xml = await zip.xml(target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`);
    if (!xml) continue;
    const hidden = new Set();
    const colWidths = [];
    for (const col of kids(kid(xml.documentElement, 'cols'), 'col')) {
      for (let c = Number(col.getAttribute('min')) - 1; c < Math.min(200, Number(col.getAttribute('max'))); c += 1) { colWidths[c] = Number(col.getAttribute('width')) || 9; if (col.getAttribute('hidden') === '1') hidden.add(c); }
    }
    let grid = [];
    for (const row of kids(kid(xml.documentElement, 'sheetData'), 'row')) {
      if (row.getAttribute('hidden') === '1') continue;
      const line = [];
      for (const cell of kids(row, 'c')) {
        const c = colIndex(cell.getAttribute('r') || 'A1');
        if (hidden.has(c) || c > 200) continue;
        const type = cell.getAttribute('t') || 'n';
        const style = formats[Number(cell.getAttribute('s') || 0)] || { code: '', align: '', font: {} };
        const raw = kid(cell, 'v')?.textContent ?? '';
        const text = type === 's' ? strings[Number(raw)] || '' : type === 'inlineStr' ? cell.textContent : type === 'b' ? (raw === '1' ? 'Có' : 'Không')
          : type === 'str' || type === 'e' ? raw : raw !== '' && style.date ? serialDate(Number(raw)) : formatNumber(raw, style.code);
        if (text) line[c] = { runs: [{ s: text.replace(/\r\n?/g, '\n'), ...marksOf(style.font) }], a: style.align || (type === 'n' && !style.date ? 'r' : 'l') };
      }
      if (line.some(Boolean)) grid.push(line);
    }
    if (!grid.length) continue;
    used += 1;
    if (used > 5) { notes.add('Tệp Excel có nhiều trang tính: chỉ lấy 5 trang tính đầu.'); break; }
    if (used > 1) blocks.push({ k: 'text', a: 'l', d: 0, z: 'n', runs: [{ s: sheet.getAttribute('name') || `Trang tính ${used}`, b: true }] });
    // Bỏ cột trống, rồi tách các dòng chỉ có một ô (tên công ty, tiêu đề, ghi chú) ra khỏi bảng thành đoạn chữ.
    const keep = [...Array(Math.max(...grid.map((line) => line.length))).keys()].filter((c) => grid.some((line) => line[c]));
    grid = grid.map((line) => keep.map((c) => line[c] || { runs: [], a: '' }));
    const count = (line) => line.filter((cell) => cell.runs.length).length;
    const asText = (line) => { const cell = line.find((x) => x.runs.length); return { k: 'text', a: cell.a === 'r' ? 'r' : cell.a || 'l', d: 0, z: 'n', runs: cell.runs }; };
    const first = grid.findIndex((line) => count(line) > 1);
    if (first < 0) { blocks.push(...grid.map(asText)); continue; }
    let last = grid.length;
    while (last > first + 1 && count(grid[last - 1]) === 1) last -= 1;
    blocks.push(...grid.slice(0, first).map(asText));
    const numeric = (cell) => /^-?[\d.,]+%?$/.test(runsText(cell.runs));
    const body = grid.slice(first, last);
    const header = body.length > 1 && !body[0].some(numeric) && count(body[0]) >= Math.max(2, keep.length - 1);
    const block = makeTable(body, { widths: keep.map((c) => colWidths[c] || 9), header, sizePt: keep.length > 7 ? 10 : 12 }, notes);
    if (block) blocks.push(block);
    blocks.push(...grid.slice(last).map(asText));
  }
  if (zip.names.some((name) => name.startsWith('xl/media/'))) notes.add('Hình trong tệp Excel không lấy được (chỉ lấy chữ và số).');
  if (blocks.length) notes.add('Số trong bảng Excel được lấy theo kết quả đang hiện. Muốn tự tính thì đặt lại công thức trong bảng.');
  return finish(blocks, notes);
}

/** Đọc tệp Word / Excel người dùng chọn → { blocks, notes }. Lỗi có lời giải thích để hiện thẳng. */
export async function importFile(file) {
  const name = file.name || '';
  if (file.size > MAX_IMPORT_BYTES) throw new Error('Tệp nặng hơn 50 MB. Hãy giảm dung lượng hình trong tệp rồi thử lại.');
  if (/\.(doc|xls)$/i.test(name)) throw new Error(`Tệp ${/doc$/i.test(name) ? 'Word đời cũ (.doc)' : 'Excel đời cũ (.xls)'} chưa mở được để sửa trên web. Mở bằng ${/doc$/i.test(name) ? 'Word, chọn Lưu thành → .docx' : 'Excel, chọn Lưu thành → .xlsx'} rồi thử lại.`);
  if (!/\.(docx|xlsx)$/i.test(name)) throw new Error('Chọn tệp Word (.docx) hoặc Excel (.xlsx).');
  const zip = await unzip(file);
  const result = zip.has('word/document.xml') ? await readDocx(zip) : zip.has('xl/workbook.xml') ? await readXlsx(zip) : null;
  if (!result) throw new Error('Tệp này không phải Word (.docx) / Excel (.xlsx).');
  if (!result.blocks.length) throw new Error('Không thấy chữ nào trong tệp. Nếu tệp là ảnh chụp giấy tờ, hãy tải lên ở mục "Giấy tờ đã tải lên".');
  return result;
}

/* ---------- Nội dung dán ---------- */
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'PRE', 'DT', 'DD', 'DL', 'CENTER']);
const SKIP_TAGS = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'IMG', 'SVG', 'OBJECT', 'IFRAME', 'TEMPLATE', 'NOSCRIPT', 'BUTTON', 'SELECT', 'TEXTAREA']);
const ALIGN = { center: 'c', right: 'r', end: 'r', justify: 'j', left: 'l', start: 'l' };
const toPt = (css) => { const m = /^([\d.]+)(pt|px|in|cm)$/.exec(css || ''); return m ? Number(m[1]) * { pt: 1, px: 0.75, in: 72, cm: 28.35 }[m[2]] : 0; };

function htmlBlocks(html, notes) {
  const doc = new DOMParser().parseFromString(html, 'text/html');   // tài liệu tách rời: không chạy mã, không tải ảnh
  const fromWord = /office:word|MsoNormal/i.test(html);
  const collect = (root, start, inCell) => {
    const out = [];
    let runs = [];
    let sizes = [];
    let props = start;
    const flush = (force) => {
      const fixed = trimRuns(runs);
      if (fixed.length || (force && !inCell)) out.push({ k: 'text', a: props.a || 'l', d: props.d || 0, z: 'n', ...fitSize(mainSize(sizes)), runs: fixed });
      runs = [];
      sizes = [];
    };
    const walk = (node, ctx) => {
      if (node.nodeType === 3) {
        const s = (ctx.pre ? node.data : node.data.replace(/[\t\r\n ]+/g, ' ')).replace(/ /g, ' ');
        if (s && (runs.length || s.trim())) { runs.push({ s, ...marksOf(ctx) }); sizes.push([ctx.pt, s.trim().length]); }
        return;
      }
      if (node.nodeType !== 1 || SKIP_TAGS.has(node.nodeName.toUpperCase())) return;
      const tag = node.nodeName.toUpperCase();
      if (tag === 'BR') { if (runs.length) runs.push({ s: '\n' }); return; }
      const css = node.style || {};
      const next = { ...ctx };
      if (/^(B|STRONG|TH|H[1-6])$/.test(tag)) next.b = true;
      if (/^(I|EM)$/.test(tag)) next.i = true;
      if (tag === 'U') next.u = true;
      if (css.fontWeight) next.b = /bold/.test(css.fontWeight) || Number(css.fontWeight) >= 600;
      if (css.fontStyle) next.i = css.fontStyle === 'italic';
      if (/underline/.test(`${css.textDecoration} ${css.textDecorationLine}`)) next.u = true;
      if (/pre/.test(css.whiteSpace || '')) next.pre = true;
      next.pt = toPt(css.fontSize) || ctx.pt;
      if (tag === 'TABLE' && !inCell) {
        flush();
        const sizesIn = [];
        const cells = [...node.rows].map((tr) => [...tr.cells].flatMap((td) => {
          const align = ALIGN[td.style.textAlign] || ALIGN[(td.align || '').toLowerCase()];
          const parts = collect(td, { ...next, b: td.nodeName === 'TH' || /bold|[6-9]00/.test(td.style.fontWeight), pt: toPt(td.style.fontSize), a: align }, true);
          for (const part of parts) sizesIn.push([part.fs, runsText(part.runs).length]);
          const a = parts[0]?.a || align || 'l';
          return [{ runs: parts.flatMap((part, i) => (i ? [{ s: '\n' }, ...part.runs] : part.runs)), a: a === 'j' ? 'l' : a }, ...Array.from({ length: Math.min(MAX_COLS, td.colSpan) - 1 }, () => ({ runs: [], a: '' }))];
        }));
        const widths = [...(node.rows[0]?.cells || [])].flatMap((td) => Array.from({ length: td.colSpan }, () => (toPt(td.style.width) || Number(td.width) || 0) / td.colSpan));
        const block = makeTable(cells, { widths: widths.every(Boolean) ? widths : [], borderless: fromWord && !/solid|double|dashed/i.test(node.outerHTML) && !(Number(node.border) > 0), sizePt: mainSize(sizesIn) }, notes);
        if (block) out.push(block);
        return;
      }
      const isBlock = BLOCK_TAGS.has(tag) || (inCell && tag === 'TR');
      if (isBlock) {
        flush();
        next.a = ALIGN[css.textAlign] || ALIGN[(node.getAttribute('align') || '').toLowerCase()] || (tag === 'CENTER' ? 'c' : ctx.a);
        next.d = toPt(css.marginLeft) >= 14 ? 2 : toPt(css.textIndent) >= 10 ? 1 : ctx.d || 0;
        props = next;
        if (tag === 'LI') { const list = node.parentElement; runs.push({ s: list?.nodeName === 'OL' ? `${[...list.children].indexOf(node) + (list.start || 1)}. ` : '• ', ...marksOf(next) }); }
      }
      node.childNodes.forEach((child) => walk(child, next));
      if (isBlock) { flush(); props = ctx; }
      else if (inCell && tag === 'TD') runs.push({ s: ' ' });
    };
    root.childNodes.forEach((child) => walk(child, start));
    flush();
    return out;
  };
  return collect(doc.body, { a: '', d: 0 }, false);
}

function textBlocks(text, notes) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const tabs = lines.map((line) => line.split('\t').length);
  if (tabs[0] > 1 && tabs.every((n) => n === tabs[0])) {
    const block = makeTable(lines.map((line) => line.split('\t').map((s) => ({ runs: s ? [{ s }] : [], a: 'l' }))), {}, notes);
    return block ? [block] : [];
  }
  return lines.filter((line) => line.trim()).map((line) => ({ k: 'text', a: 'l', d: 0, z: 'n', runs: [{ s: line.replace(/ /g, ' ') }] }));
}

/** Các đoạn vừa chép / cắt bằng nút trên thanh công cụ: dán lại thì giữ nguyên bảng, chỗ ký, ô điền. */
let clip = null;
const tidy = (text) => text.replace(/\r\n?/g, '\n').trim();
export const clipText = () => clip?.text || '';
export const isClip = (text) => !!clip && tidy(text) === tidy(clip.text);
export function setClip(blocks) {
  clip = { blocks: structuredClone(blocks), text: blocks.map(blockText).join('\n') };
  return { text: clip.text, html: blocksHtml(blocks) };
}
/** Nội dung trong bộ nhớ tạm → các khối. */
export function readClipboard({ html = '', text = '' }) {
  if (isClip(text)) return { blocks: structuredClone(clip.blocks), notes: [] };
  const notes = new Set();
  const blocks = html ? htmlBlocks(html, notes) : [];
  return finish(blocks.length ? blocks : textBlocks(text, notes), notes);
}

const blockText = (block) => (block.k === 'table' ? [block.head, ...block.rows].map((row) => row.map(cellText).join('\t')).join('\n')
  : block.k === 'sign' ? `${block.left}\t${block.right}\n${block.left_name}\t${block.right_name}` : block.k === 'break' ? '' : block.runs.map((run) => run.s || '……').join(''));
/** HTML đưa vào bộ nhớ tạm để dán sang Word vẫn còn định dạng; tạo bằng createElement nên không lẫn mã. */
function blocksHtml(blocks) {
  const root = document.createElement('div');
  const fill = (el, runs) => { for (const run of runs) { const span = document.createElement('span'); span.textContent = run.s || '……'; if (run.b) span.style.fontWeight = 'bold'; if (run.i) span.style.fontStyle = 'italic'; if (run.u) span.style.textDecoration = 'underline'; span.style.whiteSpace = 'pre-wrap'; el.appendChild(span); } };
  const css = { l: 'left', c: 'center', r: 'right', j: 'justify' };
  for (const block of blocks) {
    if (block.k === 'text') { const p = document.createElement('p'); p.style.textAlign = css[block.a]; if (block.fs) p.style.fontSize = `${block.fs}pt`; if (block.d === 1) p.style.textIndent = '1.1cm'; if (block.d === 2) p.style.marginLeft = '1.1cm'; fill(p, block.runs); root.appendChild(p); }
    if (block.k === 'table' || block.k === 'sign') {
      const grid = block.k === 'table' ? [block.head, ...block.rows] : [[block.left, block.right], [block.left_name, block.right_name]];
      const table = document.createElement('table');
      if (block.k === 'table' && !block.nb) { table.border = '1'; table.style.borderCollapse = 'collapse'; }
      grid.forEach((row, r) => { const tr = table.insertRow(); row.forEach((cell, c) => { const td = tr.insertCell(); td.style.textAlign = css[cell?.a || (r === 0 ? 'c' : block.a?.[c]) || 'l']; fill(td, typeof cell === 'string' ? [{ s: cell, b: r === 0 && !block.nh }] : cell.r); }); });
      root.appendChild(table);
    }
  }
  return root.innerHTML;
}
