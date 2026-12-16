import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { formatVND } from '../api';
import { useI18n } from '../i18n/index.jsx';
import { useStorefront } from './Footer.jsx';
import { HeroArt, KindIcon, ReasonArt, SectorArt, StatIcon } from './NewsArt.jsx';

const formatPhone = (phone) => String(phone || '').replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');
const PRICE_PATH = '/bang-tin/gia-gao-hom-nay';
const POSTS_SHOWN = 6;

/** Mở khung chat ở cô bé mascot: hỏi Bé Gạo một câu, hoặc mở phần chat với nhân viên. */
export const askChat = (text = '', view = 'bot') => window.dispatchEvent(new CustomEvent('gao:ask', { detail: { text, view } }));

function useContact() {
  const settings = useStorefront();
  const phone = settings?.contact_phone || '';
  return { phone, zalo: settings?.zalo_phone || phone, email: settings?.contact_email || '' };
}

/** Thanh mục của bảng tin: ba tab của "Về chúng tôi" đứng đầu, rồi tới các mục trong bảng tin. */
export function NewsNav() {
  const { t } = useI18n();
  const { phone } = useContact();
  return (
    <nav className="nl-nav" aria-label={t('news.tab')}>
      <div className="nl-links">
        <NavLink to="/bang-tin">{t('news.tab')}</NavLink>
        <Link to="/ve-chung-toi">{t('about.tabInfo')}</Link>
        <Link to="/ve-chung-toi/danh-gia">{t('about.tabReviews')}</Link>
        <Link to={PRICE_PATH}>{t('nl.priceList')}</Link>
        <Link to="/bang-tin#doi-tac">{t('nl.partners')}</Link>
        <Link to="/bang-tin#bai-viet">{t('nl.articles')}</Link>
        <a href="#lien-he">{t('nl.contact')}</a>
      </div>
      <div className="nl-nav-side">
        <Link className="btn btn-primary" to={PRICE_PATH}>{t('news.seeToday')}</Link>
        {phone && <a href={`tel:${phone}`}>{t('nl.hotline', { phone: formatPhone(phone) })}</a>}
      </div>
    </nav>
  );
}

/** "500+" / "1.000+" chạy từ 0 khi khách cuộn tới; máy bật "giảm chuyển động" thì hiện luôn số cuối. */
function CountUp({ value }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    setShown(value);
    const m = /^(\D*)(\d[\d.]*)(.*)$/.exec(value);
    const target = m ? Number(m[2].replace(/\./g, '')) : 0;
    if (!ref.current || target < 5 || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      const start = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - start) / 1300);
        const n = Math.round(target * (1 - (1 - k) ** 3));
        setShown(k < 1 ? `${m[1]}${m[2].includes('.') ? n.toLocaleString('vi-VN') : n}${m[3]}` : value);
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    watch.observe(ref.current);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [value]);
  return <b ref={ref}><span aria-hidden="true">{shown}</span><span className="sr-only">{value}</span></b>;
}

/** Dải cuộn ngang có nút trái / phải; đủ chỗ thì nằm giữa, không hiện nút. */
function Carousel({ label, children }) {
  const { t } = useI18n();
  const ref = useRef(null);
  const [ends, setEnds] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setEnds({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const size = new ResizeObserver(measure);
    size.observe(el);
    return () => { el.removeEventListener('scroll', measure); size.disconnect(); };
  }, [children]);
  const move = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrows = ends.left || ends.right;
  return (
    <div className="nl-carousel">
      {arrows && <button type="button" className="nl-arrow left" disabled={!ends.left} aria-label={t('nl.prev')} onClick={() => move(-1)}>‹</button>}
      <ul className={`nl-track${arrows ? '' : ' fits'}`} ref={ref} aria-label={label} tabIndex={arrows ? 0 : undefined}>{children}</ul>
      {arrows && <button type="button" className="nl-arrow right" disabled={!ends.right} aria-label={t('nl.next')} onClick={() => move(1)}>›</button>}
    </div>
  );
}

