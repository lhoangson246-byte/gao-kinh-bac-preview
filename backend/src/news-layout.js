/**
 * Trang đầu Bảng tin dạng cây phần tử (16/12/2026), sửa bằng trình thiết kế kéo thả ở /quan-tri/bang-tin.
 * Từ 18/12/2026 hai trang "Về chúng tôi" (/ve-chung-toi, /ve-chung-toi/danh-gia) cũng dùng cây phần tử này (PAGES).
 *
 * Mỗi phần tử: { id, t: loại, s: kiểu dáng (chỉ các mã cho sẵn), p: thuộc tính, x: chữ, c: phần tử con }.
 *  - Khung chứa: section (chỉ ở ngoài cùng), row, column, card. Khung `cta` (mời chat) cũng chỉ ở ngoài cùng.
 *  - Nội dung: heading, text, tag, button, image, icon, stat, file, divider, spacer, link; khung nổi bật: callout.
 *  - Tự động: prices, posts, docs (giấy tờ), reviews (đánh giá).
 * Không có HTML hay CSS tự do: mọi thứ lạ bị bỏ hoặc từ chối ở đây, nên trang khách không thể bị chèn mã.
 *
 * Bảng news_layouts: page (news, about, reviews); kind 'live' (bản đang đăng là dòng mới nhất, giữ 20 bản cũ) và 'draft' (một bản nháp).
 * Chưa thiết kế lần nào thì trang được dựng từ nội dung cũ trong news-landing.js (layoutFromLanding).
 * Bảng mã STYLE phải khớp với frontend/src/components/news/layout.js và styles/news-elements.css.
 */
import db from './db.js';
import { HttpError, cleanImageUrl } from './validate.js';
import { DEFAULT_LANDING, normalizeLanding, readLanding } from './news-landing.js';
import { NEWS_CATEGORY_CODES } from './news.js';
import { DOCUMENT_CATEGORY_CODES, readIntro } from './about.js';

export const LAYOUT_LIMITS = { nodes: 600, depth: 8, bytes: 400_000, text: 4000, versions: 20 };
const KEEP_IDS = /^[a-z0-9]{1,16}$/;

/** Các trang thiết kế được: mã trong database → đường dẫn trên web, tên, mô tả mặc định cho Google. */
export const PAGES = {
  news: { path: '/bang-tin', name: 'Bảng tin' },
  about: { path: '/ve-chung-toi', name: 'Giới thiệu & giấy tờ', seo: { title: 'Giới thiệu Gạo Kinh Bắc và giấy tờ chứng nhận', description: 'Giới thiệu cửa hàng Gạo Kinh Bắc, giấy tờ an toàn thực phẩm, công bố sản phẩm và cách liên hệ cửa hàng.' } },
  reviews: { path: '/ve-chung-toi/danh-gia', name: 'Khách đánh giá', seo: { title: 'Khách đánh giá dịch vụ giao gạo của Gạo Kinh Bắc', description: 'Ý kiến khách hàng về dịch vụ giao gạo của Gạo Kinh Bắc, tổng hợp từ nhóm Zalo của cửa hàng.' } },
};
export const PAGE_CODES = Object.keys(PAGES);
export const pageCode = (value) => (PAGE_CODES.includes(value) ? value : 'news');

const STYLE = {
  bg: ['white', 'cream', 'sand', 'mint', 'green', 'gold'],
  color: ['ink', 'green', 'gold', 'white', 'muted', 'red'],
  size: ['xs', 's', 'm', 'l', 'xl', 'xxl'],
  align: ['l', 'c', 'r'],
  pad: ['0', 's', 'm', 'l'],
  gap: ['0', 's', 'm', 'l'],
  radius: ['0', 's', 'm', 'l'],
  border: ['thin', 'gold'],
  shadow: ['1'],
  w: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
  valign: ['top', 'center', 'bottom', 'stretch'],
  just: ['start', 'center', 'end'],
  width: ['narrow', 'full'],
  ratio: ['1x1', '4x3', '16x9', '3x4', 'auto'],
  fit: ['cover', 'contain'],
  scroll: ['1'],
  divide: ['1'],
  bleed: ['1'],
  list: ['bullet', 'number'],
  look: ['hero', 'lift', 'arch', 'pill', 'corner', 'quote'],
  iw: ['25', '33', '50', '66', '75', '100'],
  shade: ['1'],
};
/** Chữ mặc định tự dịch theo ngôn ngữ của khách (mã trong frontend/src/i18n/messages.js); gõ chữ khác thì chữ gõ thay thế. */
export const AUTO_TEXT = {
  'about.docsTitle': 'Giấy tờ chứng nhận', 'about.contactTitle': 'Liên hệ cửa hàng',
  'about.reviewsTitle': 'Đánh giá dịch vụ giao hàng', 'about.reviewsIntro': 'Ý kiến khách gửi trong nhóm Zalo của cửa hàng, được cửa hàng tổng hợp lại.',
};
const auto = (p) => (Object.hasOwn(AUTO_TEXT, p.auto || '') ? { auto: p.auto } : {});
/** Tô nền chữ (giống bút dạ quang). */
const HIGHLIGHTS = ['yellow', 'green', 'blue', 'red', 'grey'];
export const CALLOUT_ICONS = ['', '💡', '📢', '⚠️', '✅', '📌', '🌾', '🚚', '☎️', '⭐', '❗', '🎁'];
export const ICONS = [
  ...['years', 'partners', 'truck', 'clock', 'rice', 'star'].map((x) => `stat:${x}`),
  ...['school', 'hotel', 'restaurant', 'company', 'kitchen', 'shop'].map((x) => `kind:${x}`),
  ...['quote', 'truck', 'carry', 'phone', 'handshake', 'rice'].map((x) => `reason:${x}`),
  ...['restaurant', 'charity', 'industrial', 'shop'].map((x) => `sector:${x}`),
  'hero:shop', 'mascot:body',
];
const ACTIONS = ['prices', 'link', 'chat', 'staff', 'call', 'zalo', 'email'];
const TOP = ['section', 'cta'];
const CONTAINERS = ['section', 'row', 'column', 'card', 'callout'];

