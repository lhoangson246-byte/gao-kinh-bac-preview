// Bảng tin (13/12/2026): quản trị viết bài, khách đọc qua API và qua trang dựng sẵn cho máy tìm kiếm (SEO),
// sitemap.xml, robots.txt, RSS, trang "Giá gạo hôm nay".
// Cách chạy: node test/news.mjs (thêm TEST_TURSO=1 để chạy qua Turso giả).
import { fixture } from './fixture.mjs';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const short = (v) => String(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 400);

const app = await fixture();
const { call, base } = app;
const page = async (path) => { const r = await fetch(`${base}${path}`); return { status: r.status, html: await r.text(), headers: r.headers }; };
try {
  const admin = (await call('/auth/login', { method: 'POST', body: { identifier: app.env.ADMIN_EMAIL, password: app.env.ADMIN_PASSWORD } })).data.token;
  const customer = (await call('/auth/register', { method: 'POST', body: { full_name: 'Khách Đọc Tin', phone: '0981112226', password: 'docbangtin26' } })).data.token;

  /* Quyền */
  check('Chưa đăng nhập không vào quản trị bảng tin (401)', (await call('/admin/news')).status === 401);
  check('Khách hàng không vào quản trị bảng tin (403)', (await call('/admin/news', { token: customer })).status === 403);
  check('Khách không tạo được bài (403)', (await call('/admin/news', { method: 'POST', token: customer, body: { title: 'Bài lạ của khách' } })).status === 403);

  /* Bài nháp */
  const body = `Giá gạo tuần này **ổn định**, ST25 vẫn bán chạy.

## Gạo nào nấu cơm dẻo?
- ST25: hạt dài, thơm
- Gạo Lài Miên: mềm, [xem giá hôm nay](/bang-tin/gia-gao-hom-nay)
- Link lạ [bấm](javascript:alert(1))

<script>alert('xss')</script> đoạn có thẻ lạ.`;
  const draft = await call('/admin/news', { method: 'POST', token: admin, body: {
    title: 'Giá gạo tuần 2 tháng 12/2026 <b>mới</b>', summary: 'Cập nhật giá gạo ST25, Lài Miên tại Bắc Ninh tuần này.', body, category: 'gia-gao', attach_prices: true,
  } });
  const id = draft.data.id;
  const saved = draft.data.posts?.find((p) => p.id === id);
  check('Tạo bài nháp: đường dẫn tự sinh không dấu', draft.status === 201 && saved?.slug === 'gia-gao-tuan-2-thang-12-2026-b-moi-b', short(saved?.slug || draft.data));
  check('Bài nháp có bảng giá đính kèm, không có giá nhập', saved?.prices?.items?.length > 0 && !JSON.stringify(saved.prices).includes('cost_price'), short(saved?.prices));
  check('Bài nháp chưa hiện cho khách (API 404, danh sách trống)', (await call(`/news/${saved.slug}`)).status === 404 && (await call('/news')).data.posts.length === 0);
  check('Bài nháp chưa có trang (404, noindex)', await page(`/bang-tin/${saved.slug}`).then((r) => r.status === 404 && /noindex/.test(r.html)));

  /* Đăng bài, đổi đường dẫn */
  const pub = await call(`/admin/news/${id}`, { method: 'PUT', token: admin, body: { is_published: true, slug: 'Giá gạo tuần 2 tháng 12' } });
  check('Đăng bài, đổi đường dẫn theo ý (tự bỏ dấu)', pub.status === 200 && pub.data.posts.find((p) => p.id === id)?.slug === 'gia-gao-tuan-2-thang-12', short(pub.data));
  const slug = 'gia-gao-tuan-2-thang-12';
  const api = await call(`/news/${slug}`);
  const blocks = api.data.post?.blocks || [];
  check('API bài: nội dung thành khối h2 / ul / p, chữ đậm', blocks.some((b) => b.type === 'h2') && blocks.some((b) => b.type === 'ul' && b.items.length === 3)
    && blocks[0].spans?.some((s) => s.bold && s.text === 'ổn định'), short(blocks));
  const links = blocks.flatMap((b) => (b.items || [b.spans || []]).flat()).filter((s) => s.href || /bấm|xem giá/.test(s.text || ''));
  check('Link nội bộ giữ, link javascript: bị bỏ', links.some((s) => s.href === '/bang-tin/gia-gao-hom-nay') && !links.some((s) => /javascript/i.test(s.href || '')), short(links));

  const r = await page(`/bang-tin/${slug}`);
  check('Trang bài: 200, title có tên cửa hàng', r.status === 200 && /<title>Giá gạo tuần 2 tháng 12\/2026 &lt;b&gt;mới&lt;\/b&gt; \| Gạo Kinh Bắc<\/title>/.test(r.html), short(r.html.match(/<title>.*<\/title>/)?.[0]));
  check('Trang bài: chỉ một <title>, một meta description', (r.html.match(/<title>/g) || []).length === 1 && (r.html.match(/name="description"/g) || []).length === 1);
  check('Trang bài: canonical về gaokinhbac.com', r.html.includes('<link rel="canonical" href="https://gaokinhbac.com/bang-tin/gia-gao-tuan-2-thang-12" />'));
  check('Trang bài: Open Graph kiểu article + ảnh', /property="og:type" content="article"/.test(r.html) && /property="og:image" content="https:\/\//.test(r.html));
  const ld = [...r.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  check('Trang bài: JSON-LD BlogPosting + BreadcrumbList hợp lệ', ld.some((d) => d['@type'] === 'BlogPosting' && d.datePublished && d.publisher?.name) && ld.some((d) => d['@type'] === 'BreadcrumbList' && d.itemListElement.length === 4), short(ld));
  check('Trang bài: nội dung đặt sẵn trong #root (h1, h2, bảng giá)', /<div id="root"><div class="about-page news-page">/.test(r.html) && /<h2>Gạo nào nấu cơm dẻo\?<\/h2>/.test(r.html) && /<table>/.test(r.html));
  check('Trang bài: thẻ lạ bị vô hiệu (không có <script>alert)', !/<script>alert/.test(r.html) && r.html.includes('&lt;script&gt;alert'), short(r.html.match(/.{40}alert.{40}/)?.[0]));
  check('Trang bài: vẫn nạp ứng dụng React (script /assets)', /<script type="module"[^>]+src="\/assets\//.test(r.html));
  check('Trang bài: có CSP và cache CDN', /default-src 'self'/.test(r.headers.get('content-security-policy') || '') && /s-maxage/.test(r.headers.get('cache-control') || ''));

  /* Trang danh sách, chuyên mục, giá hôm nay */
  const list = await page('/bang-tin');
  check('Trang /bang-tin: liệt kê bài, có link chuyên mục và giá hôm nay', list.status === 200 && list.html.includes(`href="/bang-tin/${slug}"`) && list.html.includes('/bang-tin/chuyen-muc/kien-thuc') && list.html.includes('/bang-tin/gia-gao-hom-nay'));
  const cat = await page('/bang-tin/chuyen-muc/kien-thuc');
  check('Chuyên mục khác không có bài này', cat.status === 200 && !cat.html.includes(`href="/bang-tin/${slug}"`));
  check('Chuyên mục lạ chuyển về /bang-tin (301)', (await fetch(`${base}/bang-tin/chuyen-muc/abc`, { redirect: 'manual' })).status === 301);
  const today = await page('/bang-tin/gia-gao-hom-nay');
  check('Giá gạo hôm nay: bảng giá + JSON-LD Product/Offer VND', today.status === 200 && /<table>/.test(today.html) && /"priceCurrency":"VND"/.test(today.html) && !/cost_price/.test(today.html));
  const todayApi = await call('/news/gia-gao-hom-nay');
  check('API giá hôm nay: có giá, không có giá nhập / tồn', todayApi.data.prices?.length > 0 && todayApi.data.prices.every((p) => !('cost_price' in p) && !('stock' in p)), short(todayApi.data.prices?.[0]));

  /* sitemap, robots, RSS */
  const sm = await page('/sitemap.xml');
  check('sitemap.xml có bài và trang giá hôm nay', sm.status === 200 && /application\/xml/.test(sm.headers.get('content-type')) && sm.html.includes(`https://gaokinhbac.com/bang-tin/${slug}`) && sm.html.includes('/bang-tin/gia-gao-hom-nay'));
  check('sitemap.xml không có trang quản trị / giỏ hàng', !/quan-tri|gio-hang|dat-hang/.test(sm.html));
  const robots = await page('/robots.txt');
  check('robots.txt chặn /api và /quan-tri, khai báo sitemap', /Disallow: \/api\//.test(robots.html) && /Disallow: \/quan-tri/.test(robots.html) && /Sitemap: https:\/\/gaokinhbac.com\/sitemap.xml/.test(robots.html));
  const rss = await page('/bang-tin/rss.xml');
  check('RSS có bài', rss.status === 200 && rss.html.includes(`<link>https://gaokinhbac.com/bang-tin/${slug}</link>`));

  /* Kiểm tra dữ liệu */
  const reserved = await call('/admin/news', { method: 'POST', token: admin, body: { title: 'Trùng trang tự động', slug: 'gia-gao-hom-nay' } });
  check('Đường dẫn dành riêng bị từ chối', reserved.status === 400 && reserved.data.errors?.slug, short(reserved.data));
  const dup = await call('/admin/news', { method: 'POST', token: admin, body: { title: 'Bài trùng đường dẫn', slug } });
  check('Trùng đường dẫn bị từ chối', dup.status === 400 && dup.data.errors?.slug, short(dup.data));
  const empty = await call('/admin/news', { method: 'POST', token: admin, body: { title: 'Bài rỗng đăng luôn', is_published: true } });
  check('Đăng bài không có nội dung bị từ chối', empty.status === 400 && empty.data.errors?.body, short(empty.data));
  const badImg = await call('/admin/news', { method: 'POST', token: admin, body: { title: 'Ảnh bìa lạ', cover_image_url: 'javascript:alert(1)' } });
  check('Ảnh bìa javascript: bị từ chối', badImg.status === 400, short(badImg.data));

  /* Trang đầu bảng tin: cây phần tử sửa bằng trình thiết kế kéo thả (16/12/2026) */
  const all = (nodes) => nodes.flatMap((n) => [n, ...all(n.c || [])]);
  const front = await call('/news');
  const layout = front.data.layout;
  const types = new Set(all(layout?.nodes || []).map((n) => n.t));
  check('Trang đầu: dựng sẵn từ nội dung cũ thành các phần tử', layout?.nodes[0].t === 'section' && layout.nodes.at(-1).t === 'cta' && ['row', 'column', 'card', 'heading', 'text', 'button', 'tag', 'stat', 'prices', 'posts'].every((t) => types.has(t)), short([...types]));
  check('Trang đầu: vẫn trả nội dung kiểu cũ cho máy còn giữ bản web cũ', front.data.landing?.partners.items.length === 2 && front.data.landing.hidden.length === 0);
  check('Trang đầu: có giá bán lẻ, không giá nhập / tồn / giá buôn', front.data.prices?.length > 0 && !/cost_price|"stock"|wholesale_price|tier/.test(JSON.stringify(front.data.prices)), short(front.data.prices?.[0]));
  check('Chuyên mục không kèm nội dung trang đầu, vẫn có khung mời chat', await call('/news?category=gia-gao').then((r) => !r.data.layout && !r.data.landing && !!r.data.cta?.title));
  check('Trang dựng sẵn: h1, đối tác, khách hàng, giá, JSON-LD Store', /<h1 [^>]*>Gạo Kinh Bắc<\/h1>/.test(list.html) && list.html.includes('id="doi-tac"') && list.html.includes('id="khach-hang"') && list.html.includes('P&amp;Q Vina') && /class="el el-prices/.test(list.html) && /"@type":"Store"/.test(list.html), short(list.html.slice(list.html.indexOf('el-page'))));

  const routes = [['GET', '/admin/news/layout'], ['GET', '/admin/news/layout/original'], ['GET', '/admin/news/layout/versions/1'], ['PUT', '/admin/news/layout/draft', { layout }], ['DELETE', '/admin/news/layout/draft'], ['POST', '/admin/news/layout/publish', { layout }], ['POST', '/admin/news/files', { file_name: 'a.pdf', size: 10 }], ['POST', `/admin/news/files/${'a'.repeat(32)}/finish`]];
  const codes = (token) => Promise.all(routes.map(([method, path, b]) => call(path, { method, token, body: b }).then((r) => r.status)));
  check('Thiết kế trang: chưa đăng nhập 401, khách 403', (await codes()).every((c) => c === 401) && (await codes(customer)).every((c) => c === 403));

  const run = (text, marks = {}) => [{ s: text, ...marks }];
  const edited = structuredClone(layout);
  const find = (t, test = () => true) => all(edited.nodes).find((n) => n.t === t && test(n));
  find('stat').p.value = '600+';
  find('prices').p.count = 3;
  edited.nodes = edited.nodes.filter((n) => n.p?.anchor !== 'ly-do');
  edited.nodes[0].s.bg = 'url(javascript:alert(1))';
  edited.nodes.splice(1, 0, { id: 'moi', t: 'section', s: { bg: 'cream', style: 'x' }, p: { anchor: 'Uu-Dai', onclick: 'x' }, c: [
    { t: 'text', s: { list: 'bullet' }, x: [...run('Dòng <script>alert(1)</script>', { b: true, c: 'red' }), ...run('\nDòng hai', { h: 'javascript:alert(1)' }), ...run(' link', { h: '/bang-tin/gia-gao-hom-nay' })] },
    { t: 'button', p: { action: 'link', kind: 'primary', href: 'https://example.com/a' }, x: run('Mở') },
    { t: 'card', p: { href: '//evil.example' }, c: [{ t: 'heading', p: { level: 9 }, x: run('Thẻ\nmới') }] },
  ] });
  const savedDraft = await call('/admin/news/layout/draft', { method: 'PUT', token: admin, body: { layout: edited } });
  const state = await call('/admin/news/layout', { token: admin });
  check('Lưu nháp: chủ cửa hàng thấy, khách chưa thấy', savedDraft.status === 200 && state.data.draft?.layout.nodes[1].p.anchor === 'uu-dai' && !JSON.stringify((await call('/news')).data.layout).includes('600+') && !(await page('/bang-tin')).html.includes('600+'), short(savedDraft.data));
  const published = await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout: edited } });
  check('Đăng lên web: thành bản đang dùng, hết bản nháp', published.status === 201 && published.data.live?.id && published.data.draft === null && published.data.versions.length === 1, short(published.data));
  const after = await call('/news');
  const mine = after.data.layout.nodes[1];
  check('Kiểu dáng, thuộc tính, link lạ bị bỏ; phần tử mới có mã riêng', !after.data.layout.nodes[0].s.bg && mine.id === 'moi' && JSON.stringify(mine.s) === '{"bg":"cream"}' && !mine.p.onclick && !mine.c[0].x[1].h && mine.c[0].x[2].h === '/bang-tin/gia-gao-hom-nay' && !mine.c[2].p && mine.c[2].c[0].p.level === 3 && mine.c[2].c[0].x[0].s === 'Thẻ mới' && mine.c.every((n) => /^n[a-z0-9]+$/.test(n.id)), short(mine));
  const afterPage = (await page('/bang-tin')).html;
  check('Trang dựng sẵn theo bản mới, mã lạ bị vô hiệu', afterPage.includes('600+') && afterPage.includes('id="uu-dai"') && !afterPage.includes('id="ly-do"') && !afterPage.includes('<script>alert(1)') && afterPage.includes('Dòng &lt;script&gt;') && !/href="javascript/i.test(afterPage) && /<ul class="el el-text list-bullet"><li class="ln">/.test(afterPage) && (afterPage.match(/class="el el-prices[^]*?<\/ul>/)?.[0].match(/<li>/g) || []).length === 3);

  const reject = async (nodes) => (await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout: { seo: { title: 'a', description: 'b' }, nodes } } })).status;
  let deep = { t: 'row', c: [] }; for (let i = 0; i < 12; i += 1) deep = { t: 'column', c: [deep] };
  check('Từ chối: phần tử lạ, đặt sai chỗ, ảnh lạ, lồng quá sâu, quá nhiều phần tử', (await Promise.all([
    [{ t: 'script', c: [] }], [{ t: 'heading', x: [] }], [{ t: 'section', c: [{ t: 'section', c: [] }] }],
    [{ t: 'section', c: [{ t: 'image', p: { src: 'javascript:alert(1)' } }] }], [{ t: 'section', c: [deep] }],
    [{ t: 'section', c: Array.from({ length: 700 }, () => ({ t: 'divider' })) }],
  ].map(reject))).every((c) => c === 400));
  check('Trường lạ bị từ chối', (await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout, cost_price: 1 } })).status === 400);
  check('Có thể để trống trang rồi dựng lại từ đầu', (await reject([])) === 201 && (await call('/news')).data.cta === null && !(await page('/bang-tin/gia-gao-hom-nay')).html.includes('nl-cta'));
  const versions = (await call('/admin/news/layout', { token: admin })).data.versions;
  const old = await call(`/admin/news/layout/versions/${versions[1].id}`, { token: admin });
  check('Lấy lại bản đã đăng trước đó', versions.length === 2 && old.status === 200 && JSON.stringify(old.data.layout).includes('600+') && (await call('/admin/news/layout/versions/999999', { token: admin })).status === 404);
  const original = await call('/admin/news/layout/original', { token: admin });
  check('Lấy lại mẫu ban đầu', original.status === 200 && JSON.stringify(original.data.layout).includes('500+'));
  await call('/admin/news/layout/draft', { method: 'PUT', token: admin, body: { layout } });
  check('Bỏ bản nháp', (await call('/admin/news/layout/draft', { method: 'DELETE', token: admin })).data.draft === null);
  for (let i = 0; i < 20; i += 1) await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout } });
  check('Chỉ giữ 20 bản gần nhất', (await call('/admin/news/layout', { token: admin })).data.versions.length === 20);

  /* Trang "Về chúng tôi" thiết kế bằng kéo thả, phần tử kiểu Lark (18/12/2026) */
  await call('/admin/about/intro', { method: 'PUT', token: admin, body: { intro: 'Gạo Kinh Bắc giao gạo tận nơi.' } });
  await call('/admin/about/documents', { method: 'POST', token: admin, body: { title: 'Giấy ATTP', category: 'attp', image_url: '/uploads/attp.webp' } });
  const aboutPage = await call('/about');
  const aboutTypes = new Set(all(aboutPage.data.layout?.nodes || []).map((n) => n.t));
  check('Về chúng tôi chưa thiết kế: dựng từ lời giới thiệu, giấy tờ, nút liên hệ', aboutPage.status === 200 && JSON.stringify(aboutPage.data.layout).includes('giao gạo tận nơi') && aboutTypes.has('docs') && aboutTypes.has('button') && all(aboutPage.data.layout.nodes).some((n) => n.p?.auto === 'about.docsTitle' && !n.x.length) && aboutPage.data.documents?.[0]?.title === 'Giấy ATTP' && aboutPage.data.intro !== undefined, short([...aboutTypes]));
  const reviewsPage = await call('/about/reviews');
  check('Trang đánh giá có phần tử đánh giá và vẫn trả danh sách cũ', reviewsPage.status === 200 && all(reviewsPage.data.layout?.nodes || []).some((n) => n.t === 'reviews') && Array.isArray(reviewsPage.data.reviews) && !!reviewsPage.data.summary, short(reviewsPage.data));
  const aboutEditor = await call('/admin/news/layout?page=about', { token: admin });
  check('Trình thiết kế mở trang Giới thiệu, có giấy tờ và đánh giá để vẽ', aboutEditor.status === 200 && aboutEditor.data.page === 'about' && aboutEditor.data.versions.length === 0 && Array.isArray(aboutEditor.data.documents) && Array.isArray(aboutEditor.data.reviews) && aboutEditor.data.pages?.reviews?.path === '/ve-chung-toi/danh-gia', short(aboutEditor.data.page));
  check('Mã trang lạ bị từ chối (400)', (await call('/admin/news/layout?page=orders', { token: admin })).status === 400 && (await call('/admin/news/layout/draft', { method: 'PUT', token: admin, body: { page: 'x', layout } })).status === 400);
  const lark = { seo: { title: 'Giới thiệu', description: 'Mô tả' }, nodes: [
    { id: 'gt', t: 'section', p: { bg_image: '/uploads/kho.webp' }, s: { shade: '1', look: 'quote' }, c: [
      { t: 'callout', p: { icon: '💡' }, s: { bg: 'sand' }, c: [{ t: 'text', s: { look: 'quote' }, x: [{ s: 'Giao ', k: true }, { s: 'trong ngày', g: 'yellow', b: true }, { s: ' lạ', g: 'purple', k: 'yes' }] }] },
      { t: 'callout', p: { icon: '<script>' }, c: [] },
      { t: 'link', p: { href: 'https://zalo.me/0900000000', view: 'card', title: 'Nhóm Zalo', desc: 'Giá mỗi sáng', image: '/uploads/zalo.webp' } },
      { t: 'link', p: { href: 'javascript:alert(1)', view: 'lạ' } },
      { t: 'image', s: { iw: '50', align: 'c' }, p: { src: '/uploads/xe.webp', alt: 'Xe', view: 'card', caption: 'Xe giao gạo' } },
      { t: 'image', s: { iw: '40' }, p: { src: '/uploads/xe.webp', view: 'popup' } },
      { t: 'docs', p: { category: 'attp', cols: 9 } }, { t: 'reviews', p: { count: 500, summary: false } },
    ] },
  ] };
  await call('/admin/news/layout/draft', { method: 'PUT', token: admin, body: { page: 'about', layout: lark } });
  check('Nháp từng trang riêng: nháp Giới thiệu không lẫn sang Bảng tin', (await call('/admin/news/layout?page=about', { token: admin })).data.draft?.layout.nodes[0].id === 'gt' && (await call('/admin/news/layout', { token: admin })).data.draft === null && !JSON.stringify((await call('/about')).data.layout).includes('Nhóm Zalo'));
  const larkPub = await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { page: 'about', layout: lark } });
  const gt = (await call('/about')).data.layout.nodes[0];
  const [callout, badCallout, card, badLink, pic, badPic, docs, reviews] = gt.c;
  check('Đăng trang Giới thiệu: khách thấy ngay, Bảng tin không đổi', larkPub.status === 201 && larkPub.data.page === 'about' && gt.id === 'gt' && gt.p.bg_image === '/uploads/kho.webp' && gt.s.shade === '1' && !JSON.stringify((await call('/news')).data.layout).includes('Nhóm Zalo'), short(larkPub.data));
  check('Khung nổi bật, gạch ngang, tô nền, trích dẫn; giá trị lạ bị bỏ', callout.p.icon === '💡' && callout.c[0].s.look === 'quote' && callout.c[0].x[0].k === true && callout.c[0].x[1].g === 'yellow' && !callout.c[0].x[2].g && !callout.c[0].x[2].k && !badCallout.p, short(callout));
  check('Link web dạng thẻ; link "javascript:" bị bỏ, kiểu lạ thành thẻ', card.p.view === 'card' && card.p.title === 'Nhóm Zalo' && card.p.image === '/uploads/zalo.webp' && badLink.p.href === '' && badLink.p.view === 'card', short([card, badLink]));
  check('Ảnh dạng thẻ có chú thích và cỡ; cỡ lạ, kiểu lạ bị bỏ', pic.p.view === 'card' && pic.p.caption === 'Xe giao gạo' && pic.s.iw === '50' && !badPic.s?.iw && !badPic.p.view, short([pic, badPic]));
  check('Giấy tờ và đánh giá: số cột, số dòng bị giới hạn', docs.p.category === 'attp' && docs.p.cols === 4 && reviews.p.count === 100 && reviews.p.summary === false, short([docs, reviews]));
  const aboutVersions = (await call('/admin/news/layout?page=about', { token: admin })).data.versions;
  check('Bản đã đăng theo từng trang; mở bản của trang khác thì 404', aboutVersions.length === 1 && (await call(`/admin/news/layout/versions/${aboutVersions[0].id}?page=about`, { token: admin })).status === 200 && (await call(`/admin/news/layout/versions/${aboutVersions[0].id}`, { token: admin })).status === 404);
  check('Mẫu ban đầu của trang đánh giá', JSON.stringify((await call('/admin/news/layout/original?page=reviews', { token: admin })).data.layout).includes('"t":"reviews"'));
  check('Ảnh nền "javascript:" bị từ chối (400)', (await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { page: 'about', layout: { ...lark, nodes: [{ t: 'section', p: { bg_image: 'javascript:alert(1)' }, c: [] }] } } })).status === 400);
  // Trang Bảng tin dựng sẵn cho Google cũng vẽ được phần tử mới.
  const newsLark = structuredClone(layout);
  newsLark.nodes.splice(1, 0, { t: 'section', c: [lark.nodes[0].c[0], lark.nodes[0].c[2], lark.nodes[0].c[4], { t: 'docs', p: { cols: 2 } }] });
  await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout: newsLark } });
  const seoHtml = (await page('/bang-tin')).html;
  check('Trang dựng sẵn: khung nổi bật, tô nền, thẻ link, ảnh có chú thích, giấy tờ', seoHtml.includes('el-callout') && seoHtml.includes('<mark class="hl-yellow"><b>trong ngày</b></mark>') && seoHtml.includes('<s>Giao </s>') && /class="el el-link[^"]*view-card" href="https:\/\/zalo\.me\/0900000000" target="_blank"/.test(seoHtml) && seoHtml.includes('<figcaption>Xe giao gạo</figcaption>') && seoHtml.includes('Giấy ATTP'), short(seoHtml.slice(seoHtml.indexOf('el-callout') - 200, seoHtml.indexOf('el-callout') + 600)));
  check('Bảng tin có phần tử giấy tờ thì API gửi kèm giấy tờ', (await call('/news')).data.documents?.length === 1);

  /* Tệp cho khách tải */
  const upload = async (name, bytes) => {
    const opened = await call('/admin/news/files', { method: 'POST', token: admin, body: { file_name: name, size: bytes.length } });
    if (opened.status !== 201) return opened;
    for (let i = 0; i < opened.data.parts; i += 1) {
      const res = await fetch(`${base}/api/admin/news/files/${opened.data.id}/parts/${i}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Protection': '1', Authorization: `Bearer ${admin}` }, body: bytes.subarray(i * opened.data.part_bytes, (i + 1) * opened.data.part_bytes) });
      if (!res.ok) return { status: res.status, data: await res.json() };
    }
    return call(`/admin/news/files/${opened.data.id}/finish`, { method: 'POST', token: admin });
  };
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2000, 65), Buffer.from('\n%%EOF')]);
  const file = await upload('Bảng giá tháng 12.pdf', pdf);
  const got = await fetch(`${base}/api/news/files/${file.data.file?.id}`);
  check('Tải tệp lên, khách chưa đăng nhập tải về đúng tệp', file.status === 201 && got.status === 200 && got.headers.get('content-type') === 'application/pdf' && /^attachment/.test(got.headers.get('content-disposition')) && Buffer.from(await got.arrayBuffer()).equals(pdf), short(file.data));
  const big = Buffer.concat([pdf, Buffer.alloc(4 * 1024 * 1024, 66)]);
  const bigFile = (await upload('Catalogue.pdf', big)).data.file;
  const chunks = [];
  for (let i = 0; i < (bigFile?.parts || 0); i += 1) chunks.push(Buffer.from(await (await fetch(`${base}/api/news/files/${bigFile.id}/${i}`)).arrayBuffer()));
  check('Tệp lớn tải theo từng phần, ghép lại đúng', bigFile?.parts === 2 && Buffer.concat(chunks).equals(big) && (await fetch(`${base}/api/news/files/${bigFile.id}`)).status === 400);
  check('Tải lại cùng tệp thì dùng bản cũ', (await upload('ten khac.pdf', pdf)).data.file?.id === file.data.file?.id);
  check('Tệp giả dạng, đuôi lạ, quá 20 MB bị từ chối; mã tệp lạ 404', (await upload('a.pdf', Buffer.from('MZ day la exe'))).status === 400 && (await upload('a.exe', pdf)).status === 400 && (await call('/admin/news/files', { method: 'POST', token: admin, body: { file_name: 'a.pdf', size: 21 * 1024 * 1024 } })).status === 400 && (await call(`/news/files/${'b'.repeat(32)}`)).status === 404);
  const unfinished = await call('/admin/news/files', { method: 'POST', token: admin, body: { file_name: 'b.pdf', size: 100 } });
  check('Tệp gửi dở không tải được', (await call(`/news/files/${unfinished.data.id}`)).status === 404 && (await call(`/admin/news/files/${unfinished.data.id}/finish`, { method: 'POST', token: admin })).status === 400);

  /* Nhân viên Bảng tin, khoá bố cục, khối đã lưu (24/12/2026) */
  const makeStaff = async (phone, permissions) => {
    await call('/admin/staff', { method: 'POST', token: admin, body: { full_name: `NV ${phone.slice(-2)}`, phone, password: 'nhanvien26', permissions } });
    return (await call('/auth/login', { method: 'POST', body: { identifier: phone, password: 'nhanvien26' } })).data.token;
  };
  const writer = await makeStaff('0915000021', ['news.edit']);
  const seller = await makeStaff('0915000022', ['orders.view']);
  check('Nhân viên không có quyền Bảng tin bị chặn (403), có quyền thì vào được', (await call('/admin/news/layout', { token: seller })).status === 403 && (await call('/admin/news/layout', { token: writer })).status === 200);
  const writerPost = await call('/admin/news', { method: 'POST', token: writer, body: { title: 'Khuyến mãi gạo Tết', summary: 'Giảm giá gạo ST25 dịp Tết.', body: 'Đặt ngay hôm nay.', category: 'gia-gao' } });
  check('Nhân viên Bảng tin viết được bài', writerPost.status === 201, short(writerPost.data));
  check('Nhân viên Bảng tin vẫn không vào được phần quản trị khác (403)', (await call('/admin/settings', { token: writer })).status === 403 && (await call('/admin/orders', { token: writer })).status === 403);
  const lockedLayout = { seo: { title: 'Bảng tin Gạo Kinh Bắc', description: 'Tin gạo và ưu đãi.' }, nodes: [
    { id: 'khoa1', t: 'section', lock: true, s: { bg: 'sand' }, c: [{ id: 'khoa2', t: 'card', c: [{ id: 'khoa3', t: 'heading', p: { level: 2 }, x: [{ s: 'Ưu đãi' }] }, { id: 'khoa4', t: 'image', p: { src: '/api/images/1' } }] }] },
    { id: 'tudo1', t: 'section', c: [{ id: 'tudo2', t: 'text', x: [{ s: 'Phần tự do' }] }] },
  ] };
  check('Nhân viên không tự khoá được', (await call('/admin/news/layout/publish', { method: 'POST', token: writer, body: { layout: lockedLayout } })).status === 403);
  check('Chủ cửa hàng khoá và đăng', (await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout: lockedLayout } })).status === 201);
  const shown = (await call('/admin/news/layout', { token: writer })).data.layout;
  check('Khoá được lưu lại', shown.nodes[0].lock === true && !shown.nodes[1].lock, short(shown.nodes[0]));
  const clone = () => JSON.parse(JSON.stringify(shown));
  const tryWith = async (fn) => { const next = clone(); fn(next.nodes); return (await call('/admin/news/layout/publish', { method: 'POST', token: writer, body: { layout: next } })).status; };
  const content = await tryWith((n) => { n[0].c[0].c[0].x = [{ s: 'Ưu đãi Tết', b: true }]; n[0].c[0].c[1].p.src = '/api/images/2'; n[1].c.push({ t: 'text', x: [{ s: 'Thêm đoạn' }] }); });
  check('Nhân viên sửa chữ, đổi ảnh trong khung khoá và thêm ở phần tự do: được', content === 201, content);
  const blocked = [
    await tryWith((n) => { n[0].s = { bg: 'green' }; }),
    await tryWith((n) => { n[0].c[0].c.pop(); }),
    await tryWith((n) => { n[0].c[0].c.push({ t: 'text', x: [{ s: 'chen vao' }] }); }),
    await tryWith((n) => { delete n[0].lock; }),
    await tryWith((n) => { n.shift(); }),
    await tryWith((n) => { n[1].c.push(n[0].c[0].c.pop()); }),
    await tryWith((n) => { n[0].c[0].s = { pad: 'l' }; }),
  ];
  check('Nhân viên không đổi màu, xoá, thêm, bỏ khoá, xoá khung, kéo ra ngoài, đổi kiểu bên trong khung khoá (403)', blocked.every((x) => x === 403), blocked);
  const draftBlocked = await call('/admin/news/layout/draft', { method: 'PUT', token: writer, body: { layout: { ...clone(), nodes: clone().nodes.slice(1) } } });
  check('Lưu nháp cũng bị chặn, có lời nhắn', draftBlocked.status === 403 && /khoá bố cục/.test(draftBlocked.data.message), short(draftBlocked.data));
  const ownerFree = clone(); ownerFree.nodes[0].s = { bg: 'green' }; delete ownerFree.nodes[0].lock;
  check('Chủ cửa hàng đổi và mở khoá được', (await call('/admin/news/layout/publish', { method: 'POST', token: admin, body: { layout: ownerFree } })).status === 201);
  const saveB = await call('/admin/news/blocks', { method: 'POST', token: writer, body: { name: 'Thẻ khuyến mãi', node: { t: 'card', lock: true, c: [{ t: 'heading', p: { level: 3 }, x: [{ s: 'Giảm 10%' }] }, { t: 'button', p: { href: 'javascript:alert(1)' }, x: [{ s: 'Đặt ngay' }] }] } } });
  const savedBlock = saveB.data.blocks?.[0];
  check('Lưu khối: làm sạch, bỏ khoá, bỏ link lạ', saveB.status === 201 && savedBlock?.name === 'Thẻ khuyến mãi' && savedBlock.node.t === 'card' && !JSON.stringify(savedBlock.node).includes('javascript') && !JSON.stringify(savedBlock.node).includes('lock'), short(saveB.data));
  check('Khối đã lưu có trong trình thiết kế', (await call('/admin/news/layout', { token: admin })).data.blocks?.some((b) => b.id === savedBlock?.id));
  check('Lưu khối: thiếu tên, loại lạ bị từ chối', (await call('/admin/news/blocks', { method: 'POST', token: writer, body: { name: ' ', node: { t: 'card' } } })).status === 400 && (await call('/admin/news/blocks', { method: 'POST', token: writer, body: { name: 'x', node: { t: 'script' } } })).status === 400);
  const other = await makeStaff('0915000023', ['news.edit']);
  check('Nhân viên khác không xoá được khối của người khác; người lưu xoá được', (await call(`/admin/news/blocks/${savedBlock?.id}`, { method: 'DELETE', token: other })).status === 403 && (await call(`/admin/news/blocks/${savedBlock?.id}`, { method: 'DELETE', token: writer })).data.blocks?.length === 0);

  /* Gỡ bài */
  await call(`/admin/news/${id}`, { method: 'PUT', token: admin, body: { is_published: false } });
  check('Gỡ bài: khách không xem được nữa', (await call(`/news/${slug}`)).status === 404 && !(await page('/sitemap.xml')).html.includes(slug));
  const del = await call(`/admin/news/${id}`, { method: 'DELETE', token: admin });
  check('Xoá bài', del.status === 200 && !del.data.posts.some((p) => p.id === id));
  const logs = await call('/admin/activity?limit=50', { token: admin });
  check('Nhật ký ghi tạo / sửa / xoá bài', ['news.create', 'news.update', 'news.delete', 'news.layout.publish'].every((a) => JSON.stringify(logs.data).includes(a)), short(logs.status));
} finally { await app.close(); }

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
