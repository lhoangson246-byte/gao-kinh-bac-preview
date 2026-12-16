/*
 * Mô hình trang Bảng tin dạng cây phần tử (16/12/2026), giống cách Flutter xếp widget:
 *   { id, t: loại, s: kiểu dáng, p: thuộc tính, x: chữ [{ s, b, i, u, c, h }], c: phần tử con }
 * Danh sách loại và mã kiểu dáng phải khớp với backend/src/news-layout.js (máy chủ bỏ mọi thứ không có trong danh sách).
 * File này chỉ có dữ liệu và hàm thuần, không đụng tới giao diện.
 */
export const CONTAINERS = ['section', 'row', 'column', 'card'];
export const TOP_TYPES = ['section', 'cta'];
/** true = chỉ một dòng. */
export const TEXT_TYPES = { heading: true, text: false, tag: true, button: true };
export const isContainer = (node) => CONTAINERS.includes(node?.t);
export const isText = (node) => !!node && node.t in TEXT_TYPES;

export const LABELS = {
  section: 'Khối ngang', row: 'Hàng', column: 'Cột', card: 'Thẻ (card)', heading: 'Tiêu đề', text: 'Đoạn chữ', tag: 'Nhãn (tag)', button: 'Nút bấm',
  image: 'Ảnh', icon: 'Hình vẽ', stat: 'Con số', file: 'Tệp tải về', divider: 'Đường kẻ', spacer: 'Khoảng trống',
  prices: 'Giá gạo hôm nay', posts: 'Bài viết', cta: 'Khung mời chat',
};
export const GLYPHS = {
  section: '▭', row: '◫', column: '▤', card: '▢', heading: 'H', text: '¶', tag: '🏷', button: '⬭', image: '🖼', icon: '✿', stat: '№', file: '📎',
  divider: '—', spacer: '↕', prices: '₫', posts: '📰', cta: '💬',
};

/** Nhóm kiểu dáng → [tên hiện ra, [[mã, nhãn]]]; mã '' = mặc định. */
export const STYLE_FIELDS = {
  size: ['Cỡ chữ', [['xs', 'Rất nhỏ'], ['s', 'Nhỏ'], ['m', 'Vừa'], ['l', 'Lớn'], ['xl', 'Rất lớn'], ['xxl', 'Khổng lồ']]],
  align: ['Căn lề', [['l', 'Trái'], ['c', 'Giữa'], ['r', 'Phải']]],
  color: ['Màu chữ', [['ink', 'Đen'], ['green', 'Xanh'], ['gold', 'Vàng'], ['red', 'Đỏ'], ['muted', 'Xám'], ['white', 'Trắng']]],
  bg: ['Màu nền', [['white', 'Trắng'], ['cream', 'Kem'], ['sand', 'Vàng nhạt'], ['mint', 'Xanh nhạt'], ['green', 'Xanh đậm'], ['gold', 'Vàng']]],
  list: ['Danh sách', [['bullet', '• Chấm'], ['number', '1. Số']]],
  w: ['Bề rộng', [['2', '1/6'], ['3', '1/4'], ['4', '1/3'], ['5', '5/12'], ['6', '1/2'], ['7', '7/12'], ['8', '2/3'], ['9', '3/4'], ['10', '5/6'], ['12', 'Cả hàng']]],
  pad: ['Lề trong', [['0', 'Không'], ['s', 'Ít'], ['m', 'Vừa'], ['l', 'Nhiều']]],
  gap: ['Khoảng cách bên trong', [['0', 'Không'], ['s', 'Ít'], ['m', 'Vừa'], ['l', 'Nhiều']]],
  radius: ['Bo góc', [['0', 'Vuông'], ['s', 'Ít'], ['m', 'Vừa'], ['l', 'Nhiều']]],
  border: ['Viền', [['thin', 'Mảnh'], ['gold', 'Vàng']]],
  shadow: ['Đổ bóng', [['1', 'Có']]],
  valign: ['Căn dọc', [['top', 'Trên'], ['center', 'Giữa'], ['bottom', 'Dưới'], ['stretch', 'Cao bằng nhau']]],
  just: ['Xếp sát nhau', [['start', 'Về trái'], ['center', 'Ở giữa'], ['end', 'Về phải']]],
  width: ['Bề ngang nội dung', [['narrow', 'Hẹp'], ['full', 'Hết màn hình']]],
  ratio: ['Khung ảnh', [['1x1', 'Vuông'], ['4x3', '4:3'], ['16x9', '16:9'], ['3x4', 'Đứng'], ['auto', 'Theo ảnh']]],
  fit: ['Ảnh trong khung', [['cover', 'Lấp đầy'], ['contain', 'Thấy cả ảnh']]],
  scroll: ['Cuộn ngang', [['1', 'Có nút trái / phải']]],
  divide: ['Vạch ngăn', [['1', 'Có']]],
  bleed: ['Tràn mép thẻ', [['1', 'Có']]],
  look: ['Kiểu đặc biệt', []],
};
const LOOKS = { section: [['hero', 'Đầu trang'], ['lift', 'Đè lên khối trên']], image: [['arch', 'Viền cong vàng']], icon: [['arch', 'Viền cong vàng']], tag: [['pill', 'Viên thuốc'], ['corner', 'Ở góc thẻ']] };
export const styleOptions = (type, key) => (key === 'look' ? LOOKS[type] || [] : STYLE_FIELDS[key][1]);
export const STYLES_FOR = {
  section: ['bg', 'color', 'pad', 'gap', 'align', 'width', 'look'],
  row: ['gap', 'valign', 'just', 'scroll', 'divide', 'bg', 'color', 'pad', 'radius', 'border', 'shadow', 'w'],
  column: ['gap', 'align', 'bg', 'color', 'pad', 'radius', 'border', 'shadow', 'w'],
  card: ['bg', 'color', 'pad', 'gap', 'align', 'radius', 'border', 'shadow', 'w'],
  heading: ['size', 'align', 'color', 'w'], text: ['size', 'align', 'color', 'list', 'w'], tag: ['look', 'bg', 'color', 'size', 'align'],
  button: ['size', 'align', 'w'], image: ['ratio', 'fit', 'align', 'radius', 'border', 'shadow', 'bleed', 'look', 'w'],
  icon: ['size', 'ratio', 'bg', 'color', 'radius', 'bleed', 'look', 'w'], stat: ['size', 'color', 'w'], file: ['bg', 'radius', 'border', 'w'],
  divider: ['color', 'w'], spacer: [], prices: ['w'], posts: [], cta: [],
};

