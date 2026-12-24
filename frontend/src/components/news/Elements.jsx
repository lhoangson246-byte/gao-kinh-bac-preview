import { createContext, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatVND } from '../../api';
import { useI18n } from '../../i18n/index.jsx';
import { HeroArt, KindIcon, ReasonArt, SectorArt, StatIcon } from '../NewsArt.jsx';
import { AskBanner, Carousel, CountUp, askChat, formatPhone, useContact } from '../NewsLanding.jsx';
import { GLYPHS, LABELS, TEXT_TYPES, cleanHref, formatSize, guessLink, runsText, splitLines, walk } from './layout.js';
import RunsEditor from './RunsEditor.jsx';

/*
 * Vẽ trang Bảng tin từ cây phần tử (16/12/2026). Cùng một phần vẽ cho trang khách và trình thiết kế: khi có `edit` thì chữ
 * sửa được tại chỗ, link không bấm được, ô trống có lời nhắc. Tên lớp CSS khớp với layoutHtml ở backend/src/news-layout.js.
 * 18/12/2026: thêm khung nổi bật, link web (dạng link / tiêu đề / thẻ), ảnh có chú thích hoặc dạng thẻ, ảnh nền cho khối,
 * giấy tờ và đánh giá của trang "Về chúng tôi".
 */
const Ctx = createContext(null);
const classOf = (node) => ['el', `el-${node.t}`, ...Object.entries(node.s || {}).map(([key, value]) => `${key}-${value}`)].join(' ');

function Href({ to, children, ...rest }) {
  if (to.startsWith('/') && !to.startsWith('/api/')) return <Link to={to} {...rest}>{children}</Link>;
  return <a href={to} {...(to.startsWith('https://') ? { target: '_blank', rel: 'noopener nofollow' } : {})} {...rest}>{children}</a>;
}
function Runs({ runs }) {
  const { day } = useContext(Ctx);
  return runs.map((run, i) => {
    let node = run.s.replace(/\{ngày\}/gi, day);
    if (run.k) node = <s>{node}</s>;
    if (run.u) node = <u>{node}</u>;
    if (run.i) node = <i>{node}</i>;
    if (run.b) node = <b>{node}</b>;
    if (run.c) node = <span className={`c-${run.c}`}>{node}</span>;
    if (run.g) node = <mark className={`hl-${run.g}`}>{node}</mark>;
    return run.h ? <Href key={i} to={run.h}>{node}</Href> : <span key={i}>{node}</span>;
  });
}

export function IconArt({ name }) {
  const [group, key] = name.split(':');
  if (group === 'stat') return <StatIcon name={key} />;
  if (group === 'kind') return <KindIcon kind={key} />;
  if (group === 'sector') return <SectorArt name={key} />;
  if (group === 'reason') return <ReasonArt name={key} />;
  if (group === 'hero') return <HeroArt />;
  return <span className="el-mascot"><img src="/mascot/body.webp" alt="" loading="lazy" /><img src="/mascot/head.webp" alt="" loading="lazy" /></span>;
}