/* ---------- Chuẩn hoá ---------- */
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/g;
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** Link trong trang: đường dẫn trên web, https, số điện thoại, email, hoặc neo #muc. */
export function cleanHref(value) {
  const href = String(value ?? '').trim().slice(0, 500);
  return /^(\/(?![/\\])[^\s\\]*|https:\/\/[^\s"'<>\\]+|tel:\+?[\d ]{6,16}|mailto:[^\s"'<>?]+@[^\s"'<>?]+|#[a-z0-9-]{1,40})$/i.test(href) ? href : '';
}
const imageUrl = (value) => {
  if (!value) return '';
  const url = cleanImageUrl(value);
  if (!url || !(/^\/(?!\/)/.test(url) || url.startsWith('https://'))) throw new HttpError(400, 'Có ảnh không hợp lệ. Vui lòng chọn lại ảnh.');
  return url;
};
const int = (value, min, max, fallback) => { const n = Math.round(Number(value)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const pick = (value, allowed, fallback = allowed[0]) => (allowed.includes(value) ? value : fallback);

/** Chữ: [{ s, b, i, u, k (gạch ngang), c (màu), g (tô nền), h (link) }]. */
function readRuns(raw, oneLine) {
  if (!Array.isArray(raw)) return [];
  const runs = [];
  let left = LAYOUT_LIMITS.text;
  for (const run of raw.slice(0, 400)) {
    if (typeof run?.s !== 'string' || left <= 0) continue;
    const s = run.s.replace(/\r\n?/g, '\n').replace(CONTROL, ' ').replace(oneLine ? /\n/g : /\n{4,}/g, oneLine ? ' ' : '\n\n\n').slice(0, left);
    if (!s) continue;
    left -= s.length;
    const href = run.h ? cleanHref(run.h) : '';
    runs.push({ s, ...(run.b === true ? { b: true } : {}), ...(run.i === true ? { i: true } : {}), ...(run.u === true ? { u: true } : {}), ...(run.k === true ? { k: true } : {}),
      ...(STYLE.color.includes(run.c) ? { c: run.c } : {}), ...(HIGHLIGHTS.includes(run.g) ? { g: run.g } : {}), ...(href ? { h: href } : {}) });
  }
  return runs;
}
export const runsText = (runs) => (runs || []).map((run) => run.s).join('');

/** Ảnh nền của khối ngang / thẻ (tuỳ chọn). */
const backdrop = (p) => { const url = imageUrl(p.bg_image); return url ? { bg_image: url } : {}; };
const PROPS = {
  section: (p) => { const anchor = String(p.anchor || '').toLowerCase(); return { ...(/^[a-z][a-z0-9-]{0,39}$/.test(anchor) ? { anchor } : {}), ...backdrop(p) }; },
  card: (p) => { const href = cleanHref(p.href); return { ...(href ? { href } : {}), ...backdrop(p) }; },
  callout: (p) => (p.icon && CALLOUT_ICONS.includes(p.icon) ? { icon: p.icon } : {}),
  tag: (p) => { const href = cleanHref(p.href); return href ? { href } : {}; },
  heading: (p) => ({ level: int(p.level, 1, 3, 2), ...auto(p) }),
  text: (p) => auto(p),
  button: (p) => ({ action: pick(p.action, ACTIONS, 'link'), kind: pick(p.kind, ['primary', 'secondary', 'ghost']), ...(cleanHref(p.href) ? { href: cleanHref(p.href) } : {}), ...(p.ask ? { ask: line(p.ask, 300) } : {}) }),
  image: (p) => ({ src: imageUrl(p.src), alt: line(p.alt, 200), ...(cleanHref(p.href) ? { href: cleanHref(p.href) } : {}),
    ...(line(p.caption, 200) ? { caption: line(p.caption, 200) } : {}), ...(p.view === 'card' ? { view: 'card' } : {}) }),
  // Link web: hiện dạng link, tiêu đề hoặc thẻ (ảnh, tiêu đề, mô tả) giống Lark.
  link: (p) => ({ href: cleanHref(p.href), view: pick(p.view, ['card', 'title', 'link']), title: line(p.title, 160), desc: line(p.desc, 300), image: imageUrl(p.image) }),
  docs: (p) => ({ category: pick(p.category, ['', ...DOCUMENT_CATEGORY_CODES]), cols: int(p.cols, 2, 4, 3) }),
  reviews: (p) => ({ count: int(p.count, 1, 100, 30), summary: p.summary !== false }),
  icon: (p) => ({ name: pick(p.name, ICONS) }),
  stat: (p) => ({ icon: pick(p.icon, ['', ...ICONS.filter((x) => x.startsWith('stat:'))]), value: line(p.value, 16), label: line(p.label, 60), note: line(p.note, 80) }),
  file: (p) => ({ file: /^[0-9a-f]{32}$/.test(p.file || '') ? p.file : '', label: line(p.label, 120), name: line(p.name, 160), size: int(p.size, 0, 1e9, 0), parts: int(p.parts, 0, 99, 0) }),
  spacer: (p) => ({ h: pick(p.h, ['s', 'm', 'l'], 'm') }),
  prices: (p) => ({ count: int(p.count, 3, 30, 8), cols: int(p.cols, 1, 2, 2) }),
  posts: (p) => ({ count: int(p.count, 1, 24, 6), category: pick(p.category, ['', ...NEWS_CATEGORY_CODES]), cats: p.cats !== false }),
  cta: (p) => ({ title: line(p.title, 120), text: line(p.text, 400), image_url: imageUrl(p.image_url) }),
};
const HAS_TEXT = { heading: true, text: false, tag: true, button: true };   // true = một dòng
const TYPES = [...CONTAINERS, ...Object.keys(HAS_TEXT), 'image', 'icon', 'stat', 'file', 'divider', 'spacer', 'link', 'prices', 'posts', 'docs', 'reviews', 'cta'];

/** Nhận bố cục từ trình thiết kế (hoặc database) → cấu trúc sạch. Sai loại, quá lớn thì báo lỗi. */
export function normalizeLayout(raw, page = 'news') {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.nodes)) throw new HttpError(400, 'Nội dung trang không đọc được.');
  let count = 0;
  const used = new Set();
  const newId = () => { let id; do { id = `n${Math.random().toString(36).slice(2, 10)}`; } while (used.has(id)); return id; };
  const read = (node, depth) => {
    if (!node || typeof node !== 'object' || !TYPES.includes(node.t)) throw new HttpError(400, 'Có phần tử không hợp lệ trong trang.');
    if (depth === 0 ? !TOP.includes(node.t) : TOP.includes(node.t)) throw new HttpError(400, 'Khối ngang chỉ đặt được ở ngoài cùng của trang.');
    if (depth > LAYOUT_LIMITS.depth) throw new HttpError(400, 'Các phần tử lồng nhau quá nhiều lớp.');
    count += 1;
    if (count > LAYOUT_LIMITS.nodes) throw new HttpError(400, `Trang có quá nhiều phần tử (tối đa ${LAYOUT_LIMITS.nodes}).`);
    const id = KEEP_IDS.test(node.id || '') && !used.has(node.id) ? node.id : newId();
    used.add(id);
    const s = {};
    for (const [key, allowed] of Object.entries(STYLE)) if (allowed.includes(node.s?.[key])) s[key] = node.s[key];
    const p = PROPS[node.t]?.(node.p && typeof node.p === 'object' ? node.p : {}) || {};
    return {
      id, t: node.t, ...(node.lock === true ? { lock: true } : {}),
      ...(Object.keys(s).length ? { s } : {}), ...(Object.keys(p).length ? { p } : {}),
      ...(node.t in HAS_TEXT ? { x: readRuns(node.x, HAS_TEXT[node.t]) } : {}),
      ...(CONTAINERS.includes(node.t) ? { c: (Array.isArray(node.c) ? node.c : []).map((child) => read(child, depth + 1)) } : {}),
    };
  };
  const nodes = raw.nodes.map((node) => read(node, 0));
  const seo = PAGES[page].seo || DEFAULT_LANDING.seo;
  const layout = { seo: { title: line(raw.seo?.title, 120) || seo.title, description: line(raw.seo?.description, 300) || seo.description }, nodes };
  if (JSON.stringify(layout).length > LAYOUT_LIMITS.bytes) throw new HttpError(400, 'Nội dung trang quá dài. Bớt chữ hoặc chuyển sang bài viết riêng.');
  return layout;
}

/**
 * Khoá bố cục (24/12/2026, giống quyền từng khối của Puck): khung có `lock` và mọi thứ bên trong không dời, không xoá,
 * không đổi kiểu, không thêm bớt phần tử con; chữ, ảnh, link (x, p) vẫn sửa được. Chỉ chủ cửa hàng đặt / bỏ khoá.
 * Trả câu báo lỗi, hoặc '' khi `after` giữ đúng các khung đã khoá trong `before`.
 */
export function lockProblem(before, after) {
  const index = (nodes) => {
    const map = new Map();
    const visit = (list, parent, locked) => list.forEach((node) => {
      const lock = locked || node.lock === true;
      map.set(node.id, { node, parent, lock });
      if (node.c) visit(node.c, node.id, lock);
    });
    visit(nodes || [], null, false);
    return map;
  };
  const old = index(before?.nodes);
  const now = index(after?.nodes);
  const ids = (node) => JSON.stringify((node.c || []).map((child) => child.id));
  const name = (node) => (TYPE_NAMES[node.t] || 'Khung').toLowerCase();
  for (const [id, was] of old) {
    if (!was.lock) continue;
    const is = now.get(id);
    if (!is) return `Không xoá được ${name(was.node)} đã khoá bố cục. Nhờ chủ cửa hàng mở khoá nếu cần.`;
    if (is.parent !== was.parent || is.node.t !== was.node.t || !!is.node.lock !== !!was.node.lock
      || JSON.stringify(is.node.s || {}) !== JSON.stringify(was.node.s || {}) || ids(is.node) !== ids(was.node)) {
      return `Phần ${name(was.node)} đã khoá bố cục: chỉ sửa được chữ, ảnh và link bên trong. Nhờ chủ cửa hàng mở khoá nếu cần đổi khung.`;
    }
  }
  for (const [id, is] of now) if (is.node.lock && !old.get(id)?.node.lock) return 'Chỉ chủ cửa hàng khoá được bố cục.';
  return '';
}
const TYPE_NAMES = { section: 'Khối ngang', row: 'Hàng', column: 'Cột', card: 'Thẻ', callout: 'Khung ghi chú', cta: 'Khung mời chat' };

/* ---------- Khối đã lưu (thư viện khối để chèn lại) ---------- */
export const BLOCK_LIMITS = { count: 100, bytes: 60_000 };
/** Làm sạch một khối như trong trang thật: khối ngang đứng ngoài cùng, phần tử khác đặt tạm trong một khối ngang. */
export function normalizeBlock(raw) {
  if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Khối không hợp lệ.');
  const top = TOP.includes(raw.t);
  const { lock, ...node } = raw;
  const layout = normalizeLayout({ nodes: [top ? node : { t: 'section', c: [node] }] });
  const out = top ? layout.nodes[0] : layout.nodes[0].c[0];
  if (!out || JSON.stringify(out).length > BLOCK_LIMITS.bytes) throw new HttpError(400, 'Khối quá lớn để lưu (bớt chữ hoặc chia nhỏ ra).');
  for (const item of walk([out])) delete item.lock;   // khối chèn lại không mang khoá theo
  return out;
}
const blockRow = (r) => { try { return { id: r.id, name: r.name, user_name: r.user_name, created_at: r.created_at, node: normalizeBlock(JSON.parse(r.data)) }; } catch { return null; } };
export const listBlocks = () => db.prepare('SELECT id, name, data, user_name, created_at FROM news_blocks ORDER BY id DESC LIMIT ?').all(BLOCK_LIMITS.count).map(blockRow).filter(Boolean);
export function saveBlock(name, raw, user) {
  const node = normalizeBlock(raw);
  const title = line(name, 80);
  if (!title) throw new HttpError(400, 'Đặt tên cho khối để tìm lại.');
  return db.transaction(() => {
    if (db.prepare('SELECT COUNT(*) AS n FROM news_blocks').get().n >= BLOCK_LIMITS.count) throw new HttpError(400, `Đã lưu đủ ${BLOCK_LIMITS.count} khối. Xoá bớt khối cũ rồi lưu lại.`);
    return Number(db.prepare('INSERT INTO news_blocks (name, data, user_id, user_name) VALUES (?, ?, ?, ?)').run(title, JSON.stringify(node), user.id, user.full_name).lastInsertRowid);
  })();
}
/** Xoá khối: chủ cửa hàng xoá được mọi khối, nhân viên chỉ xoá khối mình lưu. */
export function deleteBlock(id, user) {
  return db.transaction(() => {
    const found = db.prepare('SELECT id, name, user_id FROM news_blocks WHERE id = ?').get(id);
    if (!found) throw new HttpError(404, 'Không tìm thấy khối này.');
    if (user.role !== 'admin' && found.user_id !== user.id) throw new HttpError(403, 'Chỉ người lưu khối hoặc chủ cửa hàng mới xoá được.');
    db.prepare('DELETE FROM news_blocks WHERE id = ?').run(id);
    return found.name;
  })();
}

/** Duyệt mọi phần tử trong cây. */
export function* walk(nodes) { for (const node of nodes) { yield node; if (node.c) yield* walk(node.c); } }

/* ---------- Chuyển nội dung cũ (theo đầu mục) sang cây phần tử ---------- */
export function layoutFromLanding(l) {
  let n = 0;
  const el = (t, s, rest = {}) => { n += 1; return { id: `n${n}`, t, ...(s ? { s } : {}), ...rest }; };
  const say = (s, marks = {}) => [{ s, ...marks }];
  const heading = (level, text, s) => el('heading', s, { p: { level }, x: say(text) });
  const text = (value, s, marks) => el('text', s, { x: say(value, marks) });
  const button = (action, kind, extra = {}) => el('button', null, { p: { action, kind, ...extra }, x: [] });
  const picture = (src, icon, s) => (src ? el('image', { ...s, fit: 'cover' }, { p: { src, alt: '' } }) : el('icon', s, { p: { name: icon } }));
  const section = (anchor, title, lead, ...children) => el('section', null, { p: anchor ? { anchor } : {}, c: [
    heading(2, title, { align: 'c' }), ...(lead ? [text(lead, { align: 'c', color: 'muted' })] : []), ...children,
  ] });
  const show = (key) => !l.hidden.includes(key) && (!l[key].items || l[key].items.length > 0);
  const nodes = [el('section', { look: 'hero', bg: 'white' }, { c: [el('row', { valign: 'center', gap: 'l' }, { c: [
    el('column', { w: '6' }, { c: [
      heading(1, l.hero.title, { size: 'xxl' }),
      ...(l.hero.subtitle ? [text(l.hero.subtitle, { size: 'l', color: 'ink' }, { b: true })] : []),
      ...(l.hero.text ? [text(l.hero.text)] : []),
      el('row', { just: 'start', gap: 's' }, { c: [button('prices', 'primary'), button('staff', 'secondary')] }),
      ...(l.hero.note ? [el('tag', { look: 'pill', bg: 'sand' }, { x: say(l.hero.note) })] : []),
    ] }),
    picture(l.hero.image_url, 'hero:shop', { w: '6', look: 'arch' }),
  ] })] })];
  if (show('stats')) nodes.push(el('section', { look: 'lift' }, { c: [el('row', { bg: 'green', color: 'white', border: 'gold', radius: 'l', pad: 'm', divide: '1', shadow: '1', valign: 'top' }, {
    c: l.stats.items.map((x) => el('stat', null, { p: { icon: `stat:${x.icon}`, value: x.value, label: x.label, note: x.note } })) })] }));
  if (show('partners')) nodes.push({ ...section('doi-tac', l.partners.title, l.partners.text, el('row', { gap: 'm' }, { c: l.partners.items.map((x) => el('card', { pad: 'm', shadow: '1' }, { c: [el('row', { valign: 'center' }, { c: [
    ...(x.image_url ? [el('image', { w: '4', ratio: '1x1', fit: 'contain' }, { p: { src: x.image_url, alt: `Gạo ${x.name}` } })] : []),
    el('column', { w: '7', gap: '0' }, { c: [heading(3, x.name, { size: 'l' }), ...(x.note ? [text(x.note, { size: 's', color: 'muted' })] : [])] }),
  ] })] })) })), s: { width: 'narrow' } });
  if (show('customers')) nodes.push(section('khach-hang', l.customers.title, l.customers.text, el('row', { scroll: '1', gap: 'm' }, { c: l.customers.items.map((x) => el('card', { pad: 's', align: 'c', shadow: '1' }, { c: [
    picture(x.image_url, `kind:${x.kind}`, { ratio: '16x9', bg: 'mint', radius: 's' }), text(x.name, { size: 's', color: 'ink' }, { b: true }),
  ] })) })));
  if (show('sectors')) nodes.push(section('nhom-gao', l.sectors.title, '', el('row', { gap: 'm', valign: 'stretch' }, { c: l.sectors.items.map((x) => el('card', { pad: 'm', shadow: '1' }, { c: [
    picture(x.image_url, `sector:${x.art}`, { bleed: '1', ratio: '16x9' }), heading(3, x.title), ...(x.text ? [text(x.text, { size: 's', color: 'muted' })] : []),
  ] })) })));
  if (show('prices')) nodes.push(section('bang-gia', `${l.prices.title} {ngày}`, l.prices.text, el('prices', null, { p: { count: l.prices.count, cols: 2 } }),
    el('row', { bg: 'sand', radius: 'l', pad: 'm', valign: 'center' }, { c: [text(l.prices.wholesale, { w: '7', color: 'ink' }, { b: true }), el('row', { w: '5', just: 'end', gap: 's' }, { c: [button('prices', 'primary'), button('chat', 'secondary', { ask: 'Giá sỉ cho nhà hàng' })] })] })));
  if (show('reasons')) nodes.push(section('ly-do', l.reasons.title, '', el('row', { gap: 'm', valign: 'stretch' }, { c: l.reasons.items.map((x, i) => el('card', { pad: 'm', align: 'c' }, { c: [
    el('tag', { look: 'corner', bg: 'gold' }, { x: say(String(i + 1).padStart(2, '0')) }), el('icon', null, { p: { name: `reason:${x.art}` } }), heading(3, x.title, { size: 'm' }), ...(x.text ? [text(x.text, { size: 's', color: 'muted' })] : []),
  ] })) })));
  if (show('posts')) nodes.push(section('bai-viet', l.posts.title, '', el('posts', null, { p: { count: 6, category: '', cats: true } })));
  if (show('cta')) nodes.push(el('cta', null, { p: { ...l.cta } }));
  return normalizeLayout({ seo: l.seo, nodes });
}

/* ---------- Trang "Về chúng tôi" lúc chưa thiết kế: dựng từ lời giới thiệu đang có ---------- */
function aboutLayout(page, intro) {
  let n = 0;
  const el = (t, s, rest = {}) => { n += 1; return { id: `a${n}`, t, ...(s ? { s } : {}), ...rest }; };
  const block = (...c) => el('section', { pad: 's', width: 'narrow' }, { c: [el('card', { pad: 'l', gap: 'm', shadow: '1' }, { c })] });
  const heading = (key) => el('heading', null, { p: { level: 2, auto: key }, x: [] });
  const nodes = page === 'reviews'
    ? [block(heading('about.reviewsTitle'), el('text', { color: 'muted' }, { p: { auto: 'about.reviewsIntro' }, x: [] }), el('reviews', null, { p: { count: 50, summary: true } }))]
    : [
      ...(intro ? [block(el('text', { size: 'l' }, { x: [{ s: intro }] }))] : []),
      block(heading('about.docsTitle'), el('docs', null, { p: { category: '', cols: 3 } })),
      block(heading('about.contactTitle'), el('row', { just: 'start', gap: 's' }, { c: [
        el('button', null, { p: { action: 'call', kind: 'primary' }, x: [] }), el('button', null, { p: { action: 'zalo', kind: 'secondary' }, x: [] }), el('button', null, { p: { action: 'email', kind: 'secondary' }, x: [] }),
      ] })),
    ];
  return normalizeLayout({ nodes }, page);
}
const startLayout = (page, original = false) => {
  if (page === 'news') return layoutFromLanding(original ? normalizeLanding(DEFAULT_LANDING) : readLanding());
  return aboutLayout(page, readIntro());
};

/* ---------- Lưu, đăng ---------- */
const row = (page, kind) => db.prepare('SELECT id, data, user_name, created_at FROM news_layouts WHERE page = ? AND kind = ? ORDER BY id DESC LIMIT 1').get(page, kind);
const parse = (data, page) => { try { return normalizeLayout(JSON.parse(data), page); } catch { return null; } };
const meta = (r) => ({ id: r.id, created_at: r.created_at, user_name: r.user_name });

/** Bản khách đang thấy. */
export function readLayout(page = 'news') {
  const layout = parse(row(page, 'live')?.data || 'null', page);
  return layout || startLayout(page);
}
export const originalLayout = (page = 'news') => startLayout(page, true);
/** Khung mời chat dùng chung cho mọi trang bảng tin; trang không có khung này thì trả null. */
export const ctaOf = (layout = readLayout('news')) => layout.nodes.find((node) => node.t === 'cta')?.p || null;
export const priceCount = (layout) => Math.max(0, ...[...walk(layout.nodes)].filter((node) => node.t === 'prices').map((node) => node.p.count));

export function editorState(page = 'news') {
  const live = row(page, 'live');
  const draft = row(page, 'draft');
  return {
    page, layout: parse(live?.data || 'null', page) || readLayout(page), live: live ? meta(live) : null,
    draft: draft && parse(draft.data, page) ? { ...meta(draft), layout: parse(draft.data, page) } : null,
    versions: db.prepare("SELECT id, user_name, created_at FROM news_layouts WHERE page = ? AND kind = 'live' ORDER BY id DESC LIMIT ?").all(page, LAYOUT_LIMITS.versions),
  };
}
const insert = (page, kind, layout, user) => Number(db.prepare('INSERT INTO news_layouts (page, kind, data, user_id, user_name) VALUES (?, ?, ?, ?, ?)').run(page, kind, JSON.stringify(layout), user.id, user.full_name).lastInsertRowid);
/** Nhân viên (không phải chủ cửa hàng) phải giữ nguyên các khung đã khoá của bản đang sửa (nháp, hoặc bản trên web). */
function guardLocks(page, layout, user, publish) {
  if (user.role === 'admin') return;
  const bases = [row(page, 'draft'), publish || !row(page, 'draft') ? row(page, 'live') : null].filter(Boolean).map((r) => parse(r.data, page)).filter(Boolean);
  if (!bases.length) bases.push(startLayout(page));
  for (const base of bases) {
    const problem = lockProblem(base, layout);
    if (problem) throw new HttpError(403, problem);
  }
}
export function saveDraft(page, input, user) {
  const layout = normalizeLayout(input, page);
  guardLocks(page, layout, user, false);
  db.transaction(() => { db.prepare("DELETE FROM news_layouts WHERE page = ? AND kind = 'draft'").run(page); insert(page, 'draft', layout, user); })();
}
export const dropDraft = (page) => db.transaction(() => db.prepare("DELETE FROM news_layouts WHERE page = ? AND kind = 'draft'").run(page))();
export function publishLayout(page, input, user) {
  const layout = normalizeLayout(input, page);
  guardLocks(page, layout, user, true);
  return db.transaction(() => {
    const id = insert(page, 'live', layout, user);
    db.prepare("DELETE FROM news_layouts WHERE page = ? AND kind = 'draft'").run(page);
    db.prepare("DELETE FROM news_layouts WHERE page = ? AND kind = 'live' AND id NOT IN (SELECT id FROM news_layouts WHERE page = ? AND kind = 'live' ORDER BY id DESC LIMIT ?)").run(page, page, LAYOUT_LIMITS.versions);
    return { id, nodes: [...walk(layout.nodes)].length };
  })();
}
export function readVersion(page, id) {
  const found = db.prepare("SELECT data FROM news_layouts WHERE id = ? AND page = ? AND kind = 'live'").get(id, page);
  const layout = found && parse(found.data, page);
  if (!layout) throw new HttpError(404, 'Không tìm thấy bản này.');
  return layout;
}

/* ---------- Dựng sẵn HTML cho máy tìm kiếm (cùng tên lớp CSS với components/news/Elements.jsx) ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const styleClass = (node) => Object.entries(node.s || {}).map(([key, value]) => `${key}-${value}`).join(' ');
const linkAttrs = (href) => `href="${esc(href)}"${href.startsWith('https://') ? ' target="_blank" rel="noopener nofollow"' : ''}`;
const runsHtml = (runs, day) => runs.map((run) => {
  let html = esc(run.s.replace(/\{ngày\}/gi, day));
  if (run.k) html = `<s>${html}</s>`;
  if (run.u) html = `<u>${html}</u>`;
  if (run.i) html = `<i>${html}</i>`;
  if (run.b) html = `<b>${html}</b>`;
  if (run.c) html = `<span class="c-${run.c}">${html}</span>`;
  if (run.g) html = `<mark class="hl-${run.g}">${html}</mark>`;
  return run.h ? `<a ${linkAttrs(run.h)}>${html}</a>` : html;
}).join('');
/** Tách chữ thành từng dòng (mỗi dòng là một danh sách run). */
export function splitLines(runs) {
  const out = [[]];
  for (const run of runs) run.s.split('\n').forEach((s, i) => { if (i) out.push([]); if (s) out.at(-1).push({ ...run, s }); });
  return out;
}

const host = (href) => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** Ảnh nền đặt bằng thẻ <img> (không dùng style="" vì CSP chặn). */
const backdropHtml = (p) => (p.bg_image ? `<img class="el-backdrop" src="${esc(p.bg_image)}" alt="" loading="lazy" decoding="async" />` : '');

/** ctx = { day, prices, posts, documents, reviews, contact: { phone, zalo, email }, card(post) → HTML, cta(p) → HTML, categories } */
export function layoutHtml(layout, ctx) {
  const buttons = {
    prices: ['Xem giá gạo hôm nay', '/bang-tin/gia-gao-hom-nay'], call: [`Hotline: ${ctx.contact.phone}`, ctx.contact.phone && `tel:${ctx.contact.phone}`],
    zalo: ['Nhắn Zalo', ctx.contact.zalo && `https://zalo.me/${ctx.contact.zalo}`], email: [ctx.contact.email, ctx.contact.email && `mailto:${ctx.contact.email}`],
  };
  const draw = (node) => {
    const { t, p = {} } = node;
    const cls = `el el-${t} ${styleClass(node)}`.trim();
    const inner = () => node.c.map(draw).join('');
    if (t === 'section') return `<section class="${cls}"${p.anchor ? ` id="${p.anchor}"` : ''}>${backdropHtml(p)}<div class="el-in">${inner()}</div></section>`;
    if (t === 'row' || t === 'column') return `<div class="${cls}">${inner()}</div>`;
    if (t === 'callout') return `<div class="${cls}">${p.icon ? `<span class="el-callout-icon" aria-hidden="true">${esc(p.icon)}</span>` : ''}<div class="el-callout-in">${inner()}</div></div>`;
    if (t === 'card') return `<div class="${cls}">${backdropHtml(p)}${p.href ? `<a class="el-cover" ${linkAttrs(p.href)} aria-label="${esc(runsText([...walk(node.c)].find((x) => x.t === 'heading')?.x) || 'Xem thêm')}"></a>` : ''}${inner()}</div>`;
    if (t === 'heading') return `<h${p.level} class="${cls}">${runsHtml(node.x, ctx.day) || esc(AUTO_TEXT[p.auto] || '')}</h${p.level}>`;
    if (t === 'text') {
      const lines = splitLines(node.x.length || !p.auto ? node.x : [{ s: AUTO_TEXT[p.auto] }]);
      if (node.s?.list) { const tag = node.s.list === 'number' ? 'ol' : 'ul'; return `<${tag} class="${cls}">${lines.map((x) => `<li class="ln">${runsHtml(x, ctx.day)}</li>`).join('')}</${tag}>`; }
      return `<div class="${cls}">${lines.map((x) => `<p class="ln">${runsHtml(x, ctx.day) || '<br />'}</p>`).join('')}</div>`;
    }
    if (t === 'tag') return p.href ? `<a class="${cls}" ${linkAttrs(p.href)}>${runsHtml(node.x, ctx.day)}</a>` : `<span class="${cls}">${runsHtml(node.x, ctx.day)}</span>`;
    if (t === 'button') {
      const [label, href] = buttons[p.action] || ['Xem thêm', p.href];
      return href ? `<a class="${cls} btn btn-${p.kind}" ${linkAttrs(href)}>${esc(runsText(node.x) || label)}</a>` : '';   // nút mở khung chat do ứng dụng React vẽ
    }
    if (t === 'image') {
      if (!p.src) return '';
      const img = `<img src="${esc(p.src)}" alt="${esc(p.alt)}" loading="lazy" decoding="async" />`;
      return `<figure class="${cls}${p.view === 'card' ? ' view-card' : ''}"><div class="el-pic">${p.href ? `<a ${linkAttrs(p.href)}>${img}</a>` : img}</div>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`;
    }
    if (t === 'link') {
      if (!p.href) return '';
      const label = esc(p.title || p.href);
      if (p.view !== 'card') return `<p class="${cls} view-${p.view}"><a ${linkAttrs(p.href)}>${p.view === 'title' ? `<span class="el-link-icon" aria-hidden="true">🔗</span>${label}` : esc(p.href)}</a></p>`;
      return `<a class="${cls} view-card" ${linkAttrs(p.href)}>${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" />` : ''}<span class="el-link-body"><b>${label}</b>${p.desc ? `<span>${esc(p.desc)}</span>` : ''}<small>${esc(host(p.href) || 'gaokinhbac.com')}</small></span></a>`;
    }
    if (t === 'docs') {
      const docs = (ctx.documents || []).filter((x) => !p.category || x.category === p.category);
      return docs.length ? `<ul class="${cls} cols-${p.cols}">${docs.map((x) => `<li><img src="${esc(x.image_url)}" alt="${esc(x.title)}" loading="lazy" decoding="async" /><strong>${esc(x.title)}</strong>${x.note ? `<small>${esc(x.note)}</small>` : ''}</li>`).join('')}</ul>` : '';
    }
    if (t === 'reviews') {
      const list = (ctx.reviews || []).slice(0, p.count);
      return list.length ? `<ul class="${cls}">${list.map((x) => `<li><b>${esc(x.customer_name || 'Khách hàng')}</b>${x.content.split('\n').map((l) => `<p>${esc(l)}</p>`).join('')}</li>`).join('')}</ul>` : '';
    }
    if (t === 'icon') return `<div class="${cls} art-${p.name.split(':')[0]}" aria-hidden="true"></div>`;
    if (t === 'stat') return `<div class="${cls}"><b>${esc(p.value)}</b><span>${esc(p.label)}</span>${p.note ? `<small>${esc(p.note)}</small>` : ''}</div>`;
    if (t === 'file') return p.file ? `<a class="${cls}" href="/api/news/files/${p.file}" rel="nofollow"><b>${esc(p.label || p.name)}</b></a>` : '';
    if (t === 'divider') return `<hr class="${cls}" />`;
    if (t === 'spacer') return `<div class="${cls} h-${p.h}" aria-hidden="true"></div>`;
    if (t === 'prices') return ctx.prices.length ? `<ul class="${cls} cols-${p.cols}">${ctx.prices.slice(0, p.count).map((x) => `<li><span><b>${esc(x.name)}</b><small>${esc(x.unit)}</small></span><strong>${x.original_price ? `<s>${money(x.original_price)}</s>` : ''}${money(x.price)}</strong></li>`).join('')}</ul>` : '<p class="muted">Cửa hàng đang cập nhật bảng giá.</p>';
    if (t === 'posts') {
      // Máy tìm kiếm cần link tới mọi bài, khách thì bấm "Xem thêm".
      const posts = ctx.posts.filter((x) => !p.category || x.category === p.category);
      return `<div class="${cls}">${p.cats ? `<nav class="news-cats" aria-label="Chuyên mục">${Object.entries(ctx.categories).map(([code, name]) => `<a href="/bang-tin/chuyen-muc/${code}">${esc(name)}</a>`).join('')}</nav>` : ''}${posts.length ? `<ul class="news-list">${posts.map(ctx.card).join('')}</ul>` : '<p class="muted">Cửa hàng đang chuẩn bị bài viết.</p>'}</div>`;
    }
    return t === 'cta' ? ctx.cta(p) : '';
  };
  return `<div class="el-page"><div class="el-body">${layout.nodes.map(draw).join('\n')}</div></div>`;
}
