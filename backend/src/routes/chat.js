import { Router } from 'express';
import { validateRoutes } from '../schemas.js';
import { HttpError } from '../validate.js';
import { CHAT_LIMITS, answer } from '../chat.js';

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
    if (!content) continue;
    if (!list.length && m.role !== 'user') continue;
    const prev = list[list.length - 1];
    if (prev && prev.role === m.role) prev.content = `${prev.content}\n${content}`;
    else list.push({ role: m.role, content });
  }
  const recent = list.slice(-CHAT_LIMITS.messages);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  const last = recent[recent.length - 1];
  if (!last || last.role !== 'user') throw new HttpError(400, 'Chưa có câu hỏi.');
  if (last.content.length > CHAT_LIMITS.userChars) throw new HttpError(400, `Câu hỏi tối đa ${CHAT_LIMITS.userChars} ký tự.`);
  return recent;
}

router.post('/', async (req, res) => {
  const history = cleanHistory(req.body.messages);
  const lang = ['vi', 'en', 'zh'].includes(req.body.lang) ? req.body.lang : 'vi';
  const result = await answer(history, lang);
  res.json(result);
});

export default router;
