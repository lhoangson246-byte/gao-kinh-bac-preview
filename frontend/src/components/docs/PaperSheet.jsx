import { useEffect, useRef, useState } from 'react';
import { EditDate, EditText, RichText, RunsView, mergeRuns } from './Editable.jsx';
import { autoFormat } from './autoFormat.js';
import { MAX_BLOCKS, MAX_COLS, MAX_ROWS, clipText, importFile, isClip, readClipboard, setClip } from './docImport.js';
import { cellRuns, cellText, cellValue, colName, isFormula, numberIn, shiftFormulas } from './formula.js';

export const PAPER_FIELDS = {
  party: ['Tên bên mua', '…………………………………………'],
  party_address: ['Địa chỉ bên mua', '……………………………………………………'],
  party_tax: ['Mã số thuế bên mua', '……………………'],
  party_rep: ['Người đại diện bên mua', '……………………………'],
  party_role: ['Chức vụ', '………………'],
  party_phone: ['Điện thoại bên mua', '……………………'],
};
const FIELD_NAME = { ...Object.fromEntries(Object.entries(PAPER_FIELDS).map(([key, [name]]) => [key, name])), number: 'Số văn bản', date: 'Ngày lập' };

let counter = 0;
const uid = () => { counter += 1; return `b${counter}`; };
/** Mỗi khối có mã riêng trên màn hình để thêm / xoá / đổi chỗ không làm nhảy con trỏ; mã này không lưu. */
export const withIds = (data) => ({ ...data, blocks: data.blocks.map((block) => ({ ...block, _id: uid() })) });
export const withoutIds = (data) => ({ ...data, blocks: data.blocks.map(({ _id, ...block }) => block) });
const newText = (like) => ({ _id: uid(), k: 'text', a: like?.k === 'text' ? like.a : 'j', d: like?.k === 'text' ? like.d : 1, z: 'n', runs: [] });

/** Gom các đoạn chữ liền nhau thành một ô sửa; ô điền (tên bên mua, số, ngày…) tách riêng. */
function segmentsOf(runs) {
  const out = [];
  for (const run of runs) {
    if (run.f) out.push({ field: run });
    else if (out.length && out[out.length - 1].runs) out[out.length - 1].runs.push(run);
    else out.push({ runs: [run] });
  }
  return out;
}

function Field({ run, data, number, date, onFields, onNumber, onDate, readOnly, editLabels, onFocus, numberHint }) {
  const className = run.b ? 'strong' : '';
  if (editLabels && !readOnly) return <span className="doc-chip" title="Ô này được điền khi lập văn bản">{FIELD_NAME[run.f]}</span>;
  if (run.f === 'date') return <EditDate value={date} onChange={onDate} readOnly={readOnly} />;
  if (run.f === 'number') return <EditText value={number} className={className} label="Số văn bản" placeholder={numberHint || '…'} blank="…………" readOnly={readOnly} onChange={onNumber} onFocus={onFocus} />;
  const [name, dots] = PAPER_FIELDS[run.f];
  return <EditText value={data.fields[run.f] || ''} className={className} label={name} placeholder={name} blank={dots} readOnly={readOnly} onFocus={onFocus}
                   onChange={(v) => onFields({ ...data.fields, [run.f]: v })} />;
}

function TextBlock({ block, onChange, onSplit, onRemove, onBlocks, fieldProps, readOnly, onFocus }) {
  const segments = segmentsOf(block.runs);
  const className = `pb a-${block.a} d-${block.d} z-${block.z}`;
  const style = block.fs ? { fontSize: `${block.fs}pt` } : undefined;
  if (readOnly) {
    // Tiêu đề điều khoản không nằm trơ ở cuối trang: giữ cùng trang với đoạn kế tiếp.
    const heading = block.runs[0]?.b && block.runs.reduce((n, run) => n + (run.s?.length || 20), 0) < 140;
    return <p className={`${className}${heading ? ' keep' : ''}`} style={style}>{segments.length ? segments.map((seg, i) => (seg.field ? <Field key={i} run={seg.field} readOnly {...fieldProps} /> : <RunsView key={i} runs={seg.runs} />)) : <br />}</p>;
  }
  if (!segments.some((seg) => seg.field)) {
    return <p className={className} style={style}><RichText runs={block.runs} onChange={(runs) => onChange({ ...block, runs })} onSplit={onSplit} onRemove={onRemove} onBlocks={onBlocks} onFocus={onFocus} placeholder="Gõ nội dung…" /></p>;
  }
  const replace = (index, runs) => onChange({ ...block, runs: mergeRuns(segments.flatMap((seg, i) => (i === index ? runs : seg.field ? [seg.field] : seg.runs))) });
  const lead = (i, before) => mergeRuns([...segments.slice(0, i).flatMap((x) => (x.field ? [x.field] : x.runs)), ...before]);
  return (
    <p className={className} style={style}>
      {segments.map((seg, i) => (seg.field
        ? <Field key={`f${i}`} run={seg.field} {...fieldProps} onFocus={onFocus} />
        : <RichText key={`t${i}`} runs={seg.runs} onChange={(runs) => replace(i, runs)} onFocus={onFocus}
            onSplit={i === segments.length - 1 ? (before, after) => onSplit(lead(i, before), after) : undefined}
            onBlocks={i === segments.length - 1 ? (before, blocks, after, notes) => onBlocks(lead(i, before), blocks, after, notes) : undefined} />))}
    </p>
  );
}

