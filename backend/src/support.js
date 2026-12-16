/**
 * Chat với nhân viên chăm sóc khách hàng (14/12/2026).
 *
 * Khách bấm "Chat với nhân viên" trong khung chat mascot → tạo một cuộc trò chuyện (support_threads). Trình duyệt
 * khách giữ một mã bí mật; cơ sở dữ liệu chỉ lưu bản băm nên người xem được dữ liệu cũng không mở được chat của khách.
 * Nhân viên có quyền 'support.chat' (kế toán, chủ cửa hàng) trả lời trong trang quản trị.
 * Tên / số điện thoại là khách tự khai, chưa xác minh.
 */
import { createHash, randomBytes } from 'node:crypto';
import db from './db.js';
import { HttpError, cleanText, normalizePhone } from './validate.js';
import { limitSetting } from './abuse.js';
import { readChatImage } from './chat-image.js';

export const SUPPORT_LIMITS = { body: 1000, context: 4000, name: 60, messagesPerThread: 500, page: 100, imagesPerThread: 40 };
/** Cầu dao ảnh: số ảnh khách gửi trong 10 phút trên toàn hệ thống, và tổng dung lượng ảnh chat. */
const IMAGES_PER_10M = limitSetting('SUPPORT_IMAGES_PER_10M', 60, 2000);
const IMAGES_TOTAL_BYTES = limitSetting('SUPPORT_IMAGES_TOTAL_MB', 500, 5000) * 1024 * 1024;
/** Cầu dao toàn hệ thống: quá nhiều cuộc chat mới trong 10 phút (bot xoay IP) thì tạm dừng nhận thêm. */
const NEW_THREADS_PER_10M = limitSetting('SUPPORT_THREADS_PER_10M', 30, 1000);
const TOKEN = /^[a-f0-9]{48}$/;

const hash = (token) => createHash('sha256').update(token).digest('hex');
/** Tin nhắn nhiều dòng: giữ xuống dòng, bỏ ký tự điều khiển. */
export function cleanMessage(value, max = SUPPORT_LIMITS.body) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > max) throw new HttpError(400, `Tin nhắn tối đa ${max} ký tự.`);
  return text;
}

