import { z } from 'zod';
import { HttpError, cleanImageUrl } from './validate.js';
import {
  LIMITS, ORDER_STATUSES, RETAIL_DISCOUNT_MAX_PERCENT, PRODUCT_CATEGORY_CODES, CATALOG_GROUP_CODES,
  CUSTOMER_SEGMENT_CODES, DELIVERY_SLOT_CODES,
} from './constants.js';
const deliverySlot = z.enum([...DELIVERY_SLOT_CODES, '']).nullable().optional();

const obj = (shape) => z.strictObject(shape);
const text = (max) => z.string().max(max).refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v));
const optionalText = (max) => text(max).nullable().optional();
const integer = (min, max = Number.MAX_SAFE_INTEGER) => z.union([
  z.number().int().min(min).max(max),
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max)),
]);
const id = integer(1);
// Số có thể lẻ (phần trăm giảm, khối lượng kg). Nhận cả chuỗi từ ô nhập.
const decimal = (min, max) => z.union([
  z.number().min(min).max(max),
  z.string().regex(/^\d+(?:[.,]\d+)?$/).transform((v) => Number(v.replace(',', '.'))).pipe(z.number().min(min).max(max)),
]);
const flag = z.union([z.boolean(), z.literal(0), z.literal(1)]);
// Mật khẩu khách: tối thiểu 8 ký tự (24/10/2026 — 12 ký tự khách khó nhớ). Chặn vài mật khẩu
// ai cũng đoán được. Đăng nhập vẫn có giới hạn số lần thử theo IP và theo tài khoản.
export const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '88888888', '66666666',
  'abcd1234', '12345678a', 'a12345678', 'password', 'password1', 'qwerty123', 'matkhau123', 'iloveyou',
]);
export const newPassword = z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự.')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF-8.')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'Mật khẩu quá dễ đoán. Vui lòng chọn mật khẩu khác.');
// Tài khoản quản trị sửa được giá, kho và đơn hàng nên vẫn cần tối thiểu 12 ký tự.
export const adminPassword = newPassword.refine((v) => v.length >= 12, 'Mật khẩu quản trị tối thiểu 12 ký tự.');
const loginPassword = z.string().min(1).refine((v) => Buffer.byteLength(v, 'utf8') <= 72);
const name = text(LIMITS.name);
// Ảnh trong khung chat: base64, trình duyệt đã thu nhỏ; ruột ảnh kiểm tra lại trong chat-image.js.
const chatImage = z.string().max(1_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const phone = optionalText(LIMITS.phone);
const note = optionalText(LIMITS.note);
const line = obj({ product_id: id, quantity: integer(1, LIMITS.quantityPerLine) });
const lines = z.array(line).max(LIMITS.linesPerOrder);
// Đơn nhân viên nhập: khách buôn được ghi giá riêng từng dòng (máy chủ chỉ nhận giá này cho khách buôn).
const manualLines = z.array(obj({ product_id: id, quantity: integer(1, LIMITS.quantityPerLine), price: integer(1, LIMITS.price).nullable().optional() }))
  .max(LIMITS.linesPerOrder);
const retailLines = z.array(obj({ product_id: id, quantity: integer(1, 500) })).max(60);
const address = {
  label: optionalText(40), receiver_name: name, phone: text(LIMITS.phone),
  address: text(LIMITS.address), is_default: flag.optional(),
  // Vị trí khách tự ghim (không bắt buộc); null để bỏ vị trí đã ghim.
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  location_accuracy: z.number().min(0).max(100_000).nullable().optional(),
};
const product = {
  name, price: integer(1, LIMITS.price), stock: integer(0, LIMITS.stock).or(z.literal('')).nullable().optional(),
  unit: optionalText(LIMITS.unit), origin: optionalText(LIMITS.origin), description: optionalText(LIMITS.description),
  image_url: optionalText(LIMITS.imageUrl).refine((v) => !v || cleanImageUrl(v) !== null),
  cost_price: integer(0, LIMITS.price).or(z.literal('')).nullable().optional(), is_active: flag.optional(),
  weight_kg: decimal(0, 1000).or(z.literal('')).nullable().optional(),
  category: z.enum(PRODUCT_CATEGORY_CODES).optional(),
  original_price: integer(0, LIMITS.price).or(z.literal('')).nullable().optional(),
  points_per_unit: integer(0, 10_000).or(z.literal('')).nullable().optional(),
  is_reward: flag.optional(),
  group_ids: z.array(id).max(30).optional(),
  sku: optionalText(30),
};
const day = text(10).regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
});
const page = { limit: integer(1, 100).optional(), offset: integer(0, 100000).optional() };
const empty = obj({});
const routes = [];
const add = (group, method, path, body = empty, query = empty) => routes.push({ group, method, path, body, query });
add('auth', 'POST', /^\/register\/?$/, obj({
  full_name: name, email: optionalText(LIMITS.email), phone, password: newPassword,
  // Gắn đơn vừa đặt không cần tài khoản vào tài khoản mới (mã bí mật trình duyệt nhận khi đặt).
  guest_order: obj({ id, token: z.string().regex(/^[a-f0-9]{48}$/) }).optional(),
}));
add('auth', 'POST', /^\/login\/?$/, obj({ identifier: optionalText(LIMITS.email), email: optionalText(LIMITS.email), phone, password: loginPassword }));
add('auth', 'GET', /^\/me\/?$/);
add('auth', 'PUT', /^\/me\/?$/, obj({ full_name: name.optional(), phone, address: optionalText(LIMITS.address) }));
add('auth', 'POST', /^\/logout\/?$/);
add('auth', 'POST', /^\/refresh\/?$/);
add('auth', 'PUT', /^\/password\/?$/, obj({ current_password: loginPassword, password: newPassword }));
add('products', 'GET', /^\/?$/, empty, obj({
  q: text(LIMITS.name).optional(), in_stock: z.enum(['0', '1']).optional(),
  // Bộ lọc tự tính (giam-gia) hoặc mã nhóm cửa hàng tạo (chữ thường, số, gạch nối).
  group: text(40).regex(/^[a-z0-9-]+$/).optional(),
}));
add('products', 'GET', /^\/groups\/?$/);
add('products', 'GET', /^\/[^/]+\/?$/);
add('addresses', 'GET', /^\/?$/);
add('addresses', 'POST', /^\/?$/, obj(address));
add('addresses', 'PUT', /^\/[^/]+\/?$/, obj(address));
add('addresses', 'PATCH', /^\/[^/]+\/default\/?$/);
add('addresses', 'DELETE', /^\/[^/]+\/?$/);
add('orders', 'POST', /^\/?$/, obj({
  address_id: id.nullable().optional(), receiver_name: name.optional(), phone,
  address: optionalText(LIMITS.address), delivery_area: z.literal('bac-ninh'),
  delivery_slot: deliverySlot, note,
  payment_method: z.enum(['cod', 'bank']).optional(), items: lines.min(1),
  voucher_count: integer(0, 20).optional(), rewards: z.array(line).max(LIMITS.linesPerOrder).optional(),
  promo_gift: z.enum(['nep', 'lut']).optional(),
  discount_code: z.string().max(40).nullable().optional(),
}));
add('guest-orders', 'POST', /^\/guest\/?$/, obj({
  receiver_name: name, phone: text(LIMITS.phone), address: text(LIMITS.address),
  delivery_area: z.literal('bac-ninh'),
  delivery_slot: deliverySlot, note,
  payment_method: z.enum(['cod', 'bank']).optional(), items: lines.min(1),
  latitude: address.latitude, longitude: address.longitude, location_accuracy: address.location_accuracy,
  promo_gift: z.enum(['nep', 'lut']).optional(),
  discount_code: z.string().max(40).nullable().optional(),
}));
add('guest-orders', 'POST', /^\/discount-code\/?$/, obj({ code: z.string().max(40), subtotal: integer(0).optional() }));
add('guest-orders', 'POST', /^\/track\/?$/, obj({ phone: text(LIMITS.phone), code: optionalText(20) }));
add('orders', 'GET', /^\/?$/);
add('orders', 'GET', /^\/[^/]+\/?$/);
add('orders', 'PATCH', /^\/[^/]+\/cancel\/?$/);
add('customers', 'GET', /^\/?$/, empty, obj({
  ...page, q: text(60).optional(), locked: z.enum(['0', '1']).optional(),
  segment: z.enum(CUSTOMER_SEGMENT_CODES).optional(),
}));
add('customers', 'PATCH', /^\/[^/]+\/segment\/?$/, obj({ segment: z.enum(CUSTOMER_SEGMENT_CODES) }));
add('customers', 'GET', /^\/[^/]+\/?$/);
add('customers', 'POST', /^\/[^/]+\/reset-password\/?$/, obj({ password: newPassword }));
add('customers', 'PATCH', /^\/[^/]+\/lock\/?$/, obj({ is_locked: flag }));
add('customers', 'PUT', /^\/[^/]+\/?$/, obj({ full_name: name }));
add('customers', 'DELETE', /^\/[^/]+\/?$/);
add('admin', 'GET', /^\/orders\/?$/, empty, obj({
  limit: integer(1, 300).optional(), offset: page.offset, status: z.enum(ORDER_STATUSES).optional(), transfer: z.enum(['pending']).optional(),
  from: day.optional(), to: day.optional(),
}));
add('admin', 'POST', /^\/orders\/?$/, obj({
  receiver_name: name, phone: text(LIMITS.phone), home_delivery: z.boolean().optional(),
  // Ô địa chỉ nhận cả link Google Maps dán thẳng vào (máy chủ tách link ra), nên cho dài hơn địa chỉ thường.
  address: optionalText(2000),
  delivery_slot: deliverySlot, note, payment_method: z.enum(['cod', 'bank']).optional(),
  items: manualLines.min(1), discount_code: z.string().max(40).nullable().optional(), shipper_id: id.nullable().optional(),
  customer_type: z.enum(['retail', 'wholesale']).optional(), wholesale_customer_id: id.nullable().optional(),
  map_url: optionalText(2000),
  // Kho xuất hàng của đơn khách buôn (bỏ trống = Cửa hàng Nguyễn Cao).
  warehouse: z.enum(['KH_NC', 'KH_BS']).optional(),
}));
// Khách buôn.
const wholesaleBody = {
  company: optionalText(160), contact_name: optionalText(LIMITS.name), phone: optionalText(LIMITS.phone),
  address: optionalText(2000), note: optionalText(300), password: newPassword.optional(), is_active: flag.optional(),
  map_url: optionalText(2000),
  // Gạo hay đặt kèm giá cố định, lưu cùng lúc với thông tin khách (giá null = bỏ giá riêng).
  prices: z.array(obj({ product_id: id, price: z.union([integer(1, LIMITS.price), z.literal(''), z.null()]) })).max(1000).optional(),
};
add('wholesale', 'GET', /^\/?$/, empty, obj({ q: z.string().max(60).optional(), all: z.enum(['0', '1']).optional() }));
add('wholesale', 'GET', /^\/[^/]+\/orders\/?$/);
add('wholesale', 'GET', /^\/[^/]+\/?$/);
add('wholesale', 'POST', /^\/?$/, obj(wholesaleBody));
add('wholesale', 'PUT', /^\/[^/]+\/prices\/?$/, obj({
  prices: z.array(obj({ product_id: id, price: z.union([integer(1, LIMITS.price), z.literal(''), z.null()]) })).max(1000),
}));
add('wholesale', 'PUT', /^\/[^/]+\/?$/, obj(wholesaleBody));
add('admin', 'PATCH', /^\/orders\/[^/]+\/status\/?$/, obj({ status: z.enum(ORDER_STATUSES) }));
add('admin', 'PATCH', /^\/orders\/[^/]+\/shipper\/?$/, obj({ shipper_id: id.nullable() }));
// Gom đơn và lộ trình giao từ Kho Bồ Sơn (20/11/2026).
add('admin', 'GET', /^\/routes\/?$/, empty, obj({ radius: z.enum(['1', '2', '3', '5']).optional(), split: z.enum(['0', '1']).optional() }));
add('admin', 'GET', /^\/dispatch\/?$/);
add('admin', 'POST', /^\/orders\/locate\/?$/);
add('admin', 'POST', /^\/routes\/assign\/?$/, obj({ order_ids: z.array(id).min(1).max(20), shipper_id: id }));
add('admin', 'PATCH', /^\/orders\/[^/]+\/location\/?$/, obj({ map_url: text(2000) }));
add('admin', 'PATCH', /^\/orders\/[^/]+\/transfer\/?$/, obj({ confirmed: z.literal(true) }));
add('admin', 'GET', /^\/shippers\/?$/);
add('admin', 'GET', /^\/(products|stats)\/?$/);
add('admin', 'GET', /^\/orders\/latest\/?$/);
add('admin', 'GET', /^\/groups\/?$/);
add('admin', 'POST', /^\/groups\/?$/, obj({ name: text(60) }));
add('admin', 'POST', /^\/groups\/reorder\/?$/, obj({ ids: z.array(id).min(1).max(30) }));
add('admin', 'POST', /^\/groups\/[^/]+\/order\/?$/, obj({ product_ids: z.array(id).min(1).max(500) }));
add('admin', 'PUT', /^\/groups\/[^/]+\/?$/, obj({
  name: text(60).optional(), is_active: flag.optional(), product_ids: z.array(id).max(500).optional(),
}));
add('admin', 'DELETE', /^\/groups\/[^/]+\/?$/);
const bannerUrl = text(LIMITS.imageUrl).refine((v) => !v || cleanImageUrl(v) !== null);
add('admin', 'PUT', /^\/settings\/storefront\/?$/, obj({
  banner_images: z.array(bannerUrl).max(6).optional(),
  banner_image_url: bannerUrl.nullable().optional(),
  contact_phone: optionalText(LIMITS.phone),
  zalo_phone: optionalText(LIMITS.phone),
  contact_email: optionalText(LIMITS.email),
  bank_qr_url: bannerUrl.nullable().optional(),
  branches: z.array(obj({
    name: optionalText(80), address: optionalText(LIMITS.address), phone: optionalText(LIMITS.phone),
  })).max(5).optional(),
}));
add('admin', 'POST', /^\/products\/?$/, obj(product));
add('admin', 'POST', /^\/products\/order\/?$/, obj({ ids: z.array(id).min(1).max(2000) }));
add('admin', 'PUT', /^\/products\/[^/]+\/?$/, obj(product).partial());
add('admin', 'DELETE', /^\/products\/[^/]+\/?$/);
add('admin', 'DELETE', /^\/products\/[^/]+\/permanent\/?$/);
add('admin', 'GET', /^\/settings\/business\/?$/);
add('admin', 'PUT', /^\/settings\/business\/?$/, obj({
  invoice: obj({
    company: z.string().max(200), company_short: z.string().max(200).optional(), tax_code: z.string().max(60).optional(), address1: z.string().max(300), address2: z.string().max(300).optional(),
    phones: z.string().max(200), bank_name: z.string().max(100), bank_number: z.string().max(40), bank_holder: z.string().max(200),
    vat_percent: z.number().int().min(0).max(10).optional(),
  }).optional(),
  notices: z.array(obj({
    kind: z.enum(['holiday', 'maintenance']), title: z.string().max(200).optional(), start: z.string().max(10), end: z.string().max(10),
    reopen: z.string().max(10).nullable().optional(), show_from: z.string().max(10).nullable().optional(), note: z.string().max(400).optional(),
  })).max(20).optional(),
  bank_qr_url: z.string().max(LIMITS.imageUrl).nullable().optional(),
  maps_api_key: z.string().max(100).nullable().optional(),
  // Đồng bộ chấm công sang Google Sheet (01/12/2026): đường dẫn ứng dụng web Apps Script; true = tạo mã bí mật mới.
  sheets_url: z.string().max(300).nullable().optional(),
  sheets_new_secret: z.boolean().optional(),
}));
add('admin', 'POST', /^\/orders\/[^/]+\/returns\/?$/, obj({
  return_type: z.enum(['return', 'exchange']), reason: text(LIMITS.note), note,
  refund_amount: z.union([integer(0, 10_000_000_000), z.literal('')]).nullable().optional(),
  refund_method: z.enum(['cash', 'transfer']).optional(), restock: z.boolean().optional(), warehouse: z.enum(['KH_BS', 'KH_NC']).optional(),
  items: z.array(obj({ order_item_id: id, quantity: integer(0, 100000) })).min(1).max(100),
}));
add('admin', 'POST', /^\/products\/[^/]+\/stock\/?$/, obj({ quantity: integer(1, 100000), cost_price: product.cost_price, note }));
add('admin', 'GET', /^\/products\/[^/]+\/stock\/?$/);
add('admin', 'GET', /^\/(stock-entries|activity)\/?$/, empty, obj({ limit: page.limit }));
add('admin', 'GET', /^\/(revenue|export\/orders)\/?$/, empty, obj({
  period: z.enum(['day', 'month', 'range']).optional(), date: day.optional(),
  month: text(7).regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), from: day.optional(), to: day.optional(),
  status: z.enum(ORDER_STATUSES).optional(),
}));
add('retail', 'GET', /^\/(policy|stats)\/?$/);
add('retail', 'GET', /^\/customers\/?$/, empty, obj({ phone: text(LIMITS.phone) }));
add('retail', 'POST', /^\/customers\/account\/?$/, obj({ phone: text(LIMITS.phone), full_name: name, password: newPassword }));
add('retail', 'PUT', /^\/customers\/[^/]+\/?$/, obj({
  full_name: name.optional(), note, segment: z.enum(CUSTOMER_SEGMENT_CODES).optional(),
}));
add('retail', 'POST', /^\/invoices\/?$/, obj({ phone, full_name: name.optional(), customer_address: optionalText(LIMITS.address), items: retailLines.optional(), rewards: retailLines.optional(), voucher_count: integer(0, 20).optional(), promo_gift: z.enum(['nep', 'lut']).optional(), payment_method: z.enum(['cash', 'transfer']).optional(), note,
  discount_percent: decimal(0, RETAIL_DISCOUNT_MAX_PERCENT).or(z.literal('')).nullable().optional() }));
