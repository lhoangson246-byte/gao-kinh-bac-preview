import { randomBytes } from 'node:crypto';

const production = process.env.NODE_ENV === 'production';
const configuredSecret = process.env.JWT_SECRET;
if (configuredSecret && (Buffer.byteLength(configuredSecret) < 32 || /gao_nha_minh_dev_secret|doi_chuoi_bi_mat|change.?me|dat_mat_khau/i.test(configuredSecret))) {
  throw new Error('JWT_SECRET must contain at least 32 bytes and must not be a sample value.');
}
if (production && !configuredSecret) throw new Error('JWT_SECRET is required in production.');
export const JWT_SECRET = configuredSecret || randomBytes(48).toString('hex');
/**
 * Duy trì đăng nhập cho tới khi người dùng tự bấm Đăng xuất (yêu cầu cửa hàng 21/10 và 24/10/2026).
 * Mỗi phiên sống 90 ngày và được gia hạn mỗi lần mở ứng dụng (POST /api/auth/refresh), nên chỉ
 * bị đăng xuất nếu 90 ngày liền không mở. Đăng xuất, đổi mật khẩu hay khoá tài khoản vẫn làm mọi
 * phiên mất hiệu lực ngay (session_version).
 */
export const SESSION_TTL = '90d';
export const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const JWT_OPTIONS = { algorithm: 'HS256', issuer: 'gao-shop', audience: 'gao-shop-api', expiresIn: SESSION_TTL };
export const COOKIE_NAME = production ? '__Host-gao_session' : 'gao_session';
export const COOKIE_OPTIONS = {
  httpOnly: true, secure: production, path: '/',
  sameSite: process.env.COOKIE_SAME_SITE === 'none' ? 'none' : 'lax',
};
if (COOKIE_OPTIONS.sameSite === 'none' && !production) throw new Error('Cross-site cookies require production HTTPS.');

export function sessionCookie(req) {
  const matches = (req.headers.cookie || '').split(';').map((v) => v.trim())
    .filter((v) => v.startsWith(`${COOKIE_NAME}=`));
  if (matches.length !== 1) return null;
  try { return decodeURIComponent(matches[0].slice(COOKIE_NAME.length + 1)); } catch { return null; }
}

export function deliverSession(req, res, user, token, status = 200) {
  if (req.get('x-session-mode') === 'cookie') {
    res.cookie(COOKIE_NAME, token, { ...COOKIE_OPTIONS, maxAge: SESSION_TTL_MS });
    return res.status(status).json({ user });
  }
  return res.status(status).json({ user, token });
}

export function trustedProxy(value, env = process.env) {
  // Vercel luôn đặt đúng một tầng proxy trước hàm serverless và tự viết lại
  // X-Forwarded-For/Proto. Không tin tầng đó thì req.protocol luôn là "http"
  // (trong khi trình duyệt gửi Origin "https://…") nên mọi yêu cầu ghi bị chặn,
  // và giới hạn tần suất gom tất cả khách vào chung một địa chỉ IP nội bộ.
  if (value === undefined || value === null || value === '') {
    return env.VERCEL || env.VERCEL_ENV ? 1 : false;
  }
  if (value === '0' || value === 'false') return false;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 10) {
    throw new Error('TRUST_PROXY must be 0/false or an explicit hop count from 1 to 10.');
  }
  return Number(value);
}

const origins = (process.env.CLIENT_ORIGIN || (production ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
  .split(',').map((v) => v.trim()).filter(Boolean);
for (const origin of origins) {
  const url = new URL(origin);
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) || (production && url.protocol !== 'https:')) {
    throw new Error('CLIENT_ORIGIN must list exact origins (HTTPS in production).');
  }
}
/**
 * true khi Origin trỏ về đúng tên miền đang phục vụ yêu cầu này.
 * So theo host chứ không so cả "giao thức://host": sau một proxy kết thúc TLS
 * (Vercel, Render, Nginx) thì req.protocol có thể là "http" trong khi trình
 * duyệt gửi Origin "https://…". Việc chống CSRF vẫn nguyên vẹn vì trang của
 * kẻ tấn công ở tên miền khác luôn gửi Origin với host khác.
 */
function sameHostOrigin(req, origin) {
  const host = req.get('host');
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * 02/12/2026: trang từng gửi "Referrer-Policy: no-referrer"; theo chuẩn Fetch, Firefox / Safari khi đó gửi "Origin: null"
 * cho yêu cầu POST ngay trên chính trang — máy chủ chặn nhầm nên khách KHÔNG ĐẶT HÀNG được. Sec-Fetch-Site do TRÌNH DUYỆT
 * tự gắn (trang ngoài và script trong trang không giả được): "same-origin" = yêu cầu đến từ chính trang của cửa hàng.
 * "Origin: null" từ iframe sandbox / file:// / trang khác thì Sec-Fetch-Site là "cross-site" / "none" nên vẫn bị chặn.
 */
const sameOriginFetch = (req) => req.get('sec-fetch-site') === 'same-origin';

export function originAllowed(req, origin) {
  return !origin || origins.includes(origin) || sameHostOrigin(req, origin) || (origin === 'null' && sameOriginFetch(req));
}

const ON_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Chặn sớm yêu cầu không đến từ trang web của cửa hàng (21/11/2026), trước khi chạm tới bcrypt hay cơ sở dữ liệu:
 *  - mọi yêu cầu ghi (POST / PUT / PATCH / DELETE) tới /api phải có header X-CSRF-Protection: 1 — trang web luôn
 *    gửi (frontend/src/api.js, sw.js); script tự động bắn thẳng API thường không có;
 *  - trên Vercel, yêu cầu ghi còn phải có header Origin đúng tên miền của cửa hàng (trình duyệt luôn gửi Origin
 *    với POST / PUT / PATCH / DELETE).
 * Header tự đặt cũng buộc trình duyệt ở trang lạ phải hỏi CORS trước, nên vẫn chống CSRF như trước.
 */
export function protectBrowserRequests(req, res, next) {
  const origin = req.get('origin');
  if (!originAllowed(req, origin)) return res.status(403).json({ message: 'Nguồn yêu cầu không được phép.' });
  if (!SAFE_METHODS.includes(req.method) && (req.path === '/api' || req.path.startsWith('/api/'))) {
    if (req.get('x-csrf-protection') !== '1') return res.status(403).json({ message: 'Yêu cầu thiếu bảo vệ CSRF.' });
    if (ON_VERCEL && (!origin || origin === 'null') && !sameOriginFetch(req)) return res.status(403).json({ message: 'Nguồn yêu cầu không được phép.' });
  }
  next();
}
