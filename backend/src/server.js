import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import settingsRoutes from './routes/settings.js';
import orderRoutes from './routes/orders.js';
import addressRoutes from './routes/addresses.js';
import adminRoutes from './routes/admin.js';
import retailRoutes from './routes/retail.js';
import customerRoutes from './routes/customers.js';
import pushRoutes from './routes/push.js';
import aboutRoutes from './routes/about.js';
import aboutAdminRoutes from './routes/about-admin.js';
import discountCodeRoutes from './routes/discount-codes-admin.js';
import staffRoutes from './routes/staff.js';
import deliveryRoutes from './routes/delivery.js';
import debtRoutes from './routes/debts.js';
import closingRoutes from './routes/closing.js';
import attendanceRoutes from './routes/attendance.js';
import wholesaleRoutes from './routes/wholesale.js';
import inventoryRoutes from './routes/inventory.js';
import priceRoutes from './routes/prices.js';
import customerProfileRoutes from './routes/customer-profiles.js';
import staffTaskRoutes from './routes/staff-tasks.js';
import chatRoutes from './routes/chat.js';
import { adminNews, publicNews } from './routes/news.js';
import { publicSupport, staffSupport } from './routes/support.js';
import seoRoutes from './seo.js';
import { HttpError } from './validate.js';
import imageRoutes from './routes/images.js';
import documentRoutes from './routes/documents.js';
import { trustedProxy, originAllowed, protectBrowserRequests } from './security.js';
import { createHash } from 'node:crypto';
import { phoneKey } from './validate.js';
import { ABUSE, honeypot } from './abuse.js';
import { rejectDefaultAdministrator } from './admin-security.js';

if (process.env.NODE_ENV === 'production') rejectDefaultAdministrator();

const app = express();

app.disable('x-powered-by');
// Khi chạy sau proxy (Railway, Render, Nginx…) cần bật để rate limit đọc đúng IP thật.
app.set('trust proxy', trustedProxy(process.env.TRUST_PROXY));

// Referrer-Policy "same-origin" (02/12/2026): không gửi địa chỉ trang ra web khác, nhưng trình duyệt gửi đúng Origin cho
// yêu cầu trên chính trang ("no-referrer" làm Firefox / Safari gửi Origin: null → bị chặn đặt hàng).
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, referrerPolicy: { policy: 'same-origin' } }));
app.use(protectBrowserRequests);
app.use(cors((req, callback) => callback(null, {
  origin: originAllowed(req, req.get('origin')), credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-Mode', 'X-CSRF-Protection'],
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
})));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const limiterOptions = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' },
};

// Giới hạn chặt cho đăng nhập và đăng ký để chống dò mật khẩu.
const authLimiter = rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 20 });
// Giới hạn rộng cho phần còn lại, đủ thoải mái cho người dùng bình thường.
// Chat với nhân viên hỏi tin mới vài giây một lần nên đếm riêng: nhiều máy quản trị dùng chung mạng cửa hàng không
// được làm cạn lượt của các chức năng khác.
const isSupportPoll = (req) => /^\/(admin\/support|support\/(sync|image))(\/|$)/i.test(req.path);
const apiLimiter = rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 600, skip: isSupportPoll });
const supportPollLimiter = rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 4000, skip: (req) => !isSupportPoll(req) });
// Chặn việc tạo đơn hàng liên tục bất thường.
const orderLimiter = rateLimit({ ...limiterOptions, windowMs: 60 * 60 * 1000, limit: 40 });

app.get('/api/health', (req, res) => res.json({ ok: true, name: 'Gạo Kinh Bắc API' }));
// Giờ chuẩn của máy chủ: trang khách dùng để tính giờ giao, phòng khi đồng hồ máy khách bị lệch.
app.get('/api/time', (req, res) => res.json({ now: new Date().toISOString() }));