add('retail', 'GET', /^\/invoices\/?$/, empty, obj({ ...page, q: text(60).optional(), from: day.optional(), to: day.optional() }));
add('retail', 'GET', /^\/invoices\/[^/]+\/?$/);
add('retail', 'GET', /^\/returns\/?$/, empty, obj({ limit: page.limit }));
add('retail', 'POST', /^\/returns\/?$/, obj({
  invoice_id: id, return_type: z.enum(['return', 'exchange']), reason: text(LIMITS.note), note,
  refund_amount: integer(0).or(z.literal('')).nullable().optional(), refund_method: z.enum(['cash', 'transfer', 'none']).optional(),
  items: z.array(obj({ invoice_item_id: id, quantity: integer(1, 500) })).min(1).max(60),
}));

// Thông báo đẩy: endpoint và khoá do trình duyệt cấp; máy chủ còn kiểm tra kỹ hơn ở routes/push.js.
const pushEndpoint = text(1024).regex(/^https?:\/\//);
const base64Url = (min, max) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/);
add('push', 'GET', /^\/config\/?$/);
add('push', 'POST', /^\/subscribe\/?$/, obj({
  endpoint: pushEndpoint,
  keys: obj({ p256dh: base64Url(80, 100), auth: base64Url(16, 32) }),
  old_endpoint: pushEndpoint.nullable().optional(),
  // PushSubscription.toJSON() có thêm expirationTime; nhận và bỏ qua.
  expirationTime: z.number().nullable().optional(),
}));
add('push', 'DELETE', /^\/unsubscribe\/?$/, obj({ endpoint: pushEndpoint }));
add('push', 'POST', /^\/test\/?$/, obj({ endpoint: pushEndpoint.nullable().optional() }));

