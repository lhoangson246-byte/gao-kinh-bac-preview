/**
 * Trang đầu Bảng tin (/bang-tin) theo thiết kế 14/12/2026: khung giới thiệu, dải con số, đối tác, khách hàng,
 * nhóm gạo chuyên dụng, giá hôm nay, lý do chọn, khung mời chat với Bé Gạo.
 *
 * Mọi chữ, số, ảnh sửa được ở Quản trị → Bảng tin → Trang bảng tin, lưu thành JSON trong app_settings
 * (khoá news_landing). Chưa sửa gì thì dùng nội dung mặc định bên dưới — do chủ cửa hàng cung cấp ngày 14/12/2026.
 * Số điện thoại / Zalo KHÔNG nằm ở đây: luôn lấy từ Cài đặt cửa hàng để chỉ phải đổi một chỗ.
 */
import db from './db.js';
import { HttpError, cleanImageUrl } from './validate.js';

const KEY = 'news_landing';
export const STAT_ICONS = ['years', 'partners', 'truck', 'clock', 'rice', 'star'];
export const CUSTOMER_KINDS = ['school', 'hotel', 'restaurant', 'company', 'kitchen', 'shop'];
export const SECTOR_ARTS = ['restaurant', 'charity', 'industrial', 'shop'];
export const REASON_ARTS = ['quote', 'truck', 'carry', 'phone', 'handshake', 'rice'];
export const SECTIONS = ['stats', 'partners', 'customers', 'sectors', 'prices', 'reasons', 'posts', 'cta'];

