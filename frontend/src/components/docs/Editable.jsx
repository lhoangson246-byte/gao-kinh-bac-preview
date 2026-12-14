import { useLayoutEffect, useRef } from 'react';
import { parseQty } from '../InventoryForms.jsx';

/*
 * Ô sửa chữ ngay trên tờ giấy (14/12/2026). Nội dung luôn đi qua textContent / createElement, không bao giờ ghép HTML:
 * dán từ Word hay trang khác chỉ lấy phần chữ.
 */

const insertPlain = (event, oneLine) => {
  event.preventDefault();
  const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
  document.execCommand('insertText', false, oneLine ? text.replace(/\s+/g, ' ').trim() : text);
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
          onPaste={(e) => insertPlain(e, true)} onDrop={(e) => e.preventDefault()}
          onInput={(e) => {
            const text = e.currentTarget.textContent.replace(/ /g, ' ');
            if (!text) e.currentTarget.replaceChildren();   // trình duyệt để lại <br> thì dòng gợi ý không hiện
            onChange(text);
          }} />
  );
}

/** Số kiểu Việt Nam: 13872 → "13.872", 12.5 → "12,5". */
export const docNumber = (n) => (n ? Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : '');

/** Ô số: gõ 13.872 hoặc 13872 đều được; rời ô thì tự thêm dấu chấm. */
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
          onPaste={(e) => insertPlain(e, true)} onDrop={(e) => e.preventDefault()}
          onInput={(e) => onChange(parseQty(e.currentTarget.textContent))}
          onBlur={(e) => { e.currentTarget.textContent = docNumber(parseQty(e.currentTarget.textContent)); }} />
  );
}

/* ---------- Chữ có đậm / nghiêng / gạch chân ---------- */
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

function writeRuns(root, runs) {
  root.replaceChildren(...runs.map((run) => {
    let node = document.createDocumentFragment();
    run.s.split('\n').forEach((line, i) => { if (i) node.appendChild(document.createElement('br')); if (line) node.appendChild(document.createTextNode(line)); });
    for (const tag of ['u', 'i', 'b']) if (run[tag]) { const wrap = document.createElement(tag); wrap.appendChild(node); node = wrap; }
    return node;
  }));
}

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
 */
export function RichText({ runs, onChange, onSplit, onRemove, onFocus, label = 'Đoạn văn bản', placeholder = '' }) {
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
  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) { document.execCommand('insertLineBreak'); return; }
      if (!onSplit) return;
      const selection = window.getSelection();
      if (!selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const tail = document.createRange();
      tail.selectNodeContents(ref.current);
      tail.setStart(range.endContainer, range.endOffset);
      const after = readRuns(tail.extractContents());
      const before = readRuns(ref.current);
      last.current = null;
      onSplit(before, after);
    } else if (e.key === 'Backspace' && onRemove && !ref.current.textContent) {
      e.preventDefault();
      onRemove();
    }
  };
  return (
    <span ref={ref} className="doc-edit rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label} data-placeholder={placeholder}
          spellCheck={false} onFocus={onFocus} onKeyDown={onKeyDown} onPaste={(e) => insertPlain(e, false)} onDrop={(e) => e.preventDefault()} onInput={emit} />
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
