import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, formatDateTime } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import { shrink } from '../image-shrink.js';
import { ListSkeleton } from '../components/Skeleton.jsx';
import LayoutView, { GLYPHS, LABELS } from '../components/news/Elements.jsx';
import Inspector, { HrefField } from '../components/news/Inspector.jsx';
import { BlockMenu, FloatBar, InsertMenu, LinkChooser } from '../components/news/Menus.jsx';
import {
  HIGHLIGHTS, IMAGE_SIZES, MAKE, MAX_COLUMNS, PALETTE, STYLE_FIELDS, TOP_TYPES, cleanHref, clone, depthOf, guessLink, insert, insertBeside, isContainer, isText,
  fromSaved, locate, lockProblem, lockedAt, markRange, marksOf, remove, replaceRange, resizeColumns, runsText, setProps, setStyle, turnInto, update, walk,
} from '../components/news/layout.js';
import { Card } from './News.jsx';
import '../styles/news-builder.css';

/*
 * /quan-tri/bang-tin[/gioi-thieu|/danh-gia] — thiết kế Bảng tin và hai trang "Về chúng tôi" bằng kéo thả: chủ cửa hàng, và nhân viên
 * có quyền 'news.edit' (24/12/2026). Khung chủ cửa hàng "Khoá bố cục" thì nhân viên chỉ sửa chữ, ảnh, link bên trong (giống Puck);
 * máy chủ kiểm tra lại. "Lưu thành khối" để chèn lại khối đã làm (thư viện khối như GrapesJS / Puck).
 *  - Thiết kế: rê chuột lên phần tử thì bên trái hiện "+" (chèn bên dưới) và ⋮⋮ (kéo để dời chỗ, bấm để mở menu), như Lark.
 *    Gõ "/" ở đầu dòng để chèn, gõ "# ", "- ", "1. ", "> " để đổi loại chữ. Bôi đen chữ thì hiện thanh định dạng nổi.
 *    Thả phần tử sát mép trái / phải phần tử khác thì thành cột; kéo vạch giữa hai cột để đổi bề rộng; kéo góc ảnh để đổi cỡ.
 *  - Xem thử: đúng trang khách sẽ thấy, trên máy tính / máy tính bảng / điện thoại.
 * Bản nháp tự lưu sau 2 giây; khách chỉ thấy khi bấm "Đăng lên web". Máy chủ lọc lại toàn bộ nội dung khi lưu.
 */
const SLUGS = { '': 'news', 'gioi-thieu': 'about', 'danh-gia': 'reviews' };
const SLUG_OF = { news: '', about: '/gioi-thieu', reviews: '/danh-gia' };
const PAGE_NAMES = { news: 'Bảng tin', about: 'Giới thiệu & giấy tờ', reviews: 'Khách đánh giá' };
const PAGE_PATHS = { news: '/bang-tin', about: '/ve-chung-toi', reviews: '/ve-chung-toi/danh-gia' };
const WIDTHS = { desktop: 1240, tablet: 820, phone: 390 };
const DEVICES = [['desktop', 'Máy tính'], ['tablet', 'Máy tính bảng'], ['phone', 'Điện thoại']];
const STATUS = { saved: 'Đã lưu nháp', dirty: 'Chưa lưu…', saving: 'Đang lưu…', error: 'Chưa lưu được', live: 'Đang hiện trên web' };
const MAX_DEPTH = 8;
const DRAG_START = 6;
const ACCEPT = { image: 'image/jpeg,image/png,image/webp', file: '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp' };
const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const textual = (node) => isText(node) && node.t !== 'button' && node.t !== 'tag';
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

