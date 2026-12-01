import { validateRoutes } from '../schemas.js';
import express, { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  DELIVERY_AREA_CODE, DELIVERY_AREA_LABEL, DELIVERY_SLOT_CODES, LIMITS,
  mentionsOtherProvince, normalizeBacNinhAddress, FIRST_ORDER_DISCOUNT,
  RETAIL_POINTS_PER_REWARD, REWARD_VOUCHER_AMOUNT, MAX_REWARDS_PER_SALE, GUEST_MAX_QTY_PER_LINE,
  shippingFeeFor,
} from '../constants.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { MAX_IMAGE_BYTES, sniffImage } from './images.js';
import { HttpError, cleanText, isPhone, normalizePhone, phoneKey, toInteger } from '../validate.js';
import { assertGuestOrderCapacity } from '../abuse.js';
import { readLocation } from './addresses.js';
import { promoGiftFor } from '../promotions.js';
import { attachItems } from '../order-lists.js';
import { MAIN, ONLINE_STOCK_SQL, STORE, moveStock, onlineWarehouseOf, roundQty } from '../inventory.js';
import { loyaltyProfile, refundPoints, spendPoints } from '../loyalty.js';
import { notifyNewOrder, notifyTransferReported, siteOrigin } from '../push.js';
import { trackOrder, trackOrdersByPhone } from '../order-tracking.js';
import { findUsableCode, normalizeCode, publicCode } from '../discount-codes.js';
import { wholesaleOfUser } from '../wholesale.js';
import { rememberCustomer } from '../customer-profiles.js';

const router = Router();

/** Mã đơn online, ví dụ DH000123. Migration dùng đúng định dạng này cho đơn cũ. */
export const orderCode = (id) => `DH${String(id).padStart(6, '0')}`;

/** Cột dòng hàng được phép trả cho khách. KHÔNG gồm cost_price (giá nhập, chỉ cửa hàng thấy). */
const ORDER_ITEM_COLUMNS = 'id, order_id, product_id, product_name, unit, price, quantity, is_reward, promo';

/** Gộp các dòng trùng sản phẩm rồi kiểm tra số lượng. */
function normalizeItems(items, maxPerLine = LIMITS.quantityPerLine) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Giỏ hàng đang trống.', { items: 'Giỏ hàng đang trống.' });
  }
  if (items.length > LIMITS.linesPerOrder) {
    throw new HttpError(400, `Một đơn chỉ đặt tối đa ${LIMITS.linesPerOrder} loại gạo.`);
  }

  const merged = new Map();
  for (const line of items) {
    const productId = toInteger(line?.product_id, { min: 1 });
    const quantity = toInteger(line?.quantity, { min: 1, max: maxPerLine });
    if (!productId) throw new HttpError(400, 'Sản phẩm trong giỏ không hợp lệ.');
    if (!quantity) {
      throw new HttpError(400, `Số lượng phải là số nguyên từ 1 đến ${maxPerLine}.`);
    }
    const total = (merged.get(productId) || 0) + quantity;
    if (total > maxPerLine) {
      throw new HttpError(400, `Số lượng mỗi loại gạo tối đa ${maxPerLine}.`);
    }
    merged.set(productId, total);
  }
  return merged;
}