/** Một ô bảng. Ô có công thức (=B2*C2) hiện kết quả; bấm vào thì hiện công thức để sửa. */
function Cell({ block, r, c, onCell, onGrid, onFocus }) {
  const cell = r ? block.rows[r - 1][c] : block.head[c];
  const [focused, setFocused] = useState(false);
  const box = useRef(null);
  const formula = isFormula(cellText(cell));
  const runs = formula && !focused ? [{ ...cellRuns(cell)[0], s: cellValue(block, r, c) }] : cellRuns(cell);
  useEffect(() => {
    if (!focused || !formula) return;
    const el = box.current.querySelector('.doc-edit');
    if (document.activeElement === el) window.getSelection().collapse(el, el.childNodes.length);   // con trỏ về cuối công thức
  }, [focused]);   // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next) => {
    const own = typeof cell === 'object' && cell.a ? { a: cell.a } : {};
    onCell(own.a || next.some((run) => run.b || run.i || run.u) ? { r: next, ...own } : next.map((run) => run.s).join('').slice(0, 1000));
  };
  return (
    <span ref={box} className={formula ? 'cell formula' : 'cell'} title={formula && !focused ? cellText(cell) : undefined}>
      <RichText runs={runs} lines label={`Ô ${colName(c)}${r + 1}`} onChange={change}
                onEnter={() => formula && (document.activeElement.blur(), true)} onFocus={() => { setFocused(true); onFocus(r, c); }} onBlur={() => setFocused(false)}
                onTable={(table) => onGrid(r, c, table)} />
    </span>
  );
}

function TableBlock({ block, onChange, onNote, readOnly, onFocus, active, cell }) {
  const style = { width: `${block.width}%`, ...(block.fs ? { fontSize: `${block.fs}pt` } : {}) };
  const cols = <colgroup>{block.head.map((_, i) => <col key={i} style={{ width: `${block.w[i]}%` }} />)}</colgroup>;
  const className = `pb-table${block.nb ? ' plain' : ''}${active ? ' active' : ''}`;
  const setCell = (r, c) => (value) => onChange(withCell(block, r, c, value));
  // Dán một bảng (từ Excel, Word) vào ô: điền từ ô đó sang phải và xuống dưới, thiếu dòng thì thêm.
  const paste = (r, c, table) => {
    const grid = [block.head, ...block.rows].map((row) => [...row]);
    [table.head, ...table.rows].forEach((row, i) => {
      if (r + i > MAX_ROWS) return;
      if (!grid[r + i]) grid[r + i] = block.head.map(() => '');
      row.forEach((value, j) => { if (c + j < block.head.length) grid[r + i][c + j] = value; });
    });
    if (c + table.head.length > block.head.length) onNote?.('Bảng vừa dán nhiều cột hơn: phần thừa bên phải đã bỏ. Thêm cột rồi dán lại nếu cần.');
    onChange({ ...block, head: grid[0], rows: grid.slice(1) });
  };
  const row = (cells, r, Tag) => (
    <tr key={r}>{cells.map((value, c) => {
      const align = typeof value === 'object' && value.a ? `a-${value.a}` : Tag === 'td' ? `a-${block.a[c]}` : '';
      const text = cellText(value);
      return (
        <Tag key={c} className={`${align}${cell?.r === r && cell.c === c ? ' at' : ''}`}>
          {active && r === 0 && <span className="cell-col" contentEditable={false} aria-hidden="true">{colName(c)}</span>}
          {active && c === 0 && <span className="cell-row" contentEditable={false} aria-hidden="true">{r + 1}</span>}
          {readOnly ? <RunsView runs={isFormula(text) ? [{ ...cellRuns(value)[0], s: cellValue(block, r, c) }] : cellRuns(value)} />
            : <Cell block={block} r={r} c={c} onCell={setCell(r, c)} onGrid={paste} onFocus={onFocus} />}
        </Tag>
      );
    })}</tr>
  );
  return (
    <table className={className} style={style}>
      {cols}
      {!block.nh && <thead>{row(block.head, 0, 'th')}</thead>}
      <tbody>{block.nh && row(block.head, 0, 'td')}{block.rows.map((cells, i) => row(cells, i + 1, 'td'))}</tbody>
    </table>
  );
}
const withCell = (block, r, c, value) => (r ? { ...block, rows: block.rows.map((row, i) => (i === r - 1 ? row.map((x, j) => (j === c ? value : x)) : row)) }
  : { ...block, head: block.head.map((x, j) => (j === c ? value : x)) });
