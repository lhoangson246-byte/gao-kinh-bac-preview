import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deliveryEta, formatVND, pointsForLines, slotInfo } from '../api';
import { loadShopSettings } from '../shopInfo.js';
import { useI18n } from '../i18n/index.jsx';
import TransferBox from './TransferBox.jsx';

const formatPhone = (phone) => String(phone || '').replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');

/**
 * Trang "Đặt hàng thành công" (03/12/2026), làm cho điện thoại trước: gói gọn trong MỘT màn hình, khách không phải cuộn.
 * Anh shipper bê gạo + lời cảm ơn, mã đơn (bấm chép), giờ giao dự kiến, 4 bước đơn hàng, tóm tắt hàng / địa chỉ / tổng tiền,
 * nút Theo dõi đơn, Zalo và Gọi cửa hàng (số lấy ở cài đặt cửa hàng, không có thì ẩn). Chuyển khoản: số tài khoản và mã QR
 * gập trong một dòng, bấm mới mở. `extra`: phần thêm ở cuối (mời tạo tài khoản cho khách đặt nhanh), cũng gập lại.
 */
export default function OrderSuccess({ order, token = null, extra = null, extraLabel = '' }) {
  const { t, unit } = useI18n();
  const [contact, setContact] = useState({ phone: '', zalo: '' });
  const [copied, setCopied] = useState(false);
  const eta = deliveryEta(order.created_at, order.delivery_slot);
  const slot = slotInfo(eta.slot);
  const items = (order.items || []).filter((i) => !i.promo);
  const gifts = (order.items || []).filter((i) => i.promo);
  const points = pointsForLines(items.filter((i) => !i.is_reward), order.total - (order.shipping_fee || 0));
  const bank = order.payment_method === 'bank';

  useEffect(() => { document.title = `${t('quick.successTitle')} · Gạo Kinh Bắc`; }, [t]);
  useEffect(() => {
    let alive = true;
    loadShopSettings().then((s) => alive && setContact({ phone: s?.contact_phone || '', zalo: s?.zalo_phone || s?.contact_phone || '' }));
    return () => { alive = false; };
  }, []);

  const copy = () => {
    navigator.clipboard?.writeText(order.code).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  };
  const steps = ['osp.step1', 'osp.step2', 'osp.step3', 'osp.step4'];

  return (
    <section className="osp" role="status" aria-live="polite">
      <div className="osp-hero">
        <img src="/shipper.webp" alt={t('eta.shipperAlt')} width="468" height="361" decoding="async" />
        <div>
          <span className="osp-badge">✓ {t('osp.received')}</span>
          <h1>{t('quick.successTitle')}</h1>
          <p>{t('osp.thanks', { name: order.receiver_name })} {t('quick.successCall', { phone: formatPhone(order.phone) })}</p>
        </div>
      </div>

      <div className="osp-code">
        <span>{t('orders.yourCode')}</span>
        <b>{order.code}</b>
        <button type="button" onClick={copy}>{copied ? `✓ ${t('osp.copied')}` : `📋 ${t('osp.copy')}`}</button>
      </div>

      <p className="osp-eta">
        <span aria-hidden="true">🚚</span>
        <span>{eta.fast ? t('eta.fast') : t('eta.slot', { slot: t(`slot.${slot?.session || 'sang'}`).toLowerCase(), time: slot?.time || '', date: eta.date })}</span>
      </p>

      <ol className="osp-steps" aria-label={t('osp.stepsAria')}>
        {steps.map((key, i) => <li key={key} className={i === 0 ? 'done' : ''}><span aria-hidden="true">{i === 0 ? '✓' : i + 1}</span>{t(key)}</li>)}
      </ol>

      <div className="osp-summary">
        <p className="osp-items">
          <b>{t('osp.items', { n: items.length })}:</b>{' '}
          {items.map((i) => `${i.product_name} × ${i.quantity} ${unit(i.unit)}`).join(' · ')}
          {gifts.map((g) => ` · 🌸 ${g.product_name} ${g.quantity} kg`).join('')}
        </p>
        <p className="osp-addr">📍 {order.address}</p>
        {(order.discount > 0 || order.shipping_fee > 0 || points > 0) && (
          <p className="osp-extra">
            {order.shipping_fee > 0 && <span>{t('cart.shipping')} {formatVND(order.shipping_fee)}</span>}
            {order.discount > 0 && <span>🎁 −{formatVND(order.discount)}</span>}
            {points > 0 && <span>★ +{points} {t('osp.points')}</span>}
          </p>
        )}
        <div className="osp-total">
          <span>{t('osp.total')}<small>{bank ? t('osp.payBank') : t('osp.payCod')}</small></span>
          <b>{formatVND(order.total)}</b>
        </div>
      </div>

      {bank && (
        <details className="osp-fold">
          <summary>🏦 {t('osp.transferToggle', { amount: formatVND(order.total) })}</summary>
          <TransferBox amount={order.total} order={order} guestToken={token} />
        </details>
      )}

      <Link className="btn btn-primary btn-block osp-track" to={`/tra-cuu-don?ma=${order.code}`} state={{ phone: order.phone }}>{t('eta.track')}</Link>
      {(contact.zalo || contact.phone) && (
        <div className={`osp-contact${contact.zalo && contact.phone ? ' two' : ''}`}>
          {contact.zalo && <a className="btn osp-zalo" href={`https://zalo.me/${contact.zalo}`} target="_blank" rel="noopener noreferrer"><b>Zalo</b> {t('osp.chatZalo')}</a>}
          {contact.phone && <a className="btn btn-secondary" href={`tel:${contact.phone}`}>📞 {t('osp.call')}</a>}
        </div>
      )}
      <Link className="osp-back" to="/">← {t('quick.continue')}</Link>

      {extra && (
        <details className="osp-fold">
          <summary>⭐ {extraLabel}</summary>
          {extra}
        </details>
      )}
    </section>
  );
}
