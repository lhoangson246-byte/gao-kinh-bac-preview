import { Router } from 'express';
import { validateRoutes } from '../schemas.js';
import { HttpError } from '../validate.js';
import { CHAT_LIMITS, answer } from '../chat.js';
import { readChatImage } from '../chat-image.js';

/** /api/chat — khung chat tư vấn cho khách (không cần đăng nhập). Giới hạn lượt theo IP đặt ở server.js. */
const router = Router();
router.use(validateRoutes('chat'));

/**
 * Chuẩn hoá lịch sử khách gửi: bỏ câu chào của trợ lý ở đầu, gộp lượt cùng vai liền nhau, giữ các lượt gần nhất.
 * Lượt cuối phải là câu của khách.
 */
export function cleanHistory(messages) {
  const list = [];
  for (const m of messages) {
    const content = String(m.content).replace(/\s+\n/g, '\n').trim();
    const image = m.role === 'user' && m.image ? m.image : null;
    if (!content && !image) continue;
    if (!list.length && m.role !== 'user') continue;
    const prev = list[list.length - 1];
    if (prev && prev.role === m.role) { prev.content = [prev.content, content].filter(Boolean).join('\n'); if (image) prev.images = [...(prev.images || []), image]; }
    else list.push({ role: m.role, content, ...(image ? { images: [image] } : {}) });
  }
  const recent = list.slice(-CHAT_LIMITS.messages);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  const last = recent[recent.length - 1];
  if (!last || last.role !== 'user') throw new HttpError(400, 'Chưa có câu hỏi.');
  if (last.content.length > CHAT_LIMITS.userChars) throw new HttpError(400, `Câu hỏi tối đa ${CHAT_LIMITS.userChars} ký tự.`);
  // Chỉ xem hai ảnh mới nhất trong cuộc trò chuyện (mỗi ảnh đều tính phí với dịch vụ AI).
  let left = 2;
  for (const m of [...recent].reverse()) {
    const images = left > 0 ? (m.images || []).slice(-left).map(readChatImage) : [];
    left -= images.length;
    if (images.length) m.images = images; else { if (m.images && !m.content) m.content = '(đã gửi một ảnh)'; delete m.images; }
  }
  return recent;
}

router.post('/', async (req, res) => {
  const history = cleanHistory(req.body.messages);
  const lang = ['vi', 'en', 'zh'].includes(req.body.lang) ? req.body.lang : 'vi';
  const result = await answer(history, lang);
  res.json(result);
});

export default router;
