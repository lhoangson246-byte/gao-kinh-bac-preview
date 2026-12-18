import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { IconArt } from './Elements.jsx';
import { CALLOUT_ICONS, LABELS, STYLES_FOR, STYLE_FIELDS, cleanHref, formatSize, setProps, setStyle, styleOptions } from './layout.js';

const ImagePicker = lazy(() => import('../ImagePicker.jsx'));

/* Khung "Thuộc tính" của phần tử đang chọn trong trình thiết kế Bảng tin (16/12/2026). */
const ICON_NAMES = ['stat:years', 'stat:partners', 'stat:truck', 'stat:clock', 'stat:rice', 'stat:star', 'kind:school', 'kind:hotel', 'kind:restaurant', 'kind:company', 'kind:kitchen', 'kind:shop',
  'reason:quote', 'reason:truck', 'reason:carry', 'reason:phone', 'reason:handshake', 'reason:rice', 'sector:restaurant', 'sector:charity', 'sector:industrial', 'sector:shop', 'hero:shop', 'mascot:body'];
const ACTIONS = [['link', 'Mở một trang / link'], ['prices', 'Xem giá gạo hôm nay'], ['chat', 'Hỏi Bé Gạo'], ['staff', 'Chat với nhân viên'], ['call', 'Gọi hotline'], ['zalo', 'Nhắn Zalo'], ['email', 'Gửi email']];
const LINKS = [['/', 'Trang đặt gạo'], ['/bang-tin/gia-gao-hom-nay', 'Giá gạo hôm nay'], ['/ve-chung-toi', 'Về chúng tôi'], ['/ve-chung-toi/danh-gia', 'Đánh giá của khách'], ['/tra-cuu-don', 'Tra cứu đơn'], ['#lien-he', 'Khung liên hệ cuối trang']];

/** Ô link: gõ tự do, chỉ nhận khi hợp lệ. */
export function HrefField({ value = '', onChange, label = 'Link' }) {
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(value); setBad(false); }, [value]);
  const commit = (raw) => { const href = cleanHref(raw); if (raw.trim() && !href) { setBad(true); return; } setBad(false); setText(href); if (href !== value) onChange(href); };
  return (
    <div className="nb-field">
      <label>{label}
        <input className="input" value={text} aria-invalid={bad} placeholder="/duong-dan, https://… hoặc số điện thoại" onChange={(e) => setText(e.target.value)}
               onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget.value); } }} />
      </label>
      {bad && <small className="err">Link chưa đúng. Dùng trang trên web (bắt đầu bằng /), https://…, số điện thoại hoặc email.</small>}
      <select className="input" aria-label="Chọn trang có sẵn" value="" onChange={(e) => e.target.value && onChange(e.target.value)}>
        <option value="">Chọn trang có sẵn…</option>
        {LINKS.map(([href, name]) => <option key={href} value={href}>{name}</option>)}
      </select>
      {value && <button type="button" className="link-button danger" onClick={() => onChange('')}>Bỏ link</button>}
    </div>
  );
}

const Text = ({ label, value, onChange, max = 120, rows = 0, placeholder }) => (
  <label>{label}{rows ? <textarea className="input" rows={rows} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    : <input className="input" maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}</label>
);
const Pick = ({ label, value, onChange, options }) => (
  <label>{label}<select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
);
const Num = ({ label, value, onChange, min, max }) => (
  <label>{label}<input className="input" type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)))} /></label>
);
const Photo = ({ label, value, onChange, ...rest }) => (
  <Suspense fallback={<p className="muted">Đang mở…</p>}><ImagePicker label={label} subject="bảng tin" maxEdge={1600} value={value} onChange={onChange} {...rest} /></Suspense>
);

