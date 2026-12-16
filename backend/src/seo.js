/**
 * Trang bảng tin dựng sẵn ở máy chủ cho Google / Zalo / Facebook (13/12/2026).
 *
 * /bang-tin, /bang-tin/chuyen-muc/:ma, /bang-tin/gia-gao-hom-nay, /bang-tin/:duong-dan trả về đúng file index.html
 * của ứng dụng React, nhưng đã thay <title>, mô tả, link canonical, thẻ Open Graph, dữ liệu có cấu trúc (JSON-LD)
 * và đặt sẵn nội dung bài trong #root. Máy tìm kiếm đọc được ngay không cần chạy JavaScript; khách vẫn thấy
 * ứng dụng như cũ (React vẽ lại trang khi tải xong). Kèm /sitemap.xml và /robots.txt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { NEWS_CATEGORIES, NEWS_CATEGORY_CODES, currentPrices, listPublished, readPublished } from './news.js';
import { readLanding } from './news-landing.js';
import { readStorefront } from './routes/settings.js';
import { todayVN } from './shop-info.js';

export const SITE_URL = (process.env.SEO_SITE_URL || 'https://gaokinhbac.com').replace(/\/$/, '');
const SITE_NAME = 'Gạo Kinh Bắc';
const LOGO = `${SITE_URL}/icon-512.png`;
const DEFAULT_IMAGE = `${SITE_URL}/og.png`;
// Giống CSP chung trong vercel.json (trang khách), để mọi nơi chạy trang này đều cùng một chính sách.
const PAGE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self' https:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";
const PAGE_CACHE = 'public, max-age=0, s-maxage=120, stale-while-revalidate=600';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const abs = (url) => (!url ? '' : /^https?:\/\//.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`);
const money = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
/** "2026-12-13 03:15:00" (UTC trong database) → ISO 8601. */
export const isoTime = (v) => (v ? `${String(v).replace(' ', 'T').replace(/Z?$/, '')}Z` : null);
/** Ngày theo giờ Việt Nam, dạng 13/12/2026. */
export const vnDay = (v) => {
  const d = v ? new Date(isoTime(v)) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10).split('-').reverse().join('/');
};
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };

/* ---------- Khung index.html của ứng dụng ---------- */
const here = path.dirname(fileURLToPath(import.meta.url));
const SHELL_FILES = [path.resolve(here, '../../frontend/dist/index.html'), path.resolve(process.cwd(), 'frontend/dist/index.html')];
let shellCache = { html: '', at: 0 };
const looksLikeShell = (html) => typeof html === 'string' && html.includes('<div id="root"></div>') && html.includes('</head>');

async function loadShell(req) {
  if (shellCache.html && Date.now() - shellCache.at < 10 * 60_000) return shellCache.html;
  for (const file of SHELL_FILES) {
    try {
      const html = fs.readFileSync(file, 'utf8');
      if (looksLikeShell(html)) { shellCache = { html, at: Date.now() }; return html; }
    } catch { /* thử chỗ khác */ }
  }
  // Trên Vercel file tĩnh nằm ở CDN: đọc index.html của chính bản triển khai này.
  const host = req.get('host');
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    try {
      const r = await fetch(`${/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https'}://${host}/index.html`, { signal: AbortSignal.timeout(4000) });
      const html = r.ok ? await r.text() : '';
      if (looksLikeShell(html)) { shellCache = { html, at: Date.now() }; return html; }
    } catch { /* dùng trang tối giản */ }
  }
  return '';
}

const STRIP = /<title>[\s\S]*?<\/title>|<meta\s+(?:name|property)="(?:description|og:[a-z_:]+|twitter:[a-z_:]+)"[^>]*>|<link\s+rel="canonical"[^>]*>/g;

function headTags(meta) {
  const title = meta.title.includes(SITE_NAME) ? meta.title : `${meta.title} | ${SITE_NAME}`;
  const image = abs(meta.image) || DEFAULT_IMAGE;
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${esc(meta.url)}" />`,
    `<meta name="robots" content="${meta.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}" />`,
    `<meta property="og:type" content="${meta.type || 'website'}" />`,
    '<meta property="og:locale" content="vi_VN" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:url" content="${esc(meta.url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    ...(meta.published ? [`<meta property="article:published_time" content="${esc(meta.published)}" />`] : []),
    ...(meta.modified ? [`<meta property="article:modified_time" content="${esc(meta.modified)}" />`] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(meta.title)}" />`,
    `<meta name="twitter:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<link rel="alternate" type="application/rss+xml" title="${SITE_NAME} — Bảng tin" href="${SITE_URL}/bang-tin/rss.xml" />`,
    ...(meta.jsonLd || []).map(jsonLd),
  ].join('\n    ');
}