const eachCell = (block, change) => ({ ...block, head: block.head.map((cell, c) => change(cell, 0, c)), rows: block.rows.map((row, r) => row.map((cell, c) => change(cell, r + 1, c))) });
const plainCell = (cell) => { const runs = cellRuns(cell).map((run) => ({ s: run.s })); return typeof cell === 'object' && cell.a ? { r: mergeRuns(runs), a: cell.a } : runs.map((run) => run.s).join(''); };

function SignBlock({ block, onChange, readOnly, onFocus }) {
  const part = (key, label, placeholder) => <EditText value={block[key]} label={label} placeholder={placeholder} readOnly={readOnly} onFocus={onFocus} onChange={(v) => onChange({ ...block, [key]: v })} />;
  return (
    <div className="pb-sign">
      <div><b>{part('left', 'Chức danh ký bên trái', 'Bên ký')}</b><b className="name">{part('left_name', 'Tên người ký bên trái', 'Tên người ký')}</b></div>
      <div><b>{part('right', 'Chức danh ký bên phải', 'Bên ký')}</b><b className="name">{part('right_name', 'Tên người ký bên phải', 'Tên người ký')}</b></div>
    </div>
  );
}

const SIZES = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 36];
const sizeOf = (block) => block?.fs || { l: 14, s: 11 }[block?.z] || 13;
const isBlank = (blocks) => blocks.every((b) => b.k === 'text' && !b.runs.some((run) => run.f || run.s?.trim()));

/**
 * Văn bản khổ A4 dọc (hợp đồng, biểu mẫu): từng đoạn sửa thẳng trên tờ. Ô "bên mua", số và ngày xuất hiện ở đâu thì đổi ở đó.
 * Thanh công cụ áp dụng cho đoạn đang đặt con trỏ, hoặc mọi đoạn đang chọn (Shift + bấm, nút "Chọn hết"). Mọi thay đổi hoàn tác được.
 */