function FileField({ node, set }) {
  const input = useRef(null);
  const [state, setState] = useState('');
  const { file, name, size } = node.p;
  const send = async (picked) => {
    if (!picked) return;
    setState('Đang tải 0%');
    try {
      const saved = await api.adminNewsFileUpload(picked, (n) => setState(`Đang tải ${n}%`));
      set({ file: saved.id, name: saved.file_name, size: saved.size, parts: saved.parts });
      setState('');
    } catch (err) { setState(err.message); }
  };
  return (
    <div className="nb-field">
      <p>{file ? <><b>{name}</b> · {formatSize(size)}</> : 'Chưa chọn tệp.'}</p>
      <input ref={input} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={(e) => { send(e.target.files[0]); e.target.value = ''; }} />
      <button type="button" className="btn btn-primary" disabled={/^Đang/.test(state)} onClick={() => input.current.click()}>{file ? 'Đổi tệp khác' : 'Chọn tệp từ máy'}</button>
      {state && <p className={/^Đang/.test(state) ? 'muted' : 'err'} role="status">{state}</p>}
      <small>Word, Excel, PDF hoặc ảnh, tối đa 20 MB. <b>Ai mở trang cũng tải được</b>, đừng đưa giấy tờ nội bộ lên đây.</small>
    </div>
  );
}

