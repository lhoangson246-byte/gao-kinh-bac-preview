import { useEffect, useRef, useState } from 'react';
import { EditDate, EditText, RichText, RunsView, mergeRuns } from './Editable.jsx';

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

function TextBlock({ block, onChange, onSplit, onRemove, fieldProps, readOnly, onFocus }) {
  const segments = segmentsOf(block.runs);
  const className = `pb a-${block.a} d-${block.d} z-${block.z}`;
  if (readOnly) {
    // Tiêu đề điều khoản không nằm trơ ở cuối trang: giữ cùng trang với đoạn kế tiếp.
    const heading = block.runs[0]?.b && block.runs.reduce((n, run) => n + (run.s?.length || 20), 0) < 140;
    return <p className={`${className}${heading ? ' keep' : ''}`}>{segments.length ? segments.map((seg, i) => (seg.field ? <Field key={i} run={seg.field} readOnly {...fieldProps} /> : <RunsView key={i} runs={seg.runs} />)) : <br />}</p>;
  }
  if (!segments.some((seg) => seg.field)) {
    return <p className={className}><RichText runs={block.runs} onChange={(runs) => onChange({ ...block, runs })} onSplit={onSplit} onRemove={onRemove} onFocus={onFocus} placeholder="Gõ nội dung…" /></p>;
  }
  const replace = (index, runs) => onChange({ ...block, runs: mergeRuns(segments.flatMap((seg, i) => (i === index ? runs : seg.field ? [seg.field] : seg.runs))) });
  return (
    <p className={className}>
      {segments.map((seg, i) => (seg.field
        ? <Field key={`f${i}`} run={seg.field} {...fieldProps} onFocus={onFocus} />
        : <RichText key={`t${i}`} runs={seg.runs} onChange={(runs) => replace(i, runs)} onFocus={onFocus} onSplit={i === segments.length - 1
            ? (before, after) => onSplit(mergeRuns([...segments.slice(0, i).flatMap((x) => (x.field ? [x.field] : x.runs)), ...before]), after) : undefined} />))}
    </p>
  );
}

function TableBlock({ block, onChange, readOnly, onFocus }) {
  const cell = (value, label, change) => (readOnly ? value : <EditText value={value} label={label} onChange={change} onFocus={onFocus} />);
  return (
    <table className="pb-table" style={{ width: `${block.width}%` }}>
      <colgroup>{block.head.map((_, i) => <col key={i} style={{ width: `${block.w[i]}%` }} />)}</colgroup>
      <thead><tr>{block.head.map((text, c) => <th key={c}>{cell(text, `Tên cột ${c + 1}`, (v) => onChange({ ...block, head: block.head.map((x, i) => (i === c ? v : x)) }))}</th>)}</tr></thead>
      <tbody>
        {block.rows.map((row, r) => (
          <tr key={r}>{row.map((text, c) => (
            <td key={c} className={`a-${block.a[c]}`}>{cell(text, `Dòng ${r + 1}, cột ${c + 1}`, (v) => onChange({ ...block, rows: block.rows.map((x, i) => (i === r ? x.map((y, j) => (j === c ? v : y)) : x)) }))}</td>
          ))}</tr>
        ))}
      </tbody>
    </table>
  );
}

function SignBlock({ block, onChange, readOnly, onFocus }) {
  const part = (key, label, placeholder) => <EditText value={block[key]} label={label} placeholder={placeholder} readOnly={readOnly} onFocus={onFocus} onChange={(v) => onChange({ ...block, [key]: v })} />;
  return (
    <div className="pb-sign">
      <div><b>{part('left', 'Chức danh ký bên trái', 'Bên ký')}</b><b className="name">{part('left_name', 'Tên người ký bên trái', 'Tên người ký')}</b></div>
      <div><b>{part('right', 'Chức danh ký bên phải', 'Bên ký')}</b><b className="name">{part('right_name', 'Tên người ký bên phải', 'Tên người ký')}</b></div>
    </div>
  );
}