/** Ô chữ của phần tử: trang khách chỉ hiện, trình thiết kế sửa tại chỗ. */
function Words({ node, as: Tag, placeholder = 'Gõ chữ, hoặc gõ / để chèn…', ...rest }) {
  const { t } = useI18n();
  const { edit } = useContext(Ctx);
  // Chữ mặc định tự dịch (tiêu đề của trang Về chúng tôi): ô trống thì hiện theo ngôn ngữ của khách.
  const auto = node.p?.auto && !runsText(node.x) ? t(node.p.auto) : '';
  const oneLine = TEXT_TYPES[node.t];
  const list = node.s?.list;
  const Root = oneLine ? Tag : list === 'number' ? 'ol' : list === 'bullet' ? 'ul' : 'div';
  const Line = list ? 'li' : 'p';
  if (edit) {
    return <RunsEditor key={Root} as={Root} {...rest} data-auto={auto ? '' : undefined} id={node.id} runs={node.x} oneLine={oneLine} lineTag={Line} edit={edit} placeholder={auto || placeholder} label={LABELS[node.t]}
                       shortcuts={node.t === 'text' || node.t === 'heading'} enterNew={node.t === 'heading'}
                       onChange={(x) => edit.onChange(node.id, (cur) => ({ ...cur, x }), 'text')} />;
  }
  if (auto) return <Root {...rest}>{oneLine ? auto : <Line className="ln">{auto}</Line>}</Root>;
  if (oneLine) return <Root {...rest}><Runs runs={node.x} /></Root>;
  return <Root {...rest}>{splitLines(node.x).map((line, i) => <Line key={i} className="ln">{line.length ? <Runs runs={line} /> : <br />}</Line>)}</Root>;
}
/** Chữ nằm trong thuộc tính (con số, khung mời chat): sửa tại chỗ, không có định dạng. */
function Plain({ node, name, as: Tag = 'span', placeholder }) {
  const { edit } = useContext(Ctx);
  const value = node.p[name] || '';
  if (!edit) return <Tag>{value}</Tag>;
  return <RunsEditor as={Tag} id={`${node.id}:${name}`} runs={value ? [{ s: value }] : []} oneLine edit={edit} placeholder={placeholder} label={placeholder}
                     onChange={(x) => edit.onChange(node.id, (cur) => ({ ...cur, p: { ...cur.p, [name]: runsText(x) } }), `text:${name}`)} />;
}

function Button({ node, root }) {
  const { t } = useI18n();
  const { edit } = useContext(Ctx);
  const { phone, zalo, email } = useContact();
  const { action, kind, href, ask } = node.p;
  const [label, to] = {
    prices: [t('news.seeToday'), '/bang-tin/gia-gao-hom-nay'], link: [t('nl.more'), href], call: [t('nl.hotline', { phone: formatPhone(phone) }), phone && `tel:${phone}`],
    zalo: [t('nl.zalo'), zalo && `https://zalo.me/${zalo}`], email: [email, email && `mailto:${email}`], chat: [t('nl.askButton')], staff: [t('nl.wholesale')],
  }[action];
  const className = `${root.className} btn btn-${kind}`;
  if (edit) return <Words node={node} as="span" {...root} className={className} placeholder={label || 'Nút bấm'} />;
  const children = runsText(node.x) ? <Runs runs={node.x.map(({ h, ...run }) => run)} /> : label;
  if (action === 'chat' || action === 'staff') return <button type="button" className={className} onClick={() => askChat(action === 'chat' ? ask || '' : '', action === 'staff' ? 'staff' : 'bot')}>{children}</button>;
  return to ? <Href to={to} className={className}>{children}</Href> : null;
}

function FileLink({ node, root }) {
  const { t } = useI18n();
  const { edit } = useContext(Ctx);
  const [state, setState] = useState('');
  const { file, name, label, size, parts } = node.p;
  if (!file && !edit) return null;
  const kind = /\.(\w+)$/.exec(name)?.[1]?.toUpperCase() || 'TỆP';
  const inside = (
    <>
      <span className={`el-file-kind k-${kind.toLowerCase().replace(/x$/, '')}`}>{kind}</span>
      <span className="el-file-name"><b>{label || name || 'Chưa chọn tệp'}</b><small>{state === 'error' ? t('nl.downloadError') : file ? `${label && name !== label ? `${name} · ` : ''}${formatSize(size)}` : 'Chọn tệp ở khung Thuộc tính, hoặc thả tệp vào đây'}</small></span>
      <span className="el-file-go">{state === 'busy' ? t('nl.downloading') : t('nl.download')}</span>
    </>
  );
  if (edit) return <div {...root}>{inside}</div>;
  // Tệp lớn gửi theo nhiều phần: lấy từng phần rồi ghép lại thành một tệp.
  const save = async (e) => {
    if (parts <= 1) return;
    e.preventDefault();
    if (state === 'busy') return;
    setState('busy');
    try { await api.newsFileSave(node.p); setState(''); } catch { setState('error'); }
  };
  return <a {...root} href={api.newsFileUrl(file)} download rel="nofollow" onClick={save}>{inside}</a>;
}