async function sendPage(req, res, meta, content, status = 200) {
  const shell = await loadShell(req);
  const html = shell
    ? shell.replace(STRIP, '').replace('</head>', `    ${headTags(meta)}\n  </head>`).replace('<div id="root"></div>', `<div id="root">${content}</div>`)
    : `<!doctype html><html lang="vi"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    ${headTags(meta)}</head><body><main style="max-width:860px;margin:0 auto;padding:24px;font-family:system-ui">${content}</main></body></html>`;
  res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'Cache-Control': status === 200 ? PAGE_CACHE : 'no-store' }).send(html);
}

/* ---------- Dữ liệu có cấu trúc dùng chung ---------- */
const publisher = () => ({ '@type': 'Organization', name: SITE_NAME, url: SITE_URL, logo: { '@type': 'ImageObject', url: LOGO } });
const breadcrumb = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })),
});
function localBusiness() {
  const s = readStorefront();
  const branch = (s.branches || [])[0];
  return {
    '@context': 'https://schema.org', '@type': 'Store', name: SITE_NAME, url: SITE_URL, image: LOGO, priceRange: '₫',
    ...(s.contact_phone ? { telephone: s.contact_phone } : {}),
    ...(s.contact_email ? { email: s.contact_email } : {}),
    ...(branch?.address ? { address: { '@type': 'PostalAddress', streetAddress: branch.address, addressRegion: 'Bắc Ninh', addressCountry: 'VN' } } : {}),
    areaServed: 'Thành phố Bắc Ninh',
  };
}

/* ---------- Nội dung đặt sẵn (cùng tên lớp CSS với trang React) ---------- */
const spansHtml = (spans) => spans.map((s) => {
  const text = esc(s.text);
  if (s.href) return `<a href="${esc(s.href)}"${s.href.startsWith('/') ? '' : ' rel="noopener nofollow" target="_blank"'}>${text}</a>`;
  return s.bold ? `<strong>${text}</strong>` : text;
}).join('');

export function blocksHtml(blocks) {
  return blocks.map((b) => {
    if (b.type === 'h2' || b.type === 'h3') return `<${b.type}>${esc(b.text)}</${b.type}>`;
    if (b.type === 'ul') return `<ul>${b.items.map((i) => `<li>${spansHtml(i)}</li>`).join('')}</ul>`;
    if (b.type === 'img') return `<figure><img src="${esc(b.src)}" alt="${esc(b.alt)}" loading="lazy" decoding="async" />${b.alt ? `<figcaption>${esc(b.alt)}</figcaption>` : ''}</figure>`;
    return `<p>${spansHtml(b.spans)}</p>`;
  }).join('\n');
}

const priceTable = (items, caption) => `<div class="news-prices"><table><caption>${esc(caption)}</caption>
<thead><tr><th scope="col">Loại gạo</th><th scope="col">Quy cách</th><th scope="col">Giá bán lẻ</th></tr></thead><tbody>
${items.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${esc(p.unit)}</td><td>${p.original_price ? `<s>${money(p.original_price)}</s> ` : ''}<b>${money(p.price)}</b></td></tr>`).join('\n')}
</tbody></table></div>`;

/** Thanh mục của bảng tin: giống SubNav trong NewsLanding.jsx. */
const subNav = () => {
  const phone = readStorefront().contact_phone;
  return `<nav class="nl-nav" aria-label="Bảng tin"><div class="nl-links"><a href="/bang-tin" class="active">Bảng tin</a><a href="/ve-chung-toi">Giới thiệu &amp; giấy tờ</a><a href="/ve-chung-toi/danh-gia">Khách đánh giá</a><a href="/bang-tin/gia-gao-hom-nay">Bảng giá</a><a href="/bang-tin#doi-tac">Đối tác</a><a href="/bang-tin#bai-viet">Bài viết</a><a href="#lien-he">Liên hệ</a></div>