/** Thanh công cụ chữ trên cùng (điện thoại dùng thanh này; máy tính có thêm thanh nổi khi bôi đen). */
function Ribbon({ node, caret, change, mark, linkOpen, setLinkOpen }) {
  const text = isText(node);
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
      <Button on={marks.k} label="Gạch ngang (Ctrl+Shift+X)" onClick={() => mark('k')}><s>S</s></Button>
      <span className="nb-sep" />
      {STYLE_FIELDS.color[1].map(([code, name]) => <Button key={code} on={marks.c === code} label={`Màu ${name.toLowerCase()}`} onClick={() => mark('c', marks.c === code ? '' : code)}><span className={`nb-ink c-${code}`}>A</span></Button>)}
      <span className="nb-sep" />
      {HIGHLIGHTS.slice(0, 3).map(([code, name]) => <Button key={code} on={marks.g === code} label={`Tô nền ${name.toLowerCase()}`} onClick={() => mark('g', marks.g === code ? '' : code)}><span className={`nb-ink hl-${code}`}>ab</span></Button>)}
      <span className="nb-sep" />
      <select aria-label="Cỡ chữ" disabled={!text} value={node?.s?.size || ''} onChange={(e) => change(node.id, (cur) => setStyle(cur, 'size', e.target.value))}>
        <option value="">Cỡ chữ</option>{STYLE_FIELDS.size[1].map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      {[['l', 'Căn trái', '⇤'], ['c', 'Căn giữa', '↔'], ['r', 'Căn phải', '⇥']].map(([code, name, sign]) => <Button key={code} on={node?.s?.align === code} label={name} onClick={() => style('align', code)}>{sign}</Button>)}
      <Button on={node?.s?.list === 'bullet'} label="Gạch đầu dòng" disabled={node?.t !== 'text'} onClick={() => style('list', 'bullet')}>•≡</Button>
      <Button on={node?.s?.list === 'number'} label="Đánh số" disabled={node?.t !== 'text'} onClick={() => style('list', 'number')}>1≡</Button>
      <span className="nb-sep" />
      <Button on={marks.h || linkOpen} label="Gắn link vào chữ đang bôi đen (Ctrl+K)" disabled={!links} onClick={() => setLinkOpen(!linkOpen)}>🔗</Button>
      <Button label="Bỏ hết định dạng" onClick={() => change(node.id, (cur) => ({ ...cur, x: markRange(cur.x, ...range, { b: false, i: false, u: false, k: false, c: '', g: '', h: '' }) }))}>⌫A</Button>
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

/** Chỗ chèn cạnh một phần tử (`where`: before / after). Loại chỉ đứng ngoài cùng thì chèn cạnh khối chứa nó. */
function spotNear(nodes, id, where, type) {
  const at = locate(nodes, id);
  if (!at) return {};
  if (TOP_TYPES.includes(type) || !at.parent) {
    const top = at.path[0] || at.node;
    const index = nodes.findIndex((x) => x.id === top.id);
    return { parent: null, before: where === 'before' ? top.id : nodes[index + 1]?.id || null };
  }
  return { parent: at.parent.id, before: where === 'before' ? id : at.parent.c[at.index + 1]?.id || null };
}

export default function NewsBuilderPage() {
  const { page = '' } = useParams();
  const code = SLUGS[page];
  if (!code) return <Navigate to="/quan-tri/bang-tin" replace />;
  return <NewsBuilder key={code} page={code} />;
}

function NewsBuilder({ page }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const owner = user?.role === 'admin';
  const lockBase = useRef(null);      // bản mở ra lúc đầu: các khung đã khoá mà nhân viên phải giữ nguyên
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
  const [hover, setHover] = useState(null);
  const [gutter, setGutter] = useState(null);       // { id, left, top, handles: [{ i, left, top, height }], row }
  const [float, setFloat] = useState(null);         // khung chữ đang bôi đen (toạ độ màn hình)
  const [menu, setMenu] = useState(null);           // { type: block | insert | slash | linkpick, at, ... }
  const [linkOpen, setLinkOpen] = useState(false);
  const [resizing, setResizing] = useState(null);   // vạch xanh khi kéo đổi bề rộng
  const scroller = useRef(null);
  const wrap = useRef(null);
  const stage = useRef(null);
  const picker = useRef(null);
  const pickJob = useRef(null);
  const caretRef = useRef(null);
  const clip = useRef(null);
  const reveal = useRef(null);
  const focusNext = useRef(null);
  const hoverRef = useRef(null);
  const menuRef = useRef(null);
  const slash = useRef(null);
  const saved = useRef(null);
  const queue = useRef(Promise.resolve());
  const now = useRef({});
  now.current = { get layout() { return latest.current.now; }, sel, mode, menu, blocks: meta?.blocks };
  const build = mode === 'build';
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 901px)').matches;

  const say = useCallback((text, kind = 'info') => setNote({ text, kind, at: Date.now() }), []);
  useEffect(() => { if (!note || note.kind === 'error') return undefined; const timer = setTimeout(() => setNote(null), 5000); return () => clearTimeout(timer); }, [note]);

  /* ---------- Mở, lưu nháp, đăng ---------- */
  const load = useCallback((state, message = '') => {
    const start = state.draft?.layout || state.layout;
    saved.current = start;
    lockBase.current = start;
    setMeta(state);
    reset(start);
    setSel(null);
    setStatus(state.draft ? 'saved' : 'live');
    if (message) say(message);
  }, [reset, say]);
  useEffect(() => {
    api.adminNewsLayout(page).then((state) => load(state, state.draft ? `Đang mở bản nháp lưu lúc ${formatDateTime(state.draft.created_at)}. Khách chưa thấy bản này.` : '')).catch((err) => setLoadError(err.message));
  }, [load, page]);

  const save = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const snapshot = now.current.layout;
      if (!snapshot || snapshot === saved.current) return;
      setStatus('saving');
      try {
        await api.adminNewsDraft(snapshot, page);
        saved.current = snapshot;
        setStatus(now.current.layout === snapshot ? 'saved' : 'dirty');
      } catch (err) { setStatus('error'); say(err.message, 'error'); }
    });
    return queue.current;
  }, [say, page]);
  useEffect(() => {
    if (!layout || layout === saved.current) return undefined;
    setStatus('dirty');
    const timer = setTimeout(save, 2000);
    return () => clearTimeout(timer);
  }, [layout, save]);
  useEffect(() => {
    const warn = (e) => { if (now.current.layout !== saved.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); if (now.current.layout && now.current.layout !== saved.current) api.adminNewsDraft(now.current.layout, page).catch(() => {}); };
  }, [page]);

  const publish = async () => {
    if (!window.confirm(`Đăng bản này lên trang ${PAGE_NAMES[page]} cho khách xem ngay?`)) return;
    setPublishing(true);
    await queue.current;
    const snapshot = now.current.layout;
    try {
      const state = await api.adminNewsPublish(snapshot, page);
      saved.current = snapshot;
      setMeta(state);
      setStatus('live');
      say(`Đã đăng. Khách vào gaokinhbac.com${PAGE_PATHS[page]} sẽ thấy bản mới.`, 'ok');
    } catch (err) { say(err.message, 'error'); } finally { setPublishing(false); }
  };
  const open = async (get, message) => {
    try {
      const next = await get();
      const problem = !owner && lockProblem(lockBase.current, next.layout);
      if (problem) { say(problem, 'error'); return; }
      commit(next.layout); setSel(null); say(message);
    } catch (err) { say(err.message, 'error'); }
  };
  const dropDraft = async () => {
    if (!window.confirm('Bỏ mọi thay đổi chưa đăng và quay về bản khách đang thấy?')) return;
    await queue.current;
    try { load(await api.adminNewsDropDraft(page), 'Đã quay về bản đang hiện trên web.'); } catch (err) { say(err.message, 'error'); }
  };

  /* ---------- Sửa cây ---------- */
  // Nhân viên: mọi thay đổi đi qua đây, phá khung đã khoá thì bỏ và báo (máy chủ cũng chặn lại lần nữa).
  const setNodes = useCallback((change, group) => commit((cur) => {
    const nodes = change(cur.nodes);
    if (nodes === cur.nodes) return cur;
    const problem = !owner && lockProblem(lockBase.current, { nodes });
    if (problem) { say(problem, 'error'); return cur; }
    return { ...cur, nodes };
  }, group), [commit, owner, say]);
  const change = useCallback((id, fn, group = '') => setNodes((nodes) => update(nodes, id, fn), group && `${id}:${group}`), [setNodes]);
  const found = layout && sel ? locate(layout.nodes, sel) : null;
  const node = found?.node || null;
  const focus = (id) => { reveal.current = id; setSel(id); };

  const place = useCallback((nodes, item, target) => {
    if (target.parent) {
      const box = locate(nodes, target.parent)?.node;
      if (box?.t === 'row' && box.c.length >= MAX_COLUMNS) { say(`Một hàng có tối đa ${MAX_COLUMNS} cột.`, 'error'); return nodes; }
    }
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
    if (!at) return TOP_TYPES.includes(type) && nodes.at(-1)?.t === 'cta' ? { before: nodes.at(-1).id } : nodes.findLast((x) => x.t === 'section') && !TOP_TYPES.includes(type) ? { parent: nodes.findLast((x) => x.t === 'section').id } : {};
    if (isContainer(at.node) && !TOP_TYPES.includes(type) && at.node.t !== 'row') return { parent: at.node.id };
    return spotNear(nodes, at.node.id, 'after', type);
  }, []);
  const add = useCallback((item, target = spotFor(item.t)) => { setNodes((nodes) => place(nodes, item, target)); setDrawer(''); }, [place, setNodes, spotFor]);
  const erase = useCallback((id) => { const at = locate(now.current.layout.nodes, id); setNodes((nodes) => remove(nodes, id)); setSel(at?.parent?.id || null); setHover(null); hoverRef.current = null; }, [setNodes]);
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
  const copy = useCallback((id, cut = false) => {
    const at = locate(now.current.layout.nodes, id);
    if (!at) return;
    clip.current = at.node;
    if (cut) erase(id); else say(`Đã chép ${LABELS[at.node.t].toLowerCase()}. Bấm Ctrl+V để dán.`);
  }, [erase, say]);

  const mark = useCallback((key, value) => {
    const { layout: cur, sel: id } = now.current;
    const target = id && locate(cur.nodes, id)?.node;
    if (!isText(target)) return;
    const at = caretRef.current;
    const range = at?.id === id && at.from !== at.to ? [at.from, at.to] : [0, Infinity];
    const next = value ?? !marksOf(target.x, ...range)[key];
    change(id, (x) => ({ ...x, x: markRange(x.x, ...range, { [key]: next }) }));
  }, [change]);

  /* ---------- Ảnh và tệp từ máy ---------- */
  /** job = { spot, replace (đổi ảnh của phần tử này), make (image | imageCard), drop (xoá phần tử này sau khi chèn) } */
  const upload = useCallback(async (files, job = {}) => {
    let { spot, replace } = job;
    for (const file of files) {
      const picture = /^image\/(jpeg|png|webp)$/.test(file.type);
      try {
        say(`Đang tải ${file.name || 'ảnh'}…`, 'busy');
        if (picture) {
          const { url } = await api.adminUploadImage(await shrink(file, 1600));
          if (replace) { change(replace, (cur) => setProps(cur, { src: url })); replace = null; } else add(setProps(MAKE[job.make === 'imageCard' ? 'imageCard' : 'image'](), { src: url }), spot);
        } else {
          const done = await api.adminNewsFileUpload(file, (n) => say(`Đang tải ${file.name}: ${n}%`, 'busy'));
          add(setProps(MAKE.file(), { file: done.id, name: done.file_name, size: done.size, parts: done.parts }), spot);
        }
        spot = undefined;       // tệp sau nằm ngay sau tệp trước
        if (job.drop) { setNodes((nodes) => remove(nodes, job.drop)); job.drop = null; }
        setNote(null);
      } catch (err) { say(`${file.name || 'Ảnh'}: ${err.message}`, 'error'); return; }
    }
  }, [add, change, say, setNodes]);
  /** Mở hộp chọn tệp của máy. job.backdrop = mã khối cần ảnh nền. */
  const openPicker = (job) => {
    pickJob.current = job;
    picker.current.accept = job.make === 'file' ? ACCEPT.file : ACCEPT.image;
    picker.current.multiple = !job.replace && !job.backdrop;
    picker.current.click();
  };
  const onPicked = async (files) => {
    const job = pickJob.current;
    pickJob.current = null;
    if (!job || !files.length) return;
    if (job.backdrop) {
      const file = files[0];
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { say('Ảnh nền cần là ảnh JPG, PNG hoặc WebP.', 'error'); return; }
      try { say('Đang tải ảnh nền…', 'busy'); const { url } = await api.adminUploadImage(await shrink(file, 1920)); change(job.backdrop, (cur) => setProps(cur, { bg_image: url })); setNote(null); } catch (err) { say(err.message, 'error'); }
      return;
    }
    upload(files, { ...job, spot: job.spotOf ? job.spotOf() : job.spot });
  };

  /* ---------- Chèn từ menu "+", "/", ⋮⋮ ---------- */
  /** ctx = { id, where: before | after } hoặc lệnh "/": { id, from, to } (bỏ chữ "/…" đã gõ; ô chỉ có "/…" thì thay luôn ô đó). */
  const insertFrom = useCallback((key, ctx = {}) => {
    setMenu(null);
    slash.current = null;
    let drop = null;
    if (ctx.from != null) {
      const cur = locate(now.current.layout.nodes, ctx.id)?.node;
      if (cur) {
        const rest = replaceRange(cur.x, ctx.from, ctx.to, []);
        if (!runsText(rest).trim()) drop = ctx.id; else change(ctx.id, (x) => ({ ...x, x: replaceRange(x.x, ctx.from, ctx.to, []) }));
      }
    }
    const where = ctx.where || 'after';
    if (key.startsWith('pick:')) {
      const make = key.slice(5);
      openPicker({ make, drop, spotOf: () => (ctx.id && locate(now.current.layout.nodes, ctx.id) ? spotNear(now.current.layout.nodes, ctx.id, where, 'image') : spotFor('image')) });
      return;
    }
    const stored = key.startsWith('block:') && now.current.blocks?.find((b) => `block:${b.id}` === key);
    if (key.startsWith('block:') && !stored) return;
    const item = stored ? fromSaved(stored.node) : MAKE[key]();
    setNodes((nodes) => {
      const spot = ctx.id && locate(nodes, ctx.id) ? spotNear(nodes, ctx.id, where, item.t) : spotFor(item.t);
      const next = place(nodes, item, spot);
      return drop && next !== nodes ? remove(next, drop) : next;
    });
    focusNext.current = item.id;
    setDrawer('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [change, place, setNodes, spotFor]);

  /** Lưu khung đang chọn vào thư viện khối (dùng lại ở mọi trang). */
  const saveBlock = async (item) => {
    const name = window.prompt('Tên khối để tìm lại (VD: Thẻ khuyến mãi có nút Đặt ngay):', snippet(item).slice(0, 60) || LABELS[item.t]);
    if (!name?.trim()) return;
    try { const { blocks } = await api.adminNewsBlockSave(name.trim(), item); setMeta((cur) => ({ ...cur, blocks })); say(`Đã lưu khối “${name.trim()}”. Tìm ở bảng Thành phần → Khối đã lưu, hoặc gõ / trên trang.`, 'ok'); } catch (err) { say(err.message, 'error'); }
  };
  const dropBlock = async (block) => {
    if (!window.confirm(`Xoá khối đã lưu “${block.name}”? Các trang đang dùng khối này không bị đổi.`)) return;
    try { const { blocks } = await api.adminNewsBlockDelete(block.id); setMeta((cur) => ({ ...cur, blocks })); } catch (err) { say(err.message, 'error'); }
  };

  /** Việc từ menu ⋮⋮. */
  const act = (id, name, value) => {
    const at = locate(now.current.layout.nodes, id);
    if (!at) return;
    const anchor = menu?.at;
    switch (name) {
      case 'turn': change(id, (cur) => turnInto(cur, value)); focusNext.current = id; break;
      case 'mark': change(id, (cur) => ({ ...cur, x: markRange(cur.x, 0, Infinity, value) })); break;
      case 'style': change(id, (cur) => setStyle(cur, value[0], value[1])); break;
      case 'props': if (value) change(id, (cur) => setProps(cur, value)); else { setSel(id); setDrawer('props'); setTab('add'); } break;
      case 'insert-above': case 'insert-below': setMenu({ type: 'insert', at: anchor, ctx: { id, where: name === 'insert-above' ? 'before' : 'after' } }); break;
      case 'add-image': openPicker({ make: 'image', spot: { parent: id } }); break;
      case 'backdrop': openPicker({ backdrop: id }); break;
      case 'drop-backdrop': change(id, (cur) => setProps(cur, { bg_image: '' })); break;
      case 'change-image': setSel(id); openPicker({ make: 'image', replace: id }); break;
      case 'parent': setSel(at.parent?.id || null); break;
      case 'duplicate': duplicate(id); break;
      case 'cut': copy(id, true); break;
      case 'copy': copy(id); break;
      case 'paste': if (clip.current) add(clone(clip.current), spotNear(now.current.layout.nodes, id, 'after', clip.current.t)); break;
      case 'delete': erase(id); break;
      case 'lock': change(id, (cur) => { const { lock, ...rest } = cur; return lock ? rest : { ...rest, lock: true }; }); say(at.node.lock ? 'Đã mở khoá. Nhân viên sửa được cả khung này.' : 'Đã khoá bố cục. Nhân viên chỉ sửa được chữ, ảnh, link bên trong. Bấm Đăng lên web để áp dụng.', 'ok'); break;
      case 'save-block': saveBlock(at.node); break;
      default:
    }
  };

  /** Sau khi dán link vào chữ: giữ dạng link, hoặc đổi thành phần tử Link web dạng tiêu đề / thẻ. */
  const pickLinkView = (info, viewName) => {
    setMenu(null);
    if (viewName === 'link') return;
    const href = cleanHref(info.href);
    if (!href) { say('Link này chưa đúng dạng, em để nguyên trong chữ.', 'error'); return; }
    const item = setProps(MAKE.link(), { href, view: viewName, ...guessLink(href, meta.posts) });
    setNodes((nodes) => {
      let next = update(nodes, info.id, (cur) => ({ ...cur, x: replaceRange(cur.x, info.from, info.to, []) }));
      const blank = !runsText(locate(next, info.id)?.node.x).trim();
      next = place(next, item, spotNear(next, info.id, 'after', 'link'));
      return blank ? remove(next, info.id) : next;
    });
  };

  const edit = useMemo(() => ({
    caret: caretRef, onMark: mark, onChange: change,
    onSelect: (id, from, to) => { caretRef.current = { id, from, to }; setCaret((cur) => (cur?.id === id && cur.from === from && cur.to === to ? cur : { id, from, to })); },
    onSlash: (info) => {
      slash.current = info;
      if (info) setMenu({ type: 'slash', at: info.box, ctx: info, query: info.query });
      else setMenu((cur) => (cur?.type === 'slash' ? null : cur));
    },
    slashKey: (key) => (now.current.menu?.type === 'slash' ? menuRef.current?.key(key) || false : false),
    onShortcut: (id, kind) => { change(id, (cur) => turnInto({ ...cur, x: [] }, kind)); focusNext.current = id; },
    onEnterOut: (id) => { const item = MAKE.paragraph(); setNodes((nodes) => place(nodes, item, spotNear(nodes, id, 'after', 'text'))); focusNext.current = item.id; },
    onLink: () => setLinkOpen(true),
    onPasteLink: (info) => setMenu({ type: 'linkpick', at: info.box, info }),
  }), [mark, change, setNodes, place]);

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
    // Thả sát mép trái / phải: hai phần tử thành hai cột (vạch xanh đứng), như Lark.
    const side = at.parent.t === 'row' ? '' : x < b.left + b.width * 0.16 ? 'left' : x > b.right - b.width * 0.16 ? 'right' : '';
    if (side) return { beside: at.node.id, side, line: bar(side === 'left' ? b.left - 2 : b.right - 2, b.top, 4, b.height) };
    return inside(at.parent);
  }, []);
  const finish = useCallback((payload, target) => {
    if (!target) return;
    if (payload.pick) { openPicker({ make: payload.pick, spot: target }); return; }
    if (payload.id) setNodes((nodes) => { const at = locate(nodes, payload.id); return at ? place(remove(nodes, payload.id), at.node, target) : nodes; });
    else add(payload.make(), target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        setMenu(null);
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

  /** Kéo vạch giữa hai cột của một hàng. */
  const startResize = (e, rowId, index) => {
    e.preventDefault();
    e.stopPropagation();
    const rowEl = stage.current.querySelector(`[data-el="${rowId}"]`);
    const kids = [...rowEl.children].filter((x) => x.dataset.el);
    const measured = kids.map((x) => x.getBoundingClientRect().width);
    const move = (ev) => {
      const r = rowEl.getBoundingClientRect();
      const fraction = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      change(rowId, (cur) => resizeColumns(cur, index, fraction, measured), 'resize');
      const base = wrap.current.getBoundingClientRect();
      setResizing({ left: ev.clientX - base.left - 1, top: r.top - base.top, height: r.height });
    };
    const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); setResizing(null); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };
  /** Kéo góc ảnh: cỡ ảnh nhảy theo các nấc 25 %, 33 %, 50 %, 66 %, 75 %, 100 % bề ngang khung chứa. */
  const startImageResize = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    const fig = stage.current.querySelector(`[data-el="${id}"]`);
    const holder = fig.parentElement.getBoundingClientRect();
    const left = fig.getBoundingClientRect().left;
    const move = (ev) => {
      const percent = ((ev.clientX - left) / holder.width) * 100;
      const size = IMAGE_SIZES.reduce((best, x) => (Math.abs(x - percent) < Math.abs(best - percent) ? x : best), IMAGE_SIZES[0]);
      change(id, (cur) => setStyle(cur, 'iw', String(size)), 'iw');
    };
    const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };

  /* ---------- Khung nhìn: thu nhỏ cho vừa, khung chọn, nút bên trái, thanh nổi ---------- */
  const width = WIDTHS[device];
  const ready = !!layout;
  // Chạy sau mỗi lần vẽ, nên chỉ đổi state khi số đo thật sự khác, nếu không sẽ vẽ lặp mãi.
  const last = useRef({});
  const measure = useCallback(() => {
    const put = (name, value, apply) => { const key = value ? JSON.stringify(value, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)) : ''; if (last.current[name] !== key) { last.current[name] = key; apply(value); } };
    if (!stage.current || !wrap.current) return;
    const scale = Math.min(1, (scroller.current.clientWidth - 24) / stage.current.offsetWidth);
    put('view', { scale, height: stage.current.offsetHeight }, setView);
    const base = wrap.current.getBoundingClientRect();
    const box = scroller.current.getBoundingClientRect();
    const building = now.current.mode === 'build';
    const el = now.current.sel && building ? stage.current.querySelector(`[data-el="${now.current.sel}"]`) : null;
    if (el) {
      const b = el.getBoundingClientRect();
      const pic = el.dataset.t === 'image' ? el.querySelector('.el-pic')?.getBoundingClientRect() : null;
      put('frame', { left: b.left - base.left, top: b.top - base.top, width: b.width, height: b.height, bar: Math.max(b.top - base.top - 36, box.top - base.top + 4), ...(pic ? { corner: { left: pic.right - base.left - 9, top: pic.bottom - base.top - 9 } } : {}) }, setFrame);
    } else put('frame', null, setFrame);
    // Nút "+" và ⋮⋮ bên trái phần tử đang rê chuột; vạch đổi bề rộng giữa các cột của hàng gần nhất.
    const over = hoverRef.current && building ? stage.current.querySelector(`[data-el="${hoverRef.current}"]`) : null;
    if (over) {
      const b = over.getBoundingClientRect();
      const left = b.left - base.left - 52;
      const rowEl = over.closest('[data-t="row"]');
      const rowNode = rowEl && locate(now.current.layout.nodes, rowEl.dataset.el)?.node;
      const sizable = rowNode && rowNode.c.length > 1 && !rowNode.s?.scroll && !rowNode.s?.just;
      const kids = sizable ? [...rowEl.children].filter((x) => x.dataset.el).map((x) => x.getBoundingClientRect()) : [];
      const r = rowEl?.getBoundingClientRect();
      put('gutter', {
        id: hoverRef.current, left: left < 2 ? b.left - base.left + 2 : left, top: b.top - base.top + (b.height > 60 ? 4 : Math.max(0, b.height / 2 - 14)), inside: left < 2,
        row: sizable ? rowEl.dataset.el : null,
        handles: kids.slice(0, -1).map((k, i) => ({ i, left: (k.right + kids[i + 1].left) / 2 - base.left - 5, top: r.top - base.top, height: r.height })),
      }, setGutter);
    } else put('gutter', null, setGutter);
    // Thanh định dạng nổi trên chữ đang bôi đen (chỉ máy tính).
    const s = window.getSelection();
    const sel = building && s.rangeCount && !s.isCollapsed && stage.current.contains(s.anchorNode) ? s.getRangeAt(0).getBoundingClientRect() : null;
    put('float', sel && sel.width ? { left: sel.left + sel.width / 2 - 150, top: sel.top } : null, setFloat);
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    if (!ready) return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(stage.current);
    watch.observe(scroller.current);
    const box = scroller.current;
    box.addEventListener('scroll', measure, { capture: true, passive: true });
    document.addEventListener('selectionchange', measure);
    return () => { watch.disconnect(); box.removeEventListener('scroll', measure, { capture: true }); document.removeEventListener('selectionchange', measure); };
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
  // Phần tử chữ vừa chèn / đổi loại: đặt con trỏ vào cuối để gõ tiếp ngay.
  useEffect(() => {
    const id = focusNext.current;
    if (!id || !stage.current) return;
    focusNext.current = null;
    const el = stage.current.querySelector(`[data-el="${id}"]`);
    const typing = el?.matches('[contenteditable]') ? el : el?.querySelector('[contenteditable]');
    if (!typing) return;
    typing.focus();
    const range = document.createRange();
    range.selectNodeContents(typing);
    range.collapse(false);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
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
        if (now.current.menu) { setMenu(null); return; }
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
      else if (ctrl && (key === 'c' || key === 'x')) { e.preventDefault(); copy(id, key === 'x'); }
      else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && document.activeElement === document.body) { e.preventDefault(); shift(id, /Up|Left/.test(e.key) ? -1 : 1); }
    };
    const onPaste = (e) => {
      if (now.current.mode !== 'build' || document.activeElement?.closest?.('.nb-side')) return;
      const files = [...(e.clipboardData?.files || [])].filter((file) => file.type.startsWith('image/'));
      if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); upload(files, { spot: now.current.sel ? spotNear(now.current.layout.nodes, now.current.sel, 'after', 'image') : undefined }); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); };
  }, [add, copy, duplicate, erase, redo, save, shift, undo, upload]);

  if (loadError) return <div className="nb-load"><p className="alert error">{loadError}</p><Link className="btn btn-secondary" to="/quan-tri">‹ Quản trị</Link></div>;
  if (!layout) return <div className="nb-load"><ListSkeleton rows={5} label="Đang mở trình thiết kế…" /></div>;

  const select = (e) => {
    const el = e.target.closest?.('[data-el]');
    if (!el || !stage.current.contains(el)) { if (e.type === 'pointerdown') setSel(null); return; }
    if (el.dataset.el !== sel) setSel(el.dataset.el);
    // Chuột: kéo luôn phần tử không phải chữ. Điện thoại: kéo bằng nút ⠿, để còn vuốt cuộn trang.
    if (e.type === 'pointerdown' && e.pointerType === 'mouse' && !e.target.closest('[contenteditable],input') && el.dataset.t !== 'section') startDrag(e, { id: el.dataset.el, type: el.dataset.t, label: LABELS[el.dataset.t] });
  };
  const stopClick = (e) => {
    const go = e.target.closest('a,button,input');
    if (!go) return;
    if (build) { if (!go.isContentEditable && !go.matches('input')) { e.preventDefault(); e.stopPropagation(); } return; }
    if (go.matches('.el-button,a,.nl-mascot,.nl-chips button,.nl-ask button')) { e.preventDefault(); e.stopPropagation(); say(`Đang xem thử: nút này ${go.href ? `mở ${decodeURI(go.getAttribute('href'))}` : 'mở khung chat'} khi khách bấm trên web.`); }
  };
  // Rê chuột: phần tử sâu nhất dưới chuột có nút "+" và ⋮⋮ bên trái. Đang đi sang trái tới các nút đó thì giữ nguyên.
  const onHover = (e) => {
    if (!build || drag || resizing || e.pointerType !== 'mouse' || now.current.menu?.type === 'block') return;
    if (e.target.closest?.('.nb-gutter,.nb-handle,.nb-corner')) return;
    const cur = hoverRef.current && boxOf(hoverRef.current);
    if (cur && e.clientX < cur.left + 6 && e.clientX > cur.left - 64 && e.clientY > cur.top - 8 && e.clientY < cur.top + 48) return;
    // Lấy phần tử của trang nằm dưới chuột, kể cả khi thanh công cụ của phần tử đang chọn đè lên trên.
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((n) => stage.current.contains(n))?.closest('[data-el]');
    const id = el ? el.dataset.el : null;
    if (id !== hoverRef.current) { hoverRef.current = id; setHover(id); }
  };
  const hasFiles = (e) => [...e.dataTransfer.types].includes('Files');
  const path = found?.path || [];
  const panels = [['add', 'Thành phần', '＋'], ['tree', 'Cấu trúc', '☰'], ['page', 'Trang', '⚙']];
  const line = drag?.line && wrap.current && (() => { const base = wrap.current.getBoundingClientRect(); return { left: drag.line.left - base.left, top: drag.line.top - base.top, width: drag.line.width, height: drag.line.height }; })();
  const hovered = gutter && locate(layout.nodes, gutter.id);
  const gutterAt = (e) => { const b = e.currentTarget.getBoundingClientRect(); return { left: b.left, top: b.top, bottom: b.bottom }; };
  const menuNode = menu?.type === 'block' ? locate(layout.nodes, menu.id) : null;
  // Nhân viên đứng trong khung đã khoá: ẩn kéo, dời, xoá, nhân đôi.
  const selLocked = !owner && lockedAt(found);
  const hoverLocked = !owner && lockedAt(hovered);
  const savedItems = (meta.blocks || []).map((b) => [`block:${b.id}`, b.name, GLYPHS[b.node.t] || '▦', `${LABELS[b.node.t]}${b.user_name ? ` · ${b.user_name}` : ''}`]);
  const extraGroups = savedItems.length ? [['Khối đã lưu', savedItems]] : [];
  const caretMarks = node && isText(node) ? marksOf(node.x, ...(caret?.id === node.id && caret.from !== caret.to ? [caret.from, caret.to] : [0, Infinity])) : {};
  // Bấm (không kéo) ở bảng bên trái: chèn sau phần tử đang chọn; đang chọn khung thì chèn vào trong khung.
  const besideSel = sel && !(isContainer(node) && node.t !== 'row') ? { id: sel } : {};
  const showFloat = build && wide && float && node && textual(node) && caret?.id === node.id && caret.from !== caret.to && !drag && !menu;

  return (
    <div className={`nb ${mode}${drag ? ' dragging' : ''}`}>
      <header className="nb-bar">
        <Link className="nb-back" to="/quan-tri" aria-label="Về trang quản trị">‹<span> Quản trị</span></Link>
        <label className="nb-pagepick"><span>Trang</span>
          <select value={page} onChange={(e) => navigate(`/quan-tri/bang-tin${SLUG_OF[e.target.value]}`)} aria-label="Trang đang thiết kế">
            {Object.entries(PAGE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <div className="nb-seg" role="group" aria-label="Chế độ">
          {[['build', 'Thiết kế'], ['live', 'Xem thử']].map(([code, name]) => <button key={code} type="button" aria-pressed={mode === code} onClick={() => { setMode(code); setDrawer(''); setMenu(null); }}>{name}</button>)}
        </div>
        <div className="nb-seg nb-devices" role="group" aria-label="Xem theo màn hình">
          {DEVICES.map(([code, name]) => <button key={code} type="button" aria-pressed={device === code} aria-label={name} onClick={() => setDevice(code)}>{name}</button>)}
        </div>
        {build && <div className="nb-seg"><button type="button" disabled={!canUndo} onClick={undo} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)">↶</button><button type="button" disabled={!canRedo} onClick={redo} aria-label="Làm lại" title="Làm lại (Ctrl+Y)">↷</button></div>}
        <span className={`nb-status ${status}`} role="status">{STATUS[status]}{status === 'error' && <button type="button" onClick={save}>Thử lại</button>}</span>
        <button type="button" className="btn btn-primary nb-publish" disabled={publishing || status === 'live'} onClick={publish}>{publishing ? 'Đang đăng…' : 'Đăng lên web'}</button>
      </header>
      {build && <Ribbon node={node} caret={caret} change={change} mark={mark} linkOpen={linkOpen && !showFloat} setLinkOpen={setLinkOpen} />}
      {note && <p className={`nb-note ${note.kind}`} role={note.kind === 'error' ? 'alert' : 'status'}><span>{note.text}</span><button type="button" aria-label="Đóng" onClick={() => setNote(null)}>×</button></p>}

      <div className="nb-main">
        {build && (
          <aside className={`nb-side nb-left${['add', 'tree', 'page'].includes(drawer) ? ' open' : ''}`} aria-label="Thành phần và cấu trúc">
            <div className="nb-tabs" role="group" aria-label="Bảng bên trái">{panels.map(([code, name]) => <button key={code} type="button" aria-pressed={tab === code} onClick={() => setTab(code)}>{name}</button>)}</div>
            <div className="nb-panel">
              {tab === 'add' && (
                <>
                  <p className="nb-tip">Kéo vào trang, hoặc bấm để chèn sau phần tử đang chọn. Trên trang: gõ <kbd>/</kbd> ở đầu dòng, hoặc bấm <b>＋</b> bên trái phần tử.</p>
                  {(meta.blocks || []).length > 0 && (
                    <section><h3>Khối đã lưu</h3>
                      <div className="nb-palette nb-saved">
                        {meta.blocks.map((b) => (
                          <span key={b.id} className="nb-saved-item">
                            <button type="button" title={`Kéo vào trang, hoặc bấm để chèn: ${b.name}`}
                                    onPointerDown={(e) => { if (e.pointerType !== 'mouse') return; const made = fromSaved(b.node); startDrag(e, { make: () => made, type: made.t, label: b.name, tap: () => insertFrom(`block:${b.id}`, besideSel) }); }}
                                    onDragStart={(e) => e.preventDefault()} onClick={(e) => { if (e.nativeEvent.pointerType !== 'mouse') insertFrom(`block:${b.id}`, besideSel); }}>
                              <span aria-hidden="true">{GLYPHS[b.node.t] || '▦'}</span>{b.name}
                            </button>
                            {(owner || b.user_name === user?.full_name) && <button type="button" className="nb-saved-x" aria-label={`Xoá khối ${b.name}`} title="Xoá khối đã lưu" onClick={() => dropBlock(b)}>×</button>}
                          </span>
                        ))}
                      </div>
                    </section>
                  )}
                  {PALETTE.map(([group, items]) => (
                    <section key={group}><h3>{group}</h3>
                      <div className="nb-palette">
                        {items.map(([key, name, sign]) => (
                          <button key={key} type="button" title={`Kéo vào trang, hoặc bấm để chèn: ${name}`}
                                  onPointerDown={(e) => {
                                    if (e.pointerType !== 'mouse') return;
                                    if (key.startsWith('pick:')) { startDrag(e, { pick: key.slice(5), type: 'image', label: name, tap: () => insertFrom(key, besideSel) }); return; }
                                    const made = MAKE[key]();
                                    startDrag(e, { make: () => made, type: made.t, label: name, tap: () => insertFrom(key, besideSel) });
                                  }}
                                  onDragStart={(e) => e.preventDefault()} onClick={(e) => { if (e.nativeEvent.pointerType !== 'mouse') insertFrom(key, besideSel); }}>
                            <span aria-hidden="true">{sign}</span>{name}
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </>
              )}
              {tab === 'tree' && <Tree nodes={layout.nodes} sel={sel} path={path.map((x) => x.id)} onSelect={focus} />}
              {tab === 'page' && (
                <div className="nb-page">
                  <h3>Hiện trên Google</h3>
                  <label>Tên trang<input className="input" maxLength={120} value={layout.seo.title} onChange={(e) => commit((cur) => ({ ...cur, seo: { ...cur.seo, title: e.target.value } }), 'seo-title')} /></label>
                  <label>Mô tả<textarea className="input" rows={4} maxLength={300} value={layout.seo.description} onChange={(e) => commit((cur) => ({ ...cur, seo: { ...cur.seo, description: e.target.value } }), 'seo-desc')} /></label>
                  <small>Gõ {'{ngày}'} trong chữ trên trang thì web tự thay bằng ngày hôm nay.</small>
                  {page !== 'news' && <small>Ảnh giấy tờ và đánh giá của khách vẫn thêm, sửa ở Quản trị → Về chúng tôi; ở đây chỉ chọn chỗ đặt.</small>}
                  <h3>Các bản đã đăng</h3>
                  {meta.versions.length === 0 && <p className="muted">Chưa đăng bản nào từ trình thiết kế.</p>}
                  <ul>{meta.versions.map((v, i) => <li key={v.id}><span>{formatDateTime(v.created_at)}{i === 0 && <b> (đang hiện)</b>}<small>{v.user_name}</small></span><button type="button" className="btn btn-secondary" onClick={() => open(() => api.adminNewsVersion(v.id, page), 'Đã mở bản cũ để sửa. Bấm “Đăng lên web” nếu muốn dùng lại.')}>Mở lại</button></li>)}</ul>
                  <button type="button" className="btn btn-secondary" onClick={dropDraft}>Bỏ bản nháp</button>
                  <button type="button" className="btn btn-secondary" onClick={() => open(() => api.adminNewsOriginal(page), 'Đã mở mẫu ban đầu. Bấm Hoàn tác nếu đổi ý.')}>Dùng mẫu ban đầu</button>
                </div>
              )}
            </div>
          </aside>
        )}

        <div className="nb-scroll" ref={scroller} onPointerMove={onHover} onPointerLeave={() => { if (!now.current.menu) { hoverRef.current = null; setHover(null); } }}
             onDragOver={(e) => { if (!build || !hasFiles(e)) return; e.preventDefault(); const t = dropAt(e.clientX, e.clientY, { type: 'image' }); setDrag({ x: e.clientX, y: e.clientY, label: 'Thả tệp vào đây', line: t?.line, fill: t?.fill }); }}
             onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(null); }}
             onDrop={(e) => {
               if (!build || !hasFiles(e)) return;
               e.preventDefault();
               setDrag(null);
               const files = [...e.dataTransfer.files];
               const over = e.target.closest?.('[data-t="image"]');
               const replace = over && files.length === 1 && files[0].type.startsWith('image/') ? over.dataset.el : null;
               upload(files, { spot: dropAt(e.clientX, e.clientY, { type: 'image' }) || undefined, replace });
             }}
             onPointerDown={(e) => { if (build && e.target === e.currentTarget) setSel(null); }}>
          <div className={`nb-wrap ${device}`} ref={wrap} style={{ width: width * view.scale, height: view.height * view.scale }}>
            <div className="nb-stage" ref={stage} style={{ width, transform: `scale(${view.scale})` }} data-hover={hover || undefined}
                 onPointerDownCapture={build ? select : undefined} onFocusCapture={build ? select : undefined} onClickCapture={stopClick} onSubmitCapture={(e) => { e.preventDefault(); e.stopPropagation(); }}
                 onDragStart={(e) => e.preventDefault()} onDoubleClick={(e) => { const pic = build && e.target.closest('[data-t="image"]'); if (pic) openPicker({ make: 'image', replace: pic.dataset.el }); }}>
              {layout.nodes.length === 0 && build && <p className="nb-blank">Trang đang trống. Kéo một “Khối ngang” hoặc một mẫu có sẵn từ bên trái vào đây.</p>}
              <LayoutView layout={layout} data={meta} renderPost={(p) => <Card key={p.id} post={p} />} edit={build ? edit : null} sel={build ? sel : null} fit />
            </div>
            {build && frame && node && !drag && (
              <div className="nb-tools" style={{ left: Math.max(0, frame.left), top: frame.bar }} role="toolbar" aria-label={`Thao tác với ${LABELS[node.t]}`}>
                {selLocked
                  ? <button type="button" className="nb-grip locked" title="Khung đã khoá bố cục: sửa được chữ, ảnh, link. Bấm để mở menu" onClick={(e) => setMenu({ type: 'block', id: node.id, at: gutterAtEl(e.currentTarget) })}>🔒 {LABELS[node.t]}</button>
                  : <button type="button" className="nb-grip" aria-label="Kéo để dời chỗ" title="Kéo để dời chỗ, bấm để mở menu" onPointerDown={(e) => { e.preventDefault(); startDrag(e, { id: node.id, type: node.t, label: LABELS[node.t], tap: () => setMenu({ type: 'block', id: node.id, at: gutterAtEl(e.target) }) }); }}>{node.lock ? '🔒' : '⋮⋮'} {LABELS[node.t]}</button>}
                {found.parent && <button type="button" aria-label="Chọn khung bên ngoài" title="Chọn khung bên ngoài (Esc)" onClick={() => setSel(found.parent.id)}>⤴</button>}
                {!selLocked && <button type="button" aria-label="Lên trước" title="Lên trước" disabled={found.index === 0} onClick={() => shift(node.id, -1)}>{found.parent?.t === 'row' ? '←' : '↑'}</button>}
                {!selLocked && <button type="button" aria-label="Xuống sau" title="Xuống sau" disabled={found.index >= (found.parent?.c || layout.nodes).length - 1} onClick={() => shift(node.id, 1)}>{found.parent?.t === 'row' ? '→' : '↓'}</button>}
                {node.t === 'image' && <button type="button" aria-label="Đổi ảnh" title="Đổi ảnh" onClick={() => openPicker({ make: 'image', replace: node.id })}>🔄</button>}
                {owner && <button type="button" aria-pressed={!!node.lock} aria-label={node.lock ? 'Mở khoá bố cục' : 'Khoá bố cục'} title={node.lock ? 'Mở khoá bố cục' : 'Khoá bố cục: nhân viên chỉ sửa chữ, ảnh, link bên trong'} onClick={() => act(node.id, 'lock')}>{node.lock ? '🔒' : '🔓'}</button>}
                {node.t === 'image' && <button type="button" aria-pressed={node.p?.view === 'card'} aria-label="Ảnh dạng thẻ" title="Chèn / dạng thẻ" onClick={() => change(node.id, (cur) => setProps(cur, { view: cur.p?.view === 'card' ? '' : 'card' }))}>▢</button>}
                {(node.t === 'section' || node.t === 'card') && <button type="button" aria-label="Ảnh nền" title="Ảnh nền" onClick={() => openPicker({ backdrop: node.id })}>🌄</button>}
                {!selLocked && isContainer(node) && node.t !== 'row' && <button type="button" aria-label="Thêm ảnh vào đây" title="Thêm ảnh vào đây" onClick={() => openPicker({ make: 'image', spot: { parent: node.id } })}>🖼＋</button>}
                {!selLocked && <button type="button" aria-label="Nhân đôi" title="Nhân đôi (Ctrl+D)" onClick={() => duplicate(node.id)}>⧉</button>}
                {!selLocked && <button type="button" className="danger" aria-label="Xoá" title="Xoá (Delete)" onClick={() => erase(node.id)}>🗑</button>}
              </div>
            )}
            {build && frame?.corner && node?.t === 'image' && !selLocked && !drag && (
              <span className="nb-corner" style={{ left: frame.corner.left, top: frame.corner.top }} title="Kéo để đổi cỡ ảnh" aria-hidden="true" onPointerDown={(e) => startImageResize(e, node.id)} />
            )}
            {build && gutter && hovered && !hoverLocked && !drag && !resizing && (
              <div className={`nb-gutter${gutter.inside ? ' inside' : ''}`} style={{ left: gutter.left, top: gutter.top }}>
                <button type="button" aria-label={`Chèn bên dưới ${LABELS[hovered.node.t]}`} title="Chèn bên dưới" onClick={(e) => setMenu({ type: 'insert', at: gutterAt(e), ctx: { id: gutter.id, where: 'after' } })}>＋</button>
                <button type="button" className="nb-grip" aria-label={`Kéo để dời ${LABELS[hovered.node.t]}, bấm để mở menu`} title="Kéo để dời chỗ · bấm để mở menu"
                        onPointerDown={(e) => { e.preventDefault(); const at = gutterAt(e); const id = gutter.id; setSel(id); startDrag(e, { id, type: hovered.node.t, label: LABELS[hovered.node.t], tap: () => setMenu({ type: 'block', id, at }) }); }}>⋮⋮</button>
              </div>
            )}
            {build && !hoverLocked && gutter?.handles?.map((h) => !drag && (
              <span key={h.i} className="nb-handle" style={{ left: h.left, top: h.top, height: h.height }} title="Kéo để đổi bề rộng cột" aria-hidden="true" onPointerDown={(e) => startResize(e, gutter.row, h.i)} />
            ))}
            {resizing && <div className="nb-line" style={{ left: resizing.left, top: resizing.top, width: 3, height: resizing.height }} />}
            {line && <div className={`nb-line${drag.fill ? ' fill' : ''}`} style={line} />}
          </div>
        </div>

        {build && (
          <aside className={`nb-side nb-right${drawer === 'props' ? ' open' : ''}`} aria-label="Thuộc tính">
            <div className="nb-tabs"><b>Thuộc tính</b></div>
            <div className="nb-panel"><Inspector node={node} path={path} onSelect={setSel} change={change} onPick={openPicker} /></div>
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
      {showFloat && (
        <FloatBar at={float} node={node} marks={caretMarks} onMark={(key, value) => mark(key, value)} linkOpen={linkOpen} setLinkOpen={setLinkOpen}
                  onTurn={(kind) => { change(node.id, (cur) => turnInto(cur, kind)); focusNext.current = node.id; }}
                  onClear={() => change(node.id, (cur) => ({ ...cur, x: markRange(cur.x, caret.from, caret.to, { b: false, i: false, u: false, k: false, c: '', g: '', h: '' }) }))} />
      )}
      {menu?.type === 'insert' && <InsertMenu at={menu.at} extra={extraGroups} onPick={(key) => insertFrom(key, menu.ctx)} onClose={() => setMenu(null)} />}
      {menu?.type === 'slash' && <InsertMenu ref={menuRef} at={menu.at} query={menu.query} title="Chèn bằng lệnh /" extra={extraGroups} onPick={(key) => insertFrom(key, menu.ctx)} onClose={() => setMenu(null)} />}
      {menu?.type === 'linkpick' && <LinkChooser at={menu.at} onPick={(v) => pickLinkView(menu.info, v)} onClose={() => setMenu(null)} />}
      {menuNode && (
        <BlockMenu at={menu.at} node={menuNode.node} hasParent={!!menuNode.parent} canPaste={!!clip.current} onClose={() => setMenu(null)}
                   locked={!owner && lockedAt(menuNode)} owner={owner} ownLock={!!menuNode.node.lock}
                   marks={isText(menuNode.node) ? marksOf(menuNode.node.x, 0, Infinity) : {}} act={(name, value) => act(menu.id, name, value)} />
      )}
      {drag && <div className="nb-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>{drag.label}</div>}
      <input ref={picker} type="file" hidden onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; onPicked(files); }} />
    </div>
  );
}

function gutterAtEl(el) { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, bottom: b.bottom }; }
