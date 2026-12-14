import { ListSkeleton } from './Skeleton.jsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../api';
const ImagePicker = lazy(() => import('./ImagePicker.jsx'));
const NewsLandingEditor = lazy(() => import('./NewsLandingEditor.jsx'));

const CATEGORIES = [['gia-gao', 'Giá gạo'], ['kien-thuc', 'Kiến thức gạo'], ['tin-tuc', 'Tin cửa hàng']];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const EMPTY = { title: '', slug: '', summary: '', body: '', category: 'gia-gao', cover_image_url: '', prices: 'none' };
const slugify = (text) => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90).replace(/-+$/, '');
const isoTime = (v) => (v ? `${String(v).replace(' ', 'T').replace(/Z?$/, '')}Z` : '');
const vnDay = (v) => {
  const d = v ? new Date(isoTime(v)) : null;
  return d && !Number.isNaN(d.getTime()) ? new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
};
const words = (s) => (String(s || '').match(/[\p{L}\p{N}]+/gu) || []).length;

/** Gợi ý chuẩn SEO, chấm ngay khi gõ. */
function seoChecks(form) {
  const t = form.title.trim().length;
  const d = form.summary.trim().length;
  const w = words(form.body);
  return [
    [t >= 30 && t <= 65, `Tiêu đề ${t} ký tự (nên 30 – 65, có từ khoá khách hay tìm, ví dụ “giá gạo ST25 hôm nay”).`],
    [d >= 70 && d <= 160, `Mô tả ngắn ${d} ký tự (nên 70 – 160; Google hiện đoạn này dưới tiêu đề).`],
    [w >= 300 || form.prices !== 'none', `Nội dung ${w} chữ (bài kiến thức nên từ 300 chữ; bài giá gạo có bảng giá thì ngắn cũng được).`],
    [/^##\s/m.test(form.body), 'Có tiêu đề mục (dòng bắt đầu bằng “## ”) để chia bài.'],
    [/\]\(\//.test(form.body), 'Có link tới trang khác trên web (ví dụ [giá gạo hôm nay](/bang-tin/gia-gao-hom-nay)).'],
    [Boolean(form.cover_image_url), 'Có ảnh bìa (hiện khi chia sẻ lên Zalo / Facebook).'],
  ];
}

/**
 * Quản trị bảng tin (13/12/2026): viết bài giá gạo, kiến thức, tin cửa hàng. Khách đọc ở /bang-tin (trong mục
 * "Về chúng tôi"); máy chủ dựng sẵn trang cho Google, tự thêm vào sitemap.xml.
 */
function PostManager() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);     // bài đang sửa
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [inlineImage, setInlineImage] = useState('');

  useEffect(() => { api.adminNews().then(setData).catch((err) => setLoadError(err.message)); }, []);
  const set = (key) => (e) => setForm((cur) => ({ ...cur, [key]: e.target.value }));
  const slug = slugTouched ? slugify(form.slug) : (editing?.slug || slugify(form.title));

  const run = async (action, done) => {
    setBusy(true); setErrors({}); setMessage('');
    try {
      const next = await action();
      setData(next);
      if (done) setMessage(done);
      return next;
    } catch (err) {
      setErrors({ form: err.message, ...(err.errors || {}) });
      return null;
    } finally { setBusy(false); }
  };

  const reset = () => { setForm(EMPTY); setEditing(null); setSlugTouched(false); setErrors({}); };
  const edit = (post) => {
    setEditing(post);
    setSlugTouched(false);
    setForm({ title: post.title, slug: post.slug, summary: post.summary || '', body: post.body || '', category: post.category,
      cover_image_url: post.cover_image_url || '', prices: post.prices ? 'keep' : 'none' });
    setErrors({}); setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = async (publish) => {
    const body = {
      title: form.title, slug, summary: form.summary || null, body: form.body, category: form.category,
      cover_image_url: form.cover_image_url || null, is_published: publish,
      ...(form.prices === 'new' ? { attach_prices: true } : form.prices === 'none' && editing?.prices ? { attach_prices: false } : {}),
    };
    const ok = await run(() => (editing ? api.adminNewsUpdate(editing.id, body) : api.adminNewsCreate(body)),
      publish ? `Đã đăng bài. Khách xem ở gaokinhbac.com/bang-tin/${slug} (Google cập nhật sau vài giờ đến vài ngày).` : 'Đã lưu nháp (khách chưa thấy).');
    if (ok) reset();
  };

  const insertImage = (url) => {
    if (!url) return;
    setForm((cur) => ({ ...cur, body: `${cur.body.trimEnd()}\n\n![Mô tả ảnh](${url})\n` }));
    setInlineImage('');
  };

  if (loadError) return <p className="alert error">{loadError}</p>;
  if (!data) return <ListSkeleton rows={3} label="Đang mở…" />;
  const checks = seoChecks(form);

  return (
    <div className="about-manager news-manager">
      {message && <p className="alert success" role="status">{message}</p>}

      <section className="form-card flat">
        <h2>{editing ? `Sửa bài: ${editing.title}` : '+ Viết bài mới'}</h2>
        <p className="field-help">
          Bài hiện ở <a href="/bang-tin" target="_blank" rel="noopener">Về chúng tôi → Bảng tin ↗</a>. Trang “Giá gạo hôm nay” tự cập nhật theo giá đang bán,
          không cần viết bài. Nên đăng đều đặn (ví dụ mỗi tuần một bài giá gạo, mỗi tháng vài bài kiến thức) để Google ghé thường xuyên.
        </p>
        <form className="about-admin-form" onSubmit={(e) => { e.preventDefault(); save(true); }} noValidate>
          <label>Tiêu đề bài
            <input className="input" value={form.title} maxLength={150} onChange={set('title')} aria-invalid={!!errors.title}
                   placeholder="Ví dụ: Giá gạo ST25 tuần 2 tháng 12/2026 tại Bắc Ninh" />
            {errors.title && <small className="err">{errors.title}</small>}
          </label>
          <div className="about-admin-row">
            <label>Chuyên mục
              <select className="input" value={form.category} onChange={set('category')}>
                {CATEGORIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label>Đường dẫn (tự tạo từ tiêu đề)
              <input className="input" value={slugTouched ? form.slug : slug} maxLength={90}
                     onChange={(e) => { setSlugTouched(true); setForm((cur) => ({ ...cur, slug: e.target.value })); }} aria-invalid={!!errors.slug} />
              <small className="field-help">gaokinhbac.com/bang-tin/{slug || '…'}{editing?.is_published ? ' — bài đã đăng: đổi đường dẫn thì link cũ hết dùng được.' : ''}</small>
              {errors.slug && <small className="err">{errors.slug}</small>}
            </label>
          </div>
          <label>Mô tả ngắn (hiện dưới tiêu đề trên Google và khi chia sẻ Zalo / Facebook)
            <textarea className="input" rows={2} maxLength={300} value={form.summary} onChange={set('summary')}
                      placeholder="Ví dụ: Cập nhật giá gạo ST25, Lài Miên, gạo nếp bán lẻ tại Bắc Ninh tuần này; giao trong ngày, miễn ship từ 100.000đ." />
          </label>
          <Suspense fallback={<ListSkeleton rows={2} label="Đang mở…" />}>
            <ImagePicker value={form.cover_image_url} onChange={(url) => setForm((cur) => ({ ...cur, cover_image_url: url }))}
                         error={errors.cover_image_url} label="Ảnh bìa (không bắt buộc)" subject="bài viết này" maxEdge={1600} />
          </Suspense>
          <label>Nội dung bài
            <textarea className="input news-body-input" rows={16} maxLength={30000} value={form.body} onChange={set('body')} aria-invalid={!!errors.body}
                      placeholder={'Viết tự nhiên, cách một dòng trống để sang đoạn mới.\n\n## Tiêu đề mục\n- gạch đầu dòng\n**chữ đậm**\n[xem giá gạo hôm nay](/bang-tin/gia-gao-hom-nay)'} />
            {errors.body && <small className="err">{errors.body}</small>}
          </label>
          <details className="news-help">
            <summary>Cách định dạng bài</summary>
            <ul>
              <li><code>## Tiêu đề mục</code>, <code>### Tiêu đề nhỏ</code> ở đầu dòng</li>
              <li><code>- </code> ở đầu dòng để gạch đầu dòng</li>
              <li><code>**chữ đậm**</code></li>
              <li><code>[chữ hiện ra](/bang-tin/gia-gao-hom-nay)</code> để gắn link (trang trên web hoặc https://…)</li>
              <li>Chèn ảnh bằng ô bên dưới — ảnh được thêm vào cuối bài, sửa chữ “Mô tả ảnh” cho đúng nội dung ảnh</li>
            </ul>
          </details>
          <Suspense fallback={null}>
            <ImagePicker value={inlineImage} onChange={insertImage} label="Chèn ảnh vào bài (không bắt buộc)" subject="ảnh trong bài" maxEdge={1600} />
          </Suspense>
          <label>Bảng giá gạo trong bài
            <select className="input" value={form.prices} onChange={set('prices')}>
              <option value="none">Không đính kèm</option>
              {editing?.prices && <option value="keep">Giữ bảng giá đã đính kèm (ngày {vnDay(editing.prices.taken_at?.replace('T', ' ').slice(0, 19))})</option>}
              <option value="new">Đính kèm bảng giá bán lẻ hôm nay (chụp lại theo giá đang bán)</option>
            </select>
            <small className="field-help">Bảng giá được chụp lúc lưu và giữ nguyên trong bài dù sau này đổi giá — hợp với bài “giá gạo tuần này”. Không có giá nhập.</small>
          </label>

          <div className="news-seo">
            <strong>Xem trước trên Google</strong>
            <div className="news-serp">
              <small>gaokinhbac.com › bang-tin › {slug || '…'}</small>
              <b>{(form.title || 'Tiêu đề bài').slice(0, 65)}{form.title.length > 65 ? '…' : ''} | Gạo Kinh Bắc</b>
              <span>{(form.summary || 'Mô tả ngắn của bài…').slice(0, 160)}</span>
            </div>
            <ul>{checks.map(([ok, text], i) => <li key={i} className={ok ? 'ok' : 'todo'}>{ok ? '✓' : '○'} {text}</li>)}</ul>
          </div>

          {errors.form && <p className="alert error">{errors.form}</p>}
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy}>{editing?.is_published ? 'Lưu và giữ bài đăng' : 'Đăng bài'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => save(false)}>
              {editing?.is_published ? 'Gỡ bài (về nháp)' : 'Lưu nháp'}
            </button>
            {editing && <button type="button" className="btn btn-secondary" onClick={reset}>Huỷ</button>}
          </div>
        </form>
      </section>

      <section className="form-card flat">
        <h2>Các bài đã viết ({data.posts.length})</h2>
        {data.posts.length === 0 ? <p className="muted">Chưa có bài nào.</p> : (
          <ul className="about-admin-reviews news-admin-list">
            {data.posts.map((p) => (
              <li key={p.id} className={p.is_published ? '' : 'hidden-group'}>
                <div>
                  <strong>{p.title}</strong>
                  <small>
                    {CATEGORY_LABEL[p.category]} · {p.is_published ? `Đã đăng ${vnDay(p.published_at)}` : 'Nháp — khách chưa thấy'}
                    {p.prices ? ' · có bảng giá' : ''}
                  </small>
                  <small>/bang-tin/{p.slug}</small>
                </div>
                <span className="group-actions">
                  {p.is_published && <a className="btn btn-secondary" href={`/bang-tin/${p.slug}`} target="_blank" rel="noopener">Xem ↗</a>}
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => edit(p)}>Sửa</button>
                  <button type="button" className="btn btn-secondary" disabled={busy}
                          onClick={() => run(() => api.adminNewsUpdate(p.id, { is_published: !p.is_published }), p.is_published ? 'Đã gỡ bài.' : 'Đã đăng bài.')}>
                    {p.is_published ? 'Gỡ' : 'Đăng'}
                  </button>
                  <button type="button" className="btn btn-danger" disabled={busy}
                          onClick={() => window.confirm(`Xoá hẳn bài “${p.title}”?`) && run(() => api.adminNewsDelete(p.id), 'Đã xoá bài.').then((ok) => ok && editing?.id === p.id && reset())}>Xoá</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function NewsManager() {
  const [tab, setTab] = useState('posts');
  return (
    <>
      <div className="news-tabs" role="group" aria-label="Bảng tin">
        {[['posts', 'Bài viết'], ['landing', 'Trang bảng tin']].map(([code, label]) => (
          <button key={code} type="button" className={`btn ${tab === code ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={tab === code} onClick={() => setTab(code)}>{label}</button>
        ))}
      </div>
      {tab === 'posts' ? <PostManager /> : <Suspense fallback={<ListSkeleton rows={4} label="Đang mở…" />}><NewsLandingEditor /></Suspense>}
    </>
  );
}