<div class="nl-nav-side"><a class="btn btn-primary" href="/bang-tin/gia-gao-hom-nay">Xem giá gạo hôm nay</a>${phone ? `<a href="tel:${esc(phone)}">Hotline: ${esc(phone)}</a>` : ''}</div></nav>`;
};
const hero = (title, crumbs) => `${subNav()}<header class="nl-title"><nav class="news-crumbs" aria-label="Breadcrumb">${crumbs.map(([n, u]) => (u ? `<a href="${esc(u)}">${esc(n)}</a>` : `<span>${esc(n)}</span>`)).join(' › ')}</nav>
<h1>${esc(title)}</h1></header>`;

const card = (p) => `<li class="news-card"><a href="/bang-tin/${esc(p.slug)}">${p.cover_image_url ? `<img src="${esc(p.cover_image_url)}" alt="" loading="lazy" decoding="async" />` : ''}
<span class="news-tag ${esc(p.category)}">${esc(NEWS_CATEGORIES[p.category])}</span><h2>${esc(p.title)}</h2>${p.summary ? `<p>${esc(p.summary)}</p>` : ''}<time datetime="${esc(isoTime(p.published_at))}">${vnDay(p.published_at)}</time></a></li>`;

/** Khung cuối trang: mời chat với Bé Gạo, gọi / nhắn Zalo cửa hàng (ô hỏi do ứng dụng React vẽ). */
function ctaHtml(landing = readLanding()) {
  if (landing.hidden.includes('cta')) return '';
  const { contact_phone: phone, zalo_phone: zalo, contact_email: email } = readStorefront();
  return `<section class="nl-cta" id="lien-he"><div class="nl-cta-text"><h2>${esc(landing.cta.title)}</h2><p>${esc(landing.cta.text)}</p>
<div class="nl-actions">${phone ? `<a class="btn btn-primary" href="tel:${esc(phone)}">Hotline: ${esc(phone)}</a>` : ''}${zalo || phone ? `<a class="btn btn-ghost" href="https://zalo.me/${esc(zalo || phone)}" rel="noopener">Nhắn Zalo</a>` : ''}${email ? `<a class="btn btn-ghost" href="mailto:${esc(email)}">${esc(email)}</a>` : ''}<a class="btn btn-ghost" href="/bang-tin/gia-gao-hom-nay">Xem bảng giá gạo hôm nay</a></div></div></section>`;
}

const pic = (url, alt) => (url ? `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy" decoding="async" />` : '');

