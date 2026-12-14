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

  /* Trang đầu bảng tin (14/12/2026): nội dung sửa được, giá web, khung mời chat */
  const front = await call('/news');
  const landing = front.data.landing;
  check('Trang đầu: có nội dung mặc định, đối tác và khách hàng tách riêng', landing?.partners.items.length === 2 && landing.customers.items.length === 5 && landing.reasons.items.length === 5 && landing.stats.items.length === 4, short(landing));
  check('Trang đầu: có giá bán lẻ, không giá nhập / tồn / giá buôn', front.data.prices?.length > 0 && front.data.prices.length <= landing.prices.count && !/cost_price|"stock"|wholesale_price|tier/.test(JSON.stringify(front.data.prices)), short(front.data.prices?.[0]));
  check('Chuyên mục không kèm nội dung trang đầu, vẫn có khung mời chat', await call('/news?category=gia-gao').then((r) => !r.data.landing && !!r.data.cta?.title));
  check('Trang dựng sẵn: h1, đối tác, khách hàng, giá, JSON-LD Store', /<h1>Gạo Kinh Bắc<\/h1>/.test(list.html) && list.html.includes('id="doi-tac"') && list.html.includes('id="khach-hang"') && list.html.includes('P&amp;Q Vina') && list.html.includes('class="nl-prices"') && /"@type":"Store"/.test(list.html));
  check('Nội dung trang đầu: chưa đăng nhập 401, khách 403', (await call('/admin/news/landing')).status === 401 && (await call('/admin/news/landing', { method: 'PUT', token: customer, body: landing })).status === 403
    && (await call('/admin/news/landing', { method: 'DELETE', token: customer })).status === 403);
  const edited = structuredClone(landing);
  edited.stats.items[1].value = '600+';
  edited.customers.items.push({ name: 'Bếp ăn <script>alert(1)</script>', kind: 'kitchen', image_url: '' }, { name: '', kind: 'shop', image_url: '' });
  edited.hidden = ['reasons'];
  edited.prices.count = 3;
  const savedLanding = await call('/admin/news/landing', { method: 'PUT', token: admin, body: edited });
  check('Sửa trang đầu: lưu được, dòng trống tự bỏ', savedLanding.status === 200 && savedLanding.data.landing.customized && savedLanding.data.landing.customers.items.length === 6, short(savedLanding.data));
  const after = await call('/news');
  const afterPage = await page('/bang-tin');
  check('Khách thấy nội dung mới, phần ẩn không hiện, chữ lạ bị vô hiệu', after.data.prices.length === 3 && afterPage.html.includes('600+') && !afterPage.html.includes('id="ly-do"') && !afterPage.html.includes('<script>alert(1)') && afterPage.html.includes('Bếp ăn &lt;script&gt;'));
  const badLogo = structuredClone(landing); badLogo.partners.items[0].image_url = 'javascript:alert(1)'; badLogo.partners.items[1].name = '';
  const bad = await call('/admin/news/landing', { method: 'PUT', token: admin, body: badLogo });
  check('Ảnh lạ, đối tác thiếu tên bị từ chối và báo đúng ô', bad.status === 400 && bad.data.errors?.['partners.0.image_url'] && bad.data.errors?.['partners.1.name'], short(bad.data));
  check('Trường lạ bị từ chối', (await call('/admin/news/landing', { method: 'PUT', token: admin, body: { ...landing, cost_price: 1 } })).status === 400);
  const resetLanding = await call('/admin/news/landing', { method: 'DELETE', token: admin });
  check('Dùng lại nội dung ban đầu', resetLanding.status === 200 && resetLanding.data.landing.customized === false && resetLanding.data.landing.stats.items[1].value === '500+');
  const hideCta = structuredClone(landing); hideCta.hidden = ['cta'];
  await call('/admin/news/landing', { method: 'PUT', token: admin, body: hideCta });
  check('Ẩn khung mời chat: mọi trang bảng tin đều ẩn', (await call('/news/gia-gao-hom-nay')).data.cta === null && !(await page('/bang-tin/gia-gao-hom-nay')).html.includes('nl-cta'));

  /* Gỡ bài */
  await call(`/admin/news/${id}`, { method: 'PUT', token: admin, body: { is_published: false } });
  check('Gỡ bài: khách không xem được nữa', (await call(`/news/${slug}`)).status === 404 && !(await page('/sitemap.xml')).html.includes(slug));
  const del = await call(`/admin/news/${id}`, { method: 'DELETE', token: admin });
  check('Xoá bài', del.status === 200 && !del.data.posts.some((p) => p.id === id));
  const logs = await call('/admin/activity?limit=20', { token: admin });
  check('Nhật ký ghi tạo / sửa / xoá bài', ['news.create', 'news.update', 'news.delete', 'news.landing.update', 'news.landing.reset'].every((a) => JSON.stringify(logs.data).includes(a)), short(logs.status));
} finally { await app.close(); }

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
