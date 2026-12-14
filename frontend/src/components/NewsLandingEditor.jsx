import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from '../api';
import { ListSkeleton } from './Skeleton.jsx';
const ImagePicker = lazy(() => import('./ImagePicker.jsx'));

/* Mỗi mục: [khoá, nhãn, số ký tự tối đa, kiểu]. Kiểu: '' một dòng, 'long' nhiều dòng, 'image' ảnh, hoặc danh sách lựa chọn. */
const ICONS = [['years', 'Lịch (năm kinh nghiệm)'], ['partners', 'Bắt tay (đối tác)'], ['truck', 'Xe tải'], ['clock', 'Đồng hồ'], ['rice', 'Bát cơm'], ['star', 'Ngôi sao']];
const KINDS = [['school', 'Trường học'], ['hotel', 'Khách sạn'], ['restaurant', 'Nhà hàng, quán ăn'], ['company', 'Công ty, nhà máy'], ['kitchen', 'Bếp ăn'], ['shop', 'Cửa hàng, đại lý']];
const SECTOR_ARTS = [['restaurant', 'Bàn ăn'], ['charity', 'Bao gạo từ thiện'], ['industrial', 'Xe tải và bếp ăn'], ['shop', 'Cửa hàng gạo']];
const REASON_ARTS = [['quote', 'Tư vấn báo giá'], ['truck', 'Xe giao hàng'], ['carry', 'Bốc vác'], ['phone', 'Đặt trên điện thoại'], ['handshake', 'Bắt tay'], ['rice', 'Bao gạo']];

const SECTIONS = [
  { key: 'hero', label: 'Đầu trang', fields: [
    ['title', 'Tên lớn', 60], ['subtitle', 'Dòng giới thiệu', 160], ['text', 'Đoạn mô tả', 500, 'long'], ['note', 'Dòng cam kết nhỏ', 160],
    ['image_url', 'Ảnh kho, xe, cửa hàng (chưa có ảnh thì web dùng hình vẽ)', 0, 'image'],
  ] },
  { key: 'stats', label: 'Dải con số', add: 'Thêm con số', max: 6, name: 'value', item: { icon: 'years', value: '', label: '', note: '' },
    itemFields: [['value', 'Con số (500+, 1 giờ…)', 16], ['label', 'Ý nghĩa', 60], ['note', 'Dòng nhỏ', 80], ['icon', 'Hình', 0, ICONS]] },
  { key: 'partners', label: 'Đối tác', fields: [['title', 'Tiêu đề', 100], ['text', 'Dòng mô tả', 300, 'long']], add: 'Thêm đối tác', max: 20, name: 'name', item: { name: '', note: '', image_url: '' },
    itemFields: [['name', 'Tên đối tác', 80], ['note', 'Dòng nhỏ', 80], ['image_url', 'Logo hoặc ảnh bao gạo', 0, 'image']] },
  { key: 'customers', label: 'Khách hàng', fields: [['title', 'Tiêu đề', 100], ['text', 'Dòng mô tả', 300, 'long']], add: 'Thêm khách hàng', max: 60, name: 'name', item: { name: '', kind: 'company', image_url: '' },
    itemFields: [['name', 'Tên khách hàng', 100], ['kind', 'Loại (chọn hình khi chưa có ảnh)', 0, KINDS], ['image_url', 'Ảnh hoặc logo', 0, 'image']] },
  { key: 'sectors', label: 'Gạo chuyên dụng', fields: [['title', 'Tiêu đề', 100]], add: 'Thêm nhóm', max: 9, name: 'title', item: { art: 'shop', title: '', text: '', image_url: '' },
    itemFields: [['title', 'Tên nhóm', 80], ['text', 'Mô tả', 240, 'long'], ['art', 'Hình vẽ (khi chưa có ảnh)', 0, SECTOR_ARTS], ['image_url', 'Ảnh', 0, 'image']] },
  { key: 'prices', label: 'Giá gạo hôm nay', help: 'Giá tự lấy theo giá bán lẻ đang hiện trên web, không cần nhập.', fields: [
    ['title', 'Tiêu đề (web tự thêm ngày)', 100], ['text', 'Dòng mô tả', 240, 'long'], ['wholesale', 'Lời mời hỏi giá buôn', 240, 'long'], ['count', 'Số loại gạo hiện ở trang này (3 – 30)', 0, 'number'],
  ] },
  { key: 'reasons', label: 'Lý do chọn cửa hàng', fields: [['title', 'Tiêu đề', 100]], add: 'Thêm lý do', max: 10, name: 'title', item: { art: 'rice', title: '', text: '' },
    itemFields: [['title', 'Lý do', 90], ['text', 'Giải thích', 240, 'long'], ['art', 'Hình', 0, REASON_ARTS]] },
  { key: 'posts', label: 'Bài viết mới', fields: [['title', 'Tiêu đề', 100]] },
  { key: 'cta', label: 'Khung mời chat cuối trang', help: 'Hiện ở cuối mọi trang bảng tin. Số điện thoại và Zalo lấy từ Cài đặt cửa hàng.', fields: [
    ['title', 'Tiêu đề', 120], ['text', 'Lời mời', 400, 'long'], ['image_url', 'Ảnh (chưa có thì hiện Bé Gạo)', 0, 'image'],
  ] },
  { key: 'seo', label: 'Tiêu đề trên Google', fields: [['title', 'Tiêu đề (nên 30 – 65 ký tự)', 120], ['description', 'Mô tả (nên 70 – 160 ký tự)', 300, 'long']] },
];
const ALWAYS = ['hero', 'seo'];