const used = new Set();
export function newId() {
  let id;
  do { id = `n${Math.random().toString(36).slice(2, 10)}`; } while (used.has(id));
  used.add(id);
  return id;
}
const el = (t, s, rest = {}) => ({ id: newId(), t, ...(s ? { s } : {}), ...rest });
const say = (s, marks = {}) => (s ? [{ s, ...marks }] : []);
const heading = (level, text, s) => el('heading', s, { p: { level }, x: say(text) });
const text = (value, s) => el('text', s, { x: say(value) });
const box = (t, s, ...c) => el(t, s, { c });
const image = (s) => el('image', s, { p: { src: '', alt: '' } });
const button = (action, kind, label = '') => el('button', null, { p: { action, kind }, x: say(label) });
const card = (...c) => box('card', { pad: 'm', shadow: '1' }, ...c);

/** Phần tử mới khi kéo từ bảng bên trái. */
export const MAKE = {
  section: () => box('section', { pad: 'm' }),
  row: () => box('row', { gap: 'm' }, box('column', null), box('column', null)),
  row3: () => box('row', { gap: 'm' }, box('column', null), box('column', null), box('column', null)),
  column: () => box('column', null),
  card: () => card(heading(3, 'Tiêu đề thẻ'), text('Nội dung thẻ.')),
  heading: () => heading(2, 'Tiêu đề mới'),
  text: () => text('Bấm vào đây để gõ chữ.'),
  tag: () => el('tag', { look: 'pill', bg: 'gold' }, { x: say('Mới') }),
  button: () => el('button', null, { p: { action: 'link', kind: 'primary', href: '/' }, x: say('Đặt gạo ngay') }),
  image: () => image({ radius: 'm' }),
  icon: () => el('icon', null, { p: { name: 'reason:rice' } }),
  stat: () => el('stat', null, { p: { icon: 'stat:star', value: '100+', label: 'Nhãn con số', note: '' } }),
  file: () => el('file', null, { p: { file: '', label: '', name: '', size: 0, parts: 0 } }),
  divider: () => el('divider'),
  spacer: () => el('spacer', null, { p: { h: 'm' } }),
  prices: () => el('prices', null, { p: { count: 8, cols: 2 } }),
  posts: () => el('posts', null, { p: { count: 6, category: '', cats: true } }),
  cta: () => el('cta', null, { p: { title: 'Cần tư vấn chọn gạo?', text: 'Hỏi Bé Gạo hoặc gọi cửa hàng, em trả lời ngay.', image_url: '' } }),
  /* Mẫu có sẵn */
  imageText: () => box('section', { pad: 'm' }, box('row', { gap: 'l', valign: 'center' }, image({ w: '6', radius: 'l', ratio: '4x3', fit: 'cover' }),
    box('column', { w: '6' }, heading(2, 'Tiêu đề giới thiệu'), text('Viết vài câu giới thiệu ở đây.'), button('staff', 'secondary')))),
  cards3: () => box('section', { pad: 'm' }, heading(2, 'Ba điểm nổi bật', { align: 'c' }), box('row', { gap: 'm', valign: 'stretch' }, ...[1, 2, 3].map((n) => card(
    image({ bleed: '1', ratio: '16x9', fit: 'cover' }), heading(3, `Thẻ ${n}`), text('Mô tả ngắn.', { size: 's', color: 'muted' }))))),
  notice: () => box('section', { pad: 's' }, box('row', { bg: 'sand', radius: 'l', pad: 'm', gap: 'm', valign: 'center', border: 'gold' },
    box('column', { w: '9', gap: 's' }, el('tag', { look: 'pill', bg: 'gold' }, { x: say('Thông báo') }), heading(3, 'Nội dung thông báo', { size: 'l' }), text('Viết chi tiết, ví dụ thời gian áp dụng.')),
    box('row', { w: '3', just: 'end' }, el('button', null, { p: { action: 'link', kind: 'primary', href: '/' }, x: say('Xem ngay') })))),
  stats: () => box('section', { pad: 'm' }, box('row', { bg: 'green', color: 'white', border: 'gold', radius: 'l', pad: 'm', divide: '1', valign: 'top' },
    ...['years', 'partners', 'truck'].map((x) => el('stat', null, { p: { icon: `stat:${x}`, value: '100+', label: 'Nhãn con số', note: '' } })))),
  files: () => box('section', { pad: 'm', width: 'narrow' }, heading(2, 'Tài liệu tải về', { align: 'c' }), MAKE.file(), MAKE.file()),
};
export const PALETTE = [
  ['Bố cục', [['section', 'Khối ngang', '▭'], ['row', 'Hàng 2 cột', '◫'], ['row3', 'Hàng 3 cột', '▥'], ['column', 'Cột', '▤'], ['card', 'Thẻ (card)', '▢']]],
  ['Nội dung', ['heading', 'text', 'tag', 'button', 'image', 'file', 'icon', 'stat', 'divider', 'spacer'].map((t) => [t, LABELS[t], GLYPHS[t]])],
  ['Tự cập nhật', ['prices', 'posts', 'cta'].map((t) => [t, LABELS[t], GLYPHS[t]])],
  ['Mẫu có sẵn', [['imageText', 'Ảnh và chữ', '🖼¶'], ['cards3', 'Ba thẻ ảnh', '▢▢▢'], ['notice', 'Thông báo', '📣'], ['stats', 'Dải con số', '№№'], ['files', 'Danh sách tệp', '📎']]],
];