/** Khung cuối trang: hỏi Bé Gạo giá loại gạo mình cần (mở khung chat và gửi luôn câu hỏi), hoặc gọi / nhắn Zalo. */
export function AskBanner({ cta }) {
  const { t } = useI18n();
  const { phone, zalo, email } = useContact();
  const [text, setText] = useState('');
  if (!cta) return null;
  const submit = (e) => { e.preventDefault(); askChat(text.trim()); setText(''); };
  return (
    <section className="nl-cta" id="lien-he">
      <div className="nl-cta-text">
        <h2>{cta.title}</h2>
        <p>{cta.text}</p>
        <form className="nl-ask" onSubmit={submit}>
          <input type="text" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={t('nl.askPlaceholder')} aria-label={t('nl.askPlaceholder')} />
          <button className="btn btn-primary">{t('nl.askButton')}</button>
        </form>
        <div className="nl-chips">
          {['nl.q1', 'nl.q2', 'nl.q3', 'nl.q4'].map((key) => <button key={key} type="button" onClick={() => askChat(t(key))}>{t(key)}</button>)}
        </div>
        <div className="nl-actions">
          {phone && <a className="btn btn-ghost" href={`tel:${phone}`}>{t('nl.hotline', { phone: formatPhone(phone) })}</a>}
          {zalo && <a className="btn btn-ghost" href={`https://zalo.me/${zalo}`} target="_blank" rel="noopener noreferrer">{t('nl.zalo')}</a>}
          {email && <a className="btn btn-ghost" href={`mailto:${email}`}>{email}</a>}
          <Link className="btn btn-ghost" to={PRICE_PATH}>{t('nl.fullPrices')}</Link>
        </div>
      </div>
      <div className={`nl-cta-art${cta.image_url ? ' photo' : ''}`}>
        {cta.image_url ? <img src={cta.image_url} alt="" loading="lazy" decoding="async" /> : (
          <button type="button" className="nl-mascot" onClick={() => askChat()} aria-label={t('nl.askButton')}>
            <span className="nl-speech">{t('nl.speech')}</span>
            <img src="/mascot/body.webp" alt="" width="280" height="426" loading="lazy" />
            <img src="/mascot/head.webp" alt="" width="280" height="426" loading="lazy" />
          </button>
        )}
      </div>
    </section>
  );
}

function Section({ id, title, lead, children }) {
  return <section className="nl-section" id={id}><h2>{title}</h2>{lead && <p className="nl-lead">{lead}</p>}{children}</section>;
}

const Photo = ({ src, children }) => (src ? <img src={src} alt="" loading="lazy" decoding="async" /> : children);

/**
 * Trang đầu Bảng tin. `data` = { landing, prices, day, posts, cta } từ /api/news; nội dung chủ cửa hàng sửa ở
 * Quản trị → Bảng tin → Trang bảng tin. `renderPost` vẽ thẻ bài viết (dùng chung với trang chuyên mục).
 */