// Trang "Về chúng tôi" (quản trị). Kiểm tra kỹ hơn (độ dài, ảnh, ngày) ở routes/about-admin.js.
const aboutDoc = {
  title: text(120).optional(), category: z.enum(['attp', 'cong-bo', 'khac']).optional(),
  image_url: optionalText(LIMITS.imageUrl), note: optionalText(300), is_visible: flag.optional(),
};
const aboutReview = {
  customer_name: optionalText(80), content: z.string().max(2000).optional(),
  score: integer(1, 6).or(z.literal('')).nullable().optional(), review_date: z.string().max(10).nullable().optional(),
  is_visible: flag.optional(),
};
add('about-admin', 'GET', /^\/?$/);
add('about-admin', 'PUT', /^\/intro\/?$/, obj({ intro: z.string().max(3000) }));
add('about-admin', 'POST', /^\/documents\/?$/, obj(aboutDoc));
add('about-admin', 'POST', /^\/documents\/reorder\/?$/, obj({ ids: z.array(id).max(200) }));
add('about-admin', 'PUT', /^\/documents\/[^/]+\/?$/, obj(aboutDoc));
add('about-admin', 'DELETE', /^\/documents\/[^/]+\/?$/);
add('about-admin', 'POST', /^\/reviews\/?$/, obj(aboutReview));
add('about-admin', 'PUT', /^\/reviews\/[^/]+\/?$/, obj(aboutReview));
add('about-admin', 'DELETE', /^\/reviews\/[^/]+\/?$/);