/** /bang-tin: trang giới thiệu + giá hôm nay + bài viết. Cùng nội dung với NewsLanding.jsx. */
async function landingPage(req, res) {
  const l = readLanding();
  const show = (key) => !l.hidden.includes(key);
  const posts = listPublished({ limit: 60 });
  const prices = currentPrices();
  const day = todayVN().split('-').reverse().join('/');
  const url = `${SITE_URL}/bang-tin`;
  const section = (key, id, title, body) => (show(key) ? `<section class="nl-section"${id ? ` id="${id}"` : ''}><h2>${esc(title)}</h2>${body}</section>` : '');
  const content = `<div class="about-page news-page nl">${subNav()}
<header class="nl-hero"><div class="nl-hero-text"><h1>${esc(l.hero.title)}</h1><p class="nl-sub">${esc(l.hero.subtitle)}</p><p>${esc(l.hero.text)}</p>
<div class="nl-actions"><a class="btn btn-primary" href="/bang-tin/gia-gao-hom-nay">Xem giá gạo hôm nay</a></div>${l.hero.note ? `<p class="nl-note">${esc(l.hero.note)}</p>` : ''}</div>${l.hero.image_url ? `<div class="nl-hero-art">${pic(l.hero.image_url, l.hero.title)}</div>` : ''}</header>
${show('stats') && l.stats.items.length ? `<ul class="nl-stats">${l.stats.items.map((x) => `<li><b>${esc(x.value)}</b><span>${esc(x.label)}</span>${x.note ? `<small>${esc(x.note)}</small>` : ''}</li>`).join('')}</ul>` : ''}
${l.partners.items.length ? section('partners', 'doi-tac', l.partners.title, `${l.partners.text ? `<p class="nl-lead">${esc(l.partners.text)}</p>` : ''}<ul class="nl-partners">${l.partners.items.map((x) => `<li>${pic(x.image_url, `Gạo ${x.name}`)}<div><b>${esc(x.name)}</b><small>${esc(x.note)}</small></div></li>`).join('')}</ul>`) : ''}
${l.customers.items.length ? section('customers', 'khach-hang', l.customers.title, `${l.customers.text ? `<p class="nl-lead">${esc(l.customers.text)}</p>` : ''}<ul class="nl-track">${l.customers.items.map((x) => `<li class="nl-customer">${pic(x.image_url, x.name)}<b>${esc(x.name)}</b></li>`).join('')}</ul>`) : ''}
${l.sectors.items.length ? section('sectors', 'nhom-gao', l.sectors.title, `<ul class="nl-sectors">${l.sectors.items.map((x) => `<li>${pic(x.image_url, x.title)}<div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div></li>`).join('')}</ul>`) : ''}
${section('prices', 'bang-gia', `${l.prices.title} ${day}`, `${l.prices.text ? `<p class="nl-lead">${esc(l.prices.text)}</p>` : ''}${prices.length ? `<ul class="nl-prices">${prices.slice(0, l.prices.count).map((p) => `<li><span><b>${esc(p.name)}</b><small>${esc(p.unit)}</small></span><strong>${money(p.price)}</strong></li>`).join('')}</ul>` : '<p class="muted">Cửa hàng đang cập nhật bảng giá.</p>'}
<p class="nl-wholesale">${esc(l.prices.wholesale)} <a href="/bang-tin/gia-gao-hom-nay">Xem đủ bảng giá</a></p>`)}
${l.reasons.items.length ? section('reasons', 'ly-do', l.reasons.title, `<ol class="nl-reasons">${l.reasons.items.map((x) => `<li><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></li>`).join('')}</ol>`) : ''}
${section('posts', 'bai-viet', l.posts.title, `<nav class="news-cats" aria-label="Chuyên mục">${NEWS_CATEGORY_CODES.map((c) => `<a href="/bang-tin/chuyen-muc/${c}">${esc(NEWS_CATEGORIES[c])}</a>`).join('')}</nav>${posts.length ? `<ul class="news-list">${posts.map(card).join('\n')}</ul>` : '<p class="muted">Cửa hàng đang chuẩn bị bài viết.</p>'}`)}
${ctaHtml(l)}</div>`;
  await sendPage(req, res, {
    title: l.seo.title, description: clip(l.seo.description, 200), url, image: l.hero.image_url,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name: l.seo.title, description: l.seo.description, url, inLanguage: 'vi-VN', isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
        mainEntity: { '@type': 'ItemList', itemListElement: posts.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/bang-tin/${p.slug}`, name: p.title })) } },
      breadcrumb([['Trang chủ', `${SITE_URL}/`], ['Bảng tin', url]]),
      localBusiness(),
    ],
  }, content);
}

/* ---------- Trang ---------- */
/** Một chuyên mục bài viết. */
async function listPage(req, res, category) {
  const posts = listPublished({ category, limit: 60 });
  const url = `${SITE_URL}/bang-tin/chuyen-muc/${category}`;
  const name = `${NEWS_CATEGORIES[category]} — Bảng tin`;
  const description = category === 'gia-gao' ? 'Cập nhật giá gạo bán lẻ tại Bắc Ninh: ST25, gạo thơm, gạo nếp, gạo lứt… theo từng tuần từ Gạo Kinh Bắc.'
    : `Các bài ${NEWS_CATEGORIES[category].toLowerCase()} từ cửa hàng Gạo Kinh Bắc, Bắc Ninh.`;
  const crumbs = [['Trang chủ', '/'], ['Bảng tin', '/bang-tin'], [NEWS_CATEGORIES[category], '']];
  const content = `<div class="about-page news-page">${hero(NEWS_CATEGORIES[category], crumbs)}
<nav class="news-cats" aria-label="Chuyên mục"><a href="/bang-tin">Tất cả</a>${NEWS_CATEGORY_CODES.map((c) => `<a href="/bang-tin/chuyen-muc/${c}"${c === category ? ' class="active"' : ''}>${esc(NEWS_CATEGORIES[c])}</a>`).join('')}</nav>
<section class="about-card news-today"><h2><a href="/bang-tin/gia-gao-hom-nay">Giá gạo hôm nay ${todayVN().split('-').reverse().join('/')}</a></h2><p>Bảng giá bán lẻ cập nhật tự động theo giá đang bán trên web.</p></section>
<section class="about-card">${posts.length ? `<ul class="news-list">${posts.map(card).join('\n')}</ul>` : '<p class="muted">Cửa hàng đang chuẩn bị bài viết.</p>'}</section>${ctaHtml()}</div>`;
  await sendPage(req, res, {
    title: name, description, url,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name, description, url, inLanguage: 'vi-VN', isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
        mainEntity: { '@type': 'ItemList', itemListElement: posts.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/bang-tin/${p.slug}`, name: p.title })) } },
      breadcrumb([['Trang chủ', `${SITE_URL}/`], ['Bảng tin', `${SITE_URL}/bang-tin`], [NEWS_CATEGORIES[category], url]]),
    ],
  }, content);
}

