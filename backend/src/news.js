/**
 * Bảng tin (13/12/2026): bài cập nhật giá gạo, kiến thức chọn gạo / nấu cơm, tin cửa hàng. Nằm trong mục
 * "Về chúng tôi" (/bang-tin). Mọi bài do quản trị viên viết; không có bài mẫu.
 *
 * Nội dung bài là chữ thường với vài ký hiệu đơn giản (máy chủ tự chuyển thành khối, không nhận HTML):
 *   ## Tiêu đề mục     ### Tiêu đề nhỏ     - gạch đầu dòng     **chữ đậm**
 *   [chữ](/duong-dan hoặc https://…)      ![mô tả ảnh](/api/images/…)      dòng trống = đoạn mới
 */
import { packLabel } from './pack.js';
import db from './db.js';
import { HttpError, cleanImageUrl } from './validate.js';

export const NEWS_CATEGORIES = { 'gia-gao': 'Giá gạo', 'kien-thuc': 'Kiến thức gạo', 'tin-tuc': 'Tin cửa hàng' };
export const NEWS_CATEGORY_CODES = Object.keys(NEWS_CATEGORIES);
export const NEWS_LIMITS = { title: 150, summary: 300, body: 30000, slug: 90 };
/** Đường dẫn dành riêng cho trang tự động, bài viết không được lấy trùng. */
export const RESERVED_SLUGS = new Set(['gia-gao-hom-nay', 'chuyen-muc']);

const fold = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd');

/** "Giá gạo tuần 2 tháng 12/2026" → "gia-gao-tuan-2-thang-12-2026" */
export function slugify(text) {
  return fold(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, NEWS_LIMITS.slug).replace(/-+$/, '');
}

/* ---------- Nội dung bài → khối ---------- */
const safeHref = (url) => {
  const v = String(url || '').trim();
  if (/^\/(?!\/)[^\s]*$/.test(v)) return v;
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; }
};

/** Một dòng chữ → các đoạn [{ text, bold?, href? }]. */
export function inlineSpans(line) {
  const spans = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index > last) spans.push({ text: line.slice(last, m.index) });
    if (m[1]) spans.push({ text: m[1], bold: true });
    else {
      const href = safeHref(m[3]);
      spans.push(href ? { text: m[2], href } : { text: m[2] });
    }
    last = re.lastIndex;
  }
  if (last < line.length) spans.push({ text: line.slice(last) });
  return spans.filter((s) => s.text);
}

/** Nội dung bài → [{ type: 'h2'|'h3'|'p'|'ul'|'img', … }]. Không bao giờ trả HTML. */
export function parseBody(body) {
  const blocks = [];
  let para = [];
  let list = null;
  const flush = () => {
    if (para.length) blocks.push({ type: 'p', spans: inlineSpans(para.join(' ')) });
    para = [];
    if (list) blocks.push({ type: 'ul', items: list });
    list = null;
  };
  for (const raw of String(body || '').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m;
    if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) { flush(); blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2].replace(/\*\*/g, '') }); continue; }
    if ((m = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line))) {
      flush();
      const src = cleanImageUrl(m[2]);
      if (src && (src.startsWith('/') || src.startsWith('https://'))) blocks.push({ type: 'img', src, alt: m[1].trim() });
      continue;
    }
    if ((m = /^[-*•]\s+(.+)$/.exec(line))) {
      if (para.length) { blocks.push({ type: 'p', spans: inlineSpans(para.join(' ')) }); para = []; }
      (list ||= []).push(inlineSpans(m[1]));
      continue;
    }
    if (list) { blocks.push({ type: 'ul', items: list }); list = null; }
    para.push(line);
  }
  flush();
  return blocks;
}

/** Chữ thuần từ nội dung (đếm thời gian đọc, mô tả tự động). */
export const plainText = (body) => parseBody(body).map((b) => (b.type === 'ul' ? b.items.map((i) => i.map((s) => s.text).join('')).join('. ')
  : b.spans ? b.spans.map((s) => s.text).join('') : b.text || '')).filter(Boolean).join(' ');

/* ---------- Bảng giá ---------- */
/** Giá bán lẻ các loại GẠO đang hiện trên web (chỉ tên, quy cách, giá — không giá nhập, không tồn; bỏ thực phẩm khô). */
export function currentPrices() {
  return db.prepare(`
    SELECT id, name, unit, weight_kg, price, original_price, category FROM products
    WHERE is_active = 1 AND price > 0 AND COALESCE(category, 'gao') = 'gao' ORDER BY sort_order, id
  `).all().map((p) => ({
    id: p.id, name: p.name, unit: packLabel(p), price: p.price, category: p.category || 'gao',
    original_price: p.original_price > p.price ? p.original_price : null,
  }));
}

const parseSnapshot = (raw) => {
  try {
    const v = JSON.parse(raw || 'null');
    return v && Array.isArray(v.items) ? v : null;
  } catch { return null; }
};