function Props({ node, set }) {
  const p = node.p || {};
  switch (node.t) {
    case 'section': return (
      <>
        <Text label="Tên neo (để link tới khối này, ví dụ #bang-gia)" max={40} value={p.anchor || ''} placeholder="bang-gia" onChange={(v) => set({ anchor: v.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
        <Photo label="Ảnh nền của khối (tuỳ chọn)" value={p.bg_image || ''} onChange={(bg_image) => set({ bg_image })} />
        <small>Ảnh nền tối thì bật “Phủ tối ảnh nền” bên dưới để chữ trắng dễ đọc.</small>
      </>
    );
    case 'card': return (
      <>
        <HrefField label="Bấm vào cả thẻ thì mở" value={p.href} onChange={(href) => set({ href })} />
        <Photo label="Ảnh nền của thẻ (tuỳ chọn)" value={p.bg_image || ''} onChange={(bg_image) => set({ bg_image })} />
      </>
    );
    case 'callout': return (
      <div className="nb-icons emoji" role="group" aria-label="Biểu tượng của khung">
        {['', ...CALLOUT_ICONS].map((icon) => <button key={icon || 'none'} type="button" aria-label={icon || 'Không biểu tượng'} aria-pressed={(p.icon || '') === icon} onClick={() => set({ icon })}>{icon || 'Không'}</button>)}
      </div>
    );
    case 'link': return (
      <>
        <HrefField label="Link" value={p.href} onChange={(href) => set({ href })} />
        <Pick label="Hiện dạng" value={p.view} onChange={(view) => set({ view })} options={[['card', 'Thẻ: ảnh, tiêu đề, mô tả'], ['title', 'Tiêu đề'], ['link', 'Link (hiện nguyên đường dẫn)']]} />
        <Text label="Tiêu đề" max={160} value={p.title || ''} onChange={(title) => set({ title })} />
        {p.view === 'card' && <Text label="Mô tả ngắn" max={300} rows={3} value={p.desc || ''} onChange={(desc) => set({ desc })} />}
        {p.view === 'card' && <Photo label="Ảnh trên thẻ (tuỳ chọn)" value={p.image || ''} onChange={(image) => set({ image })} />}
        <small>Link tới trang ngoài mở trong thẻ mới. Web không tự đọc trang ngoài, nên tiêu đề và mô tả do anh/chị gõ.</small>
      </>
    );
    case 'docs': return (
      <>
        <p className="muted">Lấy ảnh giấy tờ ở Quản trị → Về chúng tôi (thêm, sửa, sắp thứ tự ở đó).</p>
        <Pick label="Loại giấy tờ" value={p.category} onChange={(category) => set({ category })} options={[['', 'Tất cả'], ['attp', 'An toàn thực phẩm'], ['cong-bo', 'Công bố sản phẩm'], ['khac', 'Giấy tờ khác']]} />
        <Pick label="Số cột" value={p.cols} onChange={(v) => set({ cols: Number(v) })} options={[[2, '2 cột'], [3, '3 cột'], [4, '4 cột']]} />
      </>
    );
    case 'reviews': return (
      <>
        <p className="muted">Lấy đánh giá ở Quản trị → Về chúng tôi.</p>
        <Num label="Số đánh giá hiện" min={1} max={100} value={p.count} onChange={(count) => set({ count })} />
        <label className="nb-check"><input type="checkbox" checked={p.summary} onChange={(e) => set({ summary: e.target.checked })} /> Hiện điểm trung bình</label>
      </>
    );
    case 'tag': return <HrefField label="Bấm vào nhãn thì mở" value={p.href} onChange={(href) => set({ href })} />;
    case 'heading': return <Pick label="Cấp tiêu đề (Google đọc theo cấp)" value={p.level} onChange={(v) => set({ level: Number(v) })} options={[[1, 'H1: tên trang, chỉ một'], [2, 'H2: tên khối'], [3, 'H3: tên thẻ, mục nhỏ']]} />;
    case 'button': return (
      <>
        <Pick label="Bấm vào thì" value={p.action} onChange={(action) => set({ action })} options={ACTIONS} />
        {p.action === 'link' && <HrefField value={p.href} onChange={(href) => set({ href })} />}
        {p.action === 'chat' && <Text label="Câu hỏi gửi sẵn cho Bé Gạo" max={300} value={p.ask || ''} placeholder="Ví dụ: Giá sỉ cho nhà hàng" onChange={(ask) => set({ ask })} />}
        <Pick label="Kiểu nút" value={p.kind} onChange={(kind) => set({ kind })} options={[['primary', 'Vàng (chính)'], ['secondary', 'Trắng'], ['ghost', 'Trong suốt (trên nền tối)']]} />
        <small>Để trống chữ trên nút thì web tự ghi theo ngôn ngữ của khách.</small>
      </>
    );
    case 'image': return (
      <>
        <Photo label="Ảnh" value={p.src} onChange={(src) => set({ src })} optional={false} />
        <Pick label="Kiểu ảnh" value={p.view || ''} onChange={(view) => set({ view })} options={[['', 'Chèn: ảnh nằm trong nội dung'], ['card', 'Dạng thẻ: có khung, bóng và chú thích']]} />
        <Text label="Chú thích dưới ảnh" max={200} value={p.caption || ''} placeholder="Ví dụ: Xe giao gạo buổi sáng" onChange={(caption) => set({ caption })} />
        <Text label="Mô tả ảnh (cho Google và người khiếm thị)" max={200} value={p.alt || ''} placeholder="Ví dụ: Kho gạo Kinh Bắc ở Bồ Sơn" onChange={(alt) => set({ alt })} />
        <HrefField label="Bấm vào ảnh thì mở" value={p.href} onChange={(href) => set({ href })} />
      </>
    );
    case 'icon': return (
      <div className="nb-icons" role="group" aria-label="Chọn hình vẽ">
        {ICON_NAMES.map((name) => <button key={name} type="button" className={`art-${name.split(':')[0]}`} aria-label={name} aria-pressed={p.name === name} onClick={() => set({ name })}><IconArt name={name} /></button>)}
      </div>
    );
    case 'stat': return (
      <>
        <div className="nb-icons" role="group" aria-label="Hình của con số">
          <button type="button" aria-pressed={!p.icon} onClick={() => set({ icon: '' })}>Không</button>
          {ICON_NAMES.slice(0, 6).map((name) => <button key={name} type="button" className="art-stat" aria-label={name} aria-pressed={p.icon === name} onClick={() => set({ icon: name })}><IconArt name={name} /></button>)}
        </div>
        <Text label="Con số" max={16} value={p.value} onChange={(value) => set({ value })} />
        <Text label="Nhãn" max={60} value={p.label} onChange={(label) => set({ label })} />
        <Text label="Ghi chú nhỏ" max={80} value={p.note} onChange={(note) => set({ note })} />
      </>
    );
    case 'file': return <><FileField node={node} set={set} /><Text label="Tên hiện trên trang (trống: tên tệp)" value={p.label} onChange={(label) => set({ label })} /></>;
    case 'spacer': return <Pick label="Chiều cao" value={p.h} onChange={(h) => set({ h })} options={[['s', 'Thấp'], ['m', 'Vừa'], ['l', 'Cao']]} />;
    case 'prices': return (
      <>
        <p className="muted">Lấy giá bán lẻ đang áp dụng, tự đổi khi sửa giá.</p>
        <Num label="Số loại gạo" min={3} max={30} value={p.count} onChange={(count) => set({ count })} />
        <Pick label="Số cột" value={p.cols} onChange={(v) => set({ cols: Number(v) })} options={[[1, '1 cột'], [2, '2 cột']]} />
      </>
    );
    case 'posts': return (
      <>
        <p className="muted">Tự hiện bài mới nhất viết ở Quản trị → Bảng tin.</p>
        <Num label="Số bài hiện trước" min={1} max={24} value={p.count} onChange={(count) => set({ count })} />
        <Pick label="Chuyên mục" value={p.category} onChange={(category) => set({ category })} options={[['', 'Tất cả'], ['gia-gao', 'Giá gạo'], ['kien-thuc', 'Kiến thức gạo'], ['tin-tuc', 'Tin cửa hàng']]} />
        <label className="nb-check"><input type="checkbox" checked={p.cats} onChange={(e) => set({ cats: e.target.checked })} /> Hiện nút các chuyên mục</label>
      </>
    );
    case 'cta': return (
      <>
        <p className="muted">Khung này hiện ở cuối mọi trang bảng tin. Số điện thoại, Zalo, email lấy từ mục CẬP NHẬT.</p>
        <Text label="Tiêu đề" value={p.title} onChange={(title) => set({ title })} />
        <Text label="Lời mời" max={400} rows={3} value={p.text} onChange={(text) => set({ text })} />
        <Photo label="Ảnh bên phải (trống: cô bé mascot)" value={p.image_url} onChange={(image_url) => set({ image_url })} />
      </>
    );
    default: return null;
  }
}

function StyleField({ node, name, onChange }) {
  const [label] = STYLE_FIELDS[name];
  const options = styleOptions(node.t, name);
  const value = node.s?.[name] || '';
  if (!options.length) return null;
  const swatch = name === 'bg' || name === 'color';
  return (
    <fieldset className="nb-style">
      <legend>{label}</legend>
      <div className={swatch ? 'nb-swatches' : 'nb-chips'}>
        <button type="button" aria-pressed={!value} onClick={() => onChange(name, '')}>{swatch ? <span className="nb-none" title="Mặc định" /> : 'Tự động'}</button>
        {options.map(([code, text]) => (
          <button key={code} type="button" title={text} aria-label={`${label}: ${text}`} aria-pressed={value === code} onClick={() => onChange(name, value === code ? '' : code)}>
            {swatch ? <span className={`sw-${code}`} /> : text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function Inspector({ node, path, onSelect, change }) {
  if (!node) return <p className="nb-empty">Bấm vào một phần tử trên trang để sửa. Chữ thì gõ thẳng vào trang.</p>;
  const set = (patch, group = `p:${Object.keys(patch)[0]}`) => change(node.id, (cur) => setProps(cur, patch), group);
  const props = <Props key={node.id} node={node} set={set} />;
  return (
    <div className="nb-inspector">
      <nav className="nb-path" aria-label="Phần tử đang chọn">
        {path.map((x) => <span key={x.id}><button type="button" onClick={() => onSelect(x.id)}>{LABELS[x.t]}</button> › </span>)}<b>{LABELS[node.t]}</b>
      </nav>
      <div className="nb-props">{props}</div>
      {STYLES_FOR[node.t].map((name) => <StyleField key={name} node={node} name={name} onChange={(key, value) => change(node.id, (cur) => setStyle(cur, key, value))} />)}
    </div>
  );
}
