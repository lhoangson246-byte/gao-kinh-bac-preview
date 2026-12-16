import express, { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import db from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { can, requirePermission } from '../permissions.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, cleanText, toInteger } from '../validate.js';
import { writeAdminAudit } from '../audit.js';
import { todayVN } from '../shop-info.js';
import { sniffImage } from './images.js';
import { BUILTIN_TEMPLATES, LAYOUTS, nextNumber, numberSuffix, readDocData, slipTotal, templateData } from '../doc-templates.js';

/**
 * /api/admin/documents — Giấy tờ nội bộ (14/12/2026).
 *  - Người có quyền 'documents.manage' (chủ cửa hàng, kế toán được giao): xem tệp, lập / sửa / in phiếu và hợp đồng.
 *  - Chỉ chủ cửa hàng: tải tệp lên, sửa / xoá tệp, sửa biểu mẫu.
 * Khác mục "Về chúng tôi" (giấy tờ công khai cho khách): mọi thứ ở đây riêng tư, không có đường dẫn công khai.
 * Phiếu xuất kho lập ở đây là giấy in, KHÔNG trừ tồn kho (tồn kho trừ theo đơn hàng và hoá đơn quầy).
 */
const router = Router();
router.use(requireAuth, requirePermission('documents.manage'));

/** Gửi một lượt tối đa 4MB: hàm trên Vercel chỉ nhận / trả khoảng 4,5MB mỗi lượt. Tệp lớn hơn (tới 50MB) gửi từng phần 3MB. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const PART_BYTES = 3 * 1024 * 1024;
/** Tổng dung lượng mục Giấy tờ, để tệp tải lên không chiếm hết chỗ của đơn hàng trong cùng cơ sở dữ liệu. */
const MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;
export const FILE_CATEGORIES = { 'giay-phep': 'Giấy phép, đăng ký kinh doanh', 'hop-dong': 'Hợp đồng đã ký', 'hoa-don': 'Hoá đơn, chứng từ', 'an-toan': 'An toàn thực phẩm, kiểm nghiệm', khac: 'Giấy tờ khác' };
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOC = 'application/msword';
const XLS = 'application/vnd.ms-excel';
export const EXTENSION = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', [DOCX]: 'docx', [XLSX]: 'xlsx', [DOC]: 'doc', [XLS]: 'xls' };
const isOffice = (mime) => [DOCX, XLSX, DOC, XLS].includes(mime);
export const WRONG_TYPE = 'Chỉ nhận tệp Word (.doc, .docx), Excel (.xls, .xlsx), PDF hoặc ảnh JPG, PNG, WEBP.';

/** Nhận dạng tệp bằng mấy byte đầu, không tin tên tệp hay Content-Type. */
export const sniffFile = (head, tail, fileName) => {
  if (!Buffer.isBuffer(head) || head.length <= 8) return null;
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  // .docx / .xlsx là tệp nén, danh sách tên bên trong nằm ở cuối tệp.
  if (head.readUInt32LE(0) === 0x04034b50) return tail.includes('word/document.xml') ? DOCX : tail.includes('xl/workbook.xml') ? XLSX : null;
  // Word / Excel đời cũ dùng chung một kiểu vỏ nên phân biệt bằng đuôi tệp.
  if (head.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') return /\.doc$/i.test(fileName) ? DOC : /\.xls$/i.test(fileName) ? XLS : null;
  return sniffImage(head);
};
export const safeName = (raw) => (cleanText(String(raw || '').slice(0, 200)) || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
function assertNewFile(sha256, size) {
  const same = db.prepare('SELECT title FROM doc_files WHERE sha256 = ?').get(sha256);
  if (same) throw new HttpError(409, `Tệp này đã có trong mục Giấy tờ với tên "${same.title}".`);
  const used = Number(db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM doc_files').get().n);
  if (used + size > MAX_TOTAL_BYTES) throw new HttpError(400, 'Mục Giấy tờ đã đầy (2 GB). Xoá bớt tệp cũ rồi tải lên lại.');
}

function readFileMeta(raw) {
  const title = cleanText(raw?.title, 200);
  if (!title) throw new HttpError(400, 'Nhập tên giấy tờ.', { title: 'Nhập tên giấy tờ.' });
  const category = raw?.category || 'khac';
  if (!Object.hasOwn(FILE_CATEGORIES, category)) throw new HttpError(400, 'Nhóm giấy tờ không hợp lệ.');
  return { title, category, note: cleanText(raw?.note, 500) || '' };
}

/* ---------- Tải tệp lên (thân yêu cầu là chính tệp, nên đứng trước bộ kiểm tra JSON) ---------- */
router.post('/files', requireAdmin, express.raw({ type: ['application/octet-stream', ...Object.keys(EXTENSION)], limit: MAX_FILE_BYTES }), (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) throw new HttpError(400, `Chưa chọn được tệp. ${WRONG_TYPE}`);
  let meta;
  try { meta = JSON.parse(decodeURIComponent(req.get('x-document-meta') || '')); } catch { throw new HttpError(400, 'Thiếu tên giấy tờ.'); }
  const input = readFileMeta(meta);
  const fileName = safeName(meta.file_name);
  const mime = sniffFile(buf, buf, fileName);
  if (!mime) throw new HttpError(400, WRONG_TYPE);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const id = randomBytes(16).toString('hex');
  db.transaction(() => {
    assertNewFile(sha256, buf.length);
    db.prepare(`INSERT INTO doc_files (id, title, category, note, file_name, mime, size, sha256, bytes, uploaded_by, uploaded_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, input.title, input.category, input.note, fileName, mime, buf.length, sha256, buf, req.user.id, req.user.full_name);
    writeAdminAudit(req, { action: 'create', entityType: 'document_file', entityId: id, after: { ...input, file_name: fileName, size: buf.length } });
  })();
  res.status(201).json({ file: readFile(id) });
});

/* Tệp trên 4MB: mở lượt tải (POST /uploads) → gửi từng phần → kết thúc (POST /uploads/:id/finish). */
const FILE_ID = /^[0-9a-f]{32}$/;
function readUpload(req) {
  const row = FILE_ID.test(req.params.id) ? db.prepare('SELECT * FROM doc_uploads WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id) : null;
  if (!row) throw new HttpError(404, 'Lượt tải lên không còn. Vui lòng chọn lại tệp.');
  return row;
}
const partSize = (upload, idx) => (idx < upload.parts - 1 ? PART_BYTES : upload.size - PART_BYTES * (upload.parts - 1));
router.put('/uploads/:id/parts/:idx', requireAdmin, express.raw({ type: 'application/octet-stream', limit: PART_BYTES }), (req, res) => {
  const upload = readUpload(req);
  const idx = /^\d{1,2}$/.test(req.params.idx) ? Number(req.params.idx) : -1;
  const buf = req.body;
  if (idx < 0 || idx >= upload.parts || !Buffer.isBuffer(buf) || buf.length !== partSize(upload, idx)) throw new HttpError(400, 'Phần tệp gửi lên không đúng. Vui lòng tải lại từ đầu.');
  db.prepare(`INSERT INTO doc_file_parts (file_id, idx, size, sha256, bytes) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (file_id, idx) DO UPDATE SET size = excluded.size, sha256 = excluded.sha256, bytes = excluded.bytes`)
    .run(upload.id, idx, buf.length, createHash('sha256').update(buf).digest('hex'), buf);
  res.json({ ok: true });
});

router.use(validateRoutes('documents'));

function dropUpload(id) {
  db.prepare('DELETE FROM doc_file_parts WHERE file_id = ?').run(id);
  db.prepare('DELETE FROM doc_uploads WHERE id = ?').run(id);
}
router.post('/uploads', requireAdmin, (req, res) => {
  const input = readFileMeta(req.body);
  const size = Number(req.body.size);
  const fileName = safeName(req.body.file_name);
  if (!/\.(docx?|xlsx?|pdf|jpe?g|png|webp)$/i.test(fileName)) throw new HttpError(400, WRONG_TYPE);
  const id = randomBytes(16).toString('hex');
  const parts = Math.ceil(size / PART_BYTES);
  db.transaction(() => {
    // Lượt tải bỏ dở của chính người này, hoặc quá một ngày, thì dọn để không chiếm chỗ.
    for (const old of db.prepare("SELECT id FROM doc_uploads WHERE user_id = ? OR created_at < datetime('now', '-1 day')").all(req.user.id)) dropUpload(old.id);
    assertNewFile('', size);
    db.prepare('INSERT INTO doc_uploads (id, title, category, note, file_name, size, parts, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, input.title, input.category, input.note, fileName, size, parts, req.user.id);
  })();
  res.status(201).json({ id, parts, part_bytes: PART_BYTES });
});
router.post('/uploads/:id/finish', requireAdmin, (req, res) => {
  const upload = readUpload(req);
  const parts = db.prepare('SELECT idx, size, sha256 FROM doc_file_parts WHERE file_id = ? ORDER BY idx').all(upload.id);
  if (parts.length !== upload.parts || parts.some((part, i) => part.idx !== i || part.size !== partSize(upload, i))) throw new HttpError(400, 'Tệp gửi lên còn thiếu. Vui lòng tải lại.');
  const bytes = (idx) => Buffer.from(db.prepare('SELECT bytes FROM doc_file_parts WHERE file_id = ? AND idx = ?').get(upload.id, idx).bytes);
  const head = bytes(0);
  const tail = upload.parts === 1 ? head : Buffer.concat([upload.parts === 2 ? head : bytes(upload.parts - 2), bytes(upload.parts - 1)]);
  const mime = sniffFile(head, tail, upload.file_name);
  if (!mime) { db.transaction(() => dropUpload(upload.id))(); throw new HttpError(400, WRONG_TYPE); }
  // Tệp một phần: mã giống cách tải thẳng. Nhiều phần: mã của danh sách mã từng phần (khỏi đọc lại cả tệp).
  const sha256 = parts.length === 1 ? parts[0].sha256 : createHash('sha256').update(parts.map((part) => part.sha256).join('')).digest('hex');
  try {
    db.transaction(() => {
      assertNewFile(sha256, upload.size);
      db.prepare(`INSERT INTO doc_files (id, title, category, note, file_name, mime, size, sha256, bytes, parts, uploaded_by, uploaded_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(upload.id, upload.title, upload.category, upload.note, upload.file_name, mime, upload.size, sha256, Buffer.from([0]), upload.parts, req.user.id, req.user.full_name);
      db.prepare('DELETE FROM doc_uploads WHERE id = ?').run(upload.id);
      writeAdminAudit(req, { action: 'create', entityType: 'document_file', entityId: upload.id, after: { title: upload.title, category: upload.category, note: upload.note, file_name: upload.file_name, size: upload.size } });
    })();
  } catch (err) {
    if (err instanceof HttpError) db.transaction(() => dropUpload(upload.id))();
    throw err;
  }
  res.status(201).json({ file: readFile(upload.id) });
});
router.delete('/uploads/:id', requireAdmin, (req, res) => {
  const upload = readUpload(req);
  db.transaction(() => dropUpload(upload.id))();
  res.json({ ok: true });
});

const FILE_COLUMNS = 'id, title, category, note, file_name, mime, size, parts, uploaded_name, created_at, updated_at';
function readFile(id) {
  const row = FILE_ID.test(id) ? db.prepare(`SELECT ${FILE_COLUMNS} FROM doc_files WHERE id = ?`).get(id) : null;
  if (!row) throw new HttpError(404, 'Không tìm thấy giấy tờ.');
  return row;
}

router.get('/files', (req, res) => {
  res.json({ files: db.prepare(`SELECT ${FILE_COLUMNS} FROM doc_files ORDER BY created_at DESC, id LIMIT 500`).all(), categories: FILE_CATEGORIES, can_upload: req.user.role === 'admin' });
});

/** Tệp lớn: trình duyệt lấy từng phần rồi ghép lại. */
router.get('/files/:id/parts/:idx', (req, res) => {
  const file = readFile(req.params.id);
  const part = db.prepare('SELECT bytes FROM doc_file_parts WHERE file_id = ? AND idx = ?').get(file.id, Number(req.params.idx));
  if (!part) throw new HttpError(404, 'Không tìm thấy phần này của tệp.');
  res.set({ 'Cache-Control': 'private, no-store', 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' });
  res.send(Buffer.from(part.bytes));
});

/** Mở tệp ngay trên trình duyệt (inline) để xem và in, không phải tải về. Word / Excel trình duyệt không mở được nên lưu về máy. */
router.get('/files/:id/content', (req, res) => {
  const file = readFile(req.params.id);
  if (file.parts) throw new HttpError(400, 'Tệp lớn: mở mục Giấy tờ rồi bấm Tải về.');
  const row = db.prepare('SELECT bytes FROM doc_files WHERE id = ?').get(file.id);
  const name = `${file.title}.${EXTENSION[file.mime] || 'bin'}`;
  res.set({
    'Cache-Control': 'private, no-store', 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${isOffice(file.mime) ? 'attachment' : 'inline'}; filename="giay-to.${EXTENSION[file.mime] || 'bin'}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    // Trình xem PDF của trình duyệt cần object-src; không cho chạy mã hay nhúng vào trang khác (vercel.json có dòng tương tự).
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  res.send(Buffer.from(row.bytes));
});

router.put('/files/:id', requireAdmin, (req, res) => {
  const before = readFile(req.params.id);
  const input = readFileMeta(req.body);
  db.transaction(() => {
    db.prepare("UPDATE doc_files SET title = ?, category = ?, note = ?, updated_at = datetime('now') WHERE id = ?").run(input.title, input.category, input.note, before.id);
    writeAdminAudit(req, { action: 'update', entityType: 'document_file', entityId: before.id, before: { title: before.title, category: before.category, note: before.note }, after: input });
  })();
  res.json({ file: readFile(before.id) });
});

router.delete('/files/:id', requireAdmin, (req, res) => {
  const before = readFile(req.params.id);
  db.transaction(() => {
    db.prepare('DELETE FROM doc_file_parts WHERE file_id = ?').run(before.id);
    db.prepare('DELETE FROM doc_files WHERE id = ?').run(before.id);
    writeAdminAudit(req, { action: 'delete', entityType: 'document_file', entityId: before.id, before: { title: before.title, category: before.category, file_name: before.file_name, size: before.size } });
  })();
  res.json({ ok: true });
});

/* ---------- Biểu mẫu ---------- */
function readTemplate(rawId) {
  const id = toInteger(rawId, { min: 1 });
  const row = id ? db.prepare('SELECT * FROM doc_templates WHERE id = ?').get(id) : null;
  if (!row) throw new HttpError(404, 'Không tìm thấy biểu mẫu.');
  return row;
}
const templateView = (row) => ({ id: row.id, name: row.name, layout: row.layout, builtin: !!row.builtin_key, customized: !!row.data_json, updated_at: row.updated_at, updated_name: row.updated_name });
const listTemplates = () => db.prepare('SELECT id, name, layout, builtin_key, updated_at, updated_name, data_json IS NOT NULL AS data_json FROM doc_templates ORDER BY id').all().map(templateView);
function templateDetail(row) {
  const today = todayVN();
  const suffix = numberSuffix(row, today.slice(0, 4));
  const numbers = db.prepare('SELECT number FROM doc_forms WHERE template_id = ? ORDER BY id DESC LIMIT 500').all(row.id).map((r) => r.number);
  return { template: templateView(row), data: templateData(row), today, next_number: nextNumber(numbers, suffix), number_hint: `…${suffix}` };
}

router.get('/templates', (req, res) => res.json({ templates: listTemplates(), can_edit: req.user.role === 'admin' }));
router.get('/templates/:id', (req, res) => res.json(templateDetail(readTemplate(req.params.id))));

/** Mẫu mới: chép từ một mẫu đang có, nội dung đọc từ tệp Word / Excel (`data`), hoặc trang trắng. */
router.post('/templates', requireAdmin, (req, res) => {
  const name = cleanText(req.body.name, 120);
  if (!name) throw new HttpError(400, 'Nhập tên biểu mẫu.', { name: 'Nhập tên biểu mẫu.' });
  const from = req.body.from ? readTemplate(req.body.from) : null;
  const layout = from?.layout || 'paper';
  if (!LAYOUTS.includes(layout)) throw new HttpError(400, 'Bố cục không hợp lệ.');
  if (req.body.data && from) throw new HttpError(400, 'Chọn chép từ mẫu có sẵn hoặc lấy từ tệp, không chọn cả hai.');
  const data = readDocData(layout, req.body.data || templateData(from || { layout }));
  const id = db.transaction(() => {
    if (db.prepare('SELECT COUNT(*) AS n FROM doc_templates').get().n >= 40) throw new HttpError(400, 'Đã đủ 40 biểu mẫu. Xoá bớt mẫu không dùng rồi thêm mới.');
    const created = db.prepare("INSERT INTO doc_templates (name, layout, data_json, updated_by, updated_name, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
      .run(name, layout, JSON.stringify(data), req.user.id, req.user.full_name).lastInsertRowid;
    writeAdminAudit(req, { action: 'create', entityType: 'document_template', entityId: created, after: { name, layout, from: from?.name ?? null } });
    return created;
  })();
  res.status(201).json(templateDetail(readTemplate(String(id))));
});

router.put('/templates/:id', requireAdmin, (req, res) => {
  const before = readTemplate(req.params.id);
  const name = cleanText(req.body.name, 120) || before.name;
  const data = readDocData(before.layout, req.body.data);
  // Mẫu không giữ thông tin của một khách cụ thể: lập phiếu mới luôn bắt đầu từ ô trống.
  if (before.layout === 'paper') data.fields = {};
  db.transaction(() => {
    db.prepare("UPDATE doc_templates SET name = ?, data_json = ?, updated_by = ?, updated_name = ?, updated_at = datetime('now') WHERE id = ?")
      .run(name, JSON.stringify(data), req.user.id, req.user.full_name, before.id);
    writeAdminAudit(req, { action: 'update', entityType: 'document_template', entityId: before.id, before: { name: before.name }, after: { name } });
  })();
  res.json(templateDetail(readTemplate(req.params.id)));
});

/** Mẫu có sẵn: đưa về mẫu gốc. Mẫu tự thêm: xoá hẳn (phiếu đã lập vẫn còn vì mỗi phiếu giữ nội dung riêng). */
router.delete('/templates/:id', requireAdmin, (req, res) => {
  const before = readTemplate(req.params.id);
  db.transaction(() => {
    if (before.builtin_key) {
      db.prepare("UPDATE doc_templates SET name = ?, data_json = NULL, updated_by = ?, updated_name = ?, updated_at = datetime('now') WHERE id = ?")
        .run(BUILTIN_TEMPLATES[before.builtin_key]?.name || before.name, req.user.id, req.user.full_name, before.id);
    } else {
      db.prepare('UPDATE doc_forms SET template_id = NULL WHERE template_id = ?').run(before.id);
      db.prepare('DELETE FROM doc_templates WHERE id = ?').run(before.id);
    }
    writeAdminAudit(req, { action: before.builtin_key ? 'reset' : 'delete', entityType: 'document_template', entityId: before.id, before: { name: before.name } });
  })();
  res.json({ templates: listTemplates(), ...(before.builtin_key ? templateDetail(readTemplate(req.params.id)) : {}) });
});

/* ---------- Phiếu / hợp đồng đã lập ---------- */
const FORM_COLUMNS = 'id, template_id, template_name, layout, number, doc_date, party, total, version, created_by, created_name, updated_name, created_at, updated_at';
function readForm(rawId) {
  const id = toInteger(rawId, { min: 1 });
  const row = id ? db.prepare(`SELECT ${FORM_COLUMNS}, data_json FROM doc_forms WHERE id = ?`).get(id) : null;
  if (!row) throw new HttpError(404, 'Không tìm thấy phiếu này.');
  return row;
}
const mayDelete = (user, row) => user.role === 'admin' || row.created_by === user.id;
const formView = (user, { data_json, created_by, ...row }) => ({ ...row, can_delete: mayDelete(user, { created_by }), ...(data_json ? { data: readDocData(row.layout, JSON.parse(data_json)) } : {}) });
const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

router.get('/forms', (req, res) => {
  const limit = toInteger(req.query.limit, { min: 1, max: 100 }) ?? 30;
  const offset = toInteger(req.query.offset, { min: 0, max: 100000 }) ?? 0;
  const where = [];
  const params = [];
  const q = cleanText(req.query.q, 120);
  if (q) {
    // SQLite chỉ đổi hoa / thường cho chữ không dấu, nên so cả cột đã đổi sẵn bằng JavaScript (search_text).
    where.push("search_text LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(fold(q))}%`);
  }
  const template = toInteger(req.query.template, { min: 1 });
  if (template) { where.push('template_id = ?'); params.push(template); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM doc_forms ${clause}`).get(...params).n;
  const forms = db.prepare(`SELECT ${FORM_COLUMNS} FROM doc_forms ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ forms: forms.map((row) => formView(req.user, row)), total, limit, offset });
});
router.get('/forms/:id', (req, res) => res.json({ form: formView(req.user, readForm(req.params.id)) }));

/** Bỏ dấu, chữ thường — để tìm "cong ty abc" ra "Công ty ABC". */
const fold = (value) => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();

function readFormInput(body, layout) {
  const number = cleanText(body.number, 60);
  if (!number) throw new HttpError(400, layout === 'slip' ? 'Nhập số phiếu trước khi lưu.' : 'Nhập số văn bản trước khi lưu.', { number: 'Chưa nhập số.' });
  const data = readDocData(layout, body.data);
  if (layout === 'slip') data.rows = data.rows.filter((row) => row.name || row.quantity || row.price);
  const party = (layout === 'slip' ? data.receiver : data.fields.party) || '';
  // Thành tiền và tổng luôn tính lại ở máy chủ từ số lượng × đơn giá.
  return { number, data, party, date: body.doc_date, total: layout === 'slip' ? slipTotal(data) : null, search: fold(`${number} ${party}`) };
}
function assertFreeNumber(templateId, number, exceptId = 0) {
  const same = templateId ? db.prepare('SELECT id, party FROM doc_forms WHERE template_id = ? AND number = ? AND id <> ?').get(templateId, number, exceptId) : null;
  if (same) throw new HttpError(409, `Số ${number} đã dùng cho một phiếu khác${same.party ? ` (${same.party})` : ''}. Vui lòng nhập số khác.`, { number: 'Số này đã dùng.' });
}
const auditForm = (row) => ({ mau: row.template_name, so: row.number, ngay: row.doc_date, ben_nhan: row.party, tong: row.total });

router.post('/forms', (req, res) => {
  const template = readTemplate(req.body.template_id);
  const input = readFormInput(req.body, template.layout);
  const id = db.transaction(() => {
    assertFreeNumber(template.id, input.number);
    const created = db.prepare(`INSERT INTO doc_forms (template_id, template_name, layout, number, doc_date, party, total, search_text, data_json, created_by, created_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(template.id, template.name, template.layout, input.number, input.date, input.party, input.total, input.search, JSON.stringify(input.data), req.user.id, req.user.full_name).lastInsertRowid;
    writeAdminAudit(req, { action: 'create', entityType: 'document_form', entityId: created, after: { mau: template.name, so: input.number, ngay: input.date, ben_nhan: input.party, tong: input.total } });
    return created;
  })();
  res.status(201).json({ form: formView(req.user, readForm(String(id))) });
});

router.put('/forms/:id', (req, res) => {
  const before = readForm(req.params.id);
  const input = readFormInput(req.body, before.layout);
  db.transaction(() => {
    assertFreeNumber(before.template_id, input.number, before.id);
    // Hai người mở cùng một phiếu: người lưu sau được báo, không đè mất bản của người lưu trước.
    const saved = db.prepare(`UPDATE doc_forms SET number = ?, doc_date = ?, party = ?, total = ?, search_text = ?, data_json = ?, version = version + 1,
      updated_by = ?, updated_name = ?, updated_at = datetime('now') WHERE id = ? AND version = ?`)
      .run(input.number, input.date, input.party, input.total, input.search, JSON.stringify(input.data), req.user.id, req.user.full_name, before.id, Number(req.body.version));
    if (!saved.changes) throw new HttpError(409, 'Phiếu này vừa được người khác sửa. Mở lại phiếu để lấy bản mới nhất rồi sửa tiếp.');
    writeAdminAudit(req, { action: 'update', entityType: 'document_form', entityId: before.id, before: auditForm(before), after: { mau: before.template_name, so: input.number, ngay: input.date, ben_nhan: input.party, tong: input.total } });
  })();
  res.json({ form: formView(req.user, readForm(req.params.id)) });
});

router.delete('/forms/:id', (req, res) => {
  const before = readForm(req.params.id);
  if (!mayDelete(req.user, before)) throw new HttpError(403, 'Chỉ người lập phiếu hoặc chủ cửa hàng được xoá phiếu này.');
  db.transaction(() => {
    db.prepare('DELETE FROM doc_forms WHERE id = ?').run(before.id);
    writeAdminAudit(req, { action: 'delete', entityType: 'document_form', entityId: before.id, before: auditForm(before) });
  })();
  res.json({ ok: true });
});

/**
 * Lấy người nhận và hàng hoá từ một đơn hàng (DH…) hoặc hoá đơn quầy (HD…) để khỏi gõ lại vào phiếu. Vẫn cần đúng quyền
 * xem loại đơn đó. Giá là giá đã bán cho khách; không bao giờ trả giá vốn.
 */
router.get('/source/:code', (req, res) => {
  const match = /^(dh|hd)0*(\d{1,9})$/i.exec(String(req.params.code).trim());
  if (!match) throw new HttpError(400, 'Nhập mã đơn dạng DH000123 hoặc mã hoá đơn quầy dạng HD000123.');
  const online = match[1].toLowerCase() === 'dh';
  if (!can(req.user, online ? 'orders.view' : 'retail.sell')) throw new HttpError(403, 'Tài khoản của bạn chưa được xem loại đơn này.');
  const code = `${match[1].toUpperCase()}${match[2].padStart(6, '0')}`;
  const order = online
    ? db.prepare(`SELECT o.id, o.code, COALESCE(w.company, o.receiver_name) AS party, o.address, o.created_at FROM orders o
        LEFT JOIN wholesale_customers w ON w.id = o.wholesale_customer_id WHERE o.code = ?`).get(code)
    : db.prepare('SELECT id, code, customer_name AS party, customer_address AS address, created_at FROM retail_invoices WHERE code = ?').get(code);
  if (!order) throw new HttpError(404, `Không tìm thấy ${online ? 'đơn hàng' : 'hoá đơn'} ${code}.`);
  const items = online
    ? db.prepare('SELECT product_name AS name, unit, quantity, price FROM order_items WHERE order_id = ? ORDER BY id').all(order.id)
    : db.prepare('SELECT product_name AS name, unit, quantity, price FROM retail_invoice_items WHERE invoice_id = ? ORDER BY id').all(order.id);
  res.json({ code: order.code, party: order.party || '', address: order.address || '', created_at: order.created_at, items });
});

export default router;
