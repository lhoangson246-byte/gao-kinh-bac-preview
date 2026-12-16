import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDateTime } from '../api';
import { shrink } from '../image-shrink.js';
import { ListSkeleton } from '../components/Skeleton.jsx';
import LayoutView, { GLYPHS, LABELS } from '../components/news/Elements.jsx';
import Inspector, { HrefField } from '../components/news/Inspector.jsx';
import {
  MAKE, PALETTE, STYLE_FIELDS, TOP_TYPES, clone, depthOf, insert, insertBeside, isContainer, isText, locate, markRange, marksOf, remove, runsText, setProps, setStyle, update, walk,
} from '../components/news/layout.js';
import { Card } from './News.jsx';
import '../styles/news-builder.css';

/*
 * /quan-tri/bang-tin — thiết kế trang đầu Bảng tin bằng kéo thả (16/12/2026), chỉ dành cho chủ cửa hàng.
 *  - Thiết kế (Build): kéo phần tử từ bảng bên trái vào trang, kéo nút ⠿ để dời chỗ, gõ chữ ngay trên trang.
 *  - Xem thử (Live): đúng trang khách sẽ thấy, trên máy tính / máy tính bảng / điện thoại.
 * Bản nháp tự lưu sau 2 giây; khách chỉ thấy khi bấm "Đăng lên web". Máy chủ lọc lại toàn bộ nội dung khi lưu.
 */
const WIDTHS = { desktop: 1240, tablet: 820, phone: 390 };
const DEVICES = [['desktop', 'Máy tính'], ['tablet', 'Máy tính bảng'], ['phone', 'Điện thoại']];
const STATUS = { saved: 'Đã lưu nháp', dirty: 'Chưa lưu…', saving: 'Đang lưu…', error: 'Chưa lưu được', live: 'Đang hiện trên web' };
const MAX_DEPTH = 8;
const DRAG_START = 6;
const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const snippet = (node) => {
  if (isText(node)) return runsText(node.x);
  if (node.c) { const first = [...walk(node.c)].find((x) => isText(x) && runsText(x.x)); return first ? runsText(first.x) : ''; }
  return node.p?.label || node.p?.title || node.p?.name || '';
};

/** Lịch sử hoàn tác: gõ liên tục trong cùng một ô thì gộp thành một bước. */
function useHistory() {
  const ref = useRef({ now: null, past: [], future: [], group: '', at: 0 });
  const [state, setState] = useState(ref.current);
  const put = useCallback((next) => { ref.current = next; setState(next); }, []);
  const commit = useCallback((change, group = '') => {
    const cur = ref.current;
    const now = typeof change === 'function' ? change(cur.now) : change;
    if (now === cur.now) return;
    const time = Date.now();
    const join = group && group === cur.group && time - cur.at < 1500;
    put({ now, past: join ? cur.past : [...cur.past, cur.now].slice(-100), future: [], group, at: time });
  }, [put]);
  const reset = useCallback((now) => put({ now, past: [], future: [], group: '', at: 0 }), [put]);
  const undo = useCallback(() => { const { past, now, future } = ref.current; if (past.length) put({ now: past.at(-1), past: past.slice(0, -1), future: [now, ...future], group: '', at: 0 }); }, [put]);
  const redo = useCallback(() => { const { past, now, future } = ref.current; if (future.length) put({ now: future[0], past: [...past, now], future: future.slice(1), group: '', at: 0 }); }, [put]);
  return { layout: state.now, latest: ref, canUndo: state.past.length > 0, canRedo: state.future.length > 0, commit, reset, undo, redo };
}