/** Thêm một tin (có thể kèm ảnh đã kiểm tra) và cập nhật mốc của cuộc chat. Gọi trong transaction. */
function insertMessage(threadId, { sender, body, staff = null, image = null }) {
  let imageId = null;
  if (image) {
    if (db.prepare('SELECT COUNT(*) AS n FROM support_images WHERE thread_id = ?').get(threadId).n >= SUPPORT_LIMITS.imagesPerThread) throw new HttpError(400, 'Cuộc trò chuyện này đã đủ số ảnh. Mình gửi tiếp bằng chữ giúp em ạ.');
    if (sender === 'customer' && db.prepare("SELECT COUNT(*) AS n FROM support_images WHERE created_at > datetime('now', '-10 minutes')").get().n >= IMAGES_PER_10M) throw new HttpError(429, 'Đang có nhiều ảnh gửi tới. Mình thử lại sau ít phút giúp em ạ.');
    if (Number(db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM support_images').get().n) + image.bytes.length > IMAGES_TOTAL_BYTES) throw new HttpError(400, 'Hiện chưa nhận thêm ảnh được. Mình gửi tiếp bằng chữ giúp em ạ.');
    imageId = Number(db.prepare('INSERT INTO support_images (thread_id, mime, size, bytes) VALUES (?, ?, ?, ?)').run(threadId, image.mime, image.bytes.length, image.bytes).lastInsertRowid);
  }
  const id = Number(db.prepare('INSERT INTO support_messages (thread_id, sender, staff_id, staff_name, body, image_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(threadId, sender, staff?.id ?? null, staff?.full_name ?? null, body, imageId).lastInsertRowid);
  if (sender === 'customer') {
    // Khách nhắn vào cuộc chat đã đóng thì mở lại.
    db.prepare("UPDATE support_threads SET last_message_id = ?, last_customer_id = ?, status = 'open', updated_at = datetime('now') WHERE id = ?").run(id, id, threadId);
  } else if (sender === 'staff') {
    // Trả lời nghĩa là đã đọc hết các tin trước đó.
    db.prepare("UPDATE support_threads SET last_message_id = ?, staff_read_id = ?, updated_at = datetime('now') WHERE id = ?").run(id, id, threadId);
  }
  return id;
}

export const readMessages = (threadId, after = 0) => db.prepare(`
  SELECT id, sender, staff_name, body, image_id, created_at FROM (
    SELECT id, sender, staff_name, body, image_id, created_at FROM support_messages WHERE thread_id = ? AND id > ? ORDER BY id DESC LIMIT ?
  ) ORDER BY id
`).all(threadId, after, SUPPORT_LIMITS.page);

/** Ảnh của đúng cuộc chat; gọi sau khi đã kiểm tra người xem có quyền vào cuộc chat đó. */
export function readImage(threadId, imageId) {
  const row = db.prepare('SELECT mime, bytes FROM support_images WHERE id = ? AND thread_id = ?').get(imageId, threadId);
  if (!row) throw new HttpError(404, 'Không tìm thấy ảnh.');
  return { mime: row.mime, bytes: Buffer.from(row.bytes) };
}

/* ---------- Phía khách ---------- */

export function openThread({ name, phone, message, context, image: rawImage }) {
  const errors = {};
  const customerName = cleanText(name, SUPPORT_LIMITS.name);
  if (!customerName || customerName.length < 2) errors.name = 'Mình cho em xin tên để nhân viên tiện xưng hô ạ.';
  const customerPhone = phone ? normalizePhone(phone) : '';
  if (phone && !customerPhone) errors.phone = 'Số điện thoại chưa đúng.';
  const body = cleanMessage(message);
  const image = readChatImage(rawImage);
  if (!body && !image) errors.message = 'Mình nhập câu hỏi giúp em ạ.';
  if (Object.keys(errors).length) throw new HttpError(400, 'Mình kiểm tra lại thông tin giúp em ạ.', errors);
  const shared = cleanMessage(context, SUPPORT_LIMITS.context);

  const recent = db.prepare("SELECT COUNT(*) AS n FROM support_threads WHERE created_at > datetime('now', '-10 minutes')").get().n;
  if (recent >= NEW_THREADS_PER_10M) {
    console.warn({ event: 'support_breaker', recent });
    throw new HttpError(429, 'Nhân viên đang nhận nhiều tin nhắn. Mình thử lại sau ít phút giúp em ạ.');
  }
  const token = randomBytes(24).toString('hex');
  const id = db.transaction(() => {
    const threadId = Number(db.prepare('INSERT INTO support_threads (token_hash, customer_name, customer_phone) VALUES (?, ?, ?)')
      .run(hash(token), customerName, customerPhone || null).lastInsertRowid);
    if (shared) insertMessage(threadId, { sender: 'context', body: shared });
    insertMessage(threadId, { sender: 'customer', body, image });
    return threadId;
  })();
  return { id, token };
}

/** Cuộc chat của đúng khách giữ mã bí mật; sai mã hay không có đều báo như nhau. */
export function customerThread(id, token) {
  const row = TOKEN.test(token || '') && db.prepare('SELECT id, status, last_customer_id, staff_read_id FROM support_threads WHERE id = ? AND token_hash = ?').get(id, hash(token));
  if (!row) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
  return row;
}

/**
 * Khách gửi thêm tin. Trả { id, notify }: notify = false khi khách vừa nhắn trong vòng một phút mà chưa ai đọc,
 * để gõ liền nhiều tin không làm điện thoại nhân viên kêu liên tục.
 */
export function addCustomerMessage(id, token, message, rawImage) {
  const body = cleanMessage(message);
  const image = readChatImage(rawImage);
  if (!body && !image) throw new HttpError(400, 'Mình nhập tin nhắn giúp em ạ.');
  return db.transaction(() => {
    const thread = customerThread(id, token);
    const total = db.prepare('SELECT COUNT(*) AS n FROM support_messages WHERE thread_id = ?').get(id).n;
    if (total >= SUPPORT_LIMITS.messagesPerThread) throw new HttpError(400, 'Cuộc trò chuyện đã quá dài. Mình bắt đầu cuộc mới giúp em ạ.');
    const waiting = thread.last_customer_id > thread.staff_read_id
      && db.prepare("SELECT 1 AS hit FROM support_messages WHERE id = ? AND created_at > datetime('now', '-60 seconds')").get(thread.last_customer_id);
    return { id: insertMessage(id, { sender: 'customer', body, image }), notify: !waiting };
  })();
}

/** Tin mới cho khách; không gửi lại phần trò chuyện với trợ lý (khách đã có trên máy). */
export function customerSync(id, token, after) {
  const thread = customerThread(id, token);
  return { status: thread.status, messages: readMessages(id, after).filter((m) => m.sender !== 'context') };
}

/* ---------- Phía nhân viên ---------- */

const THREAD_COLUMNS = `t.id, t.customer_name, t.customer_phone, t.status, t.last_message_id, t.last_customer_id, t.staff_read_id, t.created_at, t.updated_at,
  (SELECT CASE WHEN m.body = '' THEN '📷 Hình ảnh' ELSE m.body END FROM support_messages m WHERE m.id = t.last_message_id) AS last_body,
  (SELECT sender FROM support_messages m WHERE m.id = t.last_message_id) AS last_sender,
  (SELECT COUNT(*) FROM support_messages m WHERE m.thread_id = t.id AND m.sender = 'customer' AND m.id > t.staff_read_id) AS unread`;
const view = (row) => ({ ...row, last_body: String(row.last_body || '').slice(0, 140) });

/** Các cuộc chat có tin khách chưa ai đọc (trang quản trị hỏi vài giây một lần để bật cửa sổ chat). */
export const unreadThreads = () => db.prepare(`
  SELECT ${THREAD_COLUMNS} FROM support_threads t
  WHERE t.status = 'open' AND t.last_customer_id > t.staff_read_id ORDER BY t.last_customer_id DESC LIMIT 30
`).all().map(view);

export const listThreads = () => db.prepare(`
  SELECT ${THREAD_COLUMNS} FROM support_threads t ORDER BY (t.status = 'open') DESC, t.last_message_id DESC LIMIT 100
`).all().map(view);

export function staffThread(id) {
  const row = db.prepare(`SELECT ${THREAD_COLUMNS} FROM support_threads t WHERE t.id = ?`).get(id);
  if (!row) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
  return view(row);
}

export function addStaffMessage(id, staff, message, rawImage) {
  const body = cleanMessage(message);
  const image = readChatImage(rawImage);
  if (!body && !image) throw new HttpError(400, 'Nhập nội dung trả lời.');
  return db.transaction(() => {
    const thread = db.prepare('SELECT status FROM support_threads WHERE id = ?').get(id);
    if (!thread) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
    if (thread.status !== 'open') db.prepare("UPDATE support_threads SET status = 'open' WHERE id = ?").run(id);
    return insertMessage(id, { sender: 'staff', body, staff, image });
  })();
}

/** Đánh dấu đã đọc tới đúng tin nhân viên đang thấy (tin tới sau đó vẫn là chưa đọc). */
export function markRead(id, upTo) {
  db.prepare(`UPDATE support_threads SET staff_read_id = MIN(?, last_message_id) WHERE id = ? AND staff_read_id < ?`).run(upTo, id, upTo);
}

export function setStatus(id, status) {
  const done = db.prepare(`UPDATE support_threads SET status = ?, staff_read_id = CASE WHEN ? = 'closed' THEN last_message_id ELSE staff_read_id END,
    updated_at = datetime('now') WHERE id = ?`).run(status, status, id).changes;
  if (!done) throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
}