function Posts({ node, root }) {
  const { t } = useI18n();
  const { posts, renderPost, edit } = useContext(Ctx);
  const [all, setAll] = useState(false);
  const { count, category, cats } = node.p;
  const list = posts.filter((post) => !category || post.category === category);
  return (
    <div {...root}>
      {cats && (
        <nav className="news-cats" aria-label={t('news.categories')}>
          {['gia-gao', 'kien-thuc', 'tin-tuc'].map((c) => <Link key={c} to={`/bang-tin/chuyen-muc/${c}`}>{t(`news.cat.${c}`)}</Link>)}
        </nav>
      )}
      {list.length === 0 ? <p className="muted">{t('news.empty')}</p> : <ul className="news-list">{(all && !edit ? list : list.slice(0, count)).map(renderPost)}</ul>}
      {!all && list.length > count && <p className="nl-more"><button type="button" className="btn btn-secondary" onClick={() => setAll(true)}>{t('nl.morePosts', { n: list.length - count })}</button></p>}
    </div>
  );
}

function Prices({ node, root }) {
  const { t, unit } = useI18n();
  const { prices } = useContext(Ctx);
  if (!prices.length) return <p {...root} className={`${root.className} muted`}>{t('news.noPrices')}</p>;
  return (
    <ul {...root} className={`${root.className} cols-${node.p.cols}`}>
      {prices.slice(0, node.p.count).map((p) => (
        <li key={p.id}><span><b>{p.name}</b><small>{unit(p.unit)}</small></span><strong>{p.original_price && <s>{formatVND(p.original_price)}</s>}{formatVND(p.price)}</strong></li>
      ))}
    </ul>
  );
}

/** Ảnh nền của khối ngang / thẻ: thẻ <img> nằm dưới nội dung (CSP không cho style=""). */
const Backdrop = ({ src }) => (src ? <img className="el-backdrop" src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : null);

function Picture({ node, root }) {
  const { edit, sel } = useContext(Ctx);
  const p = node.p || {};
  const cls = `${root.className}${p.view === 'card' ? ' view-card' : ''}`;
  if (!p.src) return edit ? <figure {...root} className={cls}><span className="el-noimage">🖼 Thả ảnh vào đây, bấm đúp để chọn ảnh</span></figure> : null;
  const img = <img src={p.src} alt={p.alt} loading="lazy" decoding="async" draggable={false} />;
  const caption = edit && (sel === node.id || p.caption || p.view === 'card');
  return (
    <figure {...root} className={cls}>
      <div className="el-pic">{p.href && !edit ? <Href to={p.href}>{img}</Href> : img}</div>
      {caption ? <Plain node={node} name="caption" as="figcaption" placeholder="Thêm chú thích ảnh…" /> : p.caption && <figcaption>{p.caption}</figcaption>}
    </figure>
  );
}

const hostOf = (href) => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch { return 'gaokinhbac.com'; } };
/** Link web hiện theo ba kiểu của Lark: link trần, tiêu đề, thẻ có ảnh và mô tả. */
function WebLink({ node, root }) {
  const { edit, posts } = useContext(Ctx);
  const [draft, setDraft] = useState('');
  const { href, view, title, desc, image } = node.p;
  if (!href) {
    if (!edit) return null;
    const save = () => {
      const next = cleanHref(draft);
      if (!next) return;
      const guess = guessLink(next, posts);
      edit.onChange(node.id, (cur) => ({ ...cur, p: { ...cur.p, href: next, title: cur.p.title || guess.title, desc: cur.p.desc || guess.desc, image: cur.p.image || guess.image } }));
    };
    return (
      <div {...root} className={`${root.className} view-empty`}>
        <span aria-hidden="true">🔗</span>
        <input className="input" value={draft} placeholder="Dán link: https://… hoặc /bang-tin/…" aria-label="Link"
               onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} onBlur={save} />
      </div>
    );
  }
  const name = edit ? <Plain node={node} name="title" as="b" placeholder={hostOf(href)} /> : <b>{title || hostOf(href)}</b>;
  if (view === 'link') return <p {...root} className={`${root.className} view-link`}>{edit ? <span className="el-a">{href}</span> : <Href to={href}>{href}</Href>}</p>;
  if (view === 'title') {
    const inside = <><span className="el-link-icon" aria-hidden="true">🔗</span>{name}</>;
    return <p {...root} className={`${root.className} view-title`}>{edit ? <span className="el-a">{inside}</span> : <Href to={href}>{inside}</Href>}</p>;
  }
  const inside = (
    <>
      {image && <img src={image} alt="" loading="lazy" decoding="async" draggable={false} />}
      <span className="el-link-body">{name}{edit ? <Plain node={node} name="desc" placeholder="Thêm mô tả ngắn…" /> : desc && <span>{desc}</span>}<small>{href.startsWith('/') ? 'gaokinhbac.com' : hostOf(href)}</small></span>
    </>
  );
  return edit ? <div {...root} className={`${root.className} view-card`}>{inside}</div> : <Href to={href} {...root} className={`${root.className} view-card`}>{inside}</Href>;
}