function Field({ def, value, onChange, error }) {
  const [, label, max, kind = ''] = def;
  if (kind === 'image') {
    return <Suspense fallback={null}><ImagePicker value={value} onChange={onChange} error={error} label={label} subject="phần này" maxEdge={1600} /></Suspense>;
  }
  const props = { className: 'input', value, 'aria-invalid': !!error, onChange: (e) => onChange(e.target.value) };
  return (
    <label>{label}
      {Array.isArray(kind) ? <select {...props}>{kind.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</select>
        : kind === 'long' ? <textarea {...props} rows={2} maxLength={max} />
        : kind === 'number' ? <input {...props} type="number" min={3} max={30} />
        : <input {...props} maxLength={max} />}
      {error && <small className="err">{error}</small>}
    </label>
  );
}

/** Quản trị → Bảng tin → Trang bảng tin: sửa chữ, con số, ảnh, đối tác, khách hàng; ẩn / hiện từng phần. */
export default function NewsLandingEditor() {
  const [data, setData] = useState(null);
  const [customized, setCustomized] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = ({ landing: { customized: changed, ...landing } }) => { setData(landing); setCustomized(changed); setDirty(false); };
  useEffect(() => { api.adminNewsLanding().then(load).catch((err) => setErrors({ form: err.message })); }, []);
  // Đang sửa dở mà đóng tab / tải lại thì trình duyệt hỏi lại.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (key, patch) => {
    setData((cur) => ({ ...cur, [key]: typeof patch === 'function' ? patch(cur[key]) : patch }));
    setDirty(true); setMessage('');
  };
  const setItems = (key, fn) => change(key, (part) => ({ ...part, items: fn(part.items) }));
  const move = (list, from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

  const run = async (action, done) => {
    setBusy(true); setErrors({}); setMessage('');
    try { load(await action()); setMessage(done); }
    catch (err) { setErrors({ form: err.message, ...(err.errors || {}) }); }
    finally { setBusy(false); }
  };
  const save = (e) => {
    e.preventDefault();
    run(() => api.adminNewsLandingSave({ ...data, prices: { ...data.prices, count: Math.min(30, Math.max(3, Math.round(Number(data.prices.count)) || 8)) } }), 'Đã lưu. Khách thấy nội dung mới sau khoảng 2 phút.');
  };

  if (!data) return errors.form ? <p className="alert error">{errors.form}</p> : <ListSkeleton rows={4} label="Đang mở…" />;

  return (
    <form className="nl-edit" onSubmit={save} noValidate>
      <p className="field-help">
        Sửa nội dung <a href="/bang-tin" target="_blank" rel="noopener">trang Bảng tin ↗</a>. Bấm vào từng phần để mở, sửa xong bấm “Lưu”.
      </p>
      {SECTIONS.map((s) => {
        const shown = !data.hidden.includes(s.key);
        const part = data[s.key];
        const failed = Object.keys(errors).some((k) => k.startsWith(`${s.key}.`));
        return (
          <details key={s.key} className={failed ? 'has-error' : ''} data-section={s.key}>
            <summary>{s.label}<small>{!shown ? 'Đang ẩn' : part.items ? `${part.items.length} mục` : ''}</small></summary>
            <div className="nl-edit-body">
              {s.help && <p className="field-help">{s.help}</p>}
              {!ALWAYS.includes(s.key) && (
                <label className="nl-edit-show">
                  <input type="checkbox" checked={shown} onChange={() => change('hidden', (list) => (shown ? [...list, s.key] : list.filter((k) => k !== s.key)))} /> Hiện phần này trên web
                </label>
              )}
              {(s.fields || []).map((def) => (
                <Field key={def[0]} def={def} value={part[def[0]]} error={errors[`${s.key}.${def[0]}`]} onChange={(v) => change(s.key, (cur) => ({ ...cur, [def[0]]: v }))} />
              ))}
              {part.items?.map((item, i) => (
                <div key={i} className="nl-edit-item">
                  <header>
                    <b>{i + 1}. {item[s.name] || 'Mục mới'}</b>
                    <button type="button" className="btn btn-secondary btn-small" aria-label="Chuyển lên" disabled={i === 0} onClick={() => setItems(s.key, (list) => move(list, i, i - 1))}>↑</button>
                    <button type="button" className="btn btn-secondary btn-small" aria-label="Chuyển xuống" disabled={i === part.items.length - 1} onClick={() => setItems(s.key, (list) => move(list, i, i + 1))}>↓</button>
                    <button type="button" className="btn btn-danger btn-small" onClick={() => setItems(s.key, (list) => list.filter((_, j) => j !== i))}>Xoá</button>
                  </header>
                  {s.itemFields.map((def) => (
                    <Field key={def[0]} def={def} value={item[def[0]]} error={errors[`${s.key}.${i}.${def[0]}`]}
                           onChange={(v) => setItems(s.key, (list) => list.map((x, j) => (j === i ? { ...x, [def[0]]: v } : x)))} />
                  ))}
                </div>
              ))}
              {s.add && part.items.length < s.max && <button type="button" className="btn btn-secondary" onClick={() => setItems(s.key, (list) => [...list, { ...s.item }])}>+ {s.add}</button>}
            </div>
          </details>
        );
      })}
      <div className="nl-edit-save">
        <button className="btn btn-primary" disabled={busy || !dirty}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        {customized && (
          <button type="button" className="btn btn-secondary" disabled={busy}
                  onClick={() => window.confirm('Bỏ mọi thay đổi và dùng lại nội dung ban đầu của trang bảng tin?') && run(api.adminNewsLandingReset, 'Đã trả về nội dung ban đầu.')}>Dùng lại nội dung ban đầu</button>
        )}
        {dirty && <small>Có thay đổi chưa lưu</small>}
        {message && <span role="status">{message}</span>}
        {errors.form && <span className="err" role="alert">{errors.form}</span>}
      </div>
    </form>
  );
}