async function todayPage(req, res) {
  const items = currentPrices();
  const day = todayVN().split('-').reverse().join('/');
  const url = `${SITE_URL}/bang-tin/gia-gao-hom-nay`;
  const title = `Giá gạo hôm nay ${day} tại Bắc Ninh — bảng giá bán lẻ`;
  const description = clip(`Bảng giá gạo bán lẻ ngày ${day} tại Gạo Kinh Bắc, Bắc Ninh: ${items.slice(0, 4).map((p) => `${p.name} ${money(p.price)}/${p.unit}`).join(', ')}… Giao trong ngày tại thành phố Bắc Ninh.`, 160);
  const posts = listPublished({ category: 'gia-gao', limit: 6 });
  const content = `<div class="about-page news-page">${hero(`Giá gạo hôm nay ${day}`, [['Trang chủ', '/'], ['Bảng tin', '/bang-tin'], ['Giá gạo hôm nay', '']])}
<article class="about-card news-article"><p>Giá bán lẻ đang áp dụng trên web Gạo Kinh Bắc, tự cập nhật mỗi khi cửa hàng đổi giá. Đơn hàng tính đúng giá tại thời điểm đặt.</p>
${items.length ? priceTable(items, `Bảng giá gạo ngày ${day}`) : '<p class="muted">Cửa hàng đang cập nhật bảng giá.</p>'}
<p><a class="btn btn-primary" href="/">Đặt gạo ngay</a></p></article>
${posts.length ? `<section class="about-card"><h2>Các bài cập nhật giá gạo</h2><ul class="news-list">${posts.map(card).join('\n')}</ul></section>` : ''}${ctaHtml()}</div>`;
  await sendPage(req, res, {
    title, description, url,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url, inLanguage: 'vi-VN', dateModified: `${todayVN()}T00:00:00+07:00`,
        mainEntity: { '@type': 'ItemList', itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: i + 1,
          item: { '@type': 'Product', name: `${p.name} (${p.unit})`, brand: { '@type': 'Brand', name: SITE_NAME },
            offers: { '@type': 'Offer', price: p.price, priceCurrency: 'VND', url: `${SITE_URL}/`, seller: { '@type': 'Organization', name: SITE_NAME } } } })) } },
      breadcrumb([['Trang chủ', `${SITE_URL}/`], ['Bảng tin', `${SITE_URL}/bang-tin`], ['Giá gạo hôm nay', url]]),
      localBusiness(),
    ],
  }, content);
}

async function postPage(req, res, slug) {
  const post = readPublished(slug);
  if (!post) {
    return sendPage(req, res, { title: 'Không tìm thấy bài viết', description: 'Bài viết không tồn tại hoặc đã gỡ.', url: `${SITE_URL}/bang-tin`, noindex: true },
      `<div class="about-page news-page">${hero('Không tìm thấy bài viết', [['Trang chủ', '/'], ['Bảng tin', '/bang-tin']])}</div>`, 404);
  }
  const url = `${SITE_URL}/bang-tin/${post.slug}`;
  const firstText = post.blocks.find((b) => b.type === 'p');
  const description = clip(post.summary || (firstText ? firstText.spans.map((s) => s.text).join('') : post.title), 160);
  const image = post.cover_image_url || post.blocks.find((b) => b.type === 'img')?.src || '';
  const cat = NEWS_CATEGORIES[post.category];
  const content = `<div class="about-page news-page">${hero(post.title, [['Trang chủ', '/'], ['Bảng tin', '/bang-tin'], [cat, `/bang-tin/chuyen-muc/${post.category}`]])}
<article class="about-card news-article"><p class="news-meta"><span class="news-tag ${esc(post.category)}">${esc(cat)}</span> <time datetime="${esc(isoTime(post.published_at))}">${vnDay(post.published_at)}</time> · ${post.reading_minutes} phút đọc</p>
${post.summary ? `<p class="news-lead">${esc(post.summary)}</p>` : ''}
${post.cover_image_url ? `<figure class="news-cover"><img src="${esc(post.cover_image_url)}" alt="${esc(post.title)}" /></figure>` : ''}
${blocksHtml(post.blocks)}
${post.prices?.items?.length ? priceTable(post.prices.items, `Bảng giá gạo bán lẻ ngày ${vnDay(post.prices.taken_at)}`) : ''}
<p><a href="/bang-tin/gia-gao-hom-nay">Xem giá gạo hôm nay</a> · <a href="/">Đặt gạo giao tận nhà</a></p></article>
${post.related.length ? `<section class="about-card"><h2>Bài viết khác</h2><ul class="news-list">${post.related.map(card).join('\n')}</ul></section>` : ''}${ctaHtml()}</div>`;
  await sendPage(req, res, {
    title: post.title, description, url, image, type: 'article', published: isoTime(post.published_at), modified: isoTime(post.updated_at),
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: clip(post.title, 110), description, url, mainEntityOfPage: url,
        image: [abs(image) || DEFAULT_IMAGE], datePublished: isoTime(post.published_at), dateModified: isoTime(post.updated_at),
        articleSection: cat, inLanguage: 'vi-VN', author: publisher(), publisher: publisher() },
      breadcrumb([['Trang chủ', `${SITE_URL}/`], ['Bảng tin', `${SITE_URL}/bang-tin`], [cat, `${SITE_URL}/bang-tin/chuyen-muc/${post.category}`], [post.title, url]]),
    ],
  }, content);
}

