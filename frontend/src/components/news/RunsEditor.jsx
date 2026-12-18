import { useLayoutEffect, useRef } from 'react';
import { markRange, marksOf, mergeRuns, replaceRange, runsText, splitLines } from './layout.js';

/*
 * Gõ chữ ngay trên trang (16/12/2026). Nội dung luôn đi qua mô hình [{ s, b, i, u, c, h }]: đọc từ DOM chỉ lấy chữ và vài
 * kiểu định dạng, ghi ra bằng createElement — không bao giờ ghép HTML, nên dán từ Word hay trang khác không lẫn mã.
 * Nhiều dòng thì mỗi dòng là một thẻ .ln (giống trang khách), một dòng thì chữ nằm thẳng trong ô.
 */
const WRAPS = [['k', 's'], ['u', 'u'], ['i', 'i'], ['b', 'b']];
function inline(runs) {
  return runs.map((run) => {
    let node = document.createTextNode(run.s);
    for (const [key, tag] of WRAPS) if (run[key]) { const wrap = document.createElement(tag); wrap.appendChild(node); node = wrap; }
    if (run.c) { const span = document.createElement('span'); span.className = `c-${run.c}`; span.appendChild(node); node = span; }
    if (run.g) { const mark = document.createElement('mark'); mark.className = `hl-${run.g}`; mark.appendChild(node); node = mark; }
    if (run.h) { const link = document.createElement('a'); link.setAttribute('href', run.h); link.appendChild(node); node = link; }
    return node;
  });
}
function write(root, runs, oneLine, lineTag) {
  if (oneLine) { root.replaceChildren(...inline(runs)); return; }
  root.replaceChildren(...splitLines(runs).map((line) => {
    const el = document.createElement(lineTag);
    el.className = 'ln';
    el.append(...(line.length ? inline(line) : [document.createElement('br')]));
    return el;
  }));
}

