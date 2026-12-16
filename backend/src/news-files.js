/**
 * Tệp đính kèm CÔNG KHAI trên bảng tin (16/12/2026): bảng giá PDF, catalogue… khách bấm tải về.
 * Để riêng với mục Giấy tờ nội bộ (doc_files): tệp nội bộ không bao giờ có đường dẫn công khai.
 * Tệp luôn gửi theo phần 3 MB vì hàm trên Vercel chỉ nhận / trả khoảng 4,5 MB mỗi lượt.
 */
import { createHash, randomBytes } from 'node:crypto';
import db from './db.js';
import { HttpError } from './validate.js';
import { EXTENSION, PART_BYTES, WRONG_TYPE, safeName, sniffFile } from './routes/documents.js';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL = 500 * 1024 * 1024;
const FILE_ID = /^[0-9a-f]{32}$/;
const partSize = (file, idx) => (idx < file.parts - 1 ? PART_BYTES : file.size - PART_BYTES * (file.parts - 1));
const drop = (id) => { db.prepare('DELETE FROM news_file_parts WHERE file_id = ?').run(id); db.prepare('DELETE FROM news_files WHERE id = ?').run(id); };

function find(id, ready) {
  const file = FILE_ID.test(id) ? db.prepare('SELECT id, file_name, mime, size, parts FROM news_files WHERE id = ? AND ready = ?').get(id, ready ? 1 : 0) : null;
  if (!file) throw new HttpError(404, 'Không tìm thấy tệp.');
  return file;
}

export function openFile({ file_name: rawName, size }) {
  const name = safeName(rawName);
  if (!/\.(docx?|xlsx?|pdf|jpe?g|png|webp)$/i.test(name)) throw new HttpError(400, WRONG_TYPE);
  if (size > MAX_BYTES) throw new HttpError(400, 'Tệp trên bảng tin tối đa 20 MB, để khách tải bằng điện thoại được nhanh.');
  const id = randomBytes(16).toString('hex');
  const parts = Math.ceil(size / PART_BYTES);
  db.transaction(() => {
    for (const old of db.prepare("SELECT id FROM news_files WHERE ready = 0 AND created_at < datetime('now', '-1 day')").all()) drop(old.id);
    const used = Number(db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM news_files').get().n);
    if (used + size > MAX_TOTAL) throw new HttpError(400, 'Đã hết chỗ chứa tệp bảng tin (500 MB).');
    db.prepare('INSERT INTO news_files (id, file_name, size, parts) VALUES (?, ?, ?, ?)').run(id, name, size, parts);
  })();
  return { id, parts, part_bytes: PART_BYTES };
}

export function putPart(id, rawIdx, buf) {
  const file = find(id, false);
  const idx = /^\d{1,2}$/.test(rawIdx) ? Number(rawIdx) : -1;
  if (idx < 0 || idx >= file.parts || !Buffer.isBuffer(buf) || buf.length !== partSize(file, idx)) throw new HttpError(400, 'Phần tệp gửi lên không đúng. Vui lòng tải lại từ đầu.');
  db.prepare('INSERT INTO news_file_parts (file_id, idx, bytes) VALUES (?, ?, ?) ON CONFLICT (file_id, idx) DO UPDATE SET bytes = excluded.bytes').run(id, idx, buf);
}

/** Đủ các phần thì nhận dạng ruột tệp rồi mới cho khách tải. Tệp đã có thì dùng lại bản cũ. */
export function finishFile(id) {
  const file = find(id, false);
  const parts = [];
  for (let idx = 0; idx < file.parts; idx += 1) {
    const part = db.prepare('SELECT bytes FROM news_file_parts WHERE file_id = ? AND idx = ?').get(id, idx);
    if (!part) throw new HttpError(400, 'Tệp gửi lên còn thiếu. Vui lòng tải lại.');
    parts.push(Buffer.from(part.bytes));
  }
  const whole = Buffer.concat(parts);
  const mime = sniffFile(whole, whole, file.file_name);
  if (!mime || whole.length !== file.size) { db.transaction(() => drop(id))(); throw new HttpError(400, WRONG_TYPE); }
  const sha256 = createHash('sha256').update(whole).digest('hex');
  const same = db.prepare('SELECT id, file_name, size, parts FROM news_files WHERE sha256 = ? AND ready = 1').get(sha256);
  db.transaction(() => {
    if (same) drop(id);
    else db.prepare('UPDATE news_files SET mime = ?, sha256 = ?, ready = 1 WHERE id = ?').run(mime, sha256, id);
  })();
  return same || { id, file_name: file.file_name, size: file.size, parts: file.parts };
}

/** Khách tải tệp: một phần thì lưu thẳng về máy, nhiều phần thì trình duyệt lấy từng phần rồi ghép. */
export function sendFile(res, id, idx = null) {
  const file = find(id, true);
  if (idx === null && file.parts > 1) throw new HttpError(400, 'Tệp lớn: mở trang Bảng tin rồi bấm tải về.');
  const part = db.prepare('SELECT bytes FROM news_file_parts WHERE file_id = ? AND idx = ?').get(id, idx === null ? 0 : idx);
  if (!part) throw new HttpError(404, 'Không tìm thấy tệp.');
  const extension = EXTENSION[file.mime] || 'bin';
  const name = encodeURIComponent(file.file_name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  res.set({
    'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
    'Content-Type': idx === null ? file.mime : 'application/octet-stream',
    'Content-Disposition': `attachment; filename="tep-dinh-kem.${extension}"; filename*=UTF-8''${name}`,
  });
  res.send(Buffer.from(part.bytes));
}