/* ---------- Đọc bài ---------- */
const LIST_COLUMNS = 'id, slug, title, summary, category, cover_image_url, published_at, updated_at';

export function listPublished({ category = '', limit = 60 } = {}) {
  const where = NEWS_CATEGORY_CODES.includes(category) ? 'AND category = ?' : '';
  return db.prepare(`SELECT ${LIST_COLUMNS} FROM news_posts WHERE is_published = 1 ${where}
                     ORDER BY published_at DESC, id DESC LIMIT ?`).all(...(where ? [category] : []), limit);
}

/** Bài đang đăng theo đường dẫn (kèm khối nội dung, bảng giá đính kèm, bài liên quan). */
export function readPublished(slug) {
  const post = db.prepare(`SELECT ${LIST_COLUMNS}, body, price_snapshot FROM news_posts WHERE slug = ? AND is_published = 1`).get(String(slug || ''));
  if (!post) return null;
  const { body, price_snapshot: snap, ...rest } = post;
  const related = db.prepare(`SELECT ${LIST_COLUMNS} FROM news_posts WHERE is_published = 1 AND id <> ?
                              ORDER BY (category = ?) DESC, published_at DESC LIMIT 4`).all(post.id, post.category);
  const text = plainText(body);
  return {
    ...rest,
    blocks: parseBody(body),
    prices: parseSnapshot(snap),
    reading_minutes: Math.max(1, Math.round(text.split(/\s+/).length / 220)),
    related,
  };
}

export function listAll() {
  return db.prepare(`SELECT ${LIST_COLUMNS}, body, is_published, price_snapshot, created_at FROM news_posts
                     ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT 500`).all()
    .map(({ price_snapshot: snap, ...p }) => ({ ...p, is_published: p.is_published === 1, prices: parseSnapshot(snap) }));
}

/* ---------- Ghi bài (quản trị) ---------- */
const cleanLine = (v, max) => {
  if (v == null) return '';
  if (typeof v !== 'string' || v.length > max * 2) throw new HttpError(400, 'Nội dung sai kiểu hoặc quá dài.');
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
};
const cleanBody = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .split('\n').map((l) => l.replace(/[ \t]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** Kiểm tra và chuẩn hoá dữ liệu bài. current = bài đang sửa (nếu có). */
export function readPostInput(body, current = null) {
  const errors = {};
  const post = {
    title: body.title !== undefined ? cleanLine(body.title, NEWS_LIMITS.title) : current?.title || '',
    summary: body.summary !== undefined ? cleanLine(body.summary, NEWS_LIMITS.summary) : current?.summary || '',
    body: body.body !== undefined ? cleanBody(body.body) : current?.body || '',
    category: body.category ?? current?.category ?? 'tin-tuc',
    cover_image_url: body.cover_image_url !== undefined ? (body.cover_image_url ? cleanImageUrl(body.cover_image_url) : null) : current?.cover_image_url ?? null,
    is_published: body.is_published !== undefined ? Boolean(body.is_published) : current?.is_published === 1,
  };
  const wantedSlug = body.slug !== undefined && String(body.slug).trim() ? slugify(body.slug) : current?.slug || slugify(post.title);
  post.slug = wantedSlug;
  if (post.title.length < 5) errors.title = 'Tiêu đề tối thiểu 5 ký tự.';
  if (!NEWS_CATEGORY_CODES.includes(post.category)) errors.category = 'Chuyên mục không hợp lệ.';
  if (post.body.length > NEWS_LIMITS.body) errors.body = `Nội dung tối đa ${NEWS_LIMITS.body.toLocaleString('vi-VN')} ký tự.`;
  if (body.cover_image_url && !post.cover_image_url) errors.cover_image_url = 'Ảnh bìa không hợp lệ.';
  if (!post.slug || post.slug.length < 3) errors.slug = 'Đường dẫn tối thiểu 3 ký tự (chữ không dấu, số, gạch ngang).';
  else if (RESERVED_SLUGS.has(post.slug)) errors.slug = 'Đường dẫn này dành cho trang tự động, chọn đường dẫn khác.';
  else if (db.prepare('SELECT id FROM news_posts WHERE slug = ? AND id <> ?').get(post.slug, current?.id ?? 0)) errors.slug = 'Đã có bài dùng đường dẫn này.';
  if (post.is_published && post.body.length < 50 && !body.attach_prices && !current?.price_snapshot) errors.body = 'Bài đăng cần nội dung (tối thiểu 50 ký tự) hoặc bảng giá đính kèm.';
  if (Object.keys(errors).length) throw new HttpError(400, 'Dữ liệu chưa hợp lệ.', errors);
  return post;
}

/** Chụp bảng giá hiện tại để đính kèm vào bài (giữ nguyên dù sau này giá đổi). */
export const priceSnapshot = () => JSON.stringify({ taken_at: new Date().toISOString(), items: currentPrices() });