export const DEFAULT_LANDING = {
  seo: {
    title: 'Gạo Kinh Bắc: nhà phân phối gạo tại Bắc Ninh, giá gạo hôm nay',
    description: 'Gạo Kinh Bắc (Gạo Khánh Linh cũ) phục vụ 500+ doanh nghiệp, nhà hàng, khách sạn, cửa hàng và gia đình tại Bắc Ninh – Bắc Giang. Xem giá gạo hôm nay.',
  },
  hero: {
    title: 'Gạo Kinh Bắc',
    subtitle: '(Gạo Khánh Linh cũ) – Nhà phân phối gạo uy tín tại Bắc Ninh từ năm 2006',
    text: 'Thuộc Công ty CP Lương thực Lúa Vàng Châu Á. Hơn 20 năm kinh nghiệm, phục vụ 500+ doanh nghiệp, nhà hàng, khách sạn, cửa hàng và gia đình tại Bắc Ninh – Bắc Giang.',
    note: 'Đặt nhanh không cần tài khoản • Giao tận nơi • Kiểm tra hàng rồi mới thanh toán',
    image_url: '',
  },
  stats: {
    items: [
      { icon: 'years', value: '20+', label: 'Năm kinh nghiệm', note: 'Từ năm 2006' },
      { icon: 'partners', value: '500+', label: 'Đối tác doanh nghiệp', note: 'Nhà hàng, khách sạn, cửa hàng' },
      { icon: 'truck', value: '1.000+', label: 'Đơn giao mỗi tháng', note: 'Từ đơn gia đình đến đơn sỉ' },
      { icon: 'clock', value: '1 giờ', label: 'Báo giá siêu tốc', note: 'Trong giờ làm việc' },
    ],
  },
  partners: {
    title: 'Đối tác phân phối cấp 1',
    text: 'Nhà phân phối cấp 1 tại Bắc Ninh – Bắc Giang của các thương hiệu gạo lớn.',
    items: [
      { name: 'Cỏ May', note: 'Nhà phân phối cấp 1', image_url: '/products/co-may-thom-deo-vua-25kg-v1-480.webp' },
      { name: 'Khánh Vy', note: 'Nhà phân phối cấp 1', image_url: '/products/khanh-vy-thom-lai-mien-25kg-v1-480.webp' },
    ],
  },
  customers: {
    title: 'Khách hàng tiêu biểu',
    text: 'Gạo chuyên dụng cho từng mô hình: cơm văn phòng, bếp ăn công nghiệp, nhà hàng, trường học, đại lý bán lẻ.',
    items: [
      { name: 'Trường Chính trị Quân đội', kind: 'school', image_url: '' },
      { name: 'Khách sạn Phoenix', kind: 'hotel', image_url: '' },
      { name: 'Trường Mầm non Winton', kind: 'school', image_url: '' },
      { name: 'Công ty TNHH TM & DV Long Giang', kind: 'company', image_url: '' },
      { name: 'Công ty TNHH Kỹ thuật P&Q Vina Yên Phong', kind: 'company', image_url: '' },
    ],
  },
  sectors: {
    title: 'Gạo chuyên dụng & gạo từ thiện',
    items: [
      { art: 'restaurant', title: 'Nhà hàng – Khách sạn – Quán ăn', text: 'Tư vấn đúng loại gạo hợp món và ngân sách, giao vào tận kho bếp.', image_url: '' },
      { art: 'charity', title: 'Gạo từ thiện – Đi lễ – Công đoàn', text: 'Giá sỉ tận kho, đóng bao linh hoạt theo yêu cầu của đoàn thiện nguyện, công đoàn và khách đi lễ.', image_url: '' },
      { art: 'industrial', title: 'Bếp ăn công nghiệp – Doanh nghiệp', text: 'Nguồn hàng ổn định cho bếp ăn, cơm văn phòng, trường học; hỗ trợ công nợ linh hoạt.', image_url: '' },
    ],
  },
  prices: {
    title: 'Giá gạo hôm nay',
    text: 'Giá bán lẻ đang áp dụng trên web, giống giá tại cửa hàng.',
    wholesale: 'Giá buôn, giá sỉ: nhắn cửa hàng hoặc chat với Bé Gạo để được báo giá.',
    count: 8,
  },
  reasons: {
    title: '5 lý do chọn Gạo Kinh Bắc',
    items: [
      { art: 'quote', title: 'Báo giá siêu tốc trong 1 giờ làm việc', text: 'Tư vấn đúng loại gạo hợp nhu cầu và ngân sách; giá trên web đồng nhất với giá tại cửa hàng.' },
      { art: 'truck', title: 'Vận hành mạnh mẽ, 1.000+ đơn mỗi tháng', text: 'Phục vụ nhanh từ đơn lẻ gia đình đến đơn sỉ số lượng lớn tại Bắc Ninh.' },
      { art: 'carry', title: 'Xếp vác tận nơi, giao trong ngày', text: 'Đội bốc xếp khoẻ, nhiệt tình, giao gọn vào tận kho bếp của nhà hàng, doanh nghiệp.' },
      { art: 'phone', title: 'Đặt hàng dễ, không cần tài khoản', text: 'Đặt nhanh trên web, kiểm tra hàng thoải mái rồi mới thanh toán.' },
      { art: 'handshake', title: 'Đổi trả & công nợ linh hoạt', text: 'Đổi trả rõ ràng nếu giao không đúng chất lượng; hỗ trợ công nợ cho khách hợp tác lâu dài.' },
    ],
  },
  posts: { title: 'Bài viết mới' },
  cta: {
    title: 'Cần giá loại gạo nào? Hỏi Bé Gạo, có ngay!',
    text: 'Bé Gạo xem giá trên web, gợi ý gạo hợp bữa cơm nhà hay quán ăn và lên sẵn đơn cho mình. Cần giá sỉ, nhân viên trả lời trong 1 giờ làm việc.',
    image_url: '',
  },
  hidden: [],
};

/* ---------- Kiểm tra & chuẩn hoá ---------- */
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const image = (v, errors, key) => {
  if (!v) return '';
  const url = cleanImageUrl(v);
  if (!url || !(url.startsWith('/') || url.startsWith('https://'))) { errors[key] = 'Ảnh không hợp lệ.'; return ''; }
  return url;
};
const pick = (v, allowed) => (allowed.includes(v) ? v : allowed[0]);

/** Danh sách mục: bỏ dòng trống hoàn toàn, dòng có nội dung thì phải có tên. */
function items(list, section, max, nameKey, read, errors) {
  const out = [];
  (Array.isArray(list) ? list : []).slice(0, max).forEach((raw, i) => {
    const item = read(raw || {}, `${section}.${i}`);
    const filled = Object.entries(item).some(([k, v]) => v && !['icon', 'kind', 'art'].includes(k));
    if (!filled) return;
    if (!item[nameKey]) errors[`${section}.${i}.${nameKey}`] = 'Mục này chưa có tên.';
    out.push(item);
  });
  return out;
}

