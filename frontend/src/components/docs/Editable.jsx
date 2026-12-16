import { useLayoutEffect, useRef } from 'react';
import { parseQty } from '../InventoryForms.jsx';
import { mergeRuns, readClipboard } from './docImport.js';
import { calculate } from './formula.js';

export { mergeRuns };

/*
 * Ô sửa chữ ngay trên tờ giấy (14/12/2026). Nội dung luôn đi qua textContent / createElement, không bao giờ ghép HTML:
 * dán từ Word hay trang khác chỉ lấy phần chữ và đậm / nghiêng / gạch chân, căn lề, bảng (docImport.js).
 */

const insertPlain = (event) => {
  event.preventDefault();
  document.execCommand('insertText', false, event.clipboardData.getData('text/plain').replace(/\s+/g, ' ').trim());
};
const isFormatKey = (event) => (event.ctrlKey || event.metaKey) && ['b', 'i', 'u'].includes(event.key.toLowerCase());

/** Một dòng chữ. Chỉ đọc (bản in): hiện chữ, ô trống hiện `blank` (vd. dòng chấm). */
export function EditText({ value = '', onChange, label, placeholder = '', blank = '', className = '', readOnly = false, onFocus }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.textContent !== value) el.textContent = value;
  }, [value, readOnly]);
  if (readOnly) return <span className={className}>{value || blank}</span>;
  return (
    <span ref={ref} className={`doc-edit ${className}`} contentEditable suppressContentEditableWarning role="textbox" aria-label={label} title={label}
          data-placeholder={placeholder} spellCheck={false} onFocus={onFocus}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (isFormatKey(e)) e.preventDefault(); }}
          onPaste={(e) => insertPlain(e)} onDrop={(e) => e.preventDefault()}
          onInput={(e) => {
            const text = e.currentTarget.textContent.replace(/ /g, ' ');
            if (!text) e.currentTarget.replaceChildren();   // trình duyệt để lại <br> thì dòng gợi ý không hiện
            onChange(text);
          }} />
  );
}

/** Số kiểu Việt Nam: 13872 → "13.872", 12.5 → "12,5". */
export const docNumber = (n) => (n ? Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : '');

/** Ô số: gõ 13.872 hoặc 13872 đều được, hoặc phép tính như "=25*12"; rời ô thì tự thêm dấu chấm. */
const readNumber = (text) => (text.trim().startsWith('=') ? calculate(text) : parseQty(text));
export function EditNumber({ value, onChange, label, readOnly = false }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el) el.textContent = docNumber(value);
  }, [value, readOnly]);
  if (readOnly) return docNumber(value);
  return (
    <span ref={ref} className="doc-edit num" contentEditable suppressContentEditableWarning role="textbox" inputMode="decimal" aria-label={label} title={label} data-placeholder="0"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (isFormatKey(e)) e.preventDefault(); }}
          onPaste={(e) => insertPlain(e)} onDrop={(e) => e.preventDefault()}
          onInput={(e) => onChange(readNumber(e.currentTarget.textContent))}
          onBlur={(e) => { e.currentTarget.textContent = docNumber(readNumber(e.currentTarget.textContent)); }} />
  );
}

/* ---------- Chữ có đậm / nghiêng / gạch chân ---------- */
/** Cây DOM trong ô → danh sách đoạn chữ. Chỉ đọc chữ và ba kiểu định dạng, bỏ qua mọi thứ khác. */
function readRuns(root) {
  const runs = [];
  const walk = (node, marks) => {
    if (node.nodeType === Node.TEXT_NODE) { runs.push({ s: node.data.replace(/ /g, ' '), ...marks }); return; }
    if (node.nodeName === 'BR') { runs.push({ s: '\n', ...marks }); return; }
    const next = { ...marks };
    if (/^(B|STRONG)$/.test(node.nodeName)) next.b = true;
    if (/^(I|EM)$/.test(node.nodeName)) next.i = true;
    if (node.nodeName === 'U') next.u = true;
    node.childNodes.forEach((child) => walk(child, next));
  };
  root.childNodes.forEach((child) => walk(child, {}));
  const merged = mergeRuns(runs);
  return merged.length === 1 && merged[0].s === '\n' ? [] : merged;
}

const runNodes = (runs) => runs.map((run) => {
    let node = document.createDocumentFragment();
    run.s.split('\n').forEach((line, i) => { if (i) node.appendChild(document.createElement('br')); if (line) node.appendChild(document.createTextNode(line)); });
    for (const tag of ['u', 'i', 'b']) if (run[tag]) { const wrap = document.createElement(tag); wrap.appendChild(node); node = wrap; }
    return node;
  });
const writeRuns = (root, runs) => root.replaceChildren(...runNodes(runs));

export function RunsView({ runs }) {
  return runs.map((run, i) => {
    let node = run.s;
    if (run.u) node = <u>{node}</u>;
    if (run.i) node = <i>{node}</i>;
    if (run.b) node = <b>{node}</b>;
    return <span key={i}>{node}</span>;
  });
}