export default function NewsLanding({ data, renderPost }) {
  const { t, unit } = useI18n();
  const [allPosts, setAllPosts] = useState(false);
  const { landing: l, prices, posts } = data;
  const day = data.day.split('-').reverse().join('/');
  const has = (key) => !l.hidden.includes(key) && (!l[key].items || l[key].items.length > 0);

  // Mở thẳng /bang-tin#doi-tac: phần này vẽ sau khi tải dữ liệu nên phải tự cuộn tới.
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);

  return (
    <>
      <header className="nl-hero">
        <div className="nl-hero-text">
          <h1>{l.hero.title}</h1>
          {l.hero.subtitle && <p className="nl-sub">{l.hero.subtitle}</p>}
          {l.hero.text && <p>{l.hero.text}</p>}
          <div className="nl-actions">
            <Link className="btn btn-primary" to={PRICE_PATH}>{t('news.seeToday')}</Link>
            <button type="button" className="btn btn-secondary" onClick={() => askChat('', 'staff')}>{t('nl.wholesale')}</button>
          </div>
          {l.hero.note && <p className="nl-note">{l.hero.note}</p>}
        </div>
        <div className="nl-hero-art"><div><Photo src={l.hero.image_url}><HeroArt /></Photo></div></div>
      </header>

      {has('stats') && (
        <ul className="nl-stats">
          {l.stats.items.map((x, i) => <li key={i}><StatIcon name={x.icon} /><CountUp value={x.value} /><span>{x.label}</span>{x.note && <small>{x.note}</small>}</li>)}
        </ul>
      )}

      {has('partners') && (
        <Section id="doi-tac" title={l.partners.title} lead={l.partners.text}>
          <ul className="nl-partners">
            {l.partners.items.map((x, i) => (
              <li key={i}>{x.image_url && <img src={x.image_url} alt="" loading="lazy" decoding="async" />}<div><b>{x.name}</b>{x.note && <small>{x.note}</small>}</div></li>
            ))}
          </ul>
        </Section>
      )}

      {has('customers') && (
        <Section id="khach-hang" title={l.customers.title} lead={l.customers.text}>
          <Carousel label={l.customers.title}>
            {l.customers.items.map((x, i) => <li key={i} className="nl-customer"><span className="nl-customer-pic"><Photo src={x.image_url}><KindIcon kind={x.kind} /></Photo></span><b>{x.name}</b></li>)}
          </Carousel>
        </Section>
      )}

      {has('sectors') && (
        <Section id="nhom-gao" title={l.sectors.title}>
          <ul className="nl-sectors">
            {l.sectors.items.map((x, i) => <li key={i}><Photo src={x.image_url}><SectorArt name={x.art} /></Photo><div><h3>{x.title}</h3>{x.text && <p>{x.text}</p>}</div></li>)}
          </ul>
        </Section>
      )}

      {has('prices') && (
        <Section id="bang-gia" title={`${l.prices.title} ${day}`} lead={l.prices.text}>
          {prices.length === 0 ? <p className="muted">{t('news.noPrices')}</p> : (
            <ul className="nl-prices">
              {prices.map((p) => (
                <li key={p.id}><span><b>{p.name}</b><small>{unit(p.unit)}</small></span><strong>{p.original_price && <s>{formatVND(p.original_price)}</s>}{formatVND(p.price)}</strong></li>
              ))}
            </ul>
          )}
          <div className="nl-wholesale">
            <p>{l.prices.wholesale}</p>
            <div className="nl-actions">
              <Link className="btn btn-primary" to={PRICE_PATH}>{t('nl.fullPrices')}</Link>
              <button type="button" className="btn btn-secondary" onClick={() => askChat(t('nl.q4'))}>{t('nl.askButton')}</button>
            </div>
          </div>
        </Section>
      )}

      {has('reasons') && (
        <Section id="ly-do" title={l.reasons.title}>
          <ol className="nl-reasons">
            {l.reasons.items.map((x, i) => <li key={i}><i aria-hidden="true">{String(i + 1).padStart(2, '0')}</i><ReasonArt name={x.art} /><h3>{x.title}</h3>{x.text && <p>{x.text}</p>}</li>)}
          </ol>
        </Section>
      )}

      {has('posts') && (
        <Section id="bai-viet" title={l.posts.title}>
          <nav className="news-cats" aria-label={t('news.categories')}>
            {['gia-gao', 'kien-thuc', 'tin-tuc'].map((c) => <Link key={c} to={`/bang-tin/chuyen-muc/${c}`}>{t(`news.cat.${c}`)}</Link>)}
          </nav>
          {posts.length === 0 ? <p className="muted">{t('news.empty')}</p> : <ul className="news-list">{(allPosts ? posts : posts.slice(0, POSTS_SHOWN)).map(renderPost)}</ul>}
          {!allPosts && posts.length > POSTS_SHOWN && <p className="nl-more"><button type="button" className="btn btn-secondary" onClick={() => setAllPosts(true)}>{t('nl.morePosts', { n: posts.length - POSTS_SHOWN })}</button></p>}
        </Section>
      )}
    </>
  );
}