const isBlock = (node) => node.nodeType === Node.ELEMENT_NODE && /^(P|DIV|LI|UL|OL)$/.test(node.nodeName);
function read(root, oneLine) {
  const lines = [[]];
  const visit = (node, marks) => {
    if (node.nodeType === Node.TEXT_NODE) { lines[lines.length - 1].push({ s: node.data.replace(/ /g, ' ').replace(/\n/g, ' '), ...marks }); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const next = { ...marks };
    if (/^(B|STRONG)$/.test(node.nodeName)) next.b = true;
    if (/^(I|EM)$/.test(node.nodeName)) next.i = true;
    if (node.nodeName === 'U') next.u = true;
    if (/^(S|STRIKE|DEL)$/.test(node.nodeName)) next.k = true;
    if (node.nodeName === 'A') next.h = node.getAttribute('href') || '';
    const color = /^c-(\w+)$/.exec(node.className || '');
    if (color) [, next.c] = color;
    const highlight = /^hl-(\w+)$/.exec(node.className || '');
    if (highlight) [, next.g] = highlight;
    node.childNodes.forEach((child) => visit(child, next));
  };
  if (oneLine) root.childNodes.forEach((child) => visit(child, {}));
  else {
    let open = true;       // dòng cuối trong `lines` còn nhận chữ lẻ
    let first = true;
    root.childNodes.forEach((child) => {
      const block = isBlock(child);
      if ((block || !open) && !first) lines.push([]);
      visit(child, {});
      open = !block;
      first = false;
    });
  }
  return mergeRuns(lines.flatMap((line, i) => (i ? [{ s: '\n' }, ...line] : line)));
}

/* Vị trí con trỏ tính theo chữ trong mô hình (xuống dòng = 1 ký tự). */
const lengthTo = (root, node, offset) => { const range = document.createRange(); range.selectNodeContents(root); range.setEnd(node, offset); return range.toString().length; };
function offsetOf(root, node, offset, oneLine) {
  if (oneLine) return lengthTo(root, node, offset);
  const lines = [...root.children];
  const at = node === root ? -1 : lines.findIndex((line) => line.contains(node));
  const before = (n) => lines.slice(0, n).reduce((sum, line) => sum + line.textContent.length + 1, 0);
  if (at < 0) return Math.max(0, Math.min(before(offset), runsText(read(root, false)).length));
  return before(at) + lengthTo(lines[at], node, offset);
}
export function readSelection(root, oneLine) {
  const selection = window.getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  return [offsetOf(root, range.startContainer, range.startOffset, oneLine), offsetOf(root, range.endContainer, range.endOffset, oneLine)];
}
function pointAt(root, offset, oneLine) {
  let left = offset;
  let host = root;
  if (!oneLine) {
    for (const line of root.children) { host = line; if (left <= line.textContent.length) break; left -= line.textContent.length + 1; }
  }
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let last = null;
  while (walker.nextNode()) { last = walker.currentNode; if (left <= last.data.length) return [last, Math.max(0, left)]; left -= last.data.length; }
  return last ? [last, last.data.length] : [host, 0];
}
function select(root, [from, to], oneLine) {
  const range = document.createRange();
  range.setStart(...pointAt(root, from, oneLine));
  range.setEnd(...pointAt(root, to, oneLine));
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Khung bao quanh con trỏ (để mở menu "/" và thanh công cụ nổi ngay cạnh chữ). */
export function caretBox() {
  const selection = window.getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const rects = range.getClientRects();
  const box = rects.length ? rects[rects.length - 1] : range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer.getBoundingClientRect() : range.getBoundingClientRect();
  return { left: box.left, top: box.top, bottom: box.bottom, right: box.right };
}
/** Gõ đầu ô (ô còn trống) như Markdown thì đổi loại: "# " tiêu đề, "- " chấm, "1. " số, "> " trích dẫn. */
const SHORTCUTS = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'bullet', '*': 'bullet', '1.': 'number', '>': 'quote' };
const URL_ONLY = /^(https:\/\/[^\s"'<>]+|\/(?![/\\])[^\s]*)$/i;

/**
 * `edit` = { caret: ref { id, from, to }, onSelect(id, từ, tới) }: trình thiết kế nhớ vùng đang bôi đen để thanh công cụ
 * đổi định dạng trên mô hình; ô này vẽ lại rồi bôi đen đúng chỗ cũ.
 * Thêm (18/12/2026): onSlash({ id, query, from, to, box } | null), slashKey(phím) → true nếu menu "/" nhận phím,
 * onShortcut(id, loại), onLink() (Ctrl+K), onPasteLink({ id, href, from, to, box }).
 */
export default function RunsEditor({ as: Tag = 'div', id, runs, oneLine = false, lineTag = 'p', onChange, edit, placeholder = '', label, shortcuts = false, enterNew = false, ...rest }) {
  const ref = useRef(null);
  const last = useRef(null);
  const shape = useRef('');
  const inherit = useRef(null);      // xuống dòng mới thì chữ gõ tiếp giữ đậm, màu… của dòng trên
  useLayoutEffect(() => {
    const root = ref.current;
    if (last.current === runs && shape.current === lineTag) return;
    if (shape.current !== lineTag || JSON.stringify(last.current) !== JSON.stringify(runs)) {
      const focused = document.activeElement === root;
      write(root, runs, oneLine, lineTag);
      const caret = edit.caret.current;
      if (focused && caret?.id === id) select(root, [caret.from, caret.to], oneLine);
    }
    last.current = runs;
    shape.current = lineTag;
  });

  const remember = () => {
    const at = ref.current && readSelection(ref.current, oneLine);
    if (at) edit.onSelect(id, ...at);
  };
  const emit = (event) => {
    const root = ref.current;
    let next = read(root, oneLine);
    const typing = /^insert(Text|CompositionText)$/.test(event?.nativeEvent?.inputType || '');
    // Trình duyệt đôi khi để lại thẻ lạ (nối hai dòng, xoá hết chữ): vẽ lại cho đúng khuôn rồi trả con trỏ về chỗ cũ.
    const messy = root.querySelector('[style],font,.ln .ln') || (oneLine ? root.querySelector('br,div,p') : [...root.childNodes].some((node) => !node.classList?.contains('ln')) || !root.childNodes.length);
    if (messy && !(typing && event.nativeEvent.isComposing)) {
      const at = readSelection(root, oneLine);
      write(root, next, oneLine, lineTag);
      if (at) select(root, at, oneLine);
    }
    if (inherit.current && typing && !event.nativeEvent.isComposing) {
      const at = readSelection(root, oneLine);
      const start = runsText(next).lastIndexOf('\n', at[1] - 1) + 1;
      next = markRange(next, start, at[1], inherit.current);
      write(root, next, oneLine, lineTag);
      select(root, at, oneLine);
    }
    inherit.current = null;
    last.current = next;
    remember();
    const text = runsText(next);
    const kind = shortcuts && typing && /^\S{1,3} $/.test(text) && SHORTCUTS[text.trim()];
    if (kind) { edit.onShortcut?.(id, kind); return; }
    onChange(next);
    // Lệnh "/": dòng đang gõ chỉ có "/chữ" và con trỏ ở cuối dòng.
    const at = readSelection(root, oneLine);
    if (edit.onSlash && at && at[0] === at[1]) {
      const start = text.lastIndexOf('\n', at[1] - 1) + 1;
      const end = text.indexOf('\n', at[1]) < 0 ? text.length : text.indexOf('\n', at[1]);
      const lineText = text.slice(start, end);
      const match = at[1] === end && /^\/([^\s/]{0,24})$/.exec(lineText);
      edit.onSlash(match ? { id, query: match[1], from: start, to: end, box: caretBox() } : null);
    }
  };
  const replaceSelected = (added) => {
    const root = ref.current;
    const at = readSelection(root, oneLine);
    if (!at) return;
    const next = replaceRange(read(root, oneLine), ...at, added);
    const caret = at[0] + runsText(added).length;
    write(root, next, oneLine, lineTag);
    select(root, [caret, caret], oneLine);
    last.current = next;
    remember();
    onChange(next);
  };

  return (
    <Tag
      {...rest} ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline={!oneLine} aria-label={label} data-placeholder={placeholder} spellCheck={false}
      data-empty={runsText(runs) ? undefined : ''}
      onInput={emit} onKeyUp={remember} onPointerUp={() => window.setTimeout(remember)} onFocus={() => window.setTimeout(remember)} onBlur={() => edit.onSlash?.(null)}
      onDrop={(e) => { if (!e.dataTransfer.files.length) e.preventDefault(); }}
      onKeyDown={(e) => {
        if (!e.nativeEvent.isComposing && edit.slashKey?.(e.key)) { e.preventDefault(); return; }
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (oneLine) { e.currentTarget.blur(); if (enterNew && !e.shiftKey) edit.onEnterOut?.(id); } else {
          const at = readSelection(ref.current, false);
          const before = at && marksOf(runs, at[0] - 1, at[0]);
          replaceSelected([{ s: '\n' }]);
          inherit.current = before && Object.values({ ...before, h: '' }).some(Boolean) ? { ...before, h: '' } : null;
        } }
        else if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); remember(); edit.onMark(e.key.toLowerCase()); }
        else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') { e.preventDefault(); remember(); edit.onMark('k'); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && edit.onLink) { e.preventDefault(); remember(); edit.onLink(); }
      }}
      onPaste={async (e) => {
        if ([...e.clipboardData.files].some((file) => file.type.startsWith('image/')) && !e.clipboardData.getData('text/plain')) return;    // ảnh: trình thiết kế nhận
        e.preventDefault();
        e.stopPropagation();
        const data = { html: e.clipboardData.getData('text/html'), text: e.clipboardData.getData('text/plain') };
        // Dán một link: thành chữ có link, rồi hỏi muốn hiện dạng link, tiêu đề hay thẻ (giống Lark).
        const url = data.text.trim();
        if (URL_ONLY.test(url) && url.length < 500) {
          const at = readSelection(ref.current, oneLine);
          if (at) {
            replaceSelected([{ s: url, h: url }]);
            edit.onPasteLink?.({ id, href: url, from: at[0], to: at[0] + url.length, box: caretBox() });
            return;
          }
        }
        const { readClipboard } = await import('../docs/docImport.js');
        const lines = readClipboard(data).blocks.flatMap((block) => (block.k === 'text' ? [block.runs.filter((run) => run.s).map(({ s, b, i, u }) => ({ s, ...(b ? { b } : {}), ...(i ? { i } : {}), ...(u ? { u } : {}) }))]
          : block.k === 'table' ? [block.head, ...block.rows].map((row) => [{ s: row.map((cell) => (typeof cell === 'string' ? cell : cell.r.map((run) => run.s).join(''))).join('  ') }]) : []));
        const pasted = lines.flatMap((line, i) => (i ? [{ s: oneLine ? ' ' : '\n' }, ...line] : line));
        replaceSelected(oneLine ? pasted.map((run) => ({ ...run, s: run.s.replace(/\s*\n\s*/g, ' ') })) : pasted);
      }}
    />
  );
}