/**
 * Đoạn chữ sửa được, giữ đậm / nghiêng / gạch chân (Ctrl+B, Ctrl+I, Ctrl+U hoặc nút trên thanh công cụ).
 * Enter: tách thành đoạn mới (onSplit(trước, sau)); Shift+Enter: xuống dòng trong đoạn; Backspace ở đoạn trống: onRemove.
 * Dán một đoạn thì chèn tại con trỏ; dán nhiều đoạn hoặc bảng thì gọi onBlocks(trước, các khối, sau), không có thì ghép thành chữ.
 */
export function RichText({ runs, onChange, onSplit, onRemove, onBlocks, onTable, onEnter, lines = false, onFocus, onBlur, label = 'Đoạn văn bản', placeholder = '' }) {
  const ref = useRef(null);
  const last = useRef(null);
  useLayoutEffect(() => {
    // Chữ vừa gõ đã nằm sẵn trong ô; chỉ vẽ lại khi nội dung đổi từ bên ngoài (hoàn tác, mở phiếu khác).
    if (JSON.stringify(last.current) !== JSON.stringify(runs)) writeRuns(ref.current, runs);
    last.current = runs;
  }, [runs]);
  const emit = () => {
    const next = readRuns(ref.current);
    if (!next.length) ref.current.replaceChildren();
    last.current = next;
    onChange(next);
  };
  /** Cắt nội dung tại con trỏ (bỏ phần đang bôi đen) → [trước, sau]. */
  const cutAtCaret = () => {
    const range = caretRange();
    if (!range) return null;
    range.deleteContents();
    const tail = document.createRange();
    tail.selectNodeContents(ref.current);
    tail.setStart(range.endContainer, range.endOffset);
    const after = readRuns(tail.extractContents());
    const before = readRuns(ref.current);
    last.current = null;
    return [before, after];
  };
  const caretRange = () => {
    const selection = window.getSelection();
    const range = selection.rangeCount ? selection.getRangeAt(0) : null;
    return range && ref.current.contains(range.commonAncestorContainer) ? range : null;
  };
  const onPaste = (e) => {
    e.preventDefault();
    const { blocks, notes } = readClipboard({ html: e.clipboardData.getData('text/html'), text: e.clipboardData.getData('text/plain') });
    if (!blocks.length) return;
    const table = onTable && blocks.find((block) => block.k === 'table');
    if (table) { onTable(table); return; }
    const inline = blocks.length === 1 && blocks[0].k === 'text' && (ref.current.textContent || !onBlocks);
    if (onBlocks && !inline) {
      const keep = readRuns(ref.current);
      const parts = cutAtCaret();
      if (parts && onBlocks(parts[0], blocks, parts[1], notes) === false) writeRuns(ref.current, keep);
      return;
    }
    const range = caretRange();
    if (!range) return;
    const pasted = blocks.flatMap((block, i) => {
      const list = block.k === 'text' ? block.runs.filter((run) => run.s)
        : block.k === 'table' ? [{ s: [block.head, ...block.rows].map((row) => row.map((cell) => (typeof cell === 'string' ? cell : cell.r.map((run) => run.s).join(''))).join('  ')).join('\n') }] : [];
      return i ? [{ s: '\n' }, ...list] : list;
    });
    range.deleteContents();
    const nodes = runNodes(pasted).flatMap((node) => (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? [...node.childNodes] : [node]));
    const fragment = document.createDocumentFragment();
    fragment.append(...nodes);
    range.insertNode(fragment);
    range.collapse(false);
    emit();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) { document.execCommand('insertLineBreak'); return; }
      if (onEnter?.()) return;
      if (!onSplit) { if (lines) document.execCommand('insertLineBreak'); return; }
      const parts = cutAtCaret();
      if (parts) onSplit(...parts);
    } else if (e.key === 'Backspace' && onRemove && !ref.current.textContent) {
      e.preventDefault();
      onRemove();
    }
  };
  return (
    <span ref={ref} className="doc-edit rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label} data-placeholder={placeholder}
          spellCheck={false} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown} onPaste={onPaste} onDrop={(e) => e.preventDefault()} onInput={emit} />
  );
}

/** "2026-12-11" → "ngày 11 tháng 12 năm 2026". */
export const dateInWords = (iso) => (iso ? `ngày ${iso.slice(8, 10)} tháng ${iso.slice(5, 7)} năm ${iso.slice(0, 4)}` : 'ngày …… tháng …… năm ………');

/** Ngày trên tờ giấy: bấm vào là mở lịch chọn ngày. */
export function EditDate({ value, onChange, readOnly = false, capital = false }) {
  const ref = useRef(null);
  const words = dateInWords(value);
  const text = capital ? `N${words.slice(1)}` : words;
  if (readOnly || !onChange) return <span>{text}</span>;
  const open = () => { try { ref.current.showPicker(); } catch { ref.current.focus(); } };
  return (
    <span className="doc-date">
      <button type="button" onClick={open} title="Bấm để chọn ngày">{text}</button>
      <input ref={ref} type="date" value={value} aria-label="Ngày trên tờ" tabIndex={-1} onChange={(e) => { if (e.target.value) onChange(e.target.value); }} />
    </span>
  );
}