/**
 * Văn bản khổ A4 dọc (hợp đồng): từng đoạn sửa thẳng trên tờ. Ô "bên mua", số và ngày xuất hiện ở đâu thì đổi ở đó.
 * Thanh công cụ áp dụng cho đoạn đang đặt con trỏ. Thêm, xoá, đổi chỗ đoạn đều hoàn tác được.
 */
export default function PaperSheet({ data, number, date, onData, onNumber, onDate, readOnly = false, editLabels = false, numberHint = '' }) {
  const [activeId, setActiveId] = useState(null);
  const history = useRef([]);
  const [undoable, setUndoable] = useState(0);
  const focusNext = useRef(null);
  const root = useRef(null);
  useEffect(() => {
    if (!focusNext.current) return;
    const el = root.current?.querySelector(`[data-block="${focusNext.current}"] .doc-edit`);
    focusNext.current = null;
    if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); }
  });

  const fieldProps = { data, number, date, onNumber, onDate, editLabels, numberHint, onFields: (fields) => onData({ ...data, fields }) };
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
  const setBlocks = (blocks) => onData({ ...data, blocks });
  const change = (id) => (next) => setBlocks(data.blocks.map((b) => (b._id === id ? next : b)));
  /** Thay đổi bố cục (thêm, xoá, đổi chỗ): nhớ bản trước để hoàn tác. */
  const restructure = (blocks) => {
    history.current = [...history.current.slice(-29), data.blocks];
    setUndoable(history.current.length);
    setBlocks(blocks);
  };
  const undo = () => { const before = history.current.pop(); setUndoable(history.current.length); if (before) setBlocks(before); };
  const insertAfter = (at, block) => {
    const blocks = [...data.blocks];
    blocks.splice(at < 0 ? blocks.length : at + 1, 0, block);
    setActiveId(block._id);
    focusNext.current = block._id;
    restructure(blocks);
  };
  const split = (id) => (before, after) => {
    const at = data.blocks.findIndex((b) => b._id === id);
    const current = data.blocks[at];
    const next = { ...newText(current), runs: after };
    setActiveId(next._id);
    focusNext.current = next._id;
    restructure([...data.blocks.slice(0, at), { ...current, runs: before }, next, ...data.blocks.slice(at + 1)]);
  };
  const remove = (id) => {
    if (data.blocks.length < 2) return;
    const at = data.blocks.findIndex((b) => b._id === id);
    const near = data.blocks[at - 1] || data.blocks[at + 1];
    setActiveId(near._id);
    restructure(data.blocks.filter((b) => b._id !== id));
  };
  const move = (step) => {
    const to = index + step;
    if (index < 0 || to < 0 || to >= data.blocks.length) return;
    const blocks = [...data.blocks];
    [blocks[index], blocks[to]] = [blocks[to], blocks[index]];
    restructure(blocks);
  };
  const patch = (values) => active && change(active._id)({ ...active, ...values });
  const mark = (command) => (e) => { e.preventDefault(); document.execCommand(command); };
  const isText = active?.k === 'text';
  const tool = (label, title, onClick, disabled, pressed) => (
    <button type="button" title={title} aria-label={title} aria-pressed={pressed} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{label}</button>
  );
  const resize = (cols) => {
    const head = cols > active.head.length ? [...active.head, 'Cột mới'] : active.head.slice(0, -1);
    patch({ head, w: head.map(() => Math.round(100 / head.length)), a: head.map((_, i) => active.a[i] || 'l'), rows: active.rows.map((row) => head.map((_, i) => row[i] || '')) });
  };

  return (
    <>
      <div className="paper-tools" role="toolbar" aria-label="Định dạng đoạn đang chọn">
        <span>
          <button type="button" title="Chữ đậm (Ctrl+B)" aria-label="Chữ đậm" onMouseDown={mark('bold')}><b>B</b></button>
          <button type="button" title="Chữ nghiêng (Ctrl+I)" aria-label="Chữ nghiêng" onMouseDown={mark('italic')}><i>I</i></button>
          <button type="button" title="Gạch chân (Ctrl+U)" aria-label="Gạch chân" onMouseDown={mark('underline')}><u>U</u></button>
        </span>
        <span>
          {[['l', 'Trái'], ['c', 'Giữa'], ['r', 'Phải'], ['j', 'Đều']].map(([a, name]) => <span key={a}>{tool(name, `Căn ${name.toLowerCase()}`, () => patch({ a }), !isText, active?.a === a)}</span>)}
        </span>
        <span>
          {tool('⇤', 'Bớt thụt lề', () => patch({ d: Math.max(0, active.d - 1) }), !isText || active.d === 0)}
          {tool('⇥', 'Thụt lề', () => patch({ d: Math.min(2, active.d + 1) }), !isText || active.d === 2)}
          {tool('A+', 'Chữ lớn', () => patch({ z: active.z === 'l' ? 'n' : 'l' }), !isText, active?.z === 'l')}
        </span>
        <span>
          {tool('↑', 'Chuyển đoạn lên', () => move(-1), index < 1)}
          {tool('↓', 'Chuyển đoạn xuống', () => move(1), index < 0 || index === data.blocks.length - 1)}
          {tool('Xoá đoạn', 'Xoá đoạn đang chọn', () => remove(activeId), index < 0 || data.blocks.length < 2)}
          {tool('↶ Hoàn tác', 'Hoàn tác lần thêm, xoá, đổi chỗ gần nhất', undo, !undoable)}
        </span>
        <span>
          {tool('+ Đoạn', 'Thêm đoạn chữ', () => insertAfter(index, newText(active)))}
          {tool('+ Bảng', 'Thêm bảng', () => insertAfter(index, { _id: uid(), k: 'table', width: 90, w: [20, 80], a: ['c', 'l'], head: ['STT', 'Nội dung'], rows: [['1', ''], ['2', '']] }))}
          {tool('+ Ngắt trang', 'Sang trang mới từ đây', () => insertAfter(index, { _id: uid(), k: 'break' }))}
          {tool('+ Chỗ ký', 'Thêm chỗ ký hai bên', () => insertAfter(index, { _id: uid(), k: 'sign', left: 'BÊN A', right: 'BÊN B', left_name: '', right_name: '' }))}
        </span>
        {active?.k === 'table' && (
          <span>
            {tool('+ Dòng', 'Thêm dòng vào bảng', () => patch({ rows: [...active.rows, active.head.map(() => '')] }), active.rows.length >= 100)}
            {tool('− Dòng', 'Bớt dòng cuối của bảng', () => patch({ rows: active.rows.slice(0, -1) }), active.rows.length < 2)}
            {tool('+ Cột', 'Thêm cột', () => resize(active.head.length + 1), active.head.length >= 8)}
            {tool('− Cột', 'Bớt cột cuối', () => resize(active.head.length - 1), active.head.length < 2)}
          </span>
        )}
      </div>
      <div className="doc-desk">
        <article className="doc-sheet paper editing" ref={root}>
          {data.blocks.map((block) => {
            const focus = () => setActiveId(block._id);
            const common = { block, onChange: change(block._id), onFocus: focus };
            return (
              <div key={block._id} data-block={block._id} className={`paper-block${block._id === activeId ? ' active' : ''}`} onMouseDown={focus}>
                {block.k === 'break' ? <div className="pb-break"><span>Ngắt trang — phần dưới in sang trang mới</span></div>
                  : block.k === 'table' ? <TableBlock {...common} />
                    : block.k === 'sign' ? <SignBlock {...common} />
                      : <TextBlock {...common} fieldProps={fieldProps} onSplit={split(block._id)} onRemove={() => remove(block._id)} />}
              </div>
            );
          })}
        </article>
      </div>
    </>
  );
}
