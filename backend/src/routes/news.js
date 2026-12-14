import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, toInteger } from '../validate.js';
import { writeAdminAudit } from '../audit.js';
import { todayVN } from '../shop-info.js';
import { readLanding, resetLanding, saveLanding } from '../news-landing.js';
import { NEWS_CATEGORIES, currentPrices, listAll, listPublished, priceSnapshot, readPostInput, readPublished } from '../news.js';

const CACHE = 'public, s-maxage=60, stale-while-revalidate=300';

/** Khung mời chat cuối trang (dùng chung cho mọi trang bảng tin); cửa hàng ẩn đi thì trả null. */
const ctaOf = (landing = readLanding()) => (landing.hidden.includes('cta') ? null : landing.cta);

/** /api/news — bảng tin cho khách (chỉ bài đang đăng). */
export const publicNews = Router();
publicNews.use(validateRoutes('news'));
publicNews.get('/', (req, res) => {
  res.set('Cache-Control', CACHE);
  const category = String(req.query.category || '');
  const { customized, ...landing } = readLanding();
  res.json({
    posts: listPublished({ category }), categories: NEWS_CATEGORIES, cta: ctaOf(landing),
    // Trang đầu bảng tin (14/12/2026): nội dung giới thiệu + giá bán lẻ hôm nay.
    ...(category ? {} : { landing, day: todayVN(), prices: currentPrices().slice(0, landing.prices.count) }),
  });
});
/** Giá gạo hôm nay: giá bán lẻ đang hiện trên web (tự cập nhật), kèm các bài giá gạo mới nhất. */
publicNews.get('/gia-gao-hom-nay', (req, res) => {
  res.set('Cache-Control', CACHE);
  res.json({ day: todayVN(), prices: currentPrices(), posts: listPublished({ category: 'gia-gao', limit: 6 }), cta: ctaOf() });
});
publicNews.get('/:slug', (req, res) => {
  const post = readPublished(req.params.slug);
  if (!post) throw new HttpError(404, 'Không tìm thấy bài viết.');
  res.set('Cache-Control', CACHE);
  res.json({ post, categories: NEWS_CATEGORIES, cta: ctaOf() });
});

/** /api/admin/news — quản trị viên viết, sửa, đăng / gỡ bài. Mọi thay đổi ghi nhật ký. */
export const adminNews = Router();
adminNews.use(requireAuth, requireAdmin);
adminNews.use(validateRoutes('news-admin'));

const idParam = (req) => {
  const id = toInteger(req.params.id, { min: 1 });
  if (!id) throw new HttpError(400, 'Mã bài không hợp lệ.');
  return id;
};
const all = () => ({ posts: listAll(), categories: NEWS_CATEGORIES });
const auditView = ({ body, ...post }) => ({ ...post, body_length: body?.length ?? 0 });

adminNews.get('/', (req, res) => res.json(all()));

/* Trang đầu bảng tin: chữ, con số, đối tác, khách hàng… (phải đứng trước /:id). */
adminNews.get('/landing', (req, res) => res.json({ landing: readLanding() }));
adminNews.put('/landing', (req, res) => {
  const { customized: _old, ...before } = readLanding();
  const landing = db.transaction(() => saveLanding(req.body))();
  writeAdminAudit(req, { action: 'news.landing.update', entityType: 'news_landing', entityId: 1, before, after: landing });
  res.json({ landing: readLanding() });
});
/** Trả về nội dung mặc định. */
adminNews.delete('/landing', (req, res) => {
  const { customized, ...before } = readLanding();
  if (customized) {
    db.transaction(() => resetLanding())();
    writeAdminAudit(req, { action: 'news.landing.reset', entityType: 'news_landing', entityId: 1, before });
  }
  res.json({ landing: readLanding() });
});

adminNews.post('/', (req, res) => {
  const post = readPostInput(req.body);
  const snapshot = req.body.attach_prices ? priceSnapshot() : null;
  const id = db.transaction(() => db.prepare(`
    INSERT INTO news_posts (slug, title, summary, body, category, cover_image_url, price_snapshot, is_published, published_at, author_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 1 THEN datetime('now') END, ?)
  `).run(post.slug, post.title, post.summary || null, post.body, post.category, post.cover_image_url, snapshot,
    post.is_published ? 1 : 0, post.is_published ? 1 : 0, req.user.id).lastInsertRowid)();
  writeAdminAudit(req, { action: 'news.create', entityType: 'news_post', entityId: id, after: auditView(post) });
  res.status(201).json({ ...all(), id: Number(id) });
});

adminNews.put('/:id', (req, res) => {
  const id = idParam(req);
  const current = db.prepare('SELECT * FROM news_posts WHERE id = ?').get(id);
  if (!current) throw new HttpError(404, 'Không tìm thấy bài viết.');
  const post = readPostInput(req.body, current);
  // Đính kèm lại = chụp bảng giá mới; bỏ đính kèm = xoá bảng giá cũ; không gửi = giữ nguyên.
  const snapshot = req.body.attach_prices === true ? priceSnapshot() : req.body.attach_prices === false ? null : current.price_snapshot;
  db.transaction(() => db.prepare(`
    UPDATE news_posts SET slug = ?, title = ?, summary = ?, body = ?, category = ?, cover_image_url = ?, price_snapshot = ?,
      is_published = ?, published_at = CASE WHEN ? = 1 THEN COALESCE(published_at, datetime('now')) ELSE published_at END,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(post.slug, post.title, post.summary || null, post.body, post.category, post.cover_image_url, snapshot,
    post.is_published ? 1 : 0, post.is_published ? 1 : 0, id))();
  writeAdminAudit(req, { action: 'news.update', entityType: 'news_post', entityId: id, before: auditView(current), after: auditView(post) });
  res.json(all());
});

adminNews.delete('/:id', (req, res) => {
  const id = idParam(req);
  const current = db.prepare('SELECT * FROM news_posts WHERE id = ?').get(id);
  if (!current) throw new HttpError(404, 'Không tìm thấy bài viết.');
  db.transaction(() => db.prepare('DELETE FROM news_posts WHERE id = ?').run(id))();
  writeAdminAudit(req, { action: 'news.delete', entityType: 'news_post', entityId: id, before: auditView(current) });
  res.json(all());
});