function Score({ score, max }) {
  const { t } = useI18n();
  return (
    <span className="review-score" aria-label={t('about.score', { score, max })}>
      {Array.from({ length: max }, (_, i) => <i key={i} className={i < score ? 'on' : ''} aria-hidden="true" />)}
      <b>{score}/{max}</b>
    </span>
  );
}
const formatDay = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : '');

/** Giấy tờ chứng nhận (nhập ở Quản trị → Về chúng tôi): bấm để xem ảnh lớn. */
function Docs({ node, root }) {
  const { t } = useI18n();
  const { documents, edit } = useContext(Ctx);
  const [viewing, setViewing] = useState(null);
  useEffect(() => {
    if (!viewing) return undefined;
    const close = (e) => { if (e.key === 'Escape') setViewing(null); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [viewing]);
  const list = (documents || []).filter((doc) => !node.p.category || doc.category === node.p.category);
  if (!list.length) return <p {...root} className={`${root.className} muted`}>{t('about.docsEmpty')}</p>;
  return (
    <>
      <ul {...root} className={`${root.className} about-docs cols-${node.p.cols}`}>
        {list.map((doc) => (
          <li key={doc.id}>
            <button type="button" onClick={() => !edit && setViewing(doc)} title={t('about.viewFull')}><img src={doc.image_url} alt={doc.title} loading="lazy" decoding="async" draggable={false} /></button>
            <span className={`about-doc-tag ${doc.category}`}>{t(`about.cat.${doc.category}`)}</span>
            <strong>{doc.title}</strong>
            {doc.note && <small>{doc.note}</small>}
          </li>
        ))}
      </ul>
      {viewing && (
        <div className="doc-viewer" role="dialog" aria-modal="true" aria-label={viewing.title} onClick={() => setViewing(null)}>
          <figure onClick={(e) => e.stopPropagation()}><img src={viewing.image_url} alt={viewing.title} /><figcaption>{viewing.title}{viewing.note ? ` · ${viewing.note}` : ''}</figcaption></figure>
          <button type="button" className="icon-close" onClick={() => setViewing(null)} aria-label={t('about.close')}>×</button>
        </div>
      )}
    </>
  );
}

/** Đánh giá dịch vụ (nhập ở Quản trị → Về chúng tôi). */
function Reviews({ node, root }) {
  const { t } = useI18n();
  const { reviews, summary } = useContext(Ctx);
  const list = (reviews || []).slice(0, node.p.count);
  if (!list.length) return <p {...root} className={`${root.className} muted`}>{t('about.reviewsEmpty')}</p>;
  return (
    <div {...root}>
      {node.p.summary && summary && (
        <p className="review-summary">
          {summary.average != null ? t('about.average', { avg: String(summary.average).replace('.', ','), max: summary.max_score, n: summary.count }) : t('about.count', { n: summary.count })}
        </p>
      )}
      <ul className="review-list">
        {list.map((review) => (
          <li key={review.id}>
            <div className="review-head"><strong>{review.customer_name || t('about.anonymous')}</strong>{review.review_date && <time>{formatDay(review.review_date)}</time>}</div>
            {Number.isInteger(review.score) && <Score score={review.score} max={summary?.max_score || 6} />}
            {review.content.split('\n').map((line, i) => <p key={i}>{line}</p>)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function El({ node }) {
  const { edit, sel } = useContext(Ctx);
  const { t, p = {} } = node;
  const root = { className: classOf(node), ...(edit ? { 'data-el': node.id, 'data-t': t, 'data-sel': sel === node.id ? '' : undefined, 'data-lock': node.lock ? '' : undefined } : {}) };
  const kids = () => node.c.map((child) => <El key={child.id} node={child} />);
  const empty = edit && node.c && !node.c.length ? { 'data-hint': `${LABELS[t]}: thả phần tử vào đây` } : {};
  switch (t) {
    case 'section': return <section {...root} id={edit ? undefined : p.anchor}><Backdrop src={p.bg_image} /><div className="el-in" {...empty}>{kids()}</div></section>;
    case 'callout': return (
      <div {...root}>
        {p.icon && <span className="el-callout-icon" aria-hidden="true">{p.icon}</span>}
        <div className="el-callout-in" {...empty}>{kids()}</div>
      </div>
    );
    case 'row': return node.s?.scroll && !edit ? <Carousel className={root.className}>{kids()}</Carousel> : <div {...root} {...empty}>{kids()}</div>;
    case 'column': return <div {...root} {...empty}>{kids()}</div>;
    case 'card': return (
      <div {...root} {...empty}>
        <Backdrop src={p.bg_image} />
        {p.href && !edit && <Href to={p.href} className="el-cover" aria-label={runsText([...walk(node.c)].find((x) => x.t === 'heading')?.x) || 'Xem thêm'} />}
        {kids()}
      </div>
    );
    case 'heading': return <Words node={node} as={`h${p.level}`} {...root} placeholder="Gõ tiêu đề…" />;
    case 'text': return <Words node={node} {...root} />;
    case 'tag': return p.href && !edit ? <Href to={p.href} {...root}><Runs runs={node.x.map(({ h, ...run }) => run)} /></Href> : <Words node={node} as="span" {...root} placeholder="Nhãn" />;
    case 'button': return <Button node={node} root={root} />;
    case 'image': return <Picture node={node} root={root} />;
    case 'link': return <WebLink node={node} root={root} />;
    case 'docs': return <Docs node={node} root={root} />;
    case 'reviews': return <Reviews node={node} root={root} />;
    case 'icon': return <div {...root} className={`${root.className} art-${p.name.split(':')[0]}`} aria-hidden="true"><IconArt name={p.name} /></div>;
    case 'stat': return (
      <div {...root}>
        {p.icon && <StatIcon name={p.icon.split(':')[1]} />}
        {edit ? <Plain node={node} name="value" as="b" placeholder="100+" /> : <CountUp value={p.value} />}
        <Plain node={node} name="label" placeholder="Nhãn" />
        {(p.note || edit) && <Plain node={node} name="note" as="small" placeholder="Ghi chú nhỏ" />}
      </div>
    );
    case 'file': return <FileLink node={node} root={root} />;
    case 'divider': return <hr {...root} />;
    case 'spacer': return <div {...root} className={`${root.className} h-${p.h}`} aria-hidden="true" />;
    case 'prices': return <Prices node={node} root={root} />;
    case 'posts': return <Posts node={node} root={root} />;
    case 'cta': return edit
      ? <div {...root}><AskBanner cta={{ ...p, title: <Plain node={node} name="title" placeholder="Tiêu đề khung mời chat" />, text: <Plain node={node} name="text" placeholder="Lời mời" /> }} /></div>
      : <AskBanner cta={p} />;
    default: return null;
  }
}

/**
 * `data` = { day: '2026-12-16', prices, posts, documents, reviews, summary }; `renderPost` vẽ thẻ bài viết.
 * `edit` (chỉ trong trình thiết kế) = { caret, onSelect, onMark, onChange(id, đổi, nhóm hoàn tác) }, `sel` = phần tử đang chọn.
 */
export default function LayoutView({ layout, data, renderPost, edit = null, sel = null, fit = false }) {
  const value = {
    day: data.day.split('-').reverse().join('/'), prices: data.prices || [], posts: data.posts || [], documents: data.documents, reviews: data.reviews, summary: data.summary, renderPost, edit, sel,
  };
  return (
    <Ctx.Provider value={value}>
      <div className={`el-page${fit ? ' fit' : ''}${edit ? ' editing' : ''}`}><div className="el-body">{layout.nodes.map((node) => <El key={node.id} node={node} />)}</div></div>
    </Ctx.Provider>
  );
}
export { GLYPHS, LABELS };