export default function PaperSheet({ data, number, date, onData, onNumber, onDate, readOnly = false, editLabels = false, numberHint = '' }) {
  const [activeId, setActiveId] = useState(null);
  const [anchorId, setAnchorId] = useState(null);      // đầu kia của vùng chọn nhiều đoạn
  const [cell, setCell] = useState(null);              // ô bảng đang đứng { r, c }
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const history = useRef({ past: [], future: [], tag: '', at: 0 });
  const [, redraw] = useState(0);
  const focusNext = useRef(null);
  const root = useRef(null);
  const picker = useRef(null);
  const current = useRef(null);
  current.current = { data, activeId };
  useEffect(() => {
    if (!focusNext.current) return;
    const el = root.current?.querySelector(`[data-block="${focusNext.current}"] .doc-edit`);
    focusNext.current = null;
    if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); }
  });
  useEffect(() => {
    if (!note) return undefined;
    const timer = window.setTimeout(() => setNote(''), 9000);
    return () => window.clearTimeout(timer);
  }, [note]);

  /** Mọi thay đổi đi qua đây để hoàn tác được. Gõ liên tục trong cùng một đoạn (cùng tag) tính là một bước. */
  const commit = (next, tag = '') => {
    const h = history.current;
    const now = Date.now();
    const before = current.current.data;
    if (!tag || tag !== h.tag || now - h.at > 1500) h.past = [...h.past.slice(-79), before];
    Object.assign(h, { tag, at: now, future: [] });
    current.current.data = { ...before, ...next };
    onData(current.current.data);
  };
  const travel = (from, to) => {
    const h = history.current;
    const target = h[from].pop();
    if (!target) return;
    h[to].push(current.current.data);
    h.tag = '';
    current.current.data = target;
    onData(target);
    redraw((n) => n + 1);
  };
  const undo = () => travel('past', 'future');
  const redo = () => travel('future', 'past');

  const fieldProps = { data, number, date, onNumber, onDate, editLabels, numberHint, onFields: (fields) => commit({ fields }, 'fields') };
  if (readOnly) {
    return (
      <article className="doc-sheet paper">
        {data.blocks.map((block, i) => (block.k === 'break' ? <div key={i} className="pb-break" />
          : block.k === 'table' ? <TableBlock key={i} block={block} readOnly />
            : block.k === 'sign' ? <SignBlock key={i} block={block} readOnly />
              : <TextBlock key={i} block={block} readOnly fieldProps={fieldProps} />))}
      </article>
    );
  }

  const index = data.blocks.findIndex((b) => b._id === activeId);
  const active = data.blocks[index];
  const anchor = data.blocks.findIndex((b) => b._id === anchorId);
  const [low, high] = index < 0 ? [-1, -2] : anchor < 0 ? [index, index] : [Math.min(index, anchor), Math.max(index, anchor)];
  const many = high > low;
  const picked = data.blocks.slice(Math.max(low, 0), high + 1);
  const isPicked = (i) => i >= low && i <= high;
  const pick = (id) => { setActiveId(id); setAnchorId(null); };
  const select = (id) => { if (id !== activeId) setCell(null); pick(id); };

  const setBlocks = (blocks, tag) => commit({ blocks }, tag);
  const change = (id) => (next) => setBlocks(current.current.data.blocks.map((b) => (b._id === id ? next : b)), `type:${id}`);
  const withNewIds = (blocks) => blocks.map((block) => ({ ...block, _id: uid() }));
  const tooMany = (extra) => { if (data.blocks.length + extra <= MAX_BLOCKS) return false; setNote(`Văn bản tối đa ${MAX_BLOCKS} đoạn.`); return true; };
  const insertAfter = (at, list, focus = true) => {
    if (tooMany(list.length)) return;
    const fresh = withNewIds(list);
    const blocks = [...data.blocks];
    blocks.splice(at < 0 ? blocks.length : at + 1, 0, ...fresh);
    pick(fresh.at(-1)._id);
    setCell(null);
    if (focus) focusNext.current = fresh[0]._id;
    setBlocks(blocks);
  };
  const split = (id) => (before, after) => {
    const { blocks } = current.current.data;
    const at = blocks.findIndex((b) => b._id === id);
    const next = { ...newText(blocks[at]), ...(blocks[at].fs ? { fs: blocks[at].fs } : {}), runs: after };
    pick(next._id);
    focusNext.current = next._id;
    setBlocks([...blocks.slice(0, at), { ...blocks[at], runs: before }, next, ...blocks.slice(at + 1)]);
  };
  /** Dán nhiều đoạn / bảng vào giữa một đoạn: phần trước, nội dung dán, phần sau. */
  const pasteInto = (id) => (before, list, after, notes) => {
    if (tooMany(list.length + 1)) return false;
    const { blocks } = current.current.data;
    const at = blocks.findIndex((b) => b._id === id);
    const fresh = withNewIds(list);
    pick(fresh.at(-1)._id);
    focusNext.current = fresh.at(-1)._id;
    setBlocks([...blocks.slice(0, at), ...(before.length ? [{ ...blocks[at], runs: before }] : []), ...fresh,
      ...(after.length ? [{ ...blocks[at], _id: uid(), runs: after }] : []), ...blocks.slice(at + 1)]);
    if (notes?.length) setNote(notes.join(' '));
    return true;
  };
  const removeRange = (from, to) => {
    const left = [...data.blocks.slice(0, from), ...data.blocks.slice(to + 1)];
    const blocks = left.length ? left : [newText()];
    pick((blocks[from - 1] || blocks[0])._id);
    setCell(null);
    setBlocks(blocks);
  };
  const removeOne = (id) => { const at = data.blocks.findIndex((b) => b._id === id); if (data.blocks.length > 1) { focusNext.current = data.blocks[at - 1]?._id || null; removeRange(at, at); } };
  const move = (step) => {
    const blocks = [...data.blocks];
    const group = blocks.splice(low, high - low + 1);
    blocks.splice(low + step, 0, ...group);
    setBlocks(blocks);
  };
  /** Sửa mọi đoạn đang chọn. */
  const edit = (fn) => setBlocks(data.blocks.map((b, i) => (isPicked(i) ? fn(b) : b)));
  const editText = (values) => edit((b) => (b.k === 'text' ? { ...b, ...values } : b));

  /* ---------- Đậm, nghiêng, gạch chân ---------- */
  const MARKS = { bold: 'b', italic: 'i', underline: 'u' };
  const mark = (command) => {
    if (!many) { document.execCommand(command); return; }
    const key = MARKS[command];
    const runsOf = (b) => (b.k === 'text' ? b.runs : b.k === 'table' ? [b.head, ...b.rows].flat().flatMap(cellRuns) : []);
    const on = !picked.flatMap(runsOf).every((run) => run[key]);
    const paint = (runs) => mergeRuns(runs.map((run) => { const { [key]: _old, ...rest } = run; return on ? { ...rest, [key]: true } : rest; }));
    edit((b) => (b.k === 'text' ? { ...b, runs: paint(b.runs) } : b.k === 'table' ? eachCell(b, (x) => (cellText(x) ? { ...(typeof x === 'object' && x.a ? { a: x.a } : {}), r: paint(cellRuns(x)) } : x)) : b));
  };
  const clear = () => edit((b) => {
    const { fs: _fs, ...rest } = b;
    if (b.k === 'text') return { ...rest, a: 'j', d: 0, z: 'n', runs: mergeRuns(b.runs.map((run) => (run.f ? { f: run.f } : { s: run.s }))) };
    return b.k === 'table' ? eachCell(rest, plainCell) : b;
  });
  const align = (a) => {
    if (many || active.k === 'text') { editText({ a }); return; }
    if (!cell || cell.r === 0) {
      // Dòng tiêu đề: chỉ ô đang đứng. Chưa đứng ở ô nào: cả bảng.
      edit((b) => (cell ? withCell(b, 0, cell.c, { r: cellRuns(b.head[cell.c]), a }) : { ...eachCell(b, plainAlign), a: b.a.map(() => a) }));
      return;
    }
    edit((b) => ({ ...eachCell(b, (x, r, c) => (r && c === cell.c ? plainAlign(x) : x)), a: b.a.map((x, c) => (c === cell.c ? a : x)) }));
  };
  const plainAlign = (x) => { if (typeof x === 'string') return x; return x.r.some((run) => run.b || run.i || run.u) ? { r: x.r } : cellText(x); };
  const tidy = () => {
    const whole = !many;
    const source = whole ? data.blocks : picked;
    const done = autoFormat(source, uid, whole);
    if (data.blocks.length - source.length + done.length > MAX_BLOCKS) { setNote(`Văn bản tối đa ${MAX_BLOCKS} đoạn.`); return; }
    document.activeElement?.blur();
    setBlocks(whole ? done : [...data.blocks.slice(0, low), ...done, ...data.blocks.slice(high + 1)]);
    setNote(`Đã trình bày lại ${whole ? 'cả văn bản' : `${picked.length} đoạn`}: tách từng dòng, đưa tiêu đề ra giữa, in đậm đề mục, căn đều nội dung. Không ưng thì bấm Hoàn tác.`);
  };

  /* ---------- Cắt, chép, dán ---------- */
  const inside = (node) => !!node && !!root.current?.contains(node);
  const hasText = () => { const s = window.getSelection(); return !many && !!s && !s.isCollapsed && inside(s.anchorNode); };
  const copy = async (cut) => {
    if (hasText()) { document.execCommand(cut ? 'cut' : 'copy'); return; }
    if (!picked.length) { setNote('Bôi đen chữ, hoặc bấm vào đoạn muốn chép trước.'); return; }
    const { text, html } = setClip(picked.map(({ _id, ...block }) => block));
    const count = picked.length;
    if (cut) removeRange(low, high);
    setNote(`Đã ${cut ? 'cắt' : 'chép'} ${count > 1 ? `${count} đoạn` : 'đoạn đang chọn'}. Bấm vào chỗ muốn đặt rồi bấm Dán.`);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    } catch { try { await navigator.clipboard.writeText(text); } catch { /* vẫn dán được trong trang này */ } }
  };
  const paste = async () => {
    const el = inside(document.activeElement) && document.activeElement.isContentEditable ? document.activeElement : null;
    let html = '';
    let text = '';
    try {
      for (const item of await navigator.clipboard.read()) {
        if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
        if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
      }
    } catch {
      try { text = await navigator.clipboard.readText(); } catch { text = clipText(); }
    }
    if (!text && !html) { setNote('Trình duyệt chưa cho nút này đọc nội dung đã chép. Bấm vào chỗ cần dán rồi nhấn Ctrl+V (điện thoại: nhấn giữ → Dán).'); return; }
    if (el?.isConnected && !isClip(text)) {
      const transfer = new DataTransfer();
      if (html) transfer.setData('text/html', html);
      transfer.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
      return;
    }
    const { blocks, notes } = readClipboard({ html, text });
    if (blocks.length) insertAfter(high, blocks);
    if (notes.length) setNote(notes.join(' '));
  };
  /** Ctrl+V khi đang chọn cả đoạn (con trỏ không nằm trong ô chữ): đặt sau vùng chọn. */
  const pasteOutside = (e) => {
    if (e.target.isContentEditable) return;
    e.preventDefault();
    const { blocks, notes } = readClipboard({ html: e.clipboardData.getData('text/html'), text: e.clipboardData.getData('text/plain') });
    if (blocks.length) insertAfter(high, blocks);
    if (notes.length) setNote(notes.join(' '));
  };
  const selectAll = () => {
    window.getSelection()?.removeAllRanges();
    setCell(null);
    setAnchorId(data.blocks[0]._id);
    setActiveId(data.blocks.at(-1)._id);
    root.current.focus({ preventScroll: true });
  };
  const addFile = async (file) => {
    if (!file) return;
    setBusy(true);
    setNote('');
    try {
      const { blocks, notes } = await importFile(file);
      const now = current.current.data.blocks;
      const empty = isBlank(now);
      const fresh = withNewIds(blocks).slice(0, empty ? MAX_BLOCKS : MAX_BLOCKS - now.length);
      if (!fresh.length) throw new Error(`Văn bản đã đủ ${MAX_BLOCKS} đoạn.`);
      const at = now.findIndex((b) => b._id === current.current.activeId);
      setBlocks(empty ? fresh : at < 0 ? [...now, ...fresh] : [...now.slice(0, at + 1), ...fresh, ...now.slice(at + 1)]);
      pick(fresh[0]._id);
      setNote([`Đã lấy nội dung từ ${file.name}.`, ...notes].join(' '));
    } catch (err) { setNote(err.message); } finally { setBusy(false); if (picker.current) picker.current.value = ''; }
  };

  const onKeyDown = (e) => {
    const key = e.key.toLowerCase();
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const stop = (fn) => { e.preventDefault(); e.stopPropagation(); fn(); };
    if (ctrl && key === 'z') stop(e.shiftKey ? redo : undo);
    else if (ctrl && key === 'y') stop(redo);
    else if (many && ctrl && ['b', 'i', 'u'].includes(key)) stop(() => mark({ b: 'bold', i: 'italic', u: 'underline' }[key]));
    else if (many && ctrl && key === 'c') stop(() => copy(false));
    else if (many && ctrl && key === 'x') stop(() => copy(true));
    else if (many && (key === 'delete' || key === 'backspace')) stop(() => removeRange(low, high));
    else if (many && key === 'escape') stop(() => setAnchorId(null));
    // Ctrl+A lần đầu chọn hết chữ trong đoạn (trình duyệt lo), bấm lần nữa thì chọn cả văn bản.
    else if (ctrl && key === 'a') {
      const el = document.activeElement;
      if (at && el?.isContentEditable && !el.textContent) e.preventDefault();   // ô bảng trống: không có gì để chọn
      else if (!el?.isContentEditable || !el.textContent || window.getSelection().toString().length >= el.textContent.length) stop(selectAll);
    }
  };
  const onMouseDown = (id) => (e) => {
    if (e.shiftKey && activeId && id !== activeId) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      if (!anchorId) setAnchorId(activeId);
      setActiveId(id);
      setCell(null);
      root.current.focus({ preventScroll: true });
    } else if (!many || !e.shiftKey) select(id);
  };

  /* ---------- Bảng ---------- */
  const table = !many && active?.k === 'table' ? active : null;
  const setTable = (next) => setBlocks(data.blocks.map((b) => (b._id === activeId ? next : b)));
  const at = table && cell && cell.r <= table.rows.length && cell.c < table.head.length ? cell : null;
  const atName = at ? `${colName(at.c)}${at.r + 1}` : '';
  const atValue = at ? (at.r ? table.rows[at.r - 1][at.c] : table.head[at.c]) : '';
  const shift = (axis, where, delta) => eachCell(table, (x) => shiftFormulas(x, axis, where, delta));
  const addRow = () => {
    const where = at ? at.r + 1 : table.rows.length + 1;   // dòng mới nằm ngay dưới dòng đang đứng
    const next = shift('row', where, 1);
    setTable({ ...next, rows: [...next.rows.slice(0, where - 1), table.head.map(() => ''), ...next.rows.slice(where - 1)] });
  };
  const dropRow = () => {
    const where = at?.r || table.rows.length;
    const next = shift('row', where, -1);
    setTable({ ...next, rows: next.rows.filter((_, i) => i !== where - 1) });
    setCell(null);
  };
  const even = (w) => { const sum = w.reduce((x, y) => x + y, 0); return w.map((x) => Math.max(4, Math.round((x / sum) * 100))); };
  const addCol = () => {
    const where = at ? at.c + 1 : table.head.length;
    const put = (list, value) => [...list.slice(0, where), value, ...list.slice(where)];
    const next = shift('col', where, 1);
    setTable({ ...next, head: put(next.head, next.nh ? '' : 'Cột mới'), rows: next.rows.map((row) => put(row, '')), a: put(next.a, 'l'), w: even(put(next.w, 100 / (next.head.length + 1))) });
  };
  const dropCol = () => {
    const where = at ? at.c : table.head.length - 1;
    const cut = (list) => list.filter((_, i) => i !== where);
    const next = shift('col', where, -1);
    setTable({ ...next, head: cut(next.head), rows: next.rows.map(cut), a: cut(next.a), w: even(cut(next.w)) });
    setCell(null);
  };
  const widen = (step) => { const w = table.w.map((x, i) => (i === at.c ? Math.min(80, Math.max(4, x + step)) : x)); setTable({ ...table, w: even(w) }); };
  const putCell = (text, keepFocus = false) => {
    const marks = cellRuns(atValue)[0] || {};
    const own = typeof atValue === 'object' && atValue.a ? { a: atValue.a } : {};
    const next = withCell(table, at.r, at.c, marks.b || marks.i || marks.u || own.a ? { r: text ? [{ ...marks, s: text }] : [], ...own } : text);
    if (keepFocus) setBlocks(data.blocks.map((b) => (b._id === activeId ? next : b)), `fx:${activeId}:${atName}`);
    else { document.activeElement?.blur(); setTable(next); }
  };
  const isNumber = (r, c) => { const value = cellValue(table, r, c); return value !== null && numberIn(value) !== null; };
  const sumColumn = () => {
    let top = at.r - 1;
    while (top >= 1 && isNumber(top, at.c)) top -= 1;
    const first = top + 1;
    if (first >= at.r) { setNote('Đứng ở ô dưới cùng của cột số rồi bấm Cộng cột (ô ngay phía trên phải là số).'); return; }
    putCell(`=SUM(${colName(at.c)}${first + 1}:${colName(at.c)}${at.r})`);
  };
  const multiply = () => {
    // Hai ô số gần nhất bên trái cùng dòng (bỏ qua cột chữ như đơn vị tính).
    const found = [];
    for (let c = at.c - 1; c >= 0 && found.length < 2; c -= 1) if (isNumber(at.r, c)) found.unshift(c);
    if (found.length < 2) { setNote('Cần hai ô số ở bên trái cùng dòng, ví dụ Số lượng và Đơn giá.'); return; }
    putCell(`=${found.map((c) => `${colName(c)}${at.r + 1}`).join('*')}`);
  };
  const fillDown = () => setTable({ ...table, rows: table.rows.map((row, i) => (i < at.r ? row : row.map((x, c) => {
    if (c !== at.c || !row.some((y, j) => j !== c && cellText(y).trim())) return x;
    const step = i + 1 - at.r;
    const text = cellText(atValue).replace(/\$?([A-Za-z])\$?(\d{1,3})(?![\dA-Za-z(])/g, (_, name, n) => `${name.toUpperCase()}${Number(n) + step}`);
    return typeof atValue === 'object' ? { ...atValue, r: [{ ...atValue.r[0], s: text }] } : text;
  }))) });

  const h = history.current;
  const isText = picked.some((b) => b.k === 'text');
  const tool = (label, title, onClick, disabled = false, pressed) => (
    <button type="button" title={title} aria-label={title} aria-pressed={pressed} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{label}</button>
  );

  return (
    <>
      <div className="paper-tools" role="toolbar" aria-label="Công cụ soạn văn bản">
        <div className="paper-row">
        <span>
          {tool('↶ Hoàn tác', 'Hoàn tác (Ctrl+Z)', undo, !h.past.length)}
          {tool('↷', 'Làm lại (Ctrl+Y)', redo, !h.future.length)}
        </span>
        <span>
          {tool('Cắt', 'Cắt chữ đang bôi đen, hoặc cả đoạn đang chọn (Ctrl+X)', () => copy(true))}
          {tool('Chép', 'Chép chữ đang bôi đen, hoặc cả đoạn đang chọn (Ctrl+C)', () => copy(false))}
          {tool('Dán', 'Dán, giữ định dạng và bảng (Ctrl+V)', paste)}
          {tool('Chọn hết', 'Chọn cả văn bản. Chọn một số đoạn: bấm đoạn đầu, giữ Shift rồi bấm đoạn cuối', selectAll)}
        </span>
        <span>
          {tool(<b>B</b>, 'Chữ đậm (Ctrl+B)', () => mark('bold'))}
          {tool(<i>I</i>, 'Chữ nghiêng (Ctrl+I)', () => mark('italic'))}
          {tool(<u>U</u>, 'Gạch chân (Ctrl+U)', () => mark('underline'))}
          <select aria-label="Cỡ chữ" title="Cỡ chữ của đoạn hoặc bảng" disabled={!picked.some((b) => b.k === 'text' || b.k === 'table')} value={active ? sizeOf(active) : 13}
                  onChange={(e) => { const fs = Number(e.target.value); edit((b) => (b.k === 'text' ? { ...b, z: 'n', fs } : b.k === 'table' ? { ...b, fs } : b)); }}>
            {[...new Set([...SIZES, sizeOf(active)])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </span>
        <span>
          {[['l', 'Trái'], ['c', 'Giữa'], ['r', 'Phải'], ['j', 'Đều']].map(([a, name]) => <span key={a}>{tool(name, `Căn ${name.toLowerCase()}${table ? ' (cột đang đứng)' : ''}`, () => align(a), !(isText || (table && a !== 'j')), active?.a === a)}</span>)}
          {tool('⇤', 'Bớt thụt lề', () => edit((b) => (b.k === 'text' ? { ...b, d: Math.max(0, b.d - 1) } : b)), !isText)}
          {tool('⇥', 'Thụt lề', () => edit((b) => (b.k === 'text' ? { ...b, d: Math.min(2, b.d + 1) } : b)), !isText)}
        </span>
        <span>
          {tool('✨ Sửa format', many ? 'Trình bày lại các đoạn đang chọn' : 'Trình bày lại cả văn bản theo lối văn bản hành chính: tiêu đề giữa, đề mục đậm, nội dung căn đều', tidy)}
          {tool('Xoá format', 'Bỏ đậm, nghiêng, gạch chân, cỡ chữ của đoạn đang chọn', clear, !picked.length)}
        </span>
        <span>
          {tool('↑', 'Chuyển đoạn lên', () => move(-1), low < 1)}
          {tool('↓', 'Chuyển đoạn xuống', () => move(1), index < 0 || high >= data.blocks.length - 1)}
          {tool('Xoá đoạn', 'Xoá đoạn đang chọn', () => removeRange(low, high), index < 0)}
        </span>
        <span>
          {tool('+ Đoạn', 'Thêm đoạn chữ', () => insertAfter(high, [newText(active)]))}
          {tool('+ Bảng', 'Thêm bảng', () => insertAfter(high, [{ k: 'table', width: 100, w: [10, 37, 10, 13, 14, 16], a: ['c', 'l', 'c', 'r', 'r', 'r'], head: ['STT', 'Tên hàng', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền'], rows: [['1', '', 'kg', '', '', '=D2*E2'], ['2', '', 'kg', '', '', '=D3*E3'], ['', 'Cộng', '', '=SUM(D2:D3)', '', '=SUM(F2:F3)']] }]))}
          {tool('+ Ngắt trang', 'Sang trang mới từ đây', () => insertAfter(high, [{ k: 'break' }]))}
          {tool('+ Chỗ ký', 'Thêm chỗ ký hai bên', () => insertAfter(high, [{ k: 'sign', left: 'BÊN A', right: 'BÊN B', left_name: '', right_name: '' }]))}
          {tool(busy ? 'Đang đọc…' : '+ Tệp Word / Excel', 'Lấy nội dung từ tệp Word (.docx) hoặc Excel (.xlsx) dưới 50 MB, đặt sau đoạn đang chọn', () => picker.current.click(), busy)}
          <input ref={picker} type="file" hidden accept=".docx,.xlsx,.doc,.xls" onChange={(e) => addFile(e.target.files[0])} />
        </span>
        </div>
        {table && (
          <span className="table-tools">
            {tool('+ Dòng', 'Thêm dòng dưới dòng đang đứng', addRow, table.rows.length >= MAX_ROWS)}
            {tool('− Dòng', 'Xoá dòng đang đứng', dropRow, table.rows.length < 2 || at?.r === 0)}
            {tool('+ Cột', 'Thêm cột bên phải cột đang đứng', addCol, table.head.length >= MAX_COLS)}
            {tool('− Cột', 'Xoá cột đang đứng', dropCol, table.head.length < 2)}
            {tool('Cột rộng', 'Nới rộng cột đang đứng', () => widen(4), !at)}
            {tool('Cột hẹp', 'Thu hẹp cột đang đứng', () => widen(-4), !at)}
            {tool('Kẻ khung', 'Bật / tắt đường kẻ của bảng', () => setTable({ ...table, nb: !table.nb }), false, !table.nb)}
            {tool('Dòng tiêu đề', 'Dòng đầu là tiêu đề cột: in đậm, giữa, lặp lại khi bảng sang trang', () => setTable({ ...table, nh: !table.nh }), false, !table.nh)}
          </span>
        )}
        {table && (
          <div className="formula-bar">
            <b>{atName || 'fx'}</b>
            <input value={cellText(atValue)} disabled={!at} maxLength={1000} aria-label="Nội dung hoặc công thức của ô" placeholder={at ? 'Gõ chữ, số, hoặc công thức: =D2*E2   =SUM(F2:F6)   =ROUND(F7*8%;0)   =BANGCHU(F9)' : 'Bấm vào một ô trong bảng để nhập công thức'}
                   onChange={(e) => putCell(e.target.value, true)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            {at && isFormula(cellText(atValue)) && <output className={cellValue(table, at.r, at.c) === '#LỖI' ? 'bad' : ''}>= {cellValue(table, at.r, at.c)}</output>}
            {tool('Σ Cộng cột', 'Cộng các số ngay phía trên ô đang đứng', sumColumn, !at || at.r < 2)}
            {tool('× Nhân', 'Nhân hai ô số bên trái (số lượng × đơn giá)', multiply, !at || !at.r || at.c < 2)}
            {tool('Chép xuống', 'Chép công thức xuống các dòng dưới đang có nội dung', fillDown, !at || !at.r || !isFormula(cellText(atValue)) || at.r >= table.rows.length)}
          </div>
        )}
        {many && <p className="paper-hint">Đang chọn {picked.length} đoạn. Bấm vào một đoạn bất kỳ để bỏ chọn.</p>}
      </div>
      {note && <p className="paper-note" role="status">{note}<button type="button" aria-label="Đóng thông báo" onClick={() => setNote('')}>×</button></p>}
      <div className="doc-desk">
        <article className="doc-sheet paper editing" ref={root} tabIndex={-1} onKeyDownCapture={onKeyDown} onPaste={pasteOutside}>
          {data.blocks.map((block, i) => {
            const common = { block, onChange: change(block._id), onFocus: () => { if (block._id !== activeId || many) select(block._id); } };
            return (
              <div key={block._id} data-block={block._id} className={`paper-block${isPicked(i) ? ' active' : ''}${many && isPicked(i) ? ' picked' : ''}`} onMouseDown={onMouseDown(block._id)}>
                {block.k === 'break' ? <div className="pb-break"><span>Ngắt trang — phần dưới in sang trang mới</span></div>
                  : block.k === 'table' ? <TableBlock {...common} onNote={setNote} active={table === block} cell={table === block ? at : null} onFocus={(r, c) => { pick(block._id); setCell({ r, c }); }} />
                    : block.k === 'sign' ? <SignBlock {...common} />
                      : <TextBlock {...common} fieldProps={fieldProps} onSplit={split(block._id)} onBlocks={pasteInto(block._id)} onRemove={() => removeOne(block._id)} />}
              </div>
            );
          })}
        </article>
      </div>
    </>
  );
}