/** Quà đổi điểm khách chọn: [{product_id, quantity}] → Map. */
function normalizeRewardLines(rewards) {
  if (rewards == null) return new Map();
  if (!Array.isArray(rewards) || rewards.length > LIMITS.linesPerOrder) {
    throw new HttpError(400, 'Danh sách quà đổi điểm không hợp lệ.');
  }
  const merged = new Map();
  for (const line of rewards) {
    const productId = toInteger(line?.product_id, { min: 1 });
    const quantity = toInteger(line?.quantity, { min: 1, max: MAX_REWARDS_PER_SALE });
    if (!productId || !quantity) throw new HttpError(400, 'Phần quà không hợp lệ.');
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  return merged;
}

/**
 * Lõi tạo đơn, dùng chung cho đơn có tài khoản và đơn mua nhanh không cần tài khoản.
 * Đọc giá, kiểm tra tồn kho, tạo đơn, trừ kho, trừ điểm đổi quà trong CÙNG một transaction.
 * Giá và tổng tiền luôn do máy chủ tự tính, không tin dữ liệu gửi từ trình duyệt.
 */
export function placeOrder({
  userId, guest = false, receiverName, customerPhone, deliveryAddress, customerNote,
  paymentMethod, deliverySlot, lat = null, lng = null, wanted,
  wantedRewards = new Map(), vouchers = 0, pointsPhone = null, guestTokenHash = null, promoGift = null,
  discountCode = null, staff = null,
  // Khách buôn: không mã giảm giá / ưu đãi đơn đầu / quà khuyến mãi; priceOverrides (Map id → giá) chỉ
  // truyền từ đơn nhân viên tạo cho khách buôn — đơn khách tự đặt trên web luôn tính giá web.
  wholesaleCustomerId = null, priceOverrides = null,
  // Link định vị nhân viên dán khi tạo đơn (đã kiểm tra bằng parseMapLink).
  mapUrl = null,
  // Kho xuất hàng: đơn khách đặt trên web (warehouse = null) trừ ở kho bán online của TỪNG sản phẩm
  // (mặc định Kho Bồ Sơn, 19/11/2026); đơn nhân viên tạo thì cả đơn theo kho nhân viên chọn.
  // stockActor: người tạo đơn, ghi vào nhật ký kho.
  warehouse = null, stockActor = null,
}) {
  const rewardCount = vouchers + [...wantedRewards.values()].reduce((sum, q) => sum + q, 0);
  return db.transaction(() => {
    // Chuẩn bị câu lệnh BÊN TRONG transaction. Với Turso (libSQL qua HTTP), câu
    // lệnh chuẩn bị trước khi BEGIN không chạy cùng phiên với transaction, nên
    // tạo đơn trên Vercel báo "Lỗi máy chủ" dù chạy bình thường ở máy.
    const getProduct = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1');
    const insOrder = db.prepare(
      `INSERT INTO orders (user_id, receiver_name, phone, address, note, payment_method,
                           subtotal, discount, shipping_fee, total, delivery_slot, delivery_lat, delivery_lng,
                           voucher_discount, points_used, points_phone, is_guest, guest_token_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insItem = db.prepare(
      `INSERT INTO order_items (order_id, product_id, product_name, unit, price, quantity, cost_price,
                                points_per_unit, is_reward, warehouse, pending_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const getStock = db.prepare('SELECT stock, stock_bs, pending_bs FROM products WHERE id = ?');
    const reserve = db.prepare('UPDATE products SET pending_bs = ROUND(pending_bs + ?, 3) WHERE id = ?');
    // Trừ kho có điều kiện: nếu người khác vừa mua trước thì không dòng nào đổi
    // và cả transaction bị huỷ bỏ, tránh bán vượt tồn kho. Mỗi lần trừ ghi một dòng nhật ký kho.
    // 01/12/2026 (tối) — quy trình chủ cửa hàng chốt: đơn trừ ở Kho Bồ Sơn. Bồ Sơn còn bao nhiêu trừ bấy nhiêu; phần
    // thiếu KHÔNG trừ (không âm, không tự trừ cửa hàng) mà ghi "chưa trừ kho" (pending_qty) và giữ chỗ trên tồn Cửa hàng
    // Nguyễn Cao (pending_bs) để web / quầy không bán trùng. Kế toán tạo lệnh chuyển Cửa hàng → Bồ Sơn trên thẻ đơn;
    // Bồ Sơn nhận hàng thì máy tự trừ cho đơn. Cửa hàng (trừ phần đang giữ) không đủ thì không nhận đơn.
    // Đơn nhân viên chọn xuất ở Cửa hàng Nguyễn Cao: trừ thẳng ở cửa hàng, không đủ thì không nhận.
    // Trả về { pendingQty } hoặc false.
    const whOf = (product) => warehouse || onlineWarehouseOf(product);
    const takeStock = (product, quantity, orderId) => {
      const wh = whOf(product);
      const row = getStock.get(product.id);
      const nc = Math.max(0, Number(row?.stock) || 0);
      const bs = Math.max(0, Number(row?.stock_bs) || 0);
      const held = Number(row?.pending_bs) || 0;
      const base = { productId: product.id, kind: wholesaleCustomerId ? 'order_wholesale' : 'order', ref: { type: 'order', id: orderId, code: orderCode(orderId) }, actor: stockActor };
      const fmt = (n) => Math.max(0, roundQty(n)).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
      if (wh !== MAIN) {
        if (quantity > roundQty(nc - held)) {
          return { error: `“${product.name}” ở Cửa hàng Nguyễn Cao chỉ còn ${fmt(nc - held)} ${product.unit}${held > 0 ? ' (phần còn lại đang giữ cho đơn web)' : ''}. Chọn xuất từ Kho Bồ Sơn hoặc điều chuyển trước.` };
        }
        return moveStock({ ...base, warehouse: wh, delta: -quantity }) ? { pendingQty: 0 } : false;
      }
      const fromBs = roundQty(Math.min(quantity, bs));
      const rest = roundQty(quantity - fromBs);
      if (rest > roundQty(nc - held)) {
        return { error: `“${product.name}” chỉ còn ${fmt(bs + nc - held)} ${product.unit} (Kho Bồ Sơn ${fmt(bs)}, cửa hàng ${fmt(nc - held)} còn bán được).` };
      }
      if (fromBs > 0 && !moveStock({ ...base, warehouse: MAIN, delta: -fromBs })) return false;
      if (rest > 0) reserve.run(rest, product.id);
      return { pendingQty: rest };
    };

    const lines = [];
    let subtotal = 0;

    if (wholesaleCustomerId && discountCode) {
      throw new HttpError(400, 'Khách buôn không áp dụng mã giảm giá.', { discount_code: 'Khách buôn không áp dụng mã giảm giá.' });
    }
    for (const [productId, quantity] of wanted) {
      const found = getProduct.get(productId);
      if (!found) {
        throw new HttpError(400, 'Có loại gạo trong giỏ không còn được bán. Vui lòng cập nhật giỏ hàng.');
      }
      const product = priceOverrides?.has(productId) ? { ...found, price: priceOverrides.get(productId) } : found;
      if (product.price <= 0) {
        // Cửa hàng chưa nhập giá — không được để khách đặt với giá 0 đồng.
        throw new HttpError(400, `“${product.name}” chưa có giá bán. Vui lòng liên hệ cửa hàng.`);
      }
      // Web bán theo TỔNG hai nơi (24/11/2026); đơn trừ ở kho của sản phẩm / kho nhân viên chọn, kho đó thiếu thì
      // vẫn nhận đơn và thẻ đơn báo kế toán điều chuyển.
      const available = Math.floor(Math.max(Math.max(product.stock, 0) + Math.max(product.stock_bs, 0) - (product.pending_bs || 0), 0));
      if (available < quantity) {
        throw new HttpError(400, `“${product.name}” chỉ còn ${available} ${product.unit}.`);
      }
      lines.push({ product, quantity });
      subtotal += product.price * quantity;
    }

    // Quà đổi điểm: giá 0đ, vẫn trừ kho như hàng bán, không sinh điểm.
    const rewardLines = [];
    for (const [productId, quantity] of wantedRewards) {
      const product = getProduct.get(productId);
      if (!product || !product.is_reward) {
        throw new HttpError(400, 'Có phần quà không còn trong danh sách đổi điểm. Vui lòng chọn lại.');
      }
      rewardLines.push({ product, quantity });
    }

    // Ưu đãi đơn đầu tiên. Đơn đã huỷ không tính là đã mua, nhưng đơn còn chờ xác nhận thì
    // có, nên không thể đặt liền hai đơn để ăn giảm giá hai lần. Câu lệnh nằm trong cùng
    // transaction với INSERT bên dưới nên hai yêu cầu song song cũng chỉ một đơn được giảm.
    // Chỉ đơn KHÁCH TỰ ĐẶT trên web mới được giảm đơn đầu (22/11/2026): đơn kế toán / chủ cửa hàng / nhân viên
    // tạo bằng tay (staff) không giảm, và cũng không tính là "đã dùng" ưu đãi — khách vẫn được giảm ở đơn web đầu tiên.
    const boughtBefore = staff ? true : firstOrderUsed({ userId: guest ? null : userId, phone: customerPhone, guest });
    // Không để tiền giảm vượt quá tiền hàng.
    const firstCandidate = boughtBefore || wholesaleCustomerId ? 0 : Math.min(FIRST_ORDER_DISCOUNT, subtotal);
    // Mã giảm giá khách nhập (sai, hết hạn, chưa đủ tiền… thì báo lỗi ngay tại ô nhập mã).
    const codeRow = discountCode ? findUsableCode(discountCode, { subtotal, phone: customerPhone }) : null;
    const codeCandidate = codeRow ? Math.min(codeRow.amount, subtotal) : 0;
    // Mỗi đơn chỉ MỘT khuyến mãi (01/11/2026): ưu đãi đơn đầu hoặc mã giảm giá, lấy cái lợi hơn
    // cho khách. Đơn đầu được 20.000đ thì mã 10.000đ không cộng thêm và không bị tính lượt.
    const useCode = codeCandidate > firstCandidate;
    const firstDiscount = useCode ? 0 : firstCandidate;
    const codeDiscount = useCode ? codeCandidate : 0;
    const promoDiscount = firstDiscount + codeDiscount;
    // Voucher đổi điểm không được vượt số tiền còn phải trả, để khách không mất điểm oan.
    const voucherDiscount = vouchers * REWARD_VOUCHER_AMOUNT;
    if (voucherDiscount > subtotal - promoDiscount) {
      throw new HttpError(400,
        `Đơn còn ${(subtotal - promoDiscount).toLocaleString('vi-VN')}đ, chưa đủ để dùng ${vouchers} voucher ${REWARD_VOUCHER_AMOUNT.toLocaleString('vi-VN')}đ.`,
        { rewards: 'Bớt voucher hoặc thêm hàng.' });
    }
    // orders.discount là TỔNG tiền giảm (đơn đầu hoặc mã + voucher); voucher_discount là phần
    // voucher, code_discount là phần mã giảm giá.
    const discount = promoDiscount + voucherDiscount;
    // Phí giao xét theo tiền hàng trước giảm giá, nên dùng mã giảm giá không làm khách mất freeship.
    const shippingFee = shippingFeeFor(subtotal, staff?.fulfillment);
    const total = subtotal - discount + shippingFee;
    const pointsUsed = rewardCount * RETAIL_POINTS_PER_REWARD;
    if (pointsUsed > 0) spendPoints(pointsPhone, pointsUsed);

    const orderId = insOrder.run(
      userId, receiverName, customerPhone, deliveryAddress,
      customerNote, paymentMethod, subtotal, discount, shippingFee, total, deliverySlot, lat, lng,
      voucherDiscount, pointsUsed, pointsUsed > 0 ? pointsPhone : null, guest ? 1 : 0, guestTokenHash
    ).lastInsertRowid;
    // Kho của cả đơn (đóng ngày theo nơi, thẻ "Lấy hàng ở…"): đơn web lấy hàng ở cả hai kho thì tính Kho Bồ Sơn.
    const allLines = [...lines, ...rewardLines];
    const orderWarehouse = warehouse || (allLines.length && allLines.every(({ product }) => whOf(product) !== MAIN) ? whOf(allLines[0].product) : MAIN);
    // Mã đơn tự tạo từ số thứ tự: DH000123, cùng kiểu mã hoá đơn quầy HD000123.
    db.prepare('UPDATE orders SET code = ?, discount_code = ?, code_discount = ?, wholesale_customer_id = ?, map_url = ?, warehouse = ? WHERE id = ?')
      .run(orderCode(orderId), useCode ? codeRow.code : null, codeDiscount, wholesaleCustomerId, mapUrl, orderWarehouse, orderId);
    // Đơn nhân viên nhập tay (khách gọi điện / nhắn Zalo): đã xác nhận ngay, ghi người tạo, cách
    // nhận hàng và người giao — trong cùng transaction với đơn.
    if (staff) {
      db.prepare(`
        UPDATE orders SET source = 'staff', created_by = ?, fulfillment = ?, status = 'confirmed',
          confirmed_at = datetime('now'), shipper_id = ? WHERE id = ?
      `).run(staff.createdBy, staff.fulfillment, staff.shipperId ?? null, orderId);
    }

    for (const { product, quantity } of lines) {
      const changed = takeStock(product, quantity, orderId);
      if (changed?.error) throw new HttpError(409, changed.error);
      if (!changed) {
        throw new HttpError(409, `“${product.name}” vừa được mua hết. Vui lòng thử lại.`);
      }
      insItem.run(orderId, product.id, product.name, product.unit, product.price, quantity,
        product.cost_price ?? 0, product.points_per_unit ?? null, 0, whOf(product), changed.pendingQty);
    }
    for (const { product, quantity } of rewardLines) {
      const changed = takeStock(product, quantity, orderId);
      if (!changed || changed.error) {
        throw new HttpError(409, `Quà “${product.name}” vừa hết hàng. Vui lòng chọn quà khác.`);
      }
      // Quà ghi giá 0 nhưng giữ giá vốn để báo cáo lãi không bị thổi phồng.
      insItem.run(orderId, product.id, product.name, product.unit, 0, quantity,
        product.cost_price ?? 0, 0, 1, whOf(product), changed.pendingQty);
    }

    // Quà khuyến mãi theo đợt (ví dụ 20/10: mỗi 15kg gạo tặng 1kg nếp, tối đa 3kg). Máy chủ tự
    // tính từ hàng thật trong đơn. Còn túi quà trong kho thì trừ kho (huỷ đơn sẽ hoàn lại như
    // hàng thường); hết thì vẫn ghi quà theo tên để cửa hàng giao tay, không chặn đơn.
    const gift = wholesaleCustomerId ? null : promoGiftFor(lines, promoGift);
    if (gift) {
      const insGift = db.prepare(
        `INSERT INTO order_items (order_id, product_id, product_name, unit, price, quantity, cost_price,
                                  points_per_unit, is_reward, promo, warehouse, pending_qty)
         VALUES (?, ?, ?, ?, 0, ?, ?, 0, 0, ?, ?, ?)`
      );
      const took = gift.product && takeStock(gift.product, gift.kg, orderId);
      const stocked = took && !took.error ? took : null;
      insGift.run(orderId, stocked ? gift.product.id : null,
        gift.product?.name || gift.choice.name, gift.product?.unit || 'kg', gift.kg,
        gift.product?.cost_price ?? 0, gift.promo.code, stocked ? whOf(gift.product) : null,
        stocked ? stocked.pendingQty : 0);
    }

    // Hồ sơ khách theo số điện thoại: tên, địa chỉ, định vị mới nhất (18/11/2026).
    rememberCustomer({
      phone: customerPhone, name: receiverName, orderId, mapUrl, lat, lng,
      address: staff?.fulfillment === 'pickup' ? null : deliveryAddress,
    });

    // Ghi nhớ địa chỉ mặc định nếu tài khoản chưa có (đơn mua nhanh không có tài khoản riêng).
    if (!guest) {
      db.prepare('UPDATE users SET address = COALESCE(address, ?) WHERE id = ?').run(deliveryAddress, userId);
    }
    return orderId;
  })();
}

/**
 * Ưu đãi đơn đầu tiên đã dùng chưa: mỗi tài khoản một lần, và mỗi số điện thoại một lần.
 * - Có tài khoản: đã có đơn chưa huỷ của tài khoản, hoặc đơn mua nhanh mang số của tài khoản.
 * - Mua nhanh: số điện thoại này đã từng nhận đơn chưa huỷ, hoặc là số của một tài khoản đã mua.
 */
function firstOrderUsed({ userId, phone, guest }) {
  if (!guest) {
    const accountPhone = db.prepare('SELECT phone FROM users WHERE id = ?').get(userId)?.phone || '';
    return !!db.prepare(`
      SELECT 1 FROM orders
      WHERE status <> 'cancelled' AND COALESCE(source, '') <> 'staff' AND (user_id = ? OR (is_guest = 1 AND ? <> '' AND phone = ?))
      LIMIT 1
    `).get(userId, accountPhone, accountPhone);
  }
  return !!db.prepare(`
    SELECT 1 FROM orders o LEFT JOIN users u ON u.id = o.user_id
    WHERE o.status <> 'cancelled' AND COALESCE(o.source, '') <> 'staff' AND (o.phone = ? OR u.phone = ?)
    LIMIT 1
  `).get(phone, phone);
}

/** Tài khoản hệ thống đứng tên đơn mua nhanh (tạo trong migration). */
function guestAccountId() {
  const row = db.prepare("SELECT id FROM users WHERE role = 'guest' ORDER BY id LIMIT 1").get();
  if (!row) throw new HttpError(503, 'Chức năng đặt hàng nhanh đang được cập nhật. Vui lòng đăng nhập để đặt hàng.');
  return row.id;
}

/** Kiểm tra thông tin nhận hàng gõ tay (đơn mua nhanh, hoặc đơn cũ không dùng sổ địa chỉ). */
function readDelivery(body, errors) {
  const receiverName = cleanText(body.receiver_name, LIMITS.name);
  const rawAddress = cleanText(body.address, LIMITS.address);
  const paymentMethod = body.payment_method || 'cod';
  if (!receiverName || receiverName.length < 2) errors.receiver_name = 'Nhập tên người nhận.';
  if (!isPhone(body.phone)) errors.phone = 'Số điện thoại không hợp lệ (ví dụ 0912345678).';
  if (!rawAddress || rawAddress.length < 8) errors.address = 'Nhập địa chỉ giao hàng chi tiết.';
  else if (body.delivery_area !== DELIVERY_AREA_CODE || mentionsOtherProvince(rawAddress)) {
    errors.address = `Cửa hàng hiện chỉ giao hàng trong tỉnh ${DELIVERY_AREA_LABEL}.`;
  }
  if (body.delivery_slot != null && body.delivery_slot !== '' && !DELIVERY_SLOT_CODES.includes(body.delivery_slot)) {
    errors.delivery_slot = 'Khung giờ giao hàng không hợp lệ.';
  }
  if (!['cod', 'bank'].includes(paymentMethod)) errors.payment_method = 'Hình thức thanh toán không hợp lệ.';
  return { receiverName, rawAddress, paymentMethod };
}

/**
 * POST /api/orders/guest — Đặt hàng nhanh, KHÔNG cần tài khoản.
 *  body: { receiver_name, phone, address, delivery_area, delivery_slot?, note?, payment_method?,
 *          items: [{product_id, quantity}], latitude?, longitude?, location_accuracy? }
 *  Không đổi điểm được (không xác minh được chủ số điện thoại), nhưng đơn giao xong vẫn tích
 *  điểm vào số điện thoại trên đơn. Trả về mã bí mật dùng một lần để gắn đơn vào tài khoản
 *  nếu khách tạo tài khoản ngay sau đó.
 */
router.post('/guest', validateRoutes('guest-orders'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const errors = {};
    const { receiverName, rawAddress, paymentMethod } = readDelivery(body, errors);
    const location = readLocation(body, errors);
    if (Object.keys(errors).length) throw new HttpError(400, 'Dữ liệu chưa hợp lệ.', errors);
    // Chống đơn ảo giữ kho / spam thông báo: kiểm tra trước khi trừ kho (21/11/2026).
    assertGuestOrderCapacity({ phone: normalizePhone(body.phone), address: normalizeBacNinhAddress(rawAddress) });

    const wanted = normalizeItems(body.items, GUEST_MAX_QTY_PER_LINE);
    const guestId = guestAccountId();
    const token = randomBytes(24).toString('hex');
    const orderId = placeOrder({
      userId: guestId,
      guest: true,
      receiverName,
      customerPhone: normalizePhone(body.phone),
      deliveryAddress: normalizeBacNinhAddress(rawAddress),
      customerNote: cleanText(body.note, LIMITS.note),
      paymentMethod,
      deliverySlot: DELIVERY_SLOT_CODES.includes(body.delivery_slot) ? body.delivery_slot : null,
      lat: location?.latitude ?? null,
      lng: location?.longitude ?? null,
      wanted,
      guestTokenHash: createHash('sha256').update(token).digest('hex'),
      promoGift: body.promo_gift,
      discountCode: body.discount_code || null,
    });
    // Đơn đã lưu xong; báo chủ cửa hàng (Web Push + Telegram) rồi mới trả lời khách.
    await notifyNewOrder(orderId, { origin: siteOrigin(req) });
    res.status(201).json({ order: getOrderForUser(orderId, guestId), guest_token: token });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orders/track — khách tra cứu tiến độ đơn, không cần đăng nhập.
 *  body: { phone, code? }. Có mã đơn thì xem đúng đơn đó; chỉ số điện thoại thì các đơn gần đây.
 *  Dùng POST để số điện thoại không nằm trong URL / nhật ký truy cập. Trả { orders, order (mới nhất) }.
 */
router.post('/track', validateRoutes('guest-orders'), (req, res, next) => {
  try {
    if (String(req.body.code || '').trim()) {
      const order = trackOrder(req.body.phone, req.body.code);
      if (!order) throw new HttpError(404, 'Không tìm thấy đơn. Vui lòng kiểm tra lại số điện thoại và mã đơn.');
      res.json({ order, orders: [order] });
      return;
    }
    const orders = trackOrdersByPhone(req.body.phone);
    if (!orders.length) throw new HttpError(404, 'Không tìm thấy đơn nào của số điện thoại này trong 60 ngày gần đây.');
    res.json({ order: orders[0], orders });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orders/discount-code — khách bấm "Áp dụng" mã ở trang đặt hàng. Chỉ báo mã đúng/sai
 * và số tiền giảm; khi đặt hàng máy chủ kiểm tra lại toàn bộ (hạn, lượt dùng, đơn đầu tiên).
 *  body: { code, subtotal? }
 */
router.post('/discount-code', validateRoutes('guest-orders'), (req, res, next) => {
  try {
    const subtotal = toInteger(req.body.subtotal, { min: 0 });
    const row = findUsableCode(normalizeCode(req.body.code), { subtotal });
    res.json({ code: publicCode(row) });
  } catch (err) {
    next(err);
  }
});

// Mọi tuyến bên dưới cần đăng nhập.
/**
 * POST /api/orders/:id/transfer-proof — khách gửi ảnh đã chuyển khoản (thân yêu cầu là tệp ảnh).
 * Đơn có tài khoản: đăng nhập đúng chủ đơn. Đơn mua nhanh: kèm X-Guest-Token nhận được lúc đặt.
 * Ảnh lưu riêng tư (chỉ người trong cửa hàng xem được); cửa hàng kiểm tra tài khoản rồi xác nhận sau.
 */
const transferUpload = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_IMAGE_BYTES });
const sameHash = (token, hash) => {
  if (typeof token !== 'string' || !token || token.length > 200 || typeof hash !== 'string' || hash.length !== 64) return false;
  return timingSafeEqual(Buffer.from(createHash('sha256').update(token).digest('hex')), Buffer.from(hash));
};
async function receiveTransferProof(req, res, next) {
  try {
    const id = toInteger(req.params.id, { min: 1 });
    const order = id && db.prepare(`
      SELECT id, user_id, is_guest, guest_token_hash, payment_method, status, transfer_proof, transfer_confirmed_at FROM orders WHERE id = ?
    `).get(id);
    const token = req.get('X-Guest-Token');
    const owns = order && (token
      ? order.is_guest === 1 && sameHash(token, order.guest_token_hash)
      : !!req.user && order.user_id === req.user.id && order.is_guest !== 1);
    // Cùng một câu trả lời cho "không có đơn" và "không phải đơn của bạn".
    if (!owns) throw new HttpError(404, 'Không tìm thấy đơn hàng.');
    if (order.payment_method !== 'bank') throw new HttpError(400, 'Đơn này thanh toán khi nhận hàng, không cần gửi ảnh chuyển khoản.');
    if (order.status === 'cancelled') throw new HttpError(400, 'Đơn đã huỷ.');
    if (order.transfer_confirmed_at) throw new HttpError(409, 'Cửa hàng đã xác nhận nhận được tiền của đơn này.');
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) throw new HttpError(400, 'Chưa chọn được ảnh. Vui lòng chọn ảnh JPG, PNG hoặc WEBP.');
    const mime = sniffImage(buf);
    if (!mime) throw new HttpError(400, 'Tệp này không phải ảnh JPG, PNG hay WEBP.');
    const photoId = randomBytes(16).toString('hex');
    db.transaction(() => {
      db.prepare('INSERT INTO proof_photos (id, mime, bytes, size, uploaded_by) VALUES (?, ?, ?, ?, ?)')
        .run(photoId, mime, buf, buf.length, req.user?.id ?? null);
      db.prepare("UPDATE orders SET transfer_proof = ?, transfer_reported_at = datetime('now') WHERE id = ?").run(photoId, id);
      // Gửi lại ảnh khác thì bỏ ảnh cũ.
      if (order.transfer_proof) db.prepare('DELETE FROM proof_photos WHERE id = ?').run(order.transfer_proof);
    })();
    await notifyTransferReported(id);
    const saved = db.prepare('SELECT transfer_reported_at FROM orders WHERE id = ?').get(id);
    res.status(201).json({ order: { id, transfer_reported_at: saved.transfer_reported_at } });
  } catch (err) {
    next(err);
  }
}
router.post('/:id/transfer-proof', transferUpload, (req, res, next) => (
  req.get('X-Guest-Token') ? receiveTransferProof(req, res, next) : requireAuth(req, res, () => receiveTransferProof(req, res, next))
));

router.use(requireAuth);
router.use(validateRoutes('orders'));

/** POST /api/orders — Tạo đơn hàng
 *  body: { address_id?, receiver_name?, phone?, address?, delivery_area, delivery_slot?, note?,
 *          payment_method?, items: [{product_id, quantity}],
 *          voucher_count?, rewards?: [{product_id, quantity}] }
 *  Mỗi voucher (giảm 30.000đ) hoặc mỗi phần quà 1kg trừ 1.000 điểm của số điện thoại
 *  đăng nhập. Điểm bị trừ ngay khi đặt và được hoàn lại nếu đơn bị huỷ.
 *  Khi có address_id, thông tin nhận hàng được đọc từ sổ địa chỉ của chính người dùng.
 */
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { address_id, delivery_slot, note, items, voucher_count, rewards } = req.body || {};
    const errors = {};

    const addressId = address_id == null ? null : toInteger(address_id, { min: 1 });
    if (address_id != null && !addressId) errors.address_id = 'Địa chỉ giao hàng không hợp lệ.';
    const savedAddress = addressId
      ? db.prepare(`
          SELECT receiver_name, phone, address, latitude, longitude FROM delivery_addresses
          WHERE id = ? AND user_id = ?
        `).get(addressId, req.user.id)
      : null;
    if (addressId && !savedAddress) errors.address_id = 'Địa chỉ đã bị xoá hoặc không thuộc tài khoản này.';

    const delivery = savedAddress
      ? { ...req.body, receiver_name: savedAddress.receiver_name, phone: savedAddress.phone, address: savedAddress.address }
      : req.body || {};
    const { receiverName, rawAddress, paymentMethod } = readDelivery(delivery, errors);
    if (Object.keys(errors).length) {
      throw new HttpError(400, 'Dữ liệu chưa hợp lệ.', errors);
    }

    const wanted = normalizeItems(items);
    const vouchers = voucher_count == null || voucher_count === '' ? 0
      : toInteger(voucher_count, { min: 0, max: MAX_REWARDS_PER_SALE });
    if (vouchers == null) throw new HttpError(400, 'Số voucher không hợp lệ.');
    const wantedRewards = normalizeRewardLines(rewards);
    const rewardCount = vouchers + [...wantedRewards.values()].reduce((sum, q) => sum + q, 0);
    if (rewardCount > MAX_REWARDS_PER_SALE) {
      throw new HttpError(400, `Mỗi đơn đổi tối đa ${MAX_REWARDS_PER_SALE} phần quà.`);
    }
    // Điểm thuộc về SỐ ĐIỆN THOẠI CỦA TÀI KHOẢN, giống lúc cộng điểm khi đơn giao xong.
    const pointsPhone = rewardCount > 0
      ? phoneKey(db.prepare('SELECT phone FROM users WHERE id = ?').get(req.user.id)?.phone)
      : null;
    if (rewardCount > 0 && !pointsPhone) {
      throw new HttpError(400, 'Tài khoản chưa có số điện thoại nên chưa dùng được điểm tích luỹ.');
    }

    const orderId = placeOrder({
      userId: req.user.id,
      // Khách buôn tự đặt trên web: giá web, không khuyến mãi (giá riêng chỉ có ở đơn nhân viên tạo).
      wholesaleCustomerId: wholesaleOfUser(req.user.id)?.id ?? null,
      receiverName,
      customerPhone: normalizePhone(delivery.phone),
      deliveryAddress: normalizeBacNinhAddress(rawAddress),
      customerNote: cleanText(note, LIMITS.note),
      paymentMethod,
      deliverySlot: DELIVERY_SLOT_CODES.includes(delivery_slot) ? delivery_slot : null,
      lat: savedAddress?.latitude ?? null,
      lng: savedAddress?.longitude ?? null,
      wanted,
      wantedRewards,
      vouchers,
      pointsPhone,
      promoGift: req.body?.promo_gift,
      discountCode: req.body?.discount_code || null,
    });
    await notifyNewOrder(orderId, { origin: siteOrigin(req) });
    res.status(201).json({ order: getOrderForUser(orderId, req.user.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/orders/discount — tài khoản này còn được giảm giá đơn đầu tiên không.
 * Chỉ để giỏ hàng hiển thị trước cho khách; máy chủ vẫn tự quyết khi tạo đơn.
 * Khai báo trước '/:id' để không bị nuốt bởi tuyến đó.
 */
router.get('/discount', requireAuth, (req, res) => {
  const boughtBefore = firstOrderUsed({ userId: req.user.id }) || !!wholesaleOfUser(req.user.id);
  // Điểm tích luỹ và danh sách quà để trang đặt hàng cho khách đổi điểm.
  const phone = db.prepare('SELECT phone FROM users WHERE id = ?').get(req.user.id)?.phone;
  const points = loyaltyProfile(phone)?.points ?? 0;
  res.json({
    available: !boughtBefore,
    amount: FIRST_ORDER_DISCOUNT,
    points,
    pointsPerReward: RETAIL_POINTS_PER_REWARD,
    voucherAmount: REWARD_VOUCHER_AMOUNT,
    rewards: db.prepare(`
      SELECT id, name, unit, image_url, CAST(${ONLINE_STOCK_SQL} AS INTEGER) AS stock FROM products
      WHERE is_reward = 1 AND is_active = 1 AND ${ONLINE_STOCK_SQL} >= 1 ORDER BY id
    `).all(),
  });
});

/** GET /api/orders — Lịch sử đơn hàng của tôi */
router.get('/', requireAuth, (req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(req.user.id);
  const items = db.prepare(`SELECT ${ORDER_ITEM_COLUMNS} FROM order_items
    WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?)
    ORDER BY order_id, id`).all(req.user.id);
  for (const order of orders) stripPrivate(order);
  res.json({ orders: attachItems(orders, items, 'order_id') });
});

/** PATCH /api/orders/:id/cancel — Khách tự huỷ khi đơn còn chờ xác nhận */
router.patch('/:id/cancel', requireAuth, (req, res, next) => {
  try {
    const orderId = toInteger(req.params.id, { min: 1 });
    if (!orderId) throw new HttpError(404, 'Không tìm thấy đơn hàng.');

    // Chỉ đổi trạng thái khi đơn vẫn đang 'pending'. Nhờ vậy hai request huỷ
    // song song chỉ có đúng một request hoàn kho.
    const cancel = db.transaction(() => {
      const order = db
        .prepare('SELECT id FROM orders WHERE id = ? AND user_id = ?')
        .get(orderId, req.user.id);
      if (!order) throw new HttpError(404, 'Không tìm thấy đơn hàng.');

      const changed = db
        .prepare("UPDATE orders SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ? AND status = 'pending'")
        .run(order.id).changes;
      if (!changed) {
        throw new HttpError(400, 'Chỉ có thể tự huỷ đơn đang chờ xác nhận. Vui lòng liên hệ cửa hàng.');
      }
      restoreStockForOrder(order.id, { id: req.user.id, full_name: req.user.full_name });
    });

    cancel();
    res.json({ order: getOrderForUser(orderId, req.user.id) });
  } catch (err) {
    next(err);
  }
});

/** GET /api/orders/:id — Chi tiết 1 đơn của tôi */
router.get('/:id', requireAuth, (req, res, next) => {
  try {
    const orderId = toInteger(req.params.id, { min: 1 });
    const order = orderId ? getOrderForUser(orderId, req.user.id) : null;
    if (!order) throw new HttpError(404, 'Không tìm thấy đơn hàng.');
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

/**
 * Huỷ đơn: trả số lượng (cả quà) về kho và hoàn điểm đã dùng để đổi quà/voucher.
 * Luôn gọi bên trong transaction đã khoá trạng thái đơn (UPDATE ... WHERE status = ?),
 * nên mỗi đơn chỉ được hoàn kho và hoàn điểm đúng một lần.
 */
export { guestAccountId, normalizeItems };

export function restoreStockForOrder(orderId, actor = null) {
  const order = db.prepare('SELECT code, warehouse, points_used, points_phone FROM orders WHERE id = ?').get(orderId);
  const items = db
    .prepare('SELECT id, product_id, quantity, warehouse, other_qty, other_warehouse, pending_qty FROM order_items WHERE order_id = ?')
    .all(orderId);
  // Hàng trả về đúng kho đã xuất của từng dòng (đơn cũ chưa ghi kho từng dòng thì theo kho của đơn), có ghi nhật ký kho.
  // Phần đã lấy ở nơi kia (01/12/2026, Bồ Sơn thiếu → lấy ở cửa hàng) trả về nơi kia.
  for (const item of items) {
    if (!item.product_id) continue;
    const main = item.warehouse || order?.warehouse || 'KH_NC';
    const otherQty = Number(item.other_qty) || 0;
    const pendingQty = Number(item.pending_qty) || 0;
    const ref = { type: 'order', id: orderId, code: order?.code };
    // Phần "chưa trừ kho" (01/12/2026 tối) chưa từng trừ: không hoàn, chỉ bỏ giữ chỗ.
    if (pendingQty > 0) {
      db.prepare('UPDATE products SET pending_bs = MAX(0, ROUND(pending_bs - ?, 3)) WHERE id = ?').run(pendingQty, item.product_id);
      db.prepare('UPDATE order_items SET pending_qty = 0 WHERE id = ?').run(item.id);
    }
    const back = roundQty(item.quantity - otherQty - pendingQty);
    if (back > 0) moveStock({ productId: item.product_id, warehouse: main, delta: back, kind: 'order_cancel', ref, actor });
    if (otherQty > 0) moveStock({ productId: item.product_id, warehouse: item.other_warehouse || (main === MAIN ? STORE : MAIN), delta: otherQty, kind: 'order_cancel', ref, actor });
  }
  if (order?.points_used > 0) refundPoints(order.points_phone, order.points_used);
}

/** Bỏ các cột nội bộ trước khi trả đơn cho khách (mã băm đơn mua nhanh, mã ảnh chứng từ riêng tư). */
function stripPrivate(order) {
  delete order.guest_token_hash;
  delete order.transfer_proof;
  delete order.transfer_confirmed_by;
  return order;
}

function getOrderForUser(orderId, userId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, userId);
  if (!order) return null;
  stripPrivate(order);
  order.items = db
    .prepare(`SELECT ${ORDER_ITEM_COLUMNS} FROM order_items WHERE order_id = ? ORDER BY id`)
    .all(order.id);
  return order;
}

export default router;