// Mã giảm giá (chủ cửa hàng). Kiểm tra kỹ hơn ở routes/discount-codes-admin.js.
const discountCode = {
  code: z.string().max(40).optional(), amount: integer(0, 100_000_000).or(z.literal('')).optional(),
  starts_on: z.string().max(10).nullable().optional(), ends_on: z.string().max(10).nullable().optional(),
  min_subtotal: integer(0, 100_000_000).or(z.literal('')).nullable().optional(),
  per_phone_limit: integer(0, 100_000_000).or(z.literal('')).nullable().optional(),
  max_uses: integer(0, 100_000_000).or(z.literal('')).nullable().optional(),
  is_active: flag.optional(), note: optionalText(200),
};
add('discount-codes', 'GET', /^\/?$/);
add('discount-codes', 'POST', /^\/?$/, obj(discountCode));
add('discount-codes', 'PUT', /^\/[^/]+\/?$/, obj(discountCode));

// Tài khoản nhân viên (chỉ chủ cửa hàng). Kiểm tra kỹ hơn ở routes/staff.js.
const permissionList = z.array(z.string().max(40)).max(20);
add('staff', 'GET', /^\/?$/);
add('staff', 'POST', /^\/?$/, obj({
  full_name: name, phone: optionalText(LIMITS.phone), email: optionalText(LIMITS.email), password: newPassword,
  staff_title: optionalText(60), permissions: permissionList, attendance_tracked: flag.optional(),
}));
add('staff', 'PUT', /^\/[^/]+\/?$/, obj({
  full_name: name.optional(), phone: optionalText(LIMITS.phone), email: optionalText(LIMITS.email),
  staff_title: optionalText(60), permissions: permissionList.optional(), attendance_tracked: flag.optional(),
}));
add('staff', 'PATCH', /^\/[^/]+\/lock\/?$/, obj({ is_locked: flag }));
add('staff', 'POST', /^\/[^/]+\/reset-password\/?$/, obj({ password: newPassword }));
// Nhân viên giao hàng: chỉ hai bước của chính mình.
add('delivery', 'GET', /^\/orders\/?$/);
// Vị trí thật từ điện thoại nhân viên giao (21/11/2026).
add('delivery', 'POST', /^\/location\/?$/, obj({
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100000).nullable().optional(),
}));
add('delivery', 'DELETE', /^\/location\/?$/);
add('delivery', 'GET', /^\/search\/?$/, empty, obj({ q: z.string().max(80) }));
add('delivery', 'PATCH', /^\/orders\/[^/]+\/status\/?$/, obj({ status: z.enum(['shipping', 'completed']), photo: z.string().max(40).optional(), transfer_photo: z.string().max(40).optional(), paid_by: z.enum(['cash', 'transfer']).optional() }));
add('delivery', 'POST', /^\/orders\/[^/]+\/debt\/?$/, obj({
  delivered_photo: z.string().max(40), invoice_photo: z.string().max(40), company: optionalText(160), comment: optionalText(1000),
}));
// Công nợ và đóng ngày.
const debtComment = obj({ comment: optionalText(1000) });
add('debts', 'GET', /^\/?$/, empty, obj({ scope: z.enum(['open', 'settled']).optional() }));
add('debts', 'POST', /^\/[^/]+\/(approve|reject|resubmit|comments)\/?$/, debtComment, obj({ scope: z.enum(['open', 'settled']).optional() }));
add('debts', 'POST', /^\/[^/]+\/paid\/?$/, obj({ method: z.enum(['cash', 'transfer']), comment: optionalText(1000) }), obj({ scope: z.enum(['open', 'settled']).optional() }));
add('debts', 'PUT', /^\/accounts\/[^/]+\/?$/, obj({
  term_days: integer(1, 365).optional(), contact_name: optionalText(120), company: optionalText(160), note: optionalText(300),
}), obj({ scope: z.enum(['open', 'settled']).optional() }));
add('closing', 'GET', /^\/?$/, empty, obj({ day: z.string().max(10).optional(), location: z.enum(['KH_BS', 'KH_NC']).optional() }));
// Chấm công: giờ vào / ra do máy chủ ghi, nên chấm vào / ra không nhận dữ liệu nào.
// Sản phẩm mua kèm (upsale) ở giỏ hàng, theo thứ tự gửi lên.
add('admin', 'PUT', /^\/upsell\/?$/, obj({ ids: z.array(id).max(12) }));
// Bảng giá (30/11/2026): giá lẻ (giá web) + giá buôn theo bậc kg/tháng, nhật ký thay đổi giá.
add('prices', 'GET', /^\/?$/);
add('prices', 'PUT', /^\/?$/, obj({
  note: optionalText(300),
  changes: z.array(obj({
    product_id: id,
    price: integer(1, LIMITS.price).optional(),
    tiers: z.array(obj({ tier_id: id, price: integer(1, LIMITS.price).nullable() })).max(10).optional(),
  })).min(1).max(500),
}));
add('prices', 'PUT', /^\/tiers\/?$/, obj({
  note: optionalText(300),
  tiers: z.array(obj({ id: id.optional(), name: text(60), min_kg: decimal(0.1, 1_000_000), is_active: flag.optional() })).min(1).max(8),
}));
add('prices', 'GET', /^\/log\/?$/, empty, obj({
  from: day.optional(), to: day.optional(), product_id: id.optional(), kind: z.enum(['retail', 'tier', 'tier_rule', 'customer_tier']).optional(),
  limit: integer(1, 1000).optional(), offset: integer(0, 100000).optional(),
}));
add('prices', 'GET', /^\/customers\/?$/);
add('prices', 'PUT', /^\/customers\/[^/]+\/?$/, obj({ price_tier_id: id.nullable() }));
// Kho hàng: hai kho, phiếu nhập, điều chuyển, kiểm kê, nhật ký kho.
const warehouseCode = z.enum(['KH_NC', 'KH_BS']);
const stockQty = decimal(0, 100_000).or(z.literal('')).nullable().optional();
add('inventory', 'GET', /^\/?$/);
add('inventory', 'GET', /^\/(stock|receipts)\/?$/);
add('inventory', 'PUT', /^\/products\/[^/]+\/online\/?$/, obj({ warehouse: z.enum(['KH_BS', 'KH_NC']) }));
add('inventory', 'PUT', /^\/order\/?$/, obj({ ids: z.array(id).min(1).max(5000) }));
// Lệnh lấy hàng ở cửa hàng cho đơn giao (25/11/2026).
add('inventory', 'GET', /^\/pickups\/?$/, empty, obj({ status: z.enum(['requested', 'accepted', 'rejected', 'all']).optional(), order_id: z.string().regex(/^\d+$/).optional() }));
add('inventory', 'POST', /^\/pickups\/?$/, obj({
  order_id: id, note, items: z.array(obj({ product_id: id, quantity: decimal(0.001, 100000) })).min(1).max(30),
}));
add('inventory', 'POST', /^\/pickups\/[^/]+\/(accept|reject)\/?$/, obj({ note }));
// Kế toán thêm mặt hàng mới ngay trong phiếu nhập (chưa có trên web) — 24/11/2026.
add('inventory', 'POST', /^\/products\/?$/, obj({
  name: text(LIMITS.name), unit: text(40), weight_kg: decimal(0, 1000).nullable().optional(),
  category: z.enum(PRODUCT_CATEGORY_CODES).optional(), sku: optionalText(20),
}));
add('inventory', 'GET', /^\/movements\/?$/, empty, obj({
  product_id: id.optional(), warehouse: warehouseCode.optional(), group: z.enum(['in', 'transfer', 'sale', 'count']).optional(),
  from: day.optional(), to: day.optional(), ...page,
}));
add('inventory', 'GET', /^\/transfers\/?$/, empty, obj({ status: z.enum(['in_transit', 'received', 'cancelled']).optional() }));
add('inventory', 'POST', /^\/receipts\/?$/, obj({
  kind: z.enum(['cong-gao', 'cua-hang']), source: optionalText(120), vehicle: optionalText(80), note,
  items: z.array(obj({
    product_id: id, quantity_bs: stockQty, quantity_nc: stockQty,
    cost_price: integer(0, LIMITS.price).or(z.literal('')).nullable().optional(),
  })).min(1).max(300),
}));
add('inventory', 'POST', /^\/transfers\/?$/, obj({
  from: warehouseCode, to: warehouseCode, note, order_id: id.optional(),
  items: z.array(obj({ product_id: id, quantity: decimal(0.001, 100_000) })).min(1).max(300),
}));
add('inventory', 'POST', /^\/transfers\/[^/]+\/receive\/?$/, obj({
  note, items: z.array(obj({ item_id: id, received: decimal(0, 100_000) })).max(300).optional(),
}));
add('inventory', 'POST', /^\/transfers\/[^/]+\/cancel\/?$/, obj({ note }));
// Trừ ngay phần "chưa trừ kho" của một đơn khi Kho Bồ Sơn đã có hàng (01/12/2026).
add('inventory', 'POST', /^\/orders\/[^/]+\/fulfill\/?$/, obj({}));
add('inventory', 'POST', /^\/count\/?$/, obj({
  warehouse: warehouseCode, kind: z.enum(['opening', 'count']).optional(), note,
  items: z.array(obj({ product_id: id, counted: decimal(0, LIMITS.stock) })).min(1).max(1000),
}));
const monthQuery = obj({ month: z.string().max(7).optional() });
add('attendance', 'GET', /^\/(me|month)\/?$/, empty, monthQuery);
add('attendance', 'POST', /^\/clock-(in|out)\/?$/);
add('attendance', 'POST', /^\/sync\/?$/, obj({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }));
add('attendance', 'PUT', /^\/mark\/?$/, obj({
  user_id: integer(1).optional(), user_ids: z.array(integer(1)).max(200).optional(), work_date: z.string().max(10),
  units: z.union([z.literal(1), z.literal(0.5), z.literal(0), z.null()]), note: optionalText(300), only_empty: flag.optional(),
}));
add('customer-profiles', 'GET', /^\/lookup\/?$/, empty, obj({ phone: z.string().max(20) }));
// Việc cần làm của nhân viên (25/12/2026). Hạn chót theo giờ Việt Nam: YYYY-MM-DD hoặc YYYY-MM-DDTHH:MM.
const taskDue = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/).or(z.literal('')).nullable().optional();
add('staff-tasks', 'GET', /^\/?$/);
add('staff-tasks', 'POST', /^\/?$/, obj({ title: text(200), note: optionalText(1000), due_at: taskDue, assignee_id: id.nullable().optional() }));
add('staff-tasks', 'PATCH', /^\/\d+\/?$/, obj({
  title: text(200).optional(), note: optionalText(1000), due_at: taskDue, assignee_id: id.nullable().optional(), done: z.boolean().optional(),
}));
add('staff-tasks', 'DELETE', /^\/\d+\/?$/);
add('customer-profiles', 'GET', /^\/search\/?$/, empty, obj({ q: z.string().max(80) }));
add('customer-profiles', 'GET', /^\/orders\/?$/, empty, obj({ phone: z.string().max(20) }));
// Lưu khách không cần tạo đơn (16/12/2026); `update` = đồng ý sửa hồ sơ đã có.
add('customer-profiles', 'POST', /^\/?$/, obj({
  phone: z.string().max(LIMITS.phone), full_name: z.string().max(LIMITS.name),
  address: z.string().max(2300).nullable().optional(), map_url: z.string().max(2000).nullable().optional(), update: flag.optional(),
}));
add('customer-profiles', 'GET', /^\/?$/, empty, obj({ q: z.string().max(80).optional(), offset: integer(0, 100000).optional() }));
add('closing', 'GET', /^\/history\/?$/);
add('closing', 'GET', /^\/export\/?$/, empty, obj({ day: z.string().max(10), location: z.enum(['KH_BS', 'KH_NC', 'ALL']).optional() }));
add('closing', 'POST', /^\/?$/, obj({
  day: z.string().max(10), location: z.enum(['KH_BS', 'KH_NC']).optional(), counts: z.record(z.string().max(7), z.union([z.number(), z.string().max(7)])).optional(), note: optionalText(1000),
  extras: z.array(obj({ type: z.enum(['in', 'out']), label: z.string().max(200), amount: z.union([z.number(), z.string().max(14)]) })).max(50).optional(),
}));
// Chat với nhân viên (14/12/2026). Mã bí mật của khách nằm trong thân yêu cầu.
const supportRef = { id, token: z.string().regex(/^[a-f0-9]{48}$/) };
add('support', 'POST', /^\/threads\/?$/, obj({ name: text(120), phone: optionalText(LIMITS.phone), message: text(1000), context: optionalText(4000), image: chatImage.optional() }));
add('support', 'POST', /^\/messages\/?$/, obj({ ...supportRef, message: text(1000), after: integer(0).optional(), image: chatImage.optional() }));
add('support', 'POST', /^\/image\/?$/, obj({ ...supportRef, image_id: id }));
add('support-admin', 'GET', /^\/threads\/\d+\/images\/\d+\/?$/);
add('support', 'POST', /^\/sync\/?$/, obj({ ...supportRef, after: integer(0).optional() }));
add('support-admin', 'GET', /^\/(unread|threads)\/?$/);
add('support-admin', 'GET', /^\/threads\/\d+\/?$/, empty, obj({ after: integer(0).optional() }));
add('support-admin', 'POST', /^\/threads\/\d+\/messages\/?$/, obj({ message: text(1000), after: integer(0).optional(), image: chatImage.optional() }));
add('support-admin', 'POST', /^\/threads\/\d+\/read\/?$/, obj({ up_to: integer(0) }));
add('support-admin', 'POST', /^\/threads\/\d+\/status\/?$/, obj({ status: z.enum(['open', 'closed']) }));
// Bảng tin (13/12/2026): khách chỉ đọc; quản trị viên viết bài. Nội dung kiểm tra thêm trong news.js.
add('news', 'GET', /^\/?$/, empty, obj({ category: z.enum(['gia-gao', 'kien-thuc', 'tin-tuc', '']).optional() }));
add('news', 'GET', /^\/[a-z0-9-]{1,100}\/?$/);
const newsPost = {
  title: text(300), slug: optionalText(200), summary: optionalText(600), body: text(30000).optional(),
  category: z.enum(['gia-gao', 'kien-thuc', 'tin-tuc']).optional(), cover_image_url: optionalText(LIMITS.imageUrl),
  is_published: flag.optional(), attach_prices: z.boolean().optional(),
};
add('news-admin', 'GET', /^\/?$/);
add('news-admin', 'POST', /^\/?$/, obj(newsPost));
add('news-admin', 'PUT', /^\/\d+\/?$/, obj(newsPost).partial());
add('news-admin', 'DELETE', /^\/\d+\/?$/);
// Trang đầu bảng tin dạng cây phần tử (16/12/2026): từng phần tử được lọc trong news-layout.js.
// 18/12/2026: `page` chọn trang (news: Bảng tin, about: Giới thiệu & giấy tờ, reviews: Khách đánh giá); thiếu thì là Bảng tin.
const layoutPage = z.enum(['news', 'about', 'reviews']).optional();
const layoutQuery = obj({ page: layoutPage });
const layoutBody = obj({ page: layoutPage, layout: obj({ seo: obj({ title: text(300), description: text(600) }), nodes: z.array(z.unknown()).max(80) }) });
add('news-admin', 'GET', /^\/layout\/?$/, empty, layoutQuery);
add('news-admin', 'GET', /^\/layout\/original\/?$/, empty, layoutQuery);
add('news-admin', 'GET', /^\/layout\/versions\/\d+\/?$/, empty, layoutQuery);
add('news-admin', 'PUT', /^\/layout\/draft\/?$/, layoutBody);
add('news-admin', 'DELETE', /^\/layout\/draft\/?$/, empty, layoutQuery);
add('news-admin', 'POST', /^\/layout\/publish\/?$/, layoutBody);
add('news-admin', 'GET', /^\/blocks\/?$/);
add('news-admin', 'POST', /^\/blocks\/?$/, obj({ name: text(200), node: obj({ t: text(20) }).passthrough() }));
add('news-admin', 'DELETE', /^\/blocks\/\d+\/?$/);
add('news-admin', 'POST', /^\/files\/?$/, obj({ file_name: text(300), size: integer(1, 50 * 1024 * 1024) }));
add('news-admin', 'POST', /^\/files\/[a-f0-9]{32}\/finish\/?$/);
add('news', 'GET', /^\/files\/[a-f0-9]{32}(\/\d{1,2})?\/?$/);
// Giấy tờ nội bộ (14/12/2026): khung dữ liệu ở đây, làm sạch từng ô trong doc-templates.js. Tải tệp lên (POST /files) gửi
// thẳng nội dung tệp nên kiểm tra riêng trong routes/documents.js.
const docRun = obj({ s: z.string().max(6000).optional(), f: z.string().max(20).optional(), b: z.boolean().optional(), i: z.boolean().optional(), u: z.boolean().optional() });
const docLine = z.string().max(1000);
// Ô bảng: chữ thường, hoặc { r: đoạn chữ có định dạng, a: căn lề riêng của ô }.
const docCell = z.union([docLine, obj({ r: z.array(docRun).max(60), a: z.string().max(1).optional() })]);
const docBlock = z.union([
  obj({ k: z.literal('text'), a: z.string().max(1), d: integer(0, 2), z: z.string().max(1), fs: integer(8, 36).optional(), runs: z.array(docRun).max(200) }),
  obj({ k: z.literal('table'), width: z.number(), w: z.array(z.number()).max(15), a: z.array(z.string().max(1)).max(15), head: z.array(docCell).min(1).max(15), rows: z.array(z.array(docCell).max(15)).max(300),
    fs: integer(6, 36).optional(), nb: z.boolean().optional(), nh: z.boolean().optional() }),
  obj({ k: z.literal('sign'), left: docLine, right: docLine, left_name: docLine, right_name: docLine }),
  obj({ k: z.literal('break') }),
]);
const docText = z.string().max(400);
const docData = z.union([
  obj({ fields: z.record(z.string().max(30), docText), blocks: z.array(docBlock).min(1).max(600) }),
  obj({
    labels: z.record(z.string().max(30), docText), company: docText, company_address: docText, tax_code: docText, receiver: docText, receiver_address: docText,
    invoice_no: docText, invoice_date: docText, warehouse: docText, warehouse_address: docText, attached: docText, sign_left: docText, sign_right: docText,
    rows: z.array(obj({ name: docText, unit: docText, quantity: z.number().min(0).max(10_000_000), price: z.number().min(0).max(1_000_000_000) })).max(60),
  }),
]);
const docFile = /^\/files\/[^/]+\/?$/;
const docTemplate = /^\/templates\/[^/]+\/?$/;
const docForm = /^\/forms\/[^/]+\/?$/;
add('documents', 'GET', /^\/files\/?$/);
add('documents', 'GET', /^\/files\/[^/]+\/content\/?$/);
add('documents', 'GET', /^\/files\/[^/]+\/parts\/\d{1,2}\/?$/);
add('documents', 'POST', /^\/uploads\/?$/, obj({ title: text(200), category: text(20), note: optionalText(500), file_name: text(200), size: integer(1, 50 * 1024 * 1024) }));
add('documents', 'POST', /^\/uploads\/[^/]+\/finish\/?$/);
add('documents', 'DELETE', /^\/uploads\/[^/]+\/?$/);
add('documents', 'PUT', docFile, obj({ title: text(200), category: text(20), note: optionalText(500) }));
add('documents', 'DELETE', docFile);
add('documents', 'GET', /^\/templates\/?$/);
add('documents', 'GET', docTemplate);
add('documents', 'POST', /^\/templates\/?$/, obj({ name: text(120), from: id.nullable().optional(), data: docData.optional() }));
add('documents', 'PUT', docTemplate, obj({ name: text(120), data: docData }));
add('documents', 'DELETE', docTemplate);
add('documents', 'GET', /^\/forms\/?$/, empty, obj({ ...page, q: text(120).optional(), template: id.optional() }));
add('documents', 'GET', docForm);
add('documents', 'POST', /^\/forms\/?$/, obj({ template_id: id, number: text(60), doc_date: day, data: docData }));
add('documents', 'PUT', docForm, obj({ number: text(60), doc_date: day, version: integer(1), data: docData }));
add('documents', 'DELETE', docForm);
add('documents', 'GET', /^\/source\/[^/]+\/?$/);
// Khung chat tư vấn: lịch sử ngắn, giới hạn độ dài; độ dài câu hỏi cuối kiểm tra thêm trong routes/chat.js.
add('chat', 'POST', /^\/?$/, obj({
  messages: z.array(obj({ role: z.enum(['user', 'assistant']), content: text(2400), image: chatImage.optional() })).min(1).max(30),
  lang: z.enum(['vi', 'en', 'zh']).optional(),
}));

export function validateRoutes(group) {
  return (req, res, next) => {
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const route = routes.find((r) => r.group === group && r.method === method && r.path.test(req.path.toLowerCase()));
    if (!route) return next();
    if (!['GET', 'HEAD', 'DELETE', 'OPTIONS'].includes(req.method) && req.body !== undefined && !req.is('application/json')) {
      return next(new HttpError(415, 'Yêu cầu phải dùng application/json.'));
    }
    for (const [schema, value] of [[route.body, req.body ?? {}], [route.query, req.query]]) {
      const result = schema.safeParse(value);
      if (!result.success) {
        const errors = Object.fromEntries(result.error.issues.map((i) => [i.path[0] || 'request', i.message]));
        return next(new HttpError(400, 'Dữ liệu chưa hợp lệ.', errors));
      }
    }
    next();
  };
}