/* ---------- Thao tác trên cây (không sửa tại chỗ) ---------- */
export function* walk(nodes) { for (const node of nodes) { yield node; if (node.c) yield* walk(node.c); } }
/** { node, parent (null nếu ngoài cùng), index, path: [tổ tiên] } */
export function locate(nodes, id, parent = null, path = []) {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node.id === id) return { node, parent, index, path };
    const found = node.c && locate(node.c, id, node, [...path, node]);
    if (found) return found;
  }
  return null;
}
export function update(nodes, id, change) {
  let touched = false;
  const next = nodes.map((node) => {
    if (touched) return node;
    if (node.id === id) { touched = true; return change(node); }
    if (!node.c) return node;
    const c = update(node.c, id, change);
    if (c === node.c) return node;
    touched = true;
    return { ...node, c };
  });
  return touched ? next : nodes;
}
export function remove(nodes, id) {
  const at = nodes.findIndex((node) => node.id === id);
  if (at >= 0) return nodes.filter((node) => node.id !== id);
  const next = nodes.map((node) => { if (!node.c) return node; const c = remove(node.c, id); return c === node.c ? node : { ...node, c }; });
  return next.some((node, i) => node !== nodes[i]) ? next : nodes;
}
const put = (list, node, before) => { const at = before ? list.findIndex((x) => x.id === before) : -1; return at < 0 ? [...list, node] : [...list.slice(0, at), node, ...list.slice(at)]; };
/** parent = null: ngoài cùng (phần tử thường tự bọc trong một khối ngang). before = null: vào cuối. */
export function insert(nodes, node, { parent = null, before = null }) {
  if (!parent) return put(nodes, TOP_TYPES.includes(node.t) ? node : box('section', { pad: 'm' }, node), before);
  return update(nodes, parent, (target) => ({ ...target, c: put(target.c, node, before) }));
}
/** Đặt cạnh một phần tử: bọc cả hai vào một hàng. */
export const insertBeside = (nodes, node, id, side) => update(nodes, id, (target) => {
  const { w, ...s } = target.s || {};
  return box('row', { gap: 'm', valign: 'center', ...(w ? { w } : {}) }, ...(side === 'left' ? [node, { ...target, s }] : [{ ...target, s }, node]));
});
/** Bản sao có mã mới cho mọi phần tử. */
export const clone = (node) => ({ ...structuredClone(node), id: newId(), ...(node.c ? { c: node.c.map(clone) } : {}) });
export const depthOf = (node) => 1 + Math.max(0, ...(node.c || []).map(depthOf));
export const setStyle = (node, key, value) => { const s = { ...node.s }; if (value) s[key] = value; else delete s[key]; return { ...node, s }; };
export const setProps = (node, patch) => ({ ...node, p: { ...node.p, ...patch } });

