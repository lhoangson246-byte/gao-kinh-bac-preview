import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { api, formatVND } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import { AskBanner, NewsNav } from '../components/NewsLanding.jsx';
import LayoutView from '../components/news/Elements.jsx';
import NotFound from './NotFound.jsx';

const SITE = 'https://gaokinhbac.com';
const CATEGORY_CODES = ['gia-gao', 'kien-thuc', 'tin-tuc'];
const isoTime = (v) => (v ? `${String(v).replace(' ', 'T').replace(/Z?$/, '')}Z` : '');
const vnDay = (v) => {
  const d = v ? new Date(isoTime(v)) : null;
  return d && !Number.isNaN(d.getTime()) ? new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
};
const dayOf = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

/**
 * Tiêu đề, mô tả, canonical của trang khi khách chuyển trang trong ứng dụng (máy chủ đã đặt sẵn khi mở link trực tiếp).
 * Rời bảng tin thì trả lại mô tả chung của trang web.
 */
function useSeo(title, description, path) {
  useEffect(() => {
    if (!title) return undefined;
    const meta = document.querySelector('meta[name="description"]');
    const before = meta?.getAttribute('content');
    let canonical = document.querySelector('link[rel="canonical"]');
    const created = !canonical;
    if (created) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    const beforeHref = canonical.getAttribute('href');
    document.title = `${title} | Gạo Kinh Bắc`;
    if (meta && description) meta.setAttribute('content', description);
    canonical.setAttribute('href', `${SITE}${path}`);
    return () => {
      if (meta && before != null) meta.setAttribute('content', before);
      if (created) canonical.remove(); else if (beforeHref) canonical.setAttribute('href', beforeHref);
    };
  }, [title, description, path]);
}

/** Nội dung bài (máy chủ đã tách thành khối; chỉ vẽ chữ, không có HTML). */
function Spans({ spans }) {
  return spans.map((s, i) => {
    if (s.href) {
      return s.href.startsWith('/')
        ? <Link key={i} to={s.href}>{s.text}</Link>
        : <a key={i} href={s.href} target="_blank" rel="noopener nofollow">{s.text}</a>;
    }
    return s.bold ? <strong key={i}>{s.text}</strong> : <span key={i}>{s.text}</span>;
  });
}

export function Blocks({ blocks }) {
  return blocks.map((b, i) => {
    if (b.type === 'h2') return <h2 key={i}>{b.text}</h2>;
    if (b.type === 'h3') return <h3 key={i}>{b.text}</h3>;
    if (b.type === 'ul') return <ul key={i}>{b.items.map((item, j) => <li key={j}><Spans spans={item} /></li>)}</ul>;
    if (b.type === 'img') return <figure key={i}><img src={b.src} alt={b.alt} loading="lazy" decoding="async" />{b.alt && <figcaption>{b.alt}</figcaption>}</figure>;
    return <p key={i}><Spans spans={b.spans} /></p>;
  });
}

export function PriceTable({ items, caption }) {
  const { t, unit } = useI18n();
  return (
    <div className="news-prices">
      <table>
        <caption>{caption}</caption>
        <thead><tr><th scope="col">{t('news.colRice')}</th><th scope="col">{t('news.colUnit')}</th><th scope="col">{t('news.colPrice')}</th></tr></thead>
        <tbody>
          {items.map((p) => (
            <tr key={`${p.id}-${p.unit}`}>
              <th scope="row">{p.name}</th>
              <td>{unit(p.unit)}</td>
              <td>{p.original_price ? <><s>{formatVND(p.original_price)}</s> </> : null}<b>{formatVND(p.price)}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Hero({ title, crumbs }) {
  return (
    <>
    <NewsNav />
    <header className="nl-title">
      <nav className="news-crumbs" aria-label="Breadcrumb">
        {crumbs.map(([name, to], i) => (
          <span key={i}>{i > 0 && ' › '}{to ? <Link to={to}>{name}</Link> : <span>{name}</span>}</span>
        ))}
      </nav>
      <h1>{title}</h1>
    </header>
    </>
  );
}

export function Card({ post }) {
  const { t } = useI18n();
  return (
    <li className="news-card">
      <Link to={`/bang-tin/${post.slug}`}>
        {post.cover_image_url && <img src={post.cover_image_url} alt="" loading="lazy" decoding="async" />}
        <span className={`news-tag ${post.category}`}>{t(`news.cat.${post.category}`)}</span>
        <h2>{post.title}</h2>
        {post.summary && <p>{post.summary}</p>}
        <time dateTime={isoTime(post.published_at)}>{vnDay(post.published_at)}</time>
      </Link>
    </li>
  );
}

/** /bang-tin: trang chủ cửa hàng tự thiết kế bằng trình kéo thả (/quan-tri/bang-tin), có giá hôm nay và bài mới. */
function LandingView() {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.news().then(setData).catch((err) => setError(err.message)); }, []);
  useSeo(data?.layout.seo.title, data?.layout.seo.description, '/bang-tin');
  const { can } = useAuth();
  // Mở thẳng /bang-tin#doi-tac: phần này vẽ sau khi tải dữ liệu nên phải tự cuộn tới.
  const { hash, key } = useLocation();
  useEffect(() => { if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [data, hash, key]);
  return (
    <div className="about-page news-page nl">
      <NewsNav />
      {error && <p className="alert error" role="alert">{error}</p>}
      {!data ? !error && <ListSkeleton rows={4} label={t('common.loading')} />
        : <LayoutView layout={data.layout} data={data} renderPost={(p) => <Card key={p.id} post={p} />} />}
      {can('news.edit') && <Link className="btn btn-primary nl-edit-link" to="/quan-tri/bang-tin">✏️ Sửa trang này</Link>}
    </div>
  );
}

function ListView({ category }) {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setData(null);
    api.news(category).then((d) => active && setData(d)).catch((err) => active && setError(err.message));
    return () => { active = false; };
  }, [category]);
  const title = t(`news.cat.${category}`);
  const posts = data?.posts;
  useSeo(`${title} — ${t('news.tab')}`, t(category === 'gia-gao' ? 'news.seoDescPrice' : 'news.seoDesc'), `/bang-tin/chuyen-muc/${category}`);
  return (
    <div className="about-page news-page">
      <Hero title={title} crumbs={[[t('news.home'), '/'], [t('news.tab'), '/bang-tin'], [title, '']]} />
      <nav className="news-cats" aria-label={t('news.categories')}>
        <NavLink to="/bang-tin" end>{t('news.all')}</NavLink>
        {CATEGORY_CODES.map((c) => <NavLink key={c} to={`/bang-tin/chuyen-muc/${c}`}>{t(`news.cat.${c}`)}</NavLink>)}
      </nav>
      {error && <p className="alert error" role="alert">{error}</p>}
      <section className="about-card">
        {!posts ? <ListSkeleton rows={3} label={t('common.loading')} />
          : posts.length === 0 ? <p className="muted">{t('news.empty')}</p>
          : <ul className="news-list">{posts.map((p) => <Card key={p.id} post={p} />)}</ul>}
      </section>
      <div className="el-page"><AskBanner cta={data?.cta} /></div>
    </div>
  );
}

function TodayView() {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.newsToday().then(setData).catch((err) => setError(err.message)); }, []);
  const day = dayOf(data?.day || new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10));
  useSeo(t('news.todaySeo', { day }), t('news.todayLead'), '/bang-tin/gia-gao-hom-nay');
  return (
    <div className="about-page news-page">
      <Hero title={t('news.todayTitle', { day })} crumbs={[[t('news.home'), '/'], [t('news.tab'), '/bang-tin'], [t('news.todayShort'), '']]} />
      <article className="about-card news-article">
        <p>{t('news.todayIntro')}</p>
        {error && <p className="alert error" role="alert">{error}</p>}
        {!data ? <ListSkeleton rows={4} label={t('common.loading')} />
          : data.prices.length ? <PriceTable items={data.prices} caption={t('news.priceCaption', { day })} />
          : <p className="muted">{t('news.noPrices')}</p>}
        <p><Link className="btn btn-primary" to="/">{t('news.orderNow')}</Link></p>
      </article>
      {data?.posts?.length > 0 && (
        <section className="about-card">
          <h2>{t('news.priceArticles')}</h2>
          <ul className="news-list">{data.posts.map((p) => <Card key={p.id} post={p} />)}</ul>
        </section>
      )}
      <div className="el-page"><AskBanner cta={data?.cta} /></div>
    </div>
  );
}