/** Thanh công cụ chữ: áp dụng cho phần đang bôi đen, không bôi đen thì cho cả phần tử. */
function Ribbon({ node, caret, change, mark }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const text = isText(node);
  useEffect(() => setLinkOpen(false), [node?.id]);
  const range = text && caret?.id === node.id && caret.from !== caret.to ? [caret.from, caret.to] : [0, Infinity];
  const marks = text ? marksOf(node.x, ...range) : {};
  const style = (key, value) => change(node.id, (cur) => setStyle(cur, key, cur.s?.[key] === value ? '' : value));
  const Button = ({ on, label, children, ...rest }) => <button type="button" disabled={!text} aria-pressed={!!on} aria-label={label} title={label} {...rest}>{children}</button>;
  const links = text && node.t !== 'button' && node.t !== 'tag';
  return (
    <div className={`nb-ribbon${text ? '' : ' off'}`} role="toolbar" aria-label="Định dạng chữ" onPointerDown={(e) => { if (!e.target.closest('input,select')) e.preventDefault(); }}>
      <Button on={marks.b} label="Đậm (Ctrl+B)" onClick={() => mark('b')}><b>B</b></Button>
      <Button on={marks.i} label="Nghiêng (Ctrl+I)" onClick={() => mark('i')}><i>I</i></Button>
      <Button on={marks.u} label="Gạch chân (Ctrl+U)" onClick={() => mark('u')}><u>U</u></Button>
      <span className="nb-sep" />
      {STYLE_FIELDS.color[1].map(([code, name]) => <Button key={code} on={marks.c === code} label={`Màu ${name.toLowerCase()}`} onClick={() => mark('c', marks.c === code ? '' : code)}><span className={`nb-ink c-${code}`}>A</span></Button>)}
      <span className="nb-sep" />
      <select aria-label="Cỡ chữ" disabled={!text} value={node?.s?.size || ''} onChange={(e) => change(node.id, (cur) => setStyle(cur, 'size', e.target.value))}>
        <option value="">Cỡ chữ</option>{STYLE_FIELDS.size[1].map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      {[['l', 'Căn trái', '⇤'], ['c', 'Căn giữa', '↔'], ['r', 'Căn phải', '⇥']].map(([code, name, sign]) => <Button key={code} on={node?.s?.align === code} label={name} onClick={() => style('align', code)}>{sign}</Button>)}
      <Button on={node?.s?.list === 'bullet'} label="Gạch đầu dòng" disabled={node?.t !== 'text'} onClick={() => style('list', 'bullet')}>•≡</Button>
      <Button on={node?.s?.list === 'number'} label="Đánh số" disabled={node?.t !== 'text'} onClick={() => style('list', 'number')}>1≡</Button>
      <span className="nb-sep" />
      <Button on={marks.h || linkOpen} label="Gắn link vào chữ đang bôi đen" disabled={!links} onClick={() => setLinkOpen((x) => !x)}>🔗</Button>
      <Button label="Bỏ hết định dạng" onClick={() => change(node.id, (cur) => ({ ...cur, x: markRange(cur.x, ...range, { b: false, i: false, u: false, c: '', h: '' }) }))}>⌫A</Button>
      {linkOpen && links && (
        <div className="nb-link"><HrefField label={range[1] === Infinity ? 'Link cho cả đoạn' : 'Link cho chữ đang bôi đen'} value={marks.h} onChange={(href) => { change(node.id, (cur) => ({ ...cur, x: markRange(cur.x, ...range, { h: href }) })); setLinkOpen(false); }} /></div>
      )}
    </div>
  );
}

function Tree({ nodes, sel, path, onSelect, level = 0 }) {
  const [open, setOpen] = useState({});
  return (
    <ul className="nb-tree">
      {nodes.map((node) => {
        const shown = open[node.id] ?? path.includes(node.id);
        return (
          <li key={node.id}>
            <span style={{ paddingLeft: level * 14 }}>
              {node.c?.length ? <button type="button" className="nb-fold" aria-label={shown ? 'Thu gọn' : 'Mở ra'} aria-expanded={shown} onClick={() => setOpen((cur) => ({ ...cur, [node.id]: !shown }))}>{shown ? '▾' : '▸'}</button> : <i />}
              <button type="button" className="nb-node" aria-pressed={sel === node.id} onClick={() => onSelect(node.id)}><span aria-hidden="true">{GLYPHS[node.t]}</span> {LABELS[node.t]} <small>{snippet(node).slice(0, 40)}</small></button>
            </span>
            {shown && node.c?.length > 0 && <Tree nodes={node.c} sel={sel} path={path} onSelect={onSelect} level={level + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

export default function NewsBuilder() {
  const { layout, latest, canUndo, canRedo, commit, reset, undo, redo } = useHistory();
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [sel, setSel] = useState(null);
  const [mode, setMode] = useState('build');
  const [device, setDevice] = useState(() => (window.innerWidth < 760 ? 'phone' : 'desktop'));
  const [tab, setTab] = useState('add');
  const [drawer, setDrawer] = useState('');
  const [status, setStatus] = useState('saved');
  const [note, setNote] = useState(null);
  const [caret, setCaret] = useState(null);
  const [drag, setDrag] = useState(null);
  const [frame, setFrame] = useState(null);
  const [view, setView] = useState({ scale: 1, height: 0 });
  const [publishing, setPublishing] = useState(false);
  const scroller = useRef(null);
  const wrap = useRef(null);
  const stage = useRef(null);
  const picker = useRef(null);
  const caretRef = useRef(null);
  const clip = useRef(null);
  const reveal = useRef(null);
  const saved = useRef(null);
  const queue = useRef(Promise.resolve());
  const now = useRef({});
  now.current = { get layout() { return latest.current.now; }, sel, mode };
  const build = mode === 'build';

  const say = useCallback((text, kind = 'info') => setNote({ text, kind, at: Date.now() }), []);
  useEffect(() => { if (!note || note.kind === 'error') return undefined; const timer = setTimeout(() => setNote(null), 5000); return () => clearTimeout(timer); }, [note]);

  /* ---------- Mở, lưu nháp, đăng ---------- */
  const load = useCallback((state, message = '') => {
    const start = state.draft?.layout || state.layout;
    saved.current = start;
    setMeta(state);
    reset(start);
    setSel(null);
    setStatus(state.draft ? 'saved' : 'live');
    if (message) say(message);
  }, [reset, say]);
  useEffect(() => {
    api.adminNewsLayout().then((state) => load(state, state.draft ? `Đang mở bản nháp lưu lúc ${formatDateTime(state.draft.created_at)}. Khách chưa thấy bản này.` : '')).catch((err) => setLoadError(err.message));
  }, [load]);

  const save = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const snapshot = now.current.layout;
      if (!snapshot || snapshot === saved.current) return;
      setStatus('saving');
      try {
        await api.adminNewsDraft(snapshot);
        saved.current = snapshot;
        setStatus(now.current.layout === snapshot ? 'saved' : 'dirty');
      } catch (err) { setStatus('error'); say(err.message, 'error'); }
    });
    return queue.current;
  }, [say]);
  useEffect(() => {
    if (!layout || layout === saved.current) return undefined;
    setStatus('dirty');
    const timer = setTimeout(save, 2000);
    return () => clearTimeout(timer);
  }, [layout, save]);
  useEffect(() => {
    const warn = (e) => { if (now.current.layout !== saved.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); if (now.current.layout && now.current.layout !== saved.current) api.adminNewsDraft(now.current.layout).catch(() => {}); };
  }, []);

  const publish = async () => {
    if (!window.confirm('Đăng bản này lên trang Bảng tin cho khách xem ngay?')) return;
    setPublishing(true);
    await queue.current;
    const snapshot = now.current.layout;
    try {
      const state = await api.adminNewsPublish(snapshot);
      saved.current = snapshot;
      setMeta(state);
      setStatus('live');
      say('Đã đăng. Khách vào gaokinhbac.com/bang-tin sẽ thấy bản mới.', 'ok');
    } catch (err) { say(err.message, 'error'); } finally { setPublishing(false); }
  };
  const open = async (get, message) => { try { const next = await get(); commit(next.layout); setSel(null); say(message); } catch (err) { say(err.message, 'error'); } };
  const dropDraft = async () => {
    if (!window.confirm('Bỏ mọi thay đổi chưa đăng và quay về bản khách đang thấy?')) return;
    await queue.current;
    try { load(await api.adminNewsDropDraft(), 'Đã quay về bản đang hiện trên web.'); } catch (err) { say(err.message, 'error'); }
  };

  /* ---------- Sửa cây ---------- */
  const setNodes = useCallback((change, group) => commit((cur) => { const nodes = change(cur.nodes); return nodes === cur.nodes ? cur : { ...cur, nodes }; }, group), [commit]);
  const change = useCallback((id, fn, group = '') => setNodes((nodes) => update(nodes, id, fn), group && `${id}:${group}`), [setNodes]);
  const found = layout && sel ? locate(layout.nodes, sel) : null;
  const node = found?.node || null;
  const focus = (id) => { reveal.current = id; setSel(id); };

  const place = useCallback((nodes, item, target) => {
    const next = target.beside ? insertBeside(nodes, item, target.beside, target.side) : insert(nodes, item, target);
    if (Math.max(...next.map(depthOf)) > MAX_DEPTH + 1) { say('Các phần tử lồng nhau quá nhiều lớp. Đặt ra ngoài một lớp giúp em.', 'error'); return nodes; }
    reveal.current = item.id;
    setSel(item.id);
    return next;
  }, [say]);
  /** Chỗ chèn khi bấm (không kéo): trong khung đang chọn, hoặc ngay sau phần tử đang chọn. */
  const spotFor = useCallback((type) => {
    const { nodes } = now.current.layout;
    const at = now.current.sel ? locate(nodes, now.current.sel) : null;
    const after = (list, id) => list[list.findIndex((x) => x.id === id) + 1]?.id || null;
    if (!at) return TOP_TYPES.includes(type) && nodes.at(-1)?.t === 'cta' ? { before: nodes.at(-1).id } : nodes.findLast((x) => x.t === 'section') && !TOP_TYPES.includes(type) ? { parent: nodes.findLast((x) => x.t === 'section').id } : {};
    const top = at.path[0] || at.node;
    if (TOP_TYPES.includes(type) || at.node.t === 'cta') return { before: after(nodes, top.id) };
    if (isContainer(at.node)) return { parent: at.node.id };
    return { parent: at.parent.id, before: after(at.parent.c, at.node.id) };
  }, []);
  const add = useCallback((item, target = spotFor(item.t)) => { setNodes((nodes) => place(nodes, item, target)); setDrawer(''); }, [place, setNodes, spotFor]);
  const erase = useCallback((id) => { const at = locate(now.current.layout.nodes, id); setNodes((nodes) => remove(nodes, id)); setSel(at?.parent?.id || null); }, [setNodes]);
  const duplicate = useCallback((id) => {
    const at = locate(now.current.layout.nodes, id);
    const siblings = at.parent?.c || now.current.layout.nodes;
    add(clone(at.node), { parent: at.parent?.id, before: siblings[at.index + 1]?.id });
  }, [add]);
  const shift = useCallback((id, by) => setNodes((nodes) => {
    const at = locate(nodes, id);
    const siblings = at.parent?.c || nodes;
    const to = at.index + by;
    if (to < 0 || to >= siblings.length) return nodes;
    const list = siblings.filter((x) => x.id !== id);
    list.splice(to, 0, at.node);
    reveal.current = id;
    return at.parent ? update(nodes, at.parent.id, (cur) => ({ ...cur, c: list })) : list;
  }), [setNodes]);

  const mark = useCallback((key, value) => {
    const { layout: cur, sel: id } = now.current;
    const target = id && locate(cur.nodes, id)?.node;
    if (!isText(target)) return;
    const at = caretRef.current;
    const range = at?.id === id && at.from !== at.to ? [at.from, at.to] : [0, Infinity];
    const next = value ?? !marksOf(target.x, ...range)[key];
    change(id, (x) => ({ ...x, x: markRange(x.x, ...range, { [key]: next }) }));
  }, [change]);
  const edit = useMemo(() => ({
    caret: caretRef, onMark: mark, onChange: change,
    onSelect: (id, from, to) => { caretRef.current = { id, from, to }; setCaret((cur) => (cur?.id === id && cur.from === from && cur.to === to ? cur : { id, from, to })); },
  }), [mark, change]);

  /* ---------- Ảnh và tệp từ máy ---------- */
  const upload = useCallback(async (files, target, replace = null) => {
    let spot = target;
    for (const file of files) {
      const picture = /^image\/(jpeg|png|webp)$/.test(file.type);
      try {
        say(`Đang tải ${file.name || 'ảnh'}…`, 'busy');
        if (picture) {
          const { url } = await api.adminUploadImage(await shrink(file, 1600));
          if (replace) { change(replace, (cur) => setProps(cur, { src: url })); replace = null; } else add(setProps(MAKE.image(), { src: url }), spot);
        } else {
          const done = await api.adminNewsFileUpload(file, (n) => say(`Đang tải ${file.name}: ${n}%`, 'busy'));
          add(setProps(MAKE.file(), { file: done.id, name: done.file_name, size: done.size, parts: done.parts }), spot);
        }
        spot = undefined;       // tệp sau nằm ngay sau tệp trước
        setNote(null);
      } catch (err) { say(`${file.name || 'Ảnh'}: ${err.message}`, 'error'); return; }
    }
  }, [add, change, say]);

  /* ---------- Kéo thả ---------- */
  const boxOf = (id) => stage.current.querySelector(`[data-el="${id}"]`)?.getBoundingClientRect();
  const dropAt = useCallback((x, y, { id: moving = null, type }) => {
    const { nodes } = now.current.layout;
    const area = stage.current.getBoundingClientRect();
    const bar = (left, top, width, height) => ({ left, top, width, height });
    const atTop = () => {
      const list = nodes.filter((n) => n.id !== moving);
      const before = list.find((n) => { const b = boxOf(n.id); return y < b.top + b.height / 2; });
      const edge = before ? boxOf(before.id).top : list.length ? boxOf(list.at(-1).id).bottom : area.top + 8;
      return { parent: null, before: before?.id || null, line: bar(area.left, edge - 2, area.width, 4) };
    };
    const inside = (box) => {
      const b = boxOf(box.id);
      const list = box.c.filter((n) => n.id !== moving);
      if (!list.length) return { parent: box.id, before: null, line: bar(b.left, b.top, b.width, b.height), fill: true };
      const sideways = box.t === 'row';
      const before = list.find((n) => { const c = boxOf(n.id); return sideways ? y < c.bottom && x < c.left + c.width / 2 : y < c.top + c.height / 2; });
      const c = boxOf((before || list.at(-1)).id);
      return { parent: box.id, before: before?.id || null, line: sideways ? bar((before ? c.left : c.right) - 2, c.top, 4, c.height) : bar(c.left, (before ? c.top : c.bottom) - 2, Math.max(c.width, 40), 4) };
    };
    const hit = document.elementsFromPoint(x, y).find((n) => stage.current.contains(n))?.closest('[data-el]');
    if (TOP_TYPES.includes(type) || !hit || !nodes.length) return atTop();
    const at = locate(nodes, hit.dataset.el);
    if (!at || at.node.t === 'cta') return atTop();
    const chain = [...at.path, at.node];
    if (moving && chain.some((n) => n.id === moving)) return null;
    // Thẻ và cột thì đổi chỗ với thẻ, cột khác trong cùng hàng, không chui vào bên trong.
    if (type === 'card' || type === 'column') { const rowAt = chain.findLastIndex((n) => n.t === 'row'); if (rowAt >= 0 && chain[rowAt + 1]?.t === type) return inside(chain[rowAt]); }
    const b = boxOf(at.node.id);
    if (isContainer(at.node)) {
      const near = (gap) => (at.parent?.t === 'row' ? x < b.left + gap || x > b.right - gap : y < b.top + gap || y > b.bottom - gap);
      if (near(Math.min(10, b.width / 5, b.height / 5))) return at.parent ? inside(at.parent) : atTop();
      return inside(at.node);
    }
    const side = at.parent.t === 'row' ? '' : x < b.left + b.width * 0.16 ? 'left' : x > b.right - b.width * 0.16 ? 'right' : '';
    if (side) return { beside: at.node.id, side, line: bar(side === 'left' ? b.left - 2 : b.right - 2, b.top, 4, b.height) };
    return inside(at.parent);
  }, []);
  const finish = useCallback((payload, target) => {
    if (!target) return;
    if (payload.id) setNodes((nodes) => { const at = locate(nodes, payload.id); return at ? place(remove(nodes, payload.id), at.node, target) : nodes; });
    else add(payload.make(), target);
  }, [add, place, setNodes]);

  const startDrag = (e, payload) => {
    if (e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY };
    let at = from;
    let target = null;
    let live = false;
    let timer = 0;
    const look = () => { target = dropAt(at.x, at.y, payload); setDrag({ ...at, label: payload.label, line: target?.line, fill: target?.fill }); };
    const move = (ev) => {
      at = { x: ev.clientX, y: ev.clientY };
      if (!live) {
        if (Math.hypot(at.x - from.x, at.y - from.y) < DRAG_START) return;
        live = true;
        window.getSelection().removeAllRanges();
        document.activeElement?.blur?.();
        setDrawer('');
        // Giữ chuột sát mép trên / dưới thì trang tự cuộn.
        timer = window.setInterval(() => {
          const box = scroller.current.getBoundingClientRect();
          const by = at.y < box.top + 60 ? -18 : at.y > box.bottom - 60 ? 18 : 0;
          if (by) { scroller.current.scrollBy(0, by); look(); }
        }, 30);
      }
      look();
    };
    const end = (ev) => {
      window.clearInterval(timer);
      for (const [name, fn] of [['pointermove', move], ['pointerup', end], ['pointercancel', cancel]]) window.removeEventListener(name, fn);
      window.removeEventListener('keydown', escape, true);
      setDrag(null);
      const box = scroller.current?.getBoundingClientRect();
      if (live && ev && box && at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom) finish(payload, target);
      else if (!live && ev) payload.tap?.();
    };
    const cancel = () => end(null);
    const escape = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); cancel(); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
  };

  /* ---------- Khung nhìn: thu nhỏ cho vừa, khung chọn ---------- */
  const width = WIDTHS[device];
  const ready = !!layout;
  // Chạy sau mỗi lần vẽ, nên chỉ đổi state khi số đo thật sự khác, nếu không sẽ vẽ lặp mãi.
  const last = useRef({ view: '', frame: '' });
  const measure = useCallback(() => {
    const put = (name, value, apply) => { const key = value && Object.values(value).map((n) => Math.round(n * 1000) / 1000).join(); if (last.current[name] !== key) { last.current[name] = key; apply(value); } };
    if (!stage.current || !wrap.current) return;
    const scale = Math.min(1, (scroller.current.clientWidth - 24) / stage.current.offsetWidth);
    const height = stage.current.offsetHeight;
    put('view', { scale, height }, setView);
    const el = now.current.sel && now.current.mode === 'build' ? stage.current.querySelector(`[data-el="${now.current.sel}"]`) : null;
    if (!el) { put('frame', null, setFrame); return; }
    const b = el.getBoundingClientRect();
    const base = wrap.current.getBoundingClientRect();
    const box = scroller.current.getBoundingClientRect();
    put('frame', { left: b.left - base.left, top: b.top - base.top, width: b.width, height: b.height, bar: Math.max(b.top - base.top - 36, box.top - base.top + 4) }, setFrame);
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    if (!ready) return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(stage.current);
    watch.observe(scroller.current);
    const box = scroller.current;
    box.addEventListener('scroll', measure, { capture: true, passive: true });
    return () => { watch.disconnect(); box.removeEventListener('scroll', measure, { capture: true }); };
  }, [ready, measure]);
  useEffect(() => {
    if (!reveal.current) return;
    const el = stage.current?.querySelector(`[data-el="${reveal.current}"]`);
    reveal.current = null;
    if (!el) return;
    const b = el.getBoundingClientRect();
    const box = scroller.current.getBoundingClientRect();
    if (b.top < box.top + 40 || b.bottom > box.bottom) scroller.current.scrollBy({ top: b.top - box.top - Math.max(60, (box.height - b.height) / 2), behavior: 'smooth' });
  });

  /* ---------- Phím tắt ---------- */
  useEffect(() => {
    const onKey = (e) => {
      const { layout: cur, sel: id, mode: view_ } = now.current;
      if (!cur) return;
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && key === 's') { e.preventDefault(); save(); return; }
      if (view_ !== 'build') return;
      if (ctrl && (key === 'z' || key === 'y')) { e.preventDefault(); if (key === 'y' || e.shiftKey) redo(); else undo(); return; }
      if (e.key === 'Escape') {
        if (isTyping(document.activeElement)) document.activeElement.blur();
        else if (id) setSel(locate(cur.nodes, id)?.parent?.id || null);
        return;
      }
      if (isTyping(document.activeElement) || window.getSelection().toString()) return;
      if (ctrl && key === 'v' && clip.current) { e.preventDefault(); add(clone(clip.current)); return; }
      const at = id && locate(cur.nodes, id);
      if (!at) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); erase(id); }
      else if (ctrl && key === 'd') { e.preventDefault(); duplicate(id); }
      else if (ctrl && (key === 'c' || key === 'x')) { e.preventDefault(); clip.current = at.node; if (key === 'x') erase(id); else say(`Đã chép ${LABELS[at.node.t].toLowerCase()}. Bấm Ctrl+V để dán.`); }
      else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && document.activeElement === document.body) { e.preventDefault(); shift(id, /Up|Left/.test(e.key) ? -1 : 1); }
    };
    const onPaste = (e) => {
      if (now.current.mode !== 'build' || document.activeElement?.closest?.('.nb-side')) return;
      const files = [...(e.clipboardData?.files || [])].filter((file) => file.type.startsWith('image/'));
      if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); upload(files); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); };
  }, [add, duplicate, erase, redo, save, say, shift, undo, upload]);

  if (loadError) return <div className="nb-load"><p className="alert error">{loadError}</p><Link className="btn btn-secondary" to="/quan-tri">‹ Quản trị</Link></div>;
  if (!layout) return <div className="nb-load"><ListSkeleton rows={5} label="Đang mở trình thiết kế…" /></div>;

  const select = (e) => {
    const el = e.target.closest?.('[data-el]');
    if (!el || !stage.current.contains(el)) { if (e.type === 'pointerdown') setSel(null); return; }
    if (el.dataset.el !== sel) setSel(el.dataset.el);
    // Chuột: kéo luôn phần tử không phải chữ. Điện thoại: kéo bằng nút ⠿, để còn vuốt cuộn trang.
    if (e.type === 'pointerdown' && e.pointerType === 'mouse' && !e.target.closest('[contenteditable]') && el.dataset.t !== 'section') startDrag(e, { id: el.dataset.el, type: el.dataset.t, label: LABELS[el.dataset.t] });
  };
  const stopClick = (e) => {
    const go = e.target.closest('a,button,input');
    if (!go) return;
    if (build) { if (!go.isContentEditable) { e.preventDefault(); e.stopPropagation(); } return; }
    if (go.matches('.el-button,a,.nl-mascot,.nl-chips button,.nl-ask button')) { e.preventDefault(); e.stopPropagation(); say(`Đang xem thử: nút này ${go.href ? `mở ${decodeURI(go.getAttribute('href'))}` : 'mở khung chat'} khi khách bấm trên web.`); }
  };
  const hasFiles = (e) => [...e.dataTransfer.types].includes('Files');
  const path = found?.path || [];
  const panels = [['add', 'Thành phần', '＋'], ['tree', 'Cấu trúc', '☰'], ['page', 'Trang', '⚙']];
  const line = drag?.line && wrap.current && (() => { const base = wrap.current.getBoundingClientRect(); return { left: drag.line.left - base.left, top: drag.line.top - base.top, width: drag.line.width, height: drag.line.height }; })();

  return (
    <div className={`nb ${mode}${drag ? ' dragging' : ''}`}>
      <header className="nb-bar">
        <Link className="nb-back" to="/quan-tri" aria-label="Về trang quản trị">‹<span> Quản trị</span></Link>
        <div className="nb-seg" role="group" aria-label="Chế độ">
          {[['build', 'Thiết kế'], ['live', 'Xem thử']].map(([code, name]) => <button key={code} type="button" aria-pressed={mode === code} onClick={() => { setMode(code); setDrawer(''); }}>{name}</button>)}
        </div>
        <div className="nb-seg nb-devices" role="group" aria-label="Xem theo màn hình">
          {DEVICES.map(([code, name]) => <button key={code} type="button" aria-pressed={device === code} aria-label={name} onClick={() => setDevice(code)}>{name}</button>)}
        </div>
        {build && <div className="nb-seg"><button type="button" disabled={!canUndo} onClick={undo} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)">↶</button><button type="button" disabled={!canRedo} onClick={redo} aria-label="Làm lại" title="Làm lại (Ctrl+Y)">↷</button></div>}
        <span className={`nb-status ${status}`} role="status">{STATUS[status]}{status === 'error' && <button type="button" onClick={save}>Thử lại</button>}</span>
        <button type="button" className="btn btn-primary nb-publish" disabled={publishing || status === 'live'} onClick={publish}>{publishing ? 'Đang đăng…' : 'Đăng lên web'}</button>
      </header>
      {build && <Ribbon node={node} caret={caret} change={change} mark={mark} />}
      {note && <p className={`nb-note ${note.kind}`} role={note.kind === 'error' ? 'alert' : 'status'}><span>{note.text}</span><button type="button" aria-label="Đóng" onClick={() => setNote(null)}>×</button></p>}

      <div className="nb-main">
        {build && (
          <aside className={`nb-side nb-left${['add', 'tree', 'page'].includes(drawer) ? ' open' : ''}`} aria-label="Thành phần và cấu trúc">
            <div className="nb-tabs" role="group" aria-label="Bảng bên trái">{panels.map(([code, name]) => <button key={code} type="button" aria-pressed={tab === code} onClick={() => setTab(code)}>{name}</button>)}</div>
            <div className="nb-panel">
              {tab === 'add' && PALETTE.map(([group, items]) => (
                <section key={group}><h3>{group}</h3>
                  <div className="nb-palette">
                    {items.map(([key, name, sign]) => (
                      <button key={key} type="button" title={`Kéo vào trang, hoặc bấm để chèn sau phần tử đang chọn: ${name}`}
                              onPointerDown={(e) => { if (e.pointerType === 'mouse') { const made = MAKE[key](); startDrag(e, { make: () => made, type: made.t, label: name }); } }}
                              onDragStart={(e) => e.preventDefault()} onClick={() => add(MAKE[key]())}>
                        <span aria-hidden="true">{sign}</span>{name}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {tab === 'tree' && <Tree nodes={layout.nodes} sel={sel} path={path.map((x) => x.id)} onSelect={focus} />}
              {tab === 'page' && (
                <div className="nb-page">
                  <h3>Hiện trên Google</h3>
                  <label>Tên trang<input className="input" maxLength={120} value={layout.seo.title} onChange={(e) => commit((cur) => ({ ...cur, seo: { ...cur.seo, title: e.target.value } }), 'seo-title')} /></label>
                  <label>Mô tả<textarea className="input" rows={4} maxLength={300} value={layout.seo.description} onChange={(e) => commit((cur) => ({ ...cur, seo: { ...cur.seo, description: e.target.value } }), 'seo-desc')} /></label>
                  <small>Gõ {'{ngày}'} trong chữ trên trang thì web tự thay bằng ngày hôm nay.</small>
                  <h3>Các bản đã đăng</h3>
                  {meta.versions.length === 0 && <p className="muted">Chưa đăng bản nào từ trình thiết kế.</p>}
                  <ul>{meta.versions.map((v, i) => <li key={v.id}><span>{formatDateTime(v.created_at)}{i === 0 && <b> (đang hiện)</b>}<small>{v.user_name}</small></span><button type="button" className="btn btn-secondary" onClick={() => open(() => api.adminNewsVersion(v.id), 'Đã mở bản cũ để sửa. Bấm “Đăng lên web” nếu muốn dùng lại.')}>Mở lại</button></li>)}</ul>
                  <button type="button" className="btn btn-secondary" onClick={dropDraft}>Bỏ bản nháp</button>
                  <button type="button" className="btn btn-secondary" onClick={() => open(api.adminNewsOriginal, 'Đã mở mẫu ban đầu. Bấm Hoàn tác nếu đổi ý.')}>Dùng mẫu ban đầu</button>
                </div>
              )}
            </div>
          </aside>
        )}

        <div className="nb-scroll" ref={scroller}
             onDragOver={(e) => { if (!build || !hasFiles(e)) return; e.preventDefault(); const t = dropAt(e.clientX, e.clientY, { type: 'image' }); setDrag({ x: e.clientX, y: e.clientY, label: 'Thả tệp vào đây', line: t?.line, fill: t?.fill }); }}
             onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(null); }}
             onDrop={(e) => {
               if (!build || !hasFiles(e)) return;
               e.preventDefault();
               setDrag(null);
               const files = [...e.dataTransfer.files];
               const over = e.target.closest?.('[data-t="image"]');
               const replace = over && files.length === 1 && files[0].type.startsWith('image/') ? over.dataset.el : null;
               upload(files, dropAt(e.clientX, e.clientY, { type: 'image' }) || undefined, replace);
             }}
             onPointerDown={(e) => { if (build && e.target === e.currentTarget) setSel(null); }}>
          <div className={`nb-wrap ${device}`} ref={wrap} style={{ width: width * view.scale, height: view.height * view.scale }}>
            <div className="nb-stage" ref={stage} style={{ width, transform: `scale(${view.scale})` }}
                 onPointerDownCapture={build ? select : undefined} onFocusCapture={build ? select : undefined} onClickCapture={stopClick} onSubmitCapture={(e) => { e.preventDefault(); e.stopPropagation(); }}
                 onDragStart={(e) => e.preventDefault()} onDoubleClick={(e) => { if (build && e.target.closest('[data-t="image"]')) picker.current.click(); }}>
              {layout.nodes.length === 0 && build && <p className="nb-blank">Trang đang trống. Kéo một “Khối ngang” hoặc một mẫu có sẵn từ bên trái vào đây.</p>}
              <LayoutView layout={layout} data={meta} renderPost={(p) => <Card key={p.id} post={p} />} edit={build ? edit : null} sel={build ? sel : null} fit />
            </div>
            {build && frame && node && !drag && (
              <div className="nb-tools" style={{ left: Math.max(0, frame.left), top: frame.bar }} role="toolbar" aria-label={`Thao tác với ${LABELS[node.t]}`}>
                <button type="button" className="nb-grip" aria-label="Kéo để dời chỗ" title="Kéo để dời chỗ" onPointerDown={(e) => { e.preventDefault(); startDrag(e, { id: node.id, type: node.t, label: LABELS[node.t] }); }}>⠿ {LABELS[node.t]}</button>
                {found.parent && <button type="button" aria-label="Chọn khung bên ngoài" title="Chọn khung bên ngoài (Esc)" onClick={() => setSel(found.parent.id)}>⤴</button>}
                <button type="button" aria-label="Lên trước" title="Lên trước" disabled={found.index === 0} onClick={() => shift(node.id, -1)}>{found.parent?.t === 'row' ? '←' : '↑'}</button>
                <button type="button" aria-label="Xuống sau" title="Xuống sau" disabled={found.index >= (found.parent?.c || layout.nodes).length - 1} onClick={() => shift(node.id, 1)}>{found.parent?.t === 'row' ? '→' : '↓'}</button>
                <button type="button" aria-label="Nhân đôi" title="Nhân đôi (Ctrl+D)" onClick={() => duplicate(node.id)}>⧉</button>
                <button type="button" className="danger" aria-label="Xoá" title="Xoá (Delete)" onClick={() => erase(node.id)}>🗑</button>
              </div>
            )}
            {line && <div className={`nb-line${drag.fill ? ' fill' : ''}`} style={line} />}
          </div>
        </div>

        {build && (
          <aside className={`nb-side nb-right${drawer === 'props' ? ' open' : ''}`} aria-label="Thuộc tính">
            <div className="nb-tabs"><b>Thuộc tính</b></div>
            <div className="nb-panel"><Inspector node={node} path={path} onSelect={setSel} change={change} /></div>
          </aside>
        )}
      </div>

      {build && (
        <nav className="nb-dock" aria-label="Bảng công cụ">
          {[...panels, ['props', 'Thuộc tính', '🎨']].map(([code, name, sign]) => (
            <button key={code} type="button" aria-pressed={drawer === code} disabled={code === 'props' && !node} onClick={() => { if (code !== 'props') setTab(code); setDrawer((cur) => (cur === code ? '' : code)); }}><span aria-hidden="true">{sign}</span>{name}</button>
          ))}
        </nav>
      )}
      {drag && <div className="nb-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>{drag.label}</div>}
      <input ref={picker} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (file && node?.t === 'image') upload([file], undefined, node.id); }} />
    </div>
  );
}
