import { validateRoutes } from '../schemas.js';
import { Router } from 'express';
import { bcryptHash } from '../abuse.js';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../permissions.js';
import {
  LIMITS, RETAIL_DISCOUNT_MIN_KG, RETAIL_DISCOUNT_MAX_PERCENT, RETAIL_PAYMENT_METHODS,
  RETAIL_POINTS_PER_REWARD, RETAIL_VND_PER_POINT, retailRewardsAffordable,
  localDate, retailDiscountFor, pointsForSale,
  REWARD_VOUCHER_AMOUNT, MAX_REWARDS_PER_SALE, CUSTOMER_SEGMENTS, CUSTOMER_SEGMENT_CODES,
} from '../constants.js';
import { HttpError, cleanText, isPhone, normalizePhone, phoneKey, toInteger } from '../validate.js';
import { writeAdminAudit } from '../audit.js';
import { promoGiftFor } from '../promotions.js';
import { loyaltyProfile, onlineAccount } from '../loyalty.js';
import { attachItems } from '../order-lists.js';
import { STORE, moveStock } from '../inventory.js';
import { debtCompanyFor } from '../tax-exempt.js';

const router = Router();

// Bán lẻ tại quầy là việc của nhân viên cửa hàng — luôn kiểm tra quyền ở máy chủ.
router.use(requireAuth, requirePermission('retail.sell'));
router.use(validateRoutes('retail'));

const MAX_LINES = 60;
const MAX_QTY_PER_LINE = 500;

/** Mã hoá đơn dễ đọc cho khách tra cứu lại: HD000123 */
const invoiceCode = (id) => `HD${String(id).padStart(6, '0')}`;
const returnCode = (id) => `DT${String(id).padStart(6, '0')}`;

const getItems = db.prepare(
  'SELECT * FROM retail_invoice_items WHERE invoice_id = ? ORDER BY id'
);

function withItems(invoice) {
  if (!invoice) return null;
  // Khách công nợ có tên công ty: hoá đơn in không tách thuế GTGT.
  return { ...invoice, items: getItems.all(invoice.id), debt_company: debtCompanyFor(invoice.customer_phone) };
}

/* ------------------------------------------------------------------ *
 * Chính sách đang áp dụng — để giao diện hiển thị đúng, không tự đoán
 * ------------------------------------------------------------------ */
router.get('/policy', (req, res) => {
  res.json({
    policy: {
      minKgForDiscount: RETAIL_DISCOUNT_MIN_KG,
      maxDiscountPercent: RETAIL_DISCOUNT_MAX_PERCENT,
      vndPerPoint: RETAIL_VND_PER_POINT,
      paymentMethods: RETAIL_PAYMENT_METHODS,
      pointsPerReward: RETAIL_POINTS_PER_REWARD,
      voucherAmount: REWARD_VOUCHER_AMOUNT,
      segments: CUSTOMER_SEGMENTS,
      rewards: db.prepare(
        'SELECT id, name, unit, image_url FROM products WHERE is_reward = 1 AND is_active = 1 ORDER BY id'
      ).all(),
    },
  });
});

/* ------------------------------------------------------------------ *
 * Tra cứu khách theo số điện thoại
 * ------------------------------------------------------------------ */