/* ---------- sitemap.xml, robots.txt, RSS ---------- */
const xmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

export function sitemapXml() {
  const today = todayVN();
  const posts = listPublished({ limit: 5000 });
  const urls = [
    ['/', today, 'daily', '1.0'], ['/bang-tin', today, 'daily', '0.9'], ['/bang-tin/gia-gao-hom-nay', today, 'daily', '0.9'],
    ...NEWS_CATEGORY_CODES.map((c) => [`/bang-tin/chuyen-muc/${c}`, null, 'weekly', '0.6']),
    ['/ve-chung-toi', null, 'monthly', '0.6'], ['/ve-chung-toi/danh-gia', null, 'weekly', '0.5'], ['/tra-cuu-don', null, 'yearly', '0.3'],
    ...posts.map((p) => [`/bang-tin/${p.slug}`, String(p.updated_at || p.published_at || '').slice(0, 10), 'monthly', '0.7']),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([loc, mod, freq, pri]) => `  <url><loc>${xmlEsc(SITE_URL + loc)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}<changefreq>${freq}</changefreq><priority>${pri}</priority></url>`).join('\n')}\n</urlset>\n`;
}

export const robotsTxt = () => `User-agent: *
Allow: /
Disallow: /api/
Disallow: /quan-tri
Disallow: /gio-hang
Disallow: /dat-hang
Disallow: /dat-nhanh
Disallow: /don-hang
Disallow: /tai-khoan
Disallow: /dang-nhap
Disallow: /dang-ky

Sitemap: ${SITE_URL}/sitemap.xml
`;

function rssXml() {
  const posts = listPublished({ limit: 30 });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${SITE_NAME} — Bảng tin</title><link>${SITE_URL}/bang-tin</link>
<description>Giá gạo, kiến thức chọn gạo và tin cửa hàng Gạo Kinh Bắc</description><language>vi</language>
${posts.map((p) => `<item><title>${xmlEsc(p.title)}</title><link>${SITE_URL}/bang-tin/${xmlEsc(p.slug)}</link><guid>${SITE_URL}/bang-tin/${xmlEsc(p.slug)}</guid><pubDate>${new Date(isoTime(p.published_at)).toUTCString()}</pubDate>${p.summary ? `<description>${xmlEsc(p.summary)}</description>` : ''}</item>`).join('\n')}
</channel></rss>\n`;
}

/* ---------- Router ---------- */
const router = Router();
const text = (type, body) => (req, res) => res.set({ 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': PAGE_CACHE }).send(body());

router.get('/robots.txt', text('text/plain', robotsTxt));
router.get('/sitemap.xml', text('application/xml', sitemapXml));
router.get('/bang-tin/rss.xml', text('application/rss+xml', rssXml));
router.get('/bang-tin', (req, res, next) => landingPage(req, res).catch(next));
router.get('/bang-tin/gia-gao-hom-nay', (req, res, next) => todayPage(req, res).catch(next));
router.get('/bang-tin/chuyen-muc/:category', (req, res, next) => {
  if (!NEWS_CATEGORY_CODES.includes(req.params.category)) return res.redirect(301, '/bang-tin');
  return listPage(req, res, req.params.category).catch(next);
});
router.get('/bang-tin/:slug', (req, res, next) => postPage(req, res, req.params.slug).catch(next));

export default router;
