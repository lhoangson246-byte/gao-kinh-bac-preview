import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../permissions.js';
import { notifyCustomerChat } from '../push.js';
import { validateRoutes } from '../schemas.js';
import {
  addCustomerMessage, addStaffMessage, customerSync, customerThread, listThreads, markRead, openThread, readImage, readMessages, setStatus,
  staffThread, unreadThreads,
} from '../support.js';

/**
 * /api/support — khách chat với nhân viên, không cần đăng nhập. Mã bí mật của cuộc chat luôn nằm trong phần thân
 * yêu cầu (không nằm trên đường dẫn) nên không lọt vào nhật ký máy chủ. Giới hạn lượt theo IP đặt ở server.js.
 */
export const publicSupport = Router();
publicSupport.use(validateRoutes('support'));

publicSupport.post('/threads', async (req, res) => {
  const thread = openThread(req.body);
  await notifyCustomerChat(thread.id);
  res.status(201).json({ ...thread, ...customerSync(thread.id, thread.token, 0) });
});
publicSupport.post('/messages', async (req, res) => {
  const { id, token, message, image, after = 0 } = req.body;
  const added = addCustomerMessage(id, token, message, image);
  if (added.notify) await notifyCustomerChat(id);
  res.status(201).json(customerSync(id, token, after));
});
const sendImage = (res, image) => res.set({ 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).type(image.mime).send(image.bytes);
/** Ảnh trong cuộc chat: POST vì mã bí mật nằm trong thân yêu cầu. */
publicSupport.post('/image', (req, res) => {
  const { id, token, image_id: imageId } = req.body;
  sendImage(res, readImage(customerThread(id, token).id, imageId));
});
publicSupport.post('/sync', (req, res) => {
  const { id, token, after = 0 } = req.body;
  res.json(customerSync(id, token, after));
});

/** /api/admin/support — nhân viên có quyền "Chat với khách" (kế toán) và chủ cửa hàng. */
export const staffSupport = Router();
staffSupport.use(requireAuth, requirePermission('support.chat'));
staffSupport.use(validateRoutes('support-admin'));

staffSupport.get('/unread', (req, res) => res.json({ threads: unreadThreads() }));
staffSupport.get('/threads', (req, res) => res.json({ threads: listThreads() }));
staffSupport.get('/threads/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ thread: staffThread(id), messages: readMessages(id, Number(req.query.after) || 0) });
});
staffSupport.get('/threads/:id/images/:image', (req, res) => sendImage(res, readImage(Number(req.params.id), Number(req.params.image))));
staffSupport.post('/threads/:id/messages', (req, res) => {
  const id = Number(req.params.id);
  addStaffMessage(id, req.user, req.body.message, req.body.image);
  res.status(201).json({ thread: staffThread(id), messages: readMessages(id, Number(req.body.after) || 0) });
});
staffSupport.post('/threads/:id/read', (req, res) => {
  const id = Number(req.params.id);
  markRead(id, Number(req.body.up_to));
  res.json({ thread: staffThread(id) });
});
staffSupport.post('/threads/:id/status', (req, res) => {
  const id = Number(req.params.id);
  setStatus(id, req.body.status);
  res.json({ thread: staffThread(id) });
});