/** GET /api/retail/customers?phone=0912345678 */
router.get('/customers', (req, res, next) => {
  try {
    const phone = phoneKey(req.query.phone);
    if (!phone) {
      throw new HttpError(400, 'Nhập số điện thoại hợp lệ (10 số, ví dụ 0912345678).', {
        phone: 'Số điện thoại không hợp lệ.',
      });
    }

    const customer = db.prepare('SELECT * FROM retail_customers WHERE phone = ?').get(phone);
    if (!customer) {
      // Chưa từng mua — vẫn trả 200 để nhân viên biết là khách mới, không phải lỗi.
      return res.json({
        customer: null, invoices: [], isNew: true,
        account: onlineAccount(phone), onlineOrders: 0,
        rewardsAffordable: 0, pointsPerReward: RETAIL_POINTS_PER_REWARD,
      });
    }

    const invoices = db
      .prepare('SELECT * FROM retail_invoices WHERE customer_id = ? ORDER BY id DESC LIMIT 20')
      .all(customer.id);
    const account = onlineAccount(phone);
    res.json({
      customer,
      account,
      onlineOrders: account
        ? db.prepare("SELECT COUNT(*) c FROM orders WHERE user_id = ?").get(account.id).c
        : 0,
      rewardsAffordable: retailRewardsAffordable(customer.points),
      pointsPerReward: RETAIL_POINTS_PER_REWARD,
      invoices: attachItems(invoices, db.prepare(`SELECT * FROM retail_invoice_items WHERE invoice_id IN
        (SELECT id FROM retail_invoices WHERE customer_id = ? ORDER BY id DESC LIMIT 20)
        ORDER BY invoice_id, id`).all(customer.id), 'invoice_id'),
      isNew: false,
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/retail/customers/account — tạo tài khoản đặt hàng online cho khách
 *  Nhân viên đăng ký giúp khách ngay tại quầy. Số điện thoại của tài khoản
 *  chính là số dùng để tích điểm, nên khách mua ở quầy hay đặt online đều
 *  cộng vào cùng một hồ sơ.
 *  body: { phone, full_name, password }
 */
router.post('/customers/account', async (req, res, next) => {
  try {
    const { phone, full_name, password } = req.body || {};

    const normalized = normalizePhone(phone);
    if (!normalized) {
      throw new HttpError(400, 'Số điện thoại không hợp lệ (10 số, ví dụ 0912345678).', {
        phone: 'Số điện thoại không hợp lệ.',
      });
    }
    const fullName = cleanText(full_name, LIMITS.name);
    if (!fullName || fullName.length < 2) {
      throw new HttpError(400, 'Nhập họ tên khách.', { full_name: 'Nhập họ tên khách.' });
    }

    if (db.prepare('SELECT id FROM users WHERE phone = ?').get(normalized)) {
      throw new HttpError(409, 'Số điện thoại này đã có tài khoản đặt hàng.', {
        phone: 'Số này đã có tài khoản.',
      });
    }

    const hash = await bcryptHash(password, 12);
    const created = db.transaction(() => {
      const userId = db.prepare(`
        INSERT INTO users (full_name, email, password_hash, phone, address)
        VALUES (?, NULL, ?, ?, NULL)
      `).run(fullName, hash, normalized).lastInsertRowid;

      // Chưa có hồ sơ tích điểm thì tạo luôn để nhân viên thấy ngay.
      if (!db.prepare('SELECT id FROM retail_customers WHERE phone = ?').get(normalized)) {
        db.prepare('INSERT INTO retail_customers (phone, full_name) VALUES (?, ?)')
          .run(normalized, fullName);
      }
      return userId;
    });

    const userId = created();
    writeAdminAudit(req, {
      action: 'create_account', entityType: 'customer_account', entityId: userId,
      after: { phone: normalized, full_name: fullName },
    });

    res.status(201).json({
      account: onlineAccount(normalized),
      customer: loyaltyProfile(normalized),
      message: 'Đã tạo tài khoản. Đọc số điện thoại và mật khẩu cho khách để khách đặt hàng online.',
    });
  } catch (err) {
    next(err);
  }
});

/** PUT /api/retail/customers/:id — sửa tên / ghi chú của khách quen */
router.put('/customers/:id', (req, res, next) => {
  try {
    const id = toInteger(req.params.id, { min: 1 });
    if (!id) throw new HttpError(404, 'Không tìm thấy khách hàng.');

    const updates = {};
    if (req.body?.full_name !== undefined) {
      updates.full_name = cleanText(req.body.full_name, LIMITS.name);
    }
    if (req.body?.note !== undefined) {
      updates.note = cleanText(req.body.note, LIMITS.note);
    }
    if (req.body?.segment !== undefined) {
      if (!CUSTOMER_SEGMENT_CODES.includes(req.body.segment)) throw new HttpError(400, 'Nhóm khách không hợp lệ.');
      updates.segment = req.body.segment;
    }
    const fields = Object.keys(updates);
    if (!fields.length) throw new HttpError(400, 'Không có thông tin nào để cập nhật.');

    const before = db.prepare('SELECT * FROM retail_customers WHERE id = ?').get(id);
    const info = db
      .prepare(`UPDATE retail_customers
                SET ${fields.map((f) => `${f} = ?`).join(', ')}, updated_at = datetime('now')
                WHERE id = ?`)
      .run(...fields.map((f) => updates[f]), id);
    if (!info.changes) throw new HttpError(404, 'Không tìm thấy khách hàng.');

    const customer = db.prepare('SELECT * FROM retail_customers WHERE id = ?').get(id);
    writeAdminAudit(req, {
      action: 'update', entityType: 'retail_customer', entityId: id, before, after: customer,
    });
    res.json({ customer });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 * Tạo hoá đơn bán tại quầy
 * ------------------------------------------------------------------ */

/** Gộp dòng trùng và kiểm tra số lượng. */
function normalizeLines(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Hoá đơn chưa có sản phẩm nào.', { items: 'Chưa chọn sản phẩm.' });
  }
  if (items.length > MAX_LINES) {
    throw new HttpError(400, `Một hoá đơn tối đa ${MAX_LINES} dòng.`);
  }

  const merged = new Map();
  for (const line of items) {
    const productId = toInteger(line?.product_id, { min: 1 });
    const quantity = toInteger(line?.quantity, { min: 1, max: MAX_QTY_PER_LINE });
    if (!productId) throw new HttpError(400, 'Sản phẩm trong hoá đơn không hợp lệ.');
    if (!quantity) {
      throw new HttpError(400, `Số lượng mỗi dòng phải từ 1 đến ${MAX_QTY_PER_LINE}.`);
    }
    const total = (merged.get(productId) || 0) + quantity;
    if (total > MAX_QTY_PER_LINE) {
      throw new HttpError(400, `Số lượng mỗi loại tối đa ${MAX_QTY_PER_LINE}.`);
    }
    merged.set(productId, total);
  }
  return merged;
}

/** Gộp danh sách quà đổi điểm. Cho phép bỏ trống. */
function normalizeRewards(rewards) {
  if (rewards == null) return new Map();
  if (!Array.isArray(rewards)) throw new HttpError(400, 'Danh sách quà đổi điểm không hợp lệ.');
  if (rewards.length > MAX_LINES) throw new HttpError(400, `Tối đa ${MAX_LINES} dòng quà.`);

  const merged = new Map();
  for (const line of rewards) {
    const productId = toInteger(line?.product_id, { min: 1 });
    const quantity = toInteger(line?.quantity, { min: 1, max: MAX_QTY_PER_LINE });
    if (!productId) throw new HttpError(400, 'Phần quà không hợp lệ.');
    if (!quantity) throw new HttpError(400, 'Số lượng quà phải lớn hơn 0.');
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  return merged;
}

/** POST /api/retail/invoices
 *  body: { phone?, full_name?, items: [{product_id, quantity}],
 *          rewards?: [{product_id, quantity}], customer_address?, payment_method?, note? }
 *  Giá, giảm giá, điểm tích và điểm trừ đều do máy chủ tự tính.
 */
router.post('/invoices', (req, res, next) => {
  try {
    const {
      phone, full_name, customer_address, items, rewards, payment_method, note, discount_percent,
      voucher_count,
    } = req.body || {};

    // Khách vãng lai không cần số điện thoại; có số thì mới tích được điểm.
    const rawPhone = cleanText(phone, LIMITS.phone);
    if (rawPhone && !isPhone(rawPhone)) {
      throw new HttpError(400, 'Số điện thoại không hợp lệ (10 số, ví dụ 0912345678).', {
        phone: 'Số điện thoại không hợp lệ.',
      });
    }
    const customerPhone = rawPhone ? normalizePhone(rawPhone) : null;
    const customerName = cleanText(full_name, LIMITS.name);
    const customerAddress = cleanText(customer_address, LIMITS.address);

    const paymentMethod = payment_method || 'cash';
    if (!Object.keys(RETAIL_PAYMENT_METHODS).includes(paymentMethod)) {
      throw new HttpError(400, 'Hình thức thanh toán không hợp lệ.');
    }

    const wantedRewards = normalizeRewards(rewards);
    const vouchers = voucher_count == null || voucher_count === '' ? 0
      : toInteger(voucher_count, { min: 0, max: MAX_REWARDS_PER_SALE });
    if (vouchers == null) throw new HttpError(400, 'Số voucher không hợp lệ.');
    if (vouchers > 0 && !customerPhone) {
      throw new HttpError(400, 'Dùng voucher đổi điểm cần số điện thoại của khách để trừ điểm.', {
        phone: 'Nhập số điện thoại để dùng voucher.',
      });
    }
    // Hoá đơn chỉ gồm quà (khách vào lấy quà, không mua thêm) vẫn hợp lệ.
    const wanted = wantedRewards.size > 0 && (!Array.isArray(items) || items.length === 0)
      ? new Map()
      : normalizeLines(items);

    if (wantedRewards.size > 0 && !customerPhone) {
      throw new HttpError(400, 'Đổi quà cần số điện thoại của khách để trừ điểm.', {
        phone: 'Nhập số điện thoại để đổi quà.',
      });
    }
    const invoiceNote = cleanText(note, LIMITS.note);

    const create = db.transaction(() => {
      // Từ 13/11/2026 (hai kho): hàng bán tại quầy lấy từ Cửa hàng Nguyễn Cao nên TRỪ tồn ở đó, xem
      // cuối transaction. Ở đây chỉ đọc giá hiện tại.
      // Chuẩn bị trong transaction: trên Turso, câu lệnh chuẩn bị trước BEGIN không
      // chạy cùng phiên với transaction.
      const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');

      const lines = [];
      let subtotal = 0;

      for (const [productId, quantity] of wanted) {
        const product = getProduct.get(productId);
        if (!product) throw new HttpError(400, `Không tìm thấy sản phẩm #${productId}.`);
        if (product.price <= 0) {
          throw new HttpError(400, `“${product.name}” chưa có giá bán. Hãy nhập giá trước khi bán.`);
        }
        lines.push({ product, quantity });
        subtotal += product.price * quantity;
      }

      // Quà đổi điểm: giá tính 0đ nên KHÔNG cộng vào tiền hàng, cũng không tính
      // vào khối lượng để đạt mốc giảm giá, và không sinh thêm điểm.
      const rewardLines = [];
      let rewardCount = 0;
      for (const [productId, quantity] of wantedRewards) {
        const product = getProduct.get(productId);
        if (!product) throw new HttpError(400, `Không tìm thấy phần quà #${productId}.`);
        if (!product.is_reward) {
          throw new HttpError(400, `“${product.name}” không nằm trong danh sách quà đổi điểm.`);
        }
        rewardLines.push({ product, quantity });
        rewardCount += quantity;
      }
      // Giới hạn tổng quà và voucher, kể cả khi cùng loại quà được gửi nhiều dòng.
      if (rewardCount + vouchers > MAX_REWARDS_PER_SALE) {
        throw new HttpError(400, `Mỗi hoá đơn đổi tối đa ${MAX_REWARDS_PER_SALE} phần quà/voucher.`);
      }
      // Mỗi voucher 30.000đ cũng tốn 1.000 điểm như một phần quà.
      const pointsUsed = (rewardCount + vouchers) * RETAIL_POINTS_PER_REWARD;

      // Mua tại quầy chỉ được giảm khi hoá đơn đạt 50kg trở lên; mức phần trăm
      // do nhân viên nhập cho từng hoá đơn. Máy chủ tự tính lại số tiền giảm.
      const totalKg = lines.reduce((sum, l) => sum + (l.product.weight_kg || 0) * l.quantity, 0);
      const percent = Number(discount_percent) || 0;
      if (percent > 0 && totalKg < RETAIL_DISCOUNT_MIN_KG) {
        throw new HttpError(400,
          `Hoá đơn mới được ${totalKg}kg. Cửa hàng chỉ giảm giá cho hoá đơn từ ${RETAIL_DISCOUNT_MIN_KG}kg trở lên.`,
          { discount_percent: `Cần từ ${RETAIL_DISCOUNT_MIN_KG}kg trở lên.` });
      }
      const discount = retailDiscountFor(subtotal, { percent, totalKg });
      const appliedPercent = discount > 0 ? Math.min(percent, RETAIL_DISCOUNT_MAX_PERCENT) : 0;
      // Voucher trừ sau giảm giá %, không được lớn hơn số tiền còn phải trả.
      const voucherDiscount = vouchers * REWARD_VOUCHER_AMOUNT;
      if (voucherDiscount > subtotal - discount) {
        throw new HttpError(400,
          `Hoá đơn còn ${(subtotal - discount).toLocaleString('vi-VN')}đ, chưa đủ để dùng ${vouchers} voucher ${REWARD_VOUCHER_AMOUNT.toLocaleString('vi-VN')}đ.`);
      }
      const total = subtotal - discount - voucherDiscount;
      // Điểm theo từng loại gạo: loại có điểm riêng tính theo túi/bao, còn lại theo tiền.
      const pointsEarned = customerPhone
        ? pointsForSale(lines.map(({ product, quantity }) => ({
          price: product.price, quantity, points_per_unit: product.points_per_unit,
        })), total)
        : 0;

      // Khách có số điện thoại thì tạo hoặc cập nhật hồ sơ tích điểm.
      let customerId = null;
      if (customerPhone) {
        const existing = db.prepare('SELECT * FROM retail_customers WHERE phone = ?').get(customerPhone);

        // Kiểm tra đủ điểm NGAY TRONG transaction, dựa trên số điểm đang có
        // trước khi cộng điểm của chính hoá đơn này.
        if (pointsUsed > 0) {
          const available = existing?.points ?? 0;
          if (available < pointsUsed) {
            throw new HttpError(400,
              `Khách chỉ có ${available} điểm, cần ${pointsUsed} điểm để đổi ${rewardCount + vouchers} phần quà/voucher.`);
          }
        }

        if (existing) {
          customerId = existing.id;
          // Trừ có điều kiện: nếu điểm vừa bị dùng ở nơi khác thì không dòng nào
          // đổi và cả hoá đơn bị huỷ, tránh trừ điểm quá số đang có.
          const changed = db.prepare(`
            UPDATE retail_customers
            SET points = points + ? - ?, total_spent = total_spent + ?, visit_count = visit_count + 1,
                full_name = COALESCE(?, full_name), updated_at = datetime('now')
            WHERE id = ? AND points >= ?
          `).run(pointsEarned, pointsUsed, total, customerName, customerId, pointsUsed).changes;
          if (!changed) {
            throw new HttpError(409, 'Điểm của khách vừa thay đổi. Vui lòng tra cứu lại số điện thoại.');
          }
        } else {
          if (pointsUsed > 0) {
            throw new HttpError(400, 'Khách chưa có điểm nào nên chưa đổi quà được.');
          }
          customerId = db.prepare(`
            INSERT INTO retail_customers (phone, full_name, points, total_spent, visit_count)
            VALUES (?, ?, ?, ?, 1)
          `).run(customerPhone, customerName, pointsEarned, total).lastInsertRowid;
        }
      }

      const invoiceId = db.prepare(`
        INSERT INTO retail_invoices
          (customer_id, customer_phone, customer_name, customer_address, subtotal, discount,
           discount_percent, total_kg, total, points_earned, points_used, payment_method, note, created_by,
           voucher_discount)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        customerId, customerPhone, customerName, customerAddress, subtotal, discount, appliedPercent,
        totalKg, total, pointsEarned, pointsUsed, paymentMethod, invoiceNote, req.user.id, voucherDiscount
      ).lastInsertRowid;

      db.prepare('UPDATE retail_invoices SET code = ? WHERE id = ?').run(invoiceCode(invoiceId), invoiceId);

      const insItem = db.prepare(`
        INSERT INTO retail_invoice_items
          (invoice_id, product_id, product_name, unit, price, quantity, cost_price, is_reward)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const { product, quantity } of lines) {
        insItem.run(invoiceId, product.id, product.name, product.unit,
          product.price, quantity, product.cost_price ?? 0, 0);
      }
      // Quà ghi giá 0 nhưng vẫn giữ giá vốn để báo cáo lãi không bị thổi phồng.
      for (const { product, quantity } of rewardLines) {
        insItem.run(invoiceId, product.id, product.name, product.unit,
          0, quantity, product.cost_price ?? 0, 1);
      }
      // Quà khuyến mãi theo đợt, tính từ hàng thật trong hoá đơn (bán quầy không trừ kho online).
      const gift = promoGiftFor(lines, req.body?.promo_gift);
      if (gift) {
        db.prepare(`
          INSERT INTO retail_invoice_items
            (invoice_id, product_id, product_name, unit, price, quantity, cost_price, is_reward, promo)
          VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?)
        `).run(invoiceId, gift.product?.id ?? null, gift.product?.name || gift.choice.name,
          gift.product?.unit || 'kg', gift.kg, gift.product?.cost_price ?? 0, gift.promo.code);
      }
      // Trừ tồn Cửa hàng Nguyễn Cao và ghi nhật ký kho, trong cùng transaction với hoá đơn. 01/12/2026: tồn không được
      // âm — số trên máy không đủ thì không bán, báo điều chuyển từ Kho Bồ Sơn hoặc kiểm kê lại cho đúng hàng thật.
      const sold = new Map();
      for (const { product, quantity } of [...lines, ...rewardLines]) sold.set(product.id, (sold.get(product.id) || 0) + quantity);
      if (gift?.product && Number.isInteger(gift.kg)) sold.set(gift.product.id, (sold.get(gift.product.id) || 0) + gift.kg);
      for (const [productId, quantity] of sold) {
        // Phần đang giữ cho đơn web chờ chuyển về Kho Bồ Sơn (pending_bs) không bán ở quầy (01/12/2026).
        const p = db.prepare('SELECT name, unit, stock, pending_bs FROM products WHERE id = ?').get(productId);
        const held = Number(p?.pending_bs) || 0;
        const left = Math.max(0, Math.round(((Number(p?.stock) || 0) - held) * 1000) / 1000);
        const ok = quantity <= left && moveStock({
          productId, warehouse: STORE, delta: -quantity, kind: 'counter',
          ref: { type: 'retail_invoice', id: invoiceId, code: invoiceCode(invoiceId) }, actor: req.user,
        });
        if (!ok) {
          const fmt = (n) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
          throw new HttpError(400, `“${p?.name || 'Hàng'}” ở Cửa hàng Nguyễn Cao chỉ còn ${fmt(left)} ${p?.unit || ''} bán được${held > 0 ? ` (đang giữ ${fmt(held)} cho đơn web chờ chuyển về Kho Bồ Sơn)` : ''}. Điều chuyển từ Kho Bồ Sơn hoặc kiểm kê lại rồi bán.`, { items: 'Cửa hàng không đủ hàng trên máy.' });
        }
      }
      return invoiceId;
    });

    const invoiceId = create();
    const invoice = withItems(db.prepare('SELECT * FROM retail_invoices WHERE id = ?').get(invoiceId));
    const customer = invoice.customer_id
      ? db.prepare('SELECT * FROM retail_customers WHERE id = ?').get(invoice.customer_id)
      : null;

    writeAdminAudit(req, {
      action: 'create', entityType: 'retail_invoice', entityId: invoice.code,
      after: { code: invoice.code, total: invoice.total, customer_phone: invoice.customer_phone },
    });

    res.status(201).json({ invoice, customer });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 * Tra cứu hoá đơn cũ
 * ------------------------------------------------------------------ */

/** GET /api/retail/invoices?q=&from=&to=&limit=&offset=
 *  q: mã hoá đơn, số điện thoại hoặc tên khách.
 */
router.get('/invoices', (req, res, next) => {
  try {
    const result = db.transaction(() => {
    const limit = toInteger(req.query.limit, { min: 1, max: 100 }) ?? 20;
    const offset = toInteger(req.query.offset, { min: 0, max: 100_000 }) ?? 0;
    const q = cleanText(req.query.q, 60);
    const from = cleanText(req.query.from, 10);   // YYYY-MM-DD
    const to = cleanText(req.query.to, 10);

    const isDate = (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!isDate(from) || !isDate(to)) {
      throw new HttpError(400, 'Ngày lọc phải theo dạng YYYY-MM-DD.');
    }

    const where = [];
    const params = [];
    if (q) {
      // Cho phép gõ "HD12", "12", số điện thoại hoặc tên khách.
      const digits = q.replace(/\D/g, '');
      const phone = phoneKey(q);
      where.push(`(
        code = ?
        OR code LIKE ? ESCAPE '\\'
        OR (? <> '' AND customer_phone = ?)
        OR (? <> '' AND customer_phone LIKE ? ESCAPE '\\')
        OR IFNULL(customer_name, '') LIKE ? ESCAPE '\\'
      )`);
      const escaped = q.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      const codeExact = digits ? invoiceCode(Number(digits)) : q.toUpperCase();
      const like = `%${escaped}%`;
      const digitsLike = `%${digits.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
      params.push(codeExact, like, phone || '', phone || '', digits, digitsLike, like);
    }
    // Lọc theo ngày ở Việt Nam, không phải ngày UTC lưu trong cơ sở dữ liệu.
    if (from) { where.push(`${localDate('created_at')} >= ?`); params.push(from); }
    if (to) { where.push(`${localDate('created_at')} <= ?`); params.push(to); }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) c FROM retail_invoices ${clause}`).get(...params).c;
    const invoices = db
      .prepare(`SELECT * FROM retail_invoices ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);

    const items = db.prepare(`SELECT * FROM retail_invoice_items WHERE invoice_id IN
      (SELECT id FROM retail_invoices ${clause} ORDER BY id DESC LIMIT ? OFFSET ?)
      ORDER BY invoice_id, id`).all(...params, limit, offset);
      for (const inv of invoices) inv.debt_company = debtCompanyFor(inv.customer_phone);
      return { invoices: attachItems(invoices, items, 'invoice_id'), total, limit, offset };
    })();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/** GET /api/retail/invoices/:id — xem lại một hoá đơn (nhận id hoặc mã HD000123) */
router.get('/invoices/:id', (req, res, next) => {
  try {
    const raw = String(req.params.id || '');
    const id = toInteger(raw.replace(/^HD/i, ''), { min: 1 });
    if (!id) throw new HttpError(404, 'Không tìm thấy hoá đơn.');

    const invoice = db.prepare('SELECT * FROM retail_invoices WHERE id = ?').get(id);
    if (!invoice) throw new HttpError(404, 'Không tìm thấy hoá đơn.');

    const customer = invoice.customer_id
      ? db.prepare('SELECT * FROM retail_customers WHERE id = ?').get(invoice.customer_id)
      : null;
    res.json({ invoice: withItems(invoice), customer });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 * Đổi / trả hàng
 * ------------------------------------------------------------------ */

const getReturnItems = db.prepare(
  'SELECT * FROM retail_return_items WHERE return_id = ? ORDER BY id'
);

function withReturnItems(row) {
  return row ? { ...row, items: getReturnItems.all(row.id) } : null;
}

/** GET /api/retail/returns?limit=30 — các phiếu đổi trả gần đây. */
router.get('/returns', (req, res, next) => {
  try {
    const limit = toInteger(req.query.limit, { min: 1, max: 100 }) ?? 30;
    const rows = db.prepare(`
      SELECT r.*, i.code AS invoice_code, i.customer_name, i.customer_phone
      FROM retail_returns r JOIN retail_invoices i ON i.id = r.invoice_id
      ORDER BY r.id DESC LIMIT ?
    `).all(limit);
    res.json({ returns: rows.map(withReturnItems) });
  } catch (err) {
    next(err);
  }
});

/** POST /api/retail/returns
 * body: { invoice_id, return_type, reason, refund_amount?, refund_method?, note?, items }
 */
router.post('/returns', (req, res, next) => {
  try {
    const invoiceId = toInteger(req.body?.invoice_id, { min: 1 });
    const returnType = req.body?.return_type;
    const reason = cleanText(req.body?.reason, LIMITS.note);
    const note = cleanText(req.body?.note, LIMITS.note);
    if (!invoiceId) throw new HttpError(400, 'Chưa chọn hoá đơn cần đổi/trả.');
    if (!['return', 'exchange'].includes(returnType)) {
      throw new HttpError(400, 'Hình thức xử lý phải là đổi hàng hoặc trả hàng.');
    }
    if (!reason || reason.length < 3) {
      throw new HttpError(400, 'Vui lòng nhập lý do đổi/trả.', { reason: 'Nhập lý do đổi/trả.' });
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!rawItems.length || rawItems.length > MAX_LINES) {
      throw new HttpError(400, 'Chọn ít nhất một sản phẩm cần đổi/trả.');
    }

    const wanted = new Map();
    for (const row of rawItems) {
      const itemId = toInteger(row?.invoice_item_id, { min: 1 });
      const quantity = toInteger(row?.quantity, { min: 1, max: MAX_QTY_PER_LINE });
      if (!itemId || !quantity) throw new HttpError(400, 'Sản phẩm hoặc số lượng đổi/trả không hợp lệ.');
      wanted.set(itemId, (wanted.get(itemId) || 0) + quantity);
    }

    const refundMethod = returnType === 'exchange' ? 'none' : (req.body?.refund_method || 'cash');
    if (!['cash', 'transfer', 'none'].includes(refundMethod) || (returnType === 'return' && refundMethod === 'none')) {
      throw new HttpError(400, 'Hình thức hoàn tiền không hợp lệ.');
    }

    const create = db.transaction(() => {
      const invoice = db.prepare('SELECT * FROM retail_invoices WHERE id = ?').get(invoiceId);
      if (!invoice) throw new HttpError(404, 'Không tìm thấy hoá đơn cần đổi/trả.');

      const selected = [];
      let selectedValue = 0;
      for (const [itemId, quantity] of wanted) {
        const item = db.prepare(
          'SELECT * FROM retail_invoice_items WHERE id = ? AND invoice_id = ?'
        ).get(itemId, invoiceId);
        if (!item) throw new HttpError(400, 'Có sản phẩm không thuộc hoá đơn đã chọn.');
        const processed = db.prepare(`
          SELECT COALESCE(SUM(ri.quantity), 0) quantity
          FROM retail_return_items ri
          JOIN retail_returns r ON r.id = ri.return_id
          WHERE r.invoice_id = ? AND ri.invoice_item_id = ?
        `).get(invoiceId, itemId).quantity;
        if (quantity > item.quantity - processed) {
          throw new HttpError(400, `“${item.product_name}” chỉ còn ${item.quantity - processed} ${item.unit} có thể đổi/trả.`);
        }
        selected.push({ item, quantity });
        selectedValue += item.price * quantity;
      }

      let refundAmount = 0;
      if (returnType === 'return') {
        const rawRefund = req.body?.refund_amount;
        refundAmount = rawRefund === '' || rawRefund == null
          ? Math.min(selectedValue, invoice.total)
          : toInteger(rawRefund, { min: 0, max: invoice.total });
        if (refundAmount == null) throw new HttpError(400, 'Số tiền hoàn không hợp lệ.');
        const refunded = db.prepare(
          "SELECT COALESCE(SUM(refund_amount), 0) amount FROM retail_returns WHERE invoice_id = ? AND return_type = 'return'"
        ).get(invoiceId).amount;
        if (refunded + refundAmount > invoice.total) {
          throw new HttpError(400, `Tổng tiền hoàn không được vượt ${invoice.total.toLocaleString('vi-VN')}đ.`);
        }
      }

      // Trả hàng (hoàn tiền) thì phần đó coi như huỷ mua: trừ lại điểm đã cộng, theo tỉ lệ
      // tổng tiền đã hoàn trên số tiền khách trả. Hoàn hết tiền thì trừ hết điểm của hoá đơn.
      // Cộng dồn qua các phiếu nên trả làm nhiều lần cũng không trừ trùng. Khách đã tiêu
      // điểm rồi thì chỉ trừ tới 0, và ghi đúng số điểm thực trừ được.
      let pointsRemoved = 0;
      if (returnType === 'return' && refundAmount > 0 && invoice.customer_id && invoice.points_earned > 0) {
        const prior = db.prepare(`
          SELECT COALESCE(SUM(refund_amount), 0) refunded, COALESCE(SUM(points_removed), 0) removed
          FROM retail_returns WHERE invoice_id = ? AND return_type = 'return'
        `).get(invoiceId);
        const refundedTotal = prior.refunded + refundAmount;
        const shouldRemove = refundedTotal >= invoice.total
          ? invoice.points_earned
          : Math.round((invoice.points_earned * refundedTotal) / invoice.total);
        const wanted = Math.max(0, Math.min(invoice.points_earned, shouldRemove) - prior.removed);
        if (wanted > 0) {
          const have = db.prepare('SELECT points FROM retail_customers WHERE id = ?').get(invoice.customer_id)?.points ?? 0;
          pointsRemoved = Math.min(wanted, Math.max(0, have));
          if (pointsRemoved > 0) {
            db.prepare(`
              UPDATE retail_customers SET points = points - ?, updated_at = datetime('now')
              WHERE id = ? AND points >= ?
            `).run(pointsRemoved, invoice.customer_id, pointsRemoved);
          }
        }
      }

      const info = db.prepare(`
        INSERT INTO retail_returns
          (invoice_id, return_type, reason, refund_amount, refund_method, note, created_by, points_removed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(invoiceId, returnType, reason, refundAmount, refundMethod, note, req.user.id, pointsRemoved);
      const returnId = info.lastInsertRowid;
      db.prepare('UPDATE retail_returns SET code = ? WHERE id = ?').run(returnCode(returnId), returnId);

      const insertItem = db.prepare(`
        INSERT INTO retail_return_items
          (return_id, invoice_item_id, product_name, unit, price, quantity)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const { item, quantity } of selected) {
        insertItem.run(returnId, item.id, item.product_name, item.unit, item.price, quantity);
      }
      return returnId;
    });

    const returnId = create();
    const row = db.prepare(`
      SELECT r.*, i.code AS invoice_code, i.customer_name, i.customer_phone
      FROM retail_returns r JOIN retail_invoices i ON i.id = r.invoice_id
      WHERE r.id = ?
    `).get(returnId);
    const saved = withReturnItems(row);
    writeAdminAudit(req, {
      action: 'create', entityType: 'retail_return', entityId: saved.code,
      after: {
        code: saved.code, invoice_code: saved.invoice_code, return_type: saved.return_type,
        refund_amount: saved.refund_amount, reason: saved.reason, points_removed: saved.points_removed,
      },
    });
    res.status(201).json({ return: saved });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ *
 * Thống kê nhanh cho màn hình bán hàng
 * ------------------------------------------------------------------ */
router.get('/stats', (req, res) => {
  // Cả hai vế đều quy về ngày theo giờ Việt Nam, nếu không thì hoá đơn bán
  // lúc sáng sớm (giờ UTC còn là hôm trước) sẽ bị đếm sai ngày.
  const today = db.prepare(`
    SELECT COUNT(*) c, COALESCE(SUM(total), 0) s, COALESCE(SUM(discount + voucher_discount), 0) d
    FROM retail_invoices
    WHERE ${localDate('created_at')} = ${localDate("'now'")}
  `).get();

  res.json({
    stats: {
      todayInvoices: today.c,
      todayRevenue: today.s,
      todayDiscount: today.d,
      customers: db.prepare('SELECT COUNT(*) c FROM retail_customers').get().c,
      invoices: db.prepare('SELECT COUNT(*) c FROM retail_invoices').get().c,
    },
  });
});

export default router;