app.use('/api', apiLimiter);
app.use('/api', supportPollLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
// Đăng ký: chặt hơn đăng nhập (mặc định 5 lần / giờ / IP), vì mỗi lần là một tài khoản mới + một bcrypt.
app.post('/api/auth/register', rateLimit({ ...limiterOptions, windowMs: 60 * 60 * 1000, limit: ABUSE.registerPerHour }));
// Ảnh chuyển khoản (tệp nhị phân, đi trước bộ đọc JSON): mặc định 6 lần / 15 phút / IP.
app.post('/api/orders/:id/transfer-proof', rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: ABUSE.transferProofPer15m }));
app.use('/api/auth/password', authLimiter);
// Ảnh gửi lên dưới dạng nhị phân, gắn trước express.json để bộ đọc JSON không nuốt mất.
app.use('/api', imageRoutes);
// Văn bản dài ở mục Giấy tờ (hợp đồng, bảng nhập từ Word / Excel) lớn hơn mức chung.
app.use('/api/admin/documents', express.json({ limit: '1mb' }));
// Bố cục bảng tin (cây phần tử), và ảnh khách gửi trong khung chat (đã thu nhỏ ở trình duyệt, gửi dạng base64).
app.use('/api/admin/news', express.json({ limit: '1mb' }));
app.use(['/api/chat', '/api/support', '/api/admin/support'], express.json({ limit: '2mb' }));
app.use(express.json({ limit: '100kb' }));
// Keep one account protected even when attempts arrive from different IPs.
const accountLimiter = rateLimit({
  ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 15,
  keyGenerator: (req) => {
    const input = req.body?.identifier ?? req.body?.phone ?? req.body?.email;
    const raw = typeof input === 'string' ? input.trim().toLowerCase() : '';
    return createHash('sha256').update(phoneKey(raw) || raw).digest('hex');
  },
});
app.use('/api/auth/login', accountLimiter);
// Bẫy bot: ô "website" ẩn trên form đăng ký / đặt hàng phải để trống.
app.post(['/api/auth/register', '/api/orders', '/api/orders/guest'], honeypot);
app.post('/api/orders', orderLimiter);
// Đặt hàng không cần tài khoản: chặt hơn, theo IP và theo số điện thoại người nhận,
// để một người không thể đặt hàng loạt đơn ảo giữ kho.
const guestOrderLimiter = rateLimit({ ...limiterOptions, windowMs: 60 * 60 * 1000, limit: 10 });
const guestPhoneLimiter = rateLimit({
  ...limiterOptions, windowMs: 60 * 60 * 1000, limit: 5,
  keyGenerator: (req) => {
    const raw = typeof req.body?.phone === 'string' ? req.body.phone : '';
    return createHash('sha256').update(`guest:${phoneKey(raw) || raw.trim()}`).digest('hex');
  },
});
app.post('/api/orders/guest', guestOrderLimiter, guestPhoneLimiter);
// Tra cứu đơn bằng SĐT + mã đơn: đủ cho khách xem lại nhiều lần, không đủ để dò đơn người khác.
// Mặc định 15 lần / 15 phút / IP: đủ cho khách xem lại, không đủ để quét dải số điện thoại.
app.post('/api/orders/track', rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: ABUSE.trackPer15m }));
// Thử mã giảm giá: đủ cho khách gõ sai vài lần, không đủ để dò mã.
app.post('/api/orders/discount-code', rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 30 }));
// Nút "Gửi thông báo thử nghiệm": đủ để thử vài lần, không đủ để spam máy chủ push.
app.post('/api/push/test', rateLimit({ ...limiterOptions, windowMs: 10 * 60 * 1000, limit: 10 }));
// Khung chat tư vấn: đủ cho khách hỏi chuyện thoải mái, không đủ để dùng máy chủ làm chatbot miễn phí.
app.post('/api/chat', rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 20 }));

// Chat với nhân viên: mở cuộc chat mới và gửi tin đều có giới hạn theo IP (cầu dao toàn hệ thống nằm trong support.js).
app.post('/api/support/threads', rateLimit({ ...limiterOptions, windowMs: 60 * 60 * 1000, limit: 8, skipFailedRequests: true }));
app.post('/api/support/messages', rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 60 }));

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/about', aboutRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin/customers', customerRoutes);
app.use('/api/admin/about', aboutAdminRoutes);
app.use('/api/admin/discount-codes', discountCodeRoutes);
app.use('/api/admin/staff', staffRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/debts', debtRoutes);
app.use('/api/admin/closing', closingRoutes);
app.use('/api/admin/wholesale', wholesaleRoutes);
app.use('/api/admin/inventory', inventoryRoutes);
app.use('/api/admin/prices', priceRoutes);
app.use('/api/admin/customer-profiles', customerProfileRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/staff-tasks', staffTaskRoutes);
app.use('/api/admin/support', staffSupport);
app.use('/api/admin/documents', documentRoutes);
// Bảng tin đứng trước /api/admin: nhân viên có quyền 'news.edit' vào được (bảng quyền của /api/admin chỉ cho chủ cửa hàng).
app.use('/api/admin/news', adminNews);
app.use('/api/admin', adminRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/retail', retailRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/news', publicNews);
app.use('/api/support', publicSupport);
// Bảng tin dựng sẵn cho máy tìm kiếm + sitemap.xml / robots.txt (vercel.json chuyển các đường dẫn này về hàm API).
app.use(['/bang-tin', '/sitemap.xml', '/robots.txt'], rateLimit({ ...limiterOptions, windowMs: 15 * 60 * 1000, limit: 300 }));
app.use(seoRoutes);

// Render preview deploys run the React app and API together. Keeping this
// opt-in means local development can continue to use Vite's dev server.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
const frontendIndex = path.join(frontendDist, 'index.html');
if (process.env.SERVE_FRONTEND === 'true' && fs.existsSync(frontendIndex)) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    return res.sendFile(frontendIndex);
  });
}

app.use((req, res) => res.status(404).json({ message: 'Không tìm thấy đường dẫn API.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, errors: err.errors });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Dữ liệu gửi lên quá lớn.' });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ message: 'Dữ liệu gửi lên không đọc được.' });
  }
  if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ message: 'Thông tin đã tồn tại. Vui lòng kiểm tra lại.' });
  }
  // Chỉ ghi log ở máy chủ, không trả chi tiết lỗi về cho trình duyệt.
  // Do not log request bodies, SQL values, cookies, or credentials.
  // Route và thông báo lỗi của driver (không chứa giá trị tham số) đủ để tìm ra
  // lỗi chỉ xảy ra trên Turso mà không cần chạy lại ở máy.
  console.error({
    event: 'request_error', method: req.method, path: req.path,
    name: err?.name, code: err?.code, message: String(err?.message || '').slice(0, 200),
  });
  res.status(500).json({ message: 'Lỗi máy chủ. Vui lòng thử lại.' });
});

export default app;

// Vercel imports the Express app as a function. The local server is only
// started when this file is run directly (npm start / npm run dev).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const PORT = process.env.PORT || 4000;
  const server = app.listen(PORT, () => {
    console.log(`API listening on port ${server.address().port}`);
    if (process.send) process.send({ port: server.address().port });
  });
}
