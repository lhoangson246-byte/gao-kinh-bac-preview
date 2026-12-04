import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';

/*
 * Màn hình chào khi khách mở link (02/12/2026): logo → anh shipper "Gạo Kinh Bắc - giao hàng hoả tốc" kèm "Giao hàng tại
 * thành phố Bắc Ninh · giao trong ngày". Mỗi lần mở trang (phiên trình duyệt) hiện MỘT lần, chạm vào là bỏ qua.
 * Chỉ dùng transform / opacity (card đồ hoạ tự chạy) để không làm điện thoại chậm.
 */
const SEEN_KEY = 'gao_splash_seen';
const LOGO_MS = 1300;
const SHIPPER_MS = 2000;
const FADE_MS = 400;

const seen = () => { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
const markSeen = () => { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* bỏ qua */ } };

export default function Splash() {
  const { t } = useI18n();
  const [stage, setStage] = useState(() => (seen() ? 'done' : 'logo'));   // logo → shipper → leaving → done

  useEffect(() => {
    if (stage === 'done') return undefined;
    markSeen();
    const next = { logo: ['shipper', LOGO_MS], shipper: ['leaving', SHIPPER_MS], leaving: ['done', FADE_MS] }[stage];
    const timer = window.setTimeout(() => setStage(next[0]), next[1]);
    return () => window.clearTimeout(timer);
  }, [stage]);

  if (stage === 'done') return null;
  const skip = () => setStage((s) => (s === 'leaving' ? s : 'leaving'));
  return (
    <div className={`splash stage-${stage}`} role="dialog" aria-label="Gạo Kinh Bắc" onClick={skip}>
      <div className="splash-logo" aria-hidden={stage !== 'logo'}>
        <img src="/logo-full.webp" alt="Gạo Kinh Bắc" width="320" height="320" decoding="async" fetchpriority="high" />
      </div>
      <div className="splash-shipper" aria-hidden={stage === 'logo'}>
        <img src="/shipper.webp" alt={t('eta.shipperAlt')} width="468" height="361" decoding="async" />
        <h1>{t('home.deliveryIn')} <span>{t('home.deliveryCity')}</span></h1>
        <p className="splash-sameday">⚡ {t('splash.sameDay')}</p>
        <ul>
          <li><span aria-hidden="true">🏠</span> {t('home.forFamily')}</li>
          <li><span aria-hidden="true">🏭</span> {t('home.forKitchens')}</li>
        </ul>
      </div>
      <button type="button" className="splash-skip" onClick={(e) => { e.stopPropagation(); skip(); }}>{t('splash.skip')}</button>
    </div>
  );
}