/** Nhận dữ liệu từ trang quản trị (hoặc từ database) → cấu trúc sạch; gom mọi lỗi vào `errors`. */
export function normalizeLanding(raw, errors = {}) {
  const d = DEFAULT_LANDING;
  const part = (key) => (raw && typeof raw[key] === 'object' && raw[key] ? raw[key] : d[key]);
  const [seo, hero, stats, partners, customers, sectors, prices, reasons, posts, cta] = ['seo', 'hero', 'stats', 'partners', 'customers', 'sectors', 'prices', 'reasons', 'posts', 'cta'].map(part);
  const result = {
    seo: { title: line(seo.title, 120), description: line(seo.description, 300) },
    hero: { title: line(hero.title, 60), subtitle: line(hero.subtitle, 160), text: line(hero.text, 500), note: line(hero.note, 160), image_url: image(hero.image_url, errors, 'hero.image_url') },
    stats: { items: items(stats.items, 'stats', 6, 'value', (x) => ({ icon: pick(x.icon, STAT_ICONS), value: line(x.value, 16), label: line(x.label, 60), note: line(x.note, 80) }), errors) },
    partners: {
      title: line(partners.title, 100), text: line(partners.text, 300),
      items: items(partners.items, 'partners', 20, 'name', (x, at) => ({ name: line(x.name, 80), note: line(x.note, 80), image_url: image(x.image_url, errors, `${at}.image_url`) }), errors),
    },
    customers: {
      title: line(customers.title, 100), text: line(customers.text, 300),
      items: items(customers.items, 'customers', 60, 'name', (x, at) => ({ name: line(x.name, 100), kind: pick(x.kind, CUSTOMER_KINDS), image_url: image(x.image_url, errors, `${at}.image_url`) }), errors),
    },
    sectors: {
      title: line(sectors.title, 100),
      items: items(sectors.items, 'sectors', 9, 'title', (x, at) => ({ art: pick(x.art, SECTOR_ARTS), title: line(x.title, 80), text: line(x.text, 240), image_url: image(x.image_url, errors, `${at}.image_url`) }), errors),
    },
    prices: {
      title: line(prices.title, 100), text: line(prices.text, 240), wholesale: line(prices.wholesale, 240),
      count: Math.min(30, Math.max(3, Math.round(Number(prices.count) || d.prices.count))),
    },
    reasons: {
      title: line(reasons.title, 100),
      items: items(reasons.items, 'reasons', 10, 'title', (x) => ({ art: pick(x.art, REASON_ARTS), title: line(x.title, 90), text: line(x.text, 240) }), errors),
    },
    posts: { title: line(posts.title, 100) },
    cta: { title: line(cta.title, 120), text: line(cta.text, 400), image_url: image(cta.image_url, errors, 'cta.image_url') },
    hidden: Array.isArray(raw?.hidden) ? SECTIONS.filter((s) => raw.hidden.includes(s)) : [],
  };
  if (!result.hero.title) errors['hero.title'] = 'Nhập tên hiện ở đầu trang.';
  if (!result.seo.title) result.seo.title = d.seo.title;
  if (!result.seo.description) result.seo.description = d.seo.description;
  return result;
}

export function readLanding() {
  const value = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(KEY)?.value;
  if (!value) return { ...normalizeLanding(DEFAULT_LANDING), customized: false };
  try { return { ...normalizeLanding(JSON.parse(value)), customized: true }; } catch { return { ...normalizeLanding(DEFAULT_LANDING), customized: false }; }
}

export function saveLanding(input) {
  const errors = {};
  const landing = normalizeLanding(input, errors);
  if (Object.keys(errors).length) throw new HttpError(400, 'Có mục chưa hợp lệ, xem dòng báo đỏ.', errors);
  db.prepare(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(KEY, JSON.stringify(landing));
  return landing;
}

export const resetLanding = () => db.prepare('DELETE FROM app_settings WHERE key = ?').run(KEY).changes;