/* ---------- Chữ ---------- */
const MARKS = ['b', 'i', 'u', 'c', 'h'];
const same = (a, b) => MARKS.every((key) => (a[key] || '') === (b[key] || ''));
export function mergeRuns(runs) {
  const out = [];
  for (const run of runs) {
    if (!run.s) continue;
    const last = out[out.length - 1];
    if (last && same(last, run)) out[out.length - 1] = { ...last, s: last.s + run.s };
    else out.push(run);
  }
  return out;
}
export const runsText = (runs) => (runs || []).map((run) => run.s).join('');
export function splitLines(runs) {
  const out = [[]];
  for (const run of runs) run.s.split('\n').forEach((s, i) => { if (i) out.push([]); if (s) out[out.length - 1].push({ ...run, s }); });
  return out;
}
/** Cắt lấy đoạn [from, to) giữ định dạng. */
export function sliceRuns(runs, from, to) {
  const out = [];
  let at = 0;
  for (const run of runs) {
    const s = run.s.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (s) out.push({ ...run, s });
    at += run.s.length;
  }
  return out;
}
export const replaceRange = (runs, from, to, added) => mergeRuns([...sliceRuns(runs, 0, from), ...added, ...sliceRuns(runs, to, Infinity)]);
/** patch: { b: true } bật, { b: false } tắt, { c: 'red' }, { h: '' } bỏ link. */
export function markRange(runs, from, to, patch) {
  const marked = sliceRuns(runs, from, to).map((run) => {
    const next = { ...run, ...patch };
    for (const key of Object.keys(patch)) if (!next[key]) delete next[key];
    return next;
  });
  return replaceRange(runs, from, to, marked);
}
/** Định dạng chung của cả đoạn đang chọn (để sáng nút trên thanh công cụ). */
export function marksOf(runs, from, to) {
  const part = sliceRuns(runs, from, to).filter((run) => run.s.trim());
  return Object.fromEntries(MARKS.map((key) => [key, part.length && part.every((run) => (run[key] || '') === (part[0][key] || '')) ? part[0][key] || '' : '']));
}

/** Cùng luật với cleanHref ở máy chủ; tự thêm https:// và tel: cho tiện gõ. */
export function cleanHref(value) {
  let href = String(value || '').trim();
  if (/^(www\.|[a-z0-9-]+\.(vn|com|net|org)(\/|$))/i.test(href)) href = `https://${href}`;
  else if (/^0\d[\d .]{7,12}$/.test(href)) href = `tel:${href.replace(/\D/g, '')}`;
  else if (/^[^\s@/:]+@[^\s@/]+\.[a-z]{2,}$/i.test(href)) href = `mailto:${href}`;
  return /^(\/(?![/\\])[^\s\\]*|https:\/\/[^\s"'<>\\]+|tel:\+?[\d ]{6,16}|mailto:[^\s"'<>?]+@[^\s"'<>?]+|#[a-z0-9-]{1,40})$/i.test(href) ? href : '';
}
export const formatSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