function PostView({ slug }) {
  const { t } = useI18n();
  const [post, setPost] = useState(null);
  const [missing, setMissing] = useState(false);
  const [cta, setCta] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setPost(null); setMissing(false);
    api.newsPost(slug).then((d) => { if (active) { setPost(d.post); setCta(d.cta); } })
      .catch((err) => { if (!active) return; if (err.status === 404) setMissing(true); else setError(err.message); });
    return () => { active = false; };
  }, [slug]);
  const firstText = post?.blocks.find((b) => b.type === 'p')?.spans.map((s) => s.text).join('') || '';
  useSeo(post?.title, (post?.summary || firstText).slice(0, 160), `/bang-tin/${slug}`);
  if (missing) return <NotFound />;
  const cat = post ? t(`news.cat.${post.category}`) : '';
  return (
    <div className="about-page news-page">
      <Hero title={post?.title || ''} crumbs={[[t('news.home'), '/'], [t('news.tab'), '/bang-tin'], ...(post ? [[cat, `/bang-tin/chuyen-muc/${post.category}`]] : [])]} />
      {error && <p className="alert error" role="alert">{error}</p>}
      <article className="about-card news-article">
        {!post ? <ListSkeleton rows={4} label={t('common.loading')} /> : (
          <>
            <p className="news-meta">
              <span className={`news-tag ${post.category}`}>{cat}</span>{' '}
              <time dateTime={isoTime(post.published_at)}>{vnDay(post.published_at)}</time> · {t('news.readMinutes', { n: post.reading_minutes })}
            </p>
            {post.summary && <p className="news-lead">{post.summary}</p>}
            {post.cover_image_url && <figure className="news-cover"><img src={post.cover_image_url} alt={post.title} /></figure>}
            <Blocks blocks={post.blocks} />
            {post.prices?.items?.length > 0 && (
              <PriceTable items={post.prices.items} caption={t('news.priceCaption', { day: dayOf(post.prices.taken_at?.slice(0, 10)) })} />
            )}
            <p><Link to="/bang-tin/gia-gao-hom-nay">{t('news.seeToday')}</Link> · <Link to="/">{t('news.orderHome')}</Link></p>
          </>
        )}
      </article>
      {post?.related?.length > 0 && (
        <section className="about-card">
          <h2>{t('news.related')}</h2>
          <ul className="news-list">{post.related.map((p) => <Card key={p.id} post={p} />)}</ul>
        </section>
      )}
      {post && <div className="el-page"><AskBanner cta={cta} /></div>}
    </div>
  );
}

/** /bang-tin, /bang-tin/chuyen-muc/:category, /bang-tin/gia-gao-hom-nay, /bang-tin/:slug */
export default function News() {
  const { slug, category } = useParams();
  if (category) return CATEGORY_CODES.includes(category) ? <ListView category={category} /> : <NotFound />;
  if (slug === 'gia-gao-hom-nay') return <TodayView />;
  if (slug) return <PostView slug={slug} />;
  return <LandingView />;
}
