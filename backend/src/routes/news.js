import express, { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../permissions.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, toInteger } from '../validate.js';
import { writeAdminAudit } from '../audit.js';
import { todayVN } from '../shop-info.js';
import { readLanding } from '../news-landing.js';
import { PAGES, ctaOf, deleteBlock, dropDraft, editorState, listBlocks, saveBlock, originalLayout, pageCode, priceCount, publishLayout, readLayout, readVersion, saveDraft } from '../news-layout.js';
import { layoutExtras } from '../layout-data.js';
import { finishFile, openFile, putPart, sendFile } from '../news-files.js';
import { NEWS_CATEGORIES, currentPrices, listAll, listPublished, priceSnapshot, readPostInput, readPublished } from '../news.js';

const CACHE = 'public, s-maxage=60, stale-while-revalidate=300';

/** /api/news — bảng tin cho khách (chỉ bài đang đăng). */
export const publicNews = Router();
publicNews.use(validateRoutes('news'));
publicNews.get('/', (req, res) => {
  res.set('Cache-Control', CACHE);
  const category = String(req.query.category || '');
  const layout = readLayout();
  const { customized, ...landing } = readLanding();
  res.json({
    posts: listPublished({ category }), categories: NEWS_CATEGORIES, cta: ctaOf(layout),
    // Trang đầu bảng tin: cây phần tử + giá bán lẻ hôm nay. `landing` chỉ để máy khách còn giữ bản web cũ không bị lỗi.
    ...(category ? {} : { ...layoutExtras(layout), layout, landing, day: todayVN(), prices: currentPrices().slice(0, Math.max(priceCount(layout), landing.prices.count)) }),
  });
});
/** Tệp đính kèm trên bảng tin: ai cũng tải được. Tệp lớn lấy theo từng phần. */
publicNews.get('/files/:id', (req, res) => sendFile(res, req.params.id));
publicNews.get('/files/:id/:idx', (req, res) => sendFile(res, req.params.id, Number(req.params.idx)));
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

/**
 * /api/admin/news — viết, sửa, đăng / gỡ bài và thiết kế trang. Chủ cửa hàng, hoặc nhân viên có quyền 'news.edit'
 * (24/12/2026); nhân viên không đổi được khung đã khoá bố cục (kiểm tra trong news-layout.js). Mọi thay đổi ghi nhật ký.
 */
export const adminNews = Router();
adminNews.use(requireAuth, requirePermission('news.edit'));
// Thân yêu cầu là chính phần tệp, nên đứng trước bộ kiểm tra JSON.
adminNews.put('/files/:id/parts/:idx', express.raw({ type: 'application/octet-stream', limit: '3mb' }), (req, res) => {
  putPart(req.params.id, req.params.idx, req.body);
  res.json({ ok: true });
});
adminNews.use(validateRoutes('news-admin'));

const idParam = (req) => {
  const id = toInteger(req.params.id, { min: 1 });
  if (!id) throw new HttpError(400, 'Mã bài không hợp lệ.');
  return id;
};
const all = () => ({ posts: listAll(), categories: NEWS_CATEGORIES });
const auditView = ({ body, ...post }) => ({ ...post, body_length: body?.length ?? 0 });

adminNews.get('/', (req, res) => res.json(all()));

/* Trình thiết kế kéo thả cho Bảng tin và hai trang "Về chúng tôi" (phải đứng trước /:id). `page` ở query hoặc body. */
const pageOf = (req) => pageCode(req.body?.page || req.query.page);
const editorView = (page) => ({
  ...editorState(page), blocks: listBlocks(), pages: Object.fromEntries(Object.entries(PAGES).map(([code, x]) => [code, { path: x.path, name: x.name }])),
  day: todayVN(), prices: currentPrices().slice(0, 30), posts: listPublished({}), categories: NEWS_CATEGORIES, ...layoutExtras({ nodes: [] }, true),
});
adminNews.get('/layout', (req, res) => res.json(editorView(pageOf(req))));
adminNews.get('/layout/original', (req, res) => res.json({ layout: originalLayout(pageOf(req)) }));
adminNews.get('/layout/versions/:id', (req, res) => res.json({ layout: readVersion(pageOf(req), Number(req.params.id)) }));
adminNews.put('/layout/draft', (req, res) => { saveDraft(pageOf(req), req.body.layout, req.user); res.json({ ok: true }); });
adminNews.delete('/layout/draft', (req, res) => { dropDraft(pageOf(req)); res.json(editorView(pageOf(req))); });
adminNews.post('/layout/publish', (req, res) => {
  const page = pageOf(req);
  const { id, nodes } = publishLayout(page, req.body.layout, req.user);
  // Nhật ký chỉ ghi số bản; nội dung đầy đủ của 20 bản gần nhất nằm ở news_layouts.
  writeAdminAudit(req, { action: 'news.layout.publish', entityType: 'news_layout', entityId: id, after: { page, version: id, elements: nodes } });
  res.status(201).json(editorView(page));
});
/* Khối đã lưu để chèn lại vào trang nào cũng được. */
adminNews.get('/blocks', (req, res) => res.json({ blocks: listBlocks() }));
adminNews.post('/blocks', (req, res) => {
  const id = saveBlock(req.body.name, req.body.node, req.user);
  writeAdminAudit(req, { action: 'news.block.create', entityType: 'news_block', entityId: id, after: { name: req.body.name } });
  res.status(201).json({ blocks: listBlocks() });
});
adminNews.delete('/blocks/:id', (req, res) => {
  const id = toInteger(req.params.id, { min: 1 });
  if (!id) throw new HttpError(400, 'Mã khối không hợp lệ.');
  const name = deleteBlock(id, req.user);
  writeAdminAudit(req, { action: 'news.block.delete', entityType: 'news_block', entityId: id, before: { name } });
  res.json({ blocks: listBlocks() });
});
adminNews.post('/files', (req, res) => res.status(201).json(openFile(req.body)));
adminNews.post('/files/:id/finish', (req, res) => res.status(201).json({ file: finishFile(req.params.id) }));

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
