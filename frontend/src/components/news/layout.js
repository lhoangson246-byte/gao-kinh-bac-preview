/*
 * Mô hình trang Bảng tin dạng cây phần tử (16/12/2026), giống cách Flutter xếp widget:
 *   { id, t: loại, s: kiểu dáng, p: thuộc tính, x: chữ [{ s, b, i, u, c, h }], c: phần tử con }
 * Danh sách loại và mã kiểu dáng phải khớp với backend/src/news-layout.js (máy chủ bỏ mọi thứ không có trong danh sách).
 * File này chỉ có dữ liệu và hàm thuần, không đụng tới giao diện.
 */
export const CONTAINERS = ['section', 'row', 'column', 'card', 'callout'];
export const MAX_COLUMNS = 10;
export const TOP_TYPES = ['section', 'cta'];
/** true = chỉ một dòng. */
export const TEXT_TYPES = { heading: true, text: false, tag: true, button: true };
export const isContainer = (node) => CONTAINERS.includes(node?.t);
export const isText = (node) => !!node && node.t in TEXT_TYPES;

export const LABELS = {
  section: 'Khối ngang', row: 'Hàng', column: 'Cột', card: 'Thẻ (card)', heading: 'Tiêu đề', text: 'Đoạn chữ', tag: 'Nhãn (tag)', button: 'Nút bấm',
  image: 'Ảnh', icon: 'Hình vẽ', stat: 'Con số', file: 'Tệp tải về', divider: 'Đường kẻ', spacer: 'Khoảng trống',
  prices: 'Giá gạo hôm nay', posts: 'Bài viết', cta: 'Khung mời chat',
  callout: 'Khung nổi bật', link: 'Link web', docs: 'Giấy tờ chứng nhận', reviews: 'Khách đánh giá',
};
export const GLYPHS = {
  section: '▭', row: '◫', column: '▤', card: '▢', heading: 'H', text: '¶', tag: '🏷', button: '⬭', image: '🖼', icon: '✿', stat: '№', file: '📎',
  divider: '—', spacer: '↕', prices: '₫', posts: '📰', cta: '💬', callout: '💡', link: '🔗', docs: '📜', reviews: '⭐',
};
/** Tô nền chữ như bút dạ quang (mã khớp HIGHLIGHTS ở máy chủ). */
export const HIGHLIGHTS = [['yellow', 'Vàng'], ['green', 'Xanh lá'], ['blue', 'Xanh dương'], ['red', 'Đỏ'], ['grey', 'Xám']];
export const CALLOUT_ICONS = ['💡', '📢', '⚠️', '✅', '📌', '🌾', '🚚', '☎️', '⭐', '❗', '🎁'];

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
  iw: ['Cỡ ảnh', [['25', '1/4'], ['33', '1/3'], ['50', '1/2'], ['66', '2/3'], ['75', '3/4'], ['100', 'Hết bề ngang']]],
  shade: ['Phủ tối ảnh nền', [['1', 'Có (chữ trắng)']]],
};
const LOOKS = { section: [['hero', 'Đầu trang'], ['lift', 'Đè lên khối trên']], image: [['arch', 'Viền cong vàng']], icon: [['arch', 'Viền cong vàng']], tag: [['pill', 'Viên thuốc'], ['corner', 'Ở góc thẻ']], text: [['quote', 'Trích dẫn']] };
export const IMAGE_SIZES = STYLE_FIELDS.iw[1].map(([code]) => Number(code));
export const styleOptions = (type, key) => (key === 'look' ? LOOKS[type] || [] : STYLE_FIELDS[key][1]);
export const STYLES_FOR = {
  section: ['bg', 'shade', 'color', 'pad', 'gap', 'align', 'width', 'look'],
  callout: ['bg', 'color', 'pad', 'gap', 'align', 'radius', 'border', 'w'],
  link: ['align', 'w'], docs: ['w'], reviews: ['w'],
  row: ['gap', 'valign', 'just', 'scroll', 'divide', 'bg', 'color', 'pad', 'radius', 'border', 'shadow', 'w'],
  column: ['gap', 'align', 'bg', 'color', 'pad', 'radius', 'border', 'shadow', 'w'],
  card: ['bg', 'shade', 'color', 'pad', 'gap', 'align', 'radius', 'border', 'shadow', 'w'],
  heading: ['size', 'align', 'color', 'w'], text: ['look', 'size', 'align', 'color', 'list', 'w'], tag: ['look', 'bg', 'color', 'size', 'align'],
  button: ['size', 'align', 'w'], image: ['iw', 'align', 'ratio', 'fit', 'radius', 'border', 'shadow', 'bleed', 'look', 'w'],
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
  h1: () => heading(1, ''), h2: () => heading(2, ''), h3: () => heading(3, ''),
  paragraph: () => text(''),
  bullet: () => el('text', { list: 'bullet' }, { x: [] }),
  number: () => el('text', { list: 'number' }, { x: [] }),
  quote: () => el('text', { look: 'quote' }, { x: [] }),
  callout: () => el('callout', { bg: 'sand', radius: 'm', pad: 'm' }, { p: { icon: '💡' }, c: [text('')] }),
  link: () => el('link', null, { p: { href: '', view: 'card', title: '', desc: '', image: '' } }),
  imageCard: () => el('image', { iw: '50', align: 'c' }, { p: { src: '', alt: '', view: 'card', caption: '' } }),
  row4: () => box('row', { gap: 'm' }, box('column', null), box('column', null), box('column', null), box('column', null)),
  docs: () => el('docs', null, { p: { category: '', cols: 3 } }),
  reviews: () => el('reviews', null, { p: { count: 30, summary: true } }),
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
/**
 * Danh mục chèn (bảng bên trái, nút "+" và lệnh "/"), xếp nhóm giống Lark: [mã, tên, biểu tượng, mô tả, từ khoá].
 * Mã bắt đầu bằng "pick:" thì mở chọn tệp từ máy trước rồi mới chèn.
 */
export const INSERT_GROUPS = [
  ['Chữ', [
    ['paragraph', 'Đoạn chữ', '¶', 'Chữ thường, nhiều dòng', 'text doan chu p'],
    ['h1', 'Tiêu đề 1', 'H1', 'Tên trang, chỉ một', 'heading tieu de h1 #'],
    ['h2', 'Tiêu đề 2', 'H2', 'Tên một khối', 'heading tieu de h2 ##'],
    ['h3', 'Tiêu đề 3', 'H3', 'Tên thẻ, mục nhỏ', 'heading tieu de h3 ###'],
    ['bullet', 'Danh sách chấm', '•', 'Gõ "- " đầu dòng', 'list danh sach cham bullet'],
    ['number', 'Danh sách số', '1.', 'Gõ "1. " đầu dòng', 'list danh sach so number'],
    ['quote', 'Trích dẫn', '❝', 'Gõ "> " đầu dòng', 'quote trich dan'],
    ['callout', 'Khung nổi bật', '💡', 'Nền màu, có biểu tượng', 'callout khung noi bat highlight'],
    ['divider', 'Đường kẻ', '—', 'Ngăn hai phần', 'divider duong ke hr'],
  ]],
  ['Ảnh, tệp, link', [
    ['pick:image', 'Ảnh từ máy', '🖼', 'Chèn ảnh vào trang', 'image anh hinh photo'],
    ['pick:imageCard', 'Ảnh dạng thẻ', '🖼▢', 'Ảnh có khung và chú thích', 'image card anh the'],
    ['image', 'Ô ảnh trống', '⬚', 'Thả ảnh vào sau', 'image anh trong'],
    ['pick:file', 'Tệp tải về', '📎', 'PDF, Word, Excel ≤ 20 MB', 'file tep tai ve pdf'],
    ['link', 'Link web', '🔗', 'Hiện dạng link, tiêu đề hoặc thẻ', 'link lien ket url web'],
    ['button', 'Nút bấm', '⬭', 'Mở trang, gọi, chat', 'button nut'],
    ['tag', 'Nhãn (tag)', '🏷', 'Chữ nhỏ có nền', 'tag nhan'],
  ]],
  ['Bố cục', [
    ['section', 'Khối ngang', '▭', 'Một phần của trang', 'section khoi'],
    ['row', '2 cột', '◫', 'Kéo vạch giữa để đổi bề rộng', 'columns cot 2'],
    ['row3', '3 cột', '▥', '', 'columns cot 3'],
    ['row4', '4 cột', '▦', '', 'columns cot 4'],
    ['card', 'Thẻ (card)', '▢', 'Khung trắng có bóng', 'card the'],
    ['stat', 'Con số', '№', 'Số lớn và nhãn', 'stat con so'],
    ['icon', 'Hình vẽ', '✿', 'Hình minh hoạ có sẵn', 'icon hinh ve'],
    ['spacer', 'Khoảng trống', '↕', '', 'spacer khoang trong'],
  ]],
  ['Tự cập nhật', [
    ['prices', 'Giá gạo hôm nay', '₫', 'Lấy giá bán lẻ trên web', 'gia prices'],
    ['posts', 'Bài viết', '📰', 'Bài mới nhất của Bảng tin', 'bai viet posts'],
    ['docs', 'Giấy tờ chứng nhận', '📜', 'Ảnh giấy tờ ở Quản trị → Về chúng tôi', 'giay to chung nhan docs'],
    ['reviews', 'Khách đánh giá', '⭐', 'Đánh giá ở Quản trị → Về chúng tôi', 'danh gia reviews'],
    ['cta', 'Khung mời chat', '💬', 'Hỏi Bé Gạo, gọi, Zalo', 'cta chat'],
  ]],
  ['Mẫu có sẵn', [
    ['imageText', 'Ảnh và chữ', '🖼¶', 'Ảnh một bên, chữ một bên', 'mau anh chu'],
    ['cards3', 'Ba thẻ ảnh', '▢▢▢', '', 'mau the'],
    ['notice', 'Thông báo', '📣', '', 'mau thong bao'],
    ['stats', 'Dải con số', '№№', '', 'mau con so'],
    ['files', 'Danh sách tệp', '📎📎', '', 'mau tep'],
  ]],
];
export const PALETTE = INSERT_GROUPS.map(([group, items]) => [group, items.map(([key, name, sign]) => [key, name, sign])]);
/** Bỏ dấu tiếng Việt để tìm "tieu de" ra "Tiêu đề". */
export const plain = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export function searchInsert(query) {
  const q = plain(query).trim();
  return INSERT_GROUPS.map(([group, items]) => [group, items.filter(([key, name, , desc, words]) => !q || plain(`${name} ${desc} ${words} ${key}`).includes(q))]).filter(([, items]) => items.length);
}

/** "Chuyển thành" của Lark: đổi loại chữ mà giữ nguyên nội dung. */
export const TURN_INTO = [['paragraph', 'Đoạn chữ', '¶'], ['h1', 'Tiêu đề 1', 'H1'], ['h2', 'Tiêu đề 2', 'H2'], ['h3', 'Tiêu đề 3', 'H3'], ['bullet', 'Danh sách chấm', '•'], ['number', 'Danh sách số', '1.'], ['quote', 'Trích dẫn', '❝'], ['callout', 'Khung nổi bật', '💡']];
export function kindOf(node) {
  if (node?.t === 'heading') return `h${node.p?.level || 2}`;
  if (node?.t !== 'text') return '';
  return node.s?.list || (node.s?.look === 'quote' ? 'quote' : 'paragraph');
}
export function turnInto(node, kind) {
  const x = node.x || [];
  const keep = Object.fromEntries(Object.entries(node.s || {}).filter(([key]) => ['align', 'color', 'w'].includes(key)));
  const base = { id: node.id, x };
  if (/^h[123]$/.test(kind)) return { ...base, t: 'heading', ...(Object.keys(keep).length ? { s: keep } : {}), p: { level: Number(kind[1]) }, x: x.map((run) => ({ ...run, s: run.s.replace(/\n+/g, ' ') })) };
  const s = { ...keep, ...(kind === 'bullet' || kind === 'number' ? { list: kind } : {}), ...(kind === 'quote' ? { look: 'quote' } : {}), ...(node.t === 'text' && node.s?.size ? { size: node.s.size } : {}) };
  const textNode = { ...base, t: 'text', ...(Object.keys(s).length ? { s } : {}) };
  if (kind === 'callout') return el('callout', { bg: 'sand', radius: 'm', pad: 'm' }, { p: { icon: '💡' }, c: [{ ...textNode, s: keep }] });
  return textNode;
}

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
/** Khung đang khoá bố cục: chính nó hoặc một khung bên ngoài có `lock` (cùng luật với backend/src/news-layout.js). */
export const lockedAt = (found) => !!found && [...found.path, found.node].some((n) => n.lock);
/** Bản sao của backend lockProblem: '' nếu `after` giữ đúng các khung đã khoá trong `before`. */
export function lockProblem(before, after) {
  const index = (nodes) => {
    const map = new Map();
    const visit = (list, parent, locked) => list.forEach((node) => { const lock = locked || node.lock === true; map.set(node.id, { node, parent, lock }); if (node.c) visit(node.c, node.id, lock); });
    visit(nodes || [], null, false);
    return map;
  };
  const old = index(before?.nodes);
  const now = index(after?.nodes);
  const ids = (node) => JSON.stringify((node.c || []).map((child) => child.id));
  for (const [id, was] of old) {
    if (!was.lock) continue;
    const is = now.get(id);
    if (!is) return 'Phần này đã khoá bố cục nên không xoá được. Nhờ chủ cửa hàng mở khoá nếu cần.';
    if (is.parent !== was.parent || is.node.t !== was.node.t || !!is.node.lock !== !!was.node.lock
      || JSON.stringify(is.node.s || {}) !== JSON.stringify(was.node.s || {}) || ids(is.node) !== ids(was.node)) {
      return 'Phần này đã khoá bố cục: chỉ sửa được chữ, ảnh và link bên trong. Nhờ chủ cửa hàng mở khoá nếu cần đổi khung.';
    }
  }
  for (const [id, is] of now) if (is.node.lock && !old.get(id)?.node.lock) return 'Chỉ chủ cửa hàng khoá được bố cục.';
  return '';
}
const stripLocks = (node) => { const { lock, ...rest } = node; return rest.c ? { ...rest, c: rest.c.map(stripLocks) } : rest; };
/** Khối đã lưu → bản sao mới để chèn (mã mới, không mang khoá). */
export const fromSaved = (node) => clone(stripLocks(node));
export const depthOf = (node) => 1 + Math.max(0, ...(node.c || []).map(depthOf));
export const setStyle = (node, key, value) => { const s = { ...node.s }; if (value) s[key] = value; else delete s[key]; return { ...node, s }; };
export const setProps = (node, patch) => ({ ...node, p: { ...node.p, ...patch } });

/* ---------- Chữ ---------- */
const MARKS = ['b', 'i', 'u', 'k', 'c', 'g', 'h'];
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
/** patch: { b: true } bật, { b: false } tắt, { c: 'red' }, { g: 'yellow' } tô nền, { h: '' } bỏ link. */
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

/** Kéo vạch giữa hai cột: chia lại bề rộng theo thang 12, cột nào cũng ít nhất 1 phần. */
export function resizeColumns(row, index, fraction, measured) {
  const total = measured.reduce((a, b) => a + b, 0) || 1;
  let w = measured.map((x) => Math.max(1, Math.round((x / total) * 12)));
  while (w.reduce((a, b) => a + b, 0) > 12) { const i = w.indexOf(Math.max(...w)); w[i] -= 1; }
  while (w.reduce((a, b) => a + b, 0) < 12) { const i = w.indexOf(Math.min(...w)); w[i] += 1; }
  const pair = w[index] + w[index + 1];
  const before = w.slice(0, index).reduce((a, b) => a + b, 0);
  const left = Math.min(pair - 1, Math.max(1, Math.round(fraction * 12 - before)));
  w = [...w];
  w[index] = left;
  w[index + 1] = pair - left;
  return { ...row, c: row.c.map((child, i) => setStyle(child, 'w', String(w[i]))) };
}
/** Link trong trang: đoán tiêu đề, mô tả, ảnh từ bài viết hoặc trang có sẵn; link ngoài thì lấy tên miền. */
export const KNOWN_PAGES = { '/': 'Đặt gạo Kinh Bắc', '/bang-tin': 'Bảng tin Gạo Kinh Bắc', '/bang-tin/gia-gao-hom-nay': 'Giá gạo hôm nay', '/ve-chung-toi': 'Giới thiệu & giấy tờ', '/ve-chung-toi/danh-gia': 'Khách đánh giá', '/tra-cuu-don': 'Tra cứu đơn hàng' };
export function guessLink(href, posts = []) {
  let path = href;
  try { const url = new URL(href); if (/(^|\.)gaokinhbac\.com$/.test(url.hostname)) path = url.pathname; else return { title: url.hostname.replace(/^www\./, ''), desc: '', image: '' }; } catch { /* đường dẫn trong web */ }
  const post = posts.find((x) => path === `/bang-tin/${x.slug}`);
  if (post) return { title: post.title, desc: post.summary || '', image: post.cover_image_url || '' };
  return { title: KNOWN_PAGES[path.replace(/\/$/, '') || '/'] || '', desc: '', image: '' };
}
