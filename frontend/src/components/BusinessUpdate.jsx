import { useEffect, useState } from 'react';
import { scriptWithSecret } from '../attendanceSheetScript.js';
import { api } from '../api';
import BannerSettings from './BannerSettings.jsx';
import ImagePicker from './ImagePicker.jsx';
import { DEFAULT_QR, invoiceHeader, loadShopSettings, vatRate, vatSplit } from '../shopInfo.js';

const FIELDS = [
  ['company', 'Tên công ty (đầu hoá đơn)', 'Công Ty CP Lương Thực Lúa Vàng Châu Á'],
  ['company_short', 'Tên viết tắt (đầu báo cáo đóng ngày)', 'CTY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á'],
  ['tax_code', 'Mã số thuế (in trên hoá đơn tại quầy)', '2300754410'],
  ['address1', 'Địa chỉ cơ sở 1', 'CS1: 51A Nguyễn Cao - Kinh Bắc - Bắc Ninh'],
  ['address2', 'Địa chỉ cơ sở 2 (để trống nếu không có)', 'CS2: …'],
  ['phones', 'Điện thoại in trên hoá đơn', '0986.407.975 - 0979.848.405'],
  ['bank_name', 'Ngân hàng', 'Vietcombank'],
  ['bank_number', 'Số tài khoản', '1204372888'],
  ['bank_holder', 'Chủ tài khoản', 'CTY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á'],
];
const fmt = (day) => (day ? day.split('-').reverse().join('/') : '…');
const blank = (kind) => ({ kind, title: kind === 'holiday' ? '' : 'Cập nhật trang web', start: '', end: '', reopen: '', show_from: '', note: '' });

/** Câu khách sẽ đọc trên banner (bản tiếng Việt), để chủ cửa hàng xem trước. */
export function noticeSentence(n) {
  if (n.kind === 'holiday') {
    return `${n.title || 'Nghỉ lễ'}: cửa hàng nghỉ từ ${fmt(n.start)} đến hết ${fmt(n.end)}${n.reopen ? `, mở cửa lại ngày ${fmt(n.reopen)}` : ''}.${n.note ? ` ${n.note}` : ''}`;
  }
  return `Trang web cập nhật từ ${fmt(n.start)} đến ${fmt(n.end)}. Nếu đặt hàng gặp lỗi, vui lòng gọi cửa hàng.${n.note ? ` ${n.note}` : ''}`;
}

/**
 * Quản trị → CẬP NHẬT (20/11/2026, chỉ chủ cửa hàng):
 *  - Trang chủ: ảnh banner, số tư vấn, Zalo, email, các cơ sở (BannerSettings; chuyển từ mục Sản phẩm sang ngày 14/12/2026).
 *  - Thông tin trên hoá đơn: tên công ty, địa chỉ, điện thoại, tài khoản ngân hàng.
 *    Dùng cho hoá đơn in, khung chuyển khoản của khách, đầu báo cáo đóng ngày.
 *  - Mã QR chuyển khoản (mục riêng, nút lưu riêng từ 25/12/2026): khách thấy khi chọn Chuyển khoản; có xem trước đúng khung khách thấy.
 *  - Thông báo trên banner trang khách: nghỉ lễ / Tết (từ ngày – đến ngày – mở lại ngày) và cập nhật trang web
 *    (từ ngày – đến ngày). Mặc định hiện trước 7 ngày; chọn "Hiện từ ngày" để đổi.
 */
export default function BusinessUpdate({ notify }) {
  const [data, setData] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [qr, setQr] = useState('');
  const [notices, setNotices] = useState([]);
  const [mapsKey, setMapsKey] = useState('');   // khoá Google Maps cho Bản đồ điều phối (21/11/2026)
  const [sheetsUrl, setSheetsUrl] = useState('');   // Google Sheet chấm công (01/12/2026)
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  const apply = (d) => {
    setData(d);
    setInvoice(d.invoice);
    setQr(d.bank_qr_url || '');
    setMapsKey(d.maps_api_key || '');
    setSheetsUrl(d.sheets?.url || '');
    setNotices(d.notices.map((n) => ({ ...blank(n.kind), ...n, reopen: n.reopen || '', show_from: n.show_from || '' })));
  };
  const [storefront, setStorefront] = useState(null);
  useEffect(() => { api.adminBusiness().then((d) => { setStorefront(d.storefront); apply(d); }).catch((err) => setErrors({ form: err.message })); }, []);

  const save = async (part) => {
    setBusy(part);
    setErrors({});
    setMessage('');
    try {
      const body = part === 'invoice' ? { invoice }
        : part === 'qr' ? { bank_qr_url: qr || null }
        : part === 'maps' ? { maps_api_key: mapsKey.trim() }
          : part === 'sheets' ? { sheets_url: sheetsUrl.trim() }
            : part === 'sheets-secret' ? { sheets_new_secret: true }
          : { notices: notices.map((n) => ({ ...n, reopen: n.kind === 'holiday' && n.reopen ? n.reopen : null, show_from: n.show_from || null })) };
      const result = await api.adminSaveBusiness(body);
      apply(result);
      loadShopSettings({ fresh: true });
      setMessage(part === 'invoice' ? 'Đã lưu thông tin hoá đơn. Hoá đơn in và khung chuyển khoản dùng thông tin mới ngay.'
        : part === 'qr' ? (qr ? 'Đã lưu mã QR. Khách chọn Chuyển khoản sẽ thấy mã mới ngay (khách đang mở trang thì tải lại trang).' : 'Đã bỏ ảnh QR riêng: khung chuyển khoản dùng mã QR mặc định.')
        : part === 'maps' ? (mapsKey.trim() ? 'Đã lưu khoá Google Maps. Tải lại trang Đơn hàng để dùng Google Maps.' : 'Đã bỏ khoá Google Maps: bản đồ điều phối dùng bản đồ đường phố miễn phí.')
          : part === 'sheets' ? (sheetsUrl.trim() ? 'Đã nối Google Sheet. Vào trang Chấm công bấm "Đồng bộ Google Sheet" để gửi thử.' : 'Đã ngắt Google Sheet: chấm công không gửi đi nữa.')
            : part === 'sheets-secret' ? 'Đã tạo mã bí mật mới — chép lại đoạn script (có mã mới) dán đè vào Apps Script rồi Triển khai lại.'
          : 'Đã lưu thông báo. Trang khách cập nhật trong khoảng 30 giây.');
    } catch (err) {
      setErrors({ [part]: err.message, ...(err.errors || {}) });
    } finally {
      setBusy('');
    }
  };
  const setNotice = (i, patch) => setNotices((cur) => cur.map((n, j) => (j === i ? { ...n, ...patch } : n)));

  if (!data) return errors.form ? <p className="alert error">{errors.form}</p> : <p className="muted">Đang tải…</p>;
  const header = invoiceHeader(invoice);

  return (
    <div className="business-update">
      {message && <p className="alert success" role="status">{message}</p>}

      <BannerSettings notify={notify} initial={storefront} />

      <section className="form-card flat">
        <h2>Thông tin trên hoá đơn</h2>
        <p className="field-help">In trên hoá đơn bán hàng, hiện ở khung chuyển khoản của khách và đầu báo cáo đóng ngày.</p>
        <div className="business-grid">
          {FIELDS.map(([key, label, placeholder]) => (
            <label key={key}>{label}
              <input className="input" value={invoice[key] || ''} placeholder={placeholder} maxLength={key === 'bank_number' ? 30 : 200}
                     onChange={(e) => setInvoice({ ...invoice, [key]: e.target.value })} aria-invalid={!!errors[key]} />
              {errors[key] && <small className="err">{errors[key]}</small>}
            </label>
          ))}
          <label>Thuế GTGT trên hoá đơn
            <select className="input" value={vatRate(invoice)} onChange={(e) => setInvoice({ ...invoice, vat_percent: Number(e.target.value) })} aria-invalid={!!errors.vat_percent}>
              {[5, 8, 10, 0].map((r) => <option key={r} value={r}>{r ? `${r}% (giá bán đã gồm thuế)` : 'Không tách thuế'}</option>)}
            </select>
            {errors.vat_percent && <small className="err">{errors.vat_percent}</small>}
          </label>
        </div>
        {vatSplit(145000, vatRate(invoice)) && (
          <p className="field-help">
            Khách vẫn trả đúng giá bán. Hoá đơn in thêm hai dòng, ví dụ đơn 145.000đ: giá chưa thuế {vatSplit(145000, vatRate(invoice)).before.toLocaleString('vi-VN')}đ,
            thuế GTGT {vatRate(invoice)}% {vatSplit(145000, vatRate(invoice)).tax.toLocaleString('vi-VN')}đ. <b>Không tách thuế</b> cho khách buôn và khách công nợ có tên công ty.
          </p>
        )}
        <div className="business-preview" aria-label="Xem trước đầu hoá đơn">
          <small>Xem trước đầu hoá đơn</small>
          <strong>{header.company}</strong>
          {header.lines.map((parts) => <p key={parts[0]}>{parts.join(' | ')}</p>)}
        </div>
        {errors.invoice && <p className="alert error" role="alert">{errors.invoice}</p>}
        <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save('invoice')}>{busy === 'invoice' ? 'Đang lưu…' : 'Lưu thông tin hoá đơn'}</button>
      </section>

      <section className="form-card flat" id="ma-qr-chuyen-khoan">
        <h2>Mã QR chuyển khoản</h2>
        <p className="field-help">
          Khách thấy mã này khi chọn <b>Chuyển khoản</b> ở trang đặt hàng, trang đặt nhanh và ngay sau khi đặt đơn. Đổi tài khoản thì tải ảnh QR mới
          lên (ảnh chụp từ ứng dụng ngân hàng, cắt gọn quanh mã) và sửa số tài khoản ở mục trên cho khớp. Bỏ ảnh thì dùng mã QR mặc định.
        </p>
        <div className="business-qr">
          <ImagePicker label="Ảnh mã QR" subject="mã QR tài khoản ngân hàng" maxEdge={1200}
                       value={qr} error={errors.bank_qr_url} onChange={(url) => setQr(url || '')} />
          <div className="business-transfer" aria-label="Khách sẽ thấy như thế này">
            <small>Khách sẽ thấy như thế này</small>
            <div className="business-transfer-box">
              <img src={qr || DEFAULT_QR} alt="Mã QR chuyển khoản" width="150" height="150" />
              <div>
                <strong>Chuyển khoản ngân hàng</strong>
                <p>Ngân hàng {invoice.bank_name || '…'}: <b>{invoice.bank_number || '…'}</b></p>
                <p>Chủ tài khoản: <b>{invoice.bank_holder || '…'}</b></p>
                <p>Nội dung: <b>mã đơn hàng</b></p>
              </div>
            </div>
            <small>Quét thử mã bằng ứng dụng ngân hàng trước khi lưu, xem đúng tên chủ tài khoản.</small>
          </div>
        </div>
        {errors.qr && <p className="alert error" role="alert">{errors.qr}</p>}
        <button type="button" className="btn btn-primary" disabled={!!busy || qr === (data.bank_qr_url || '')} onClick={() => save('qr')}>{busy === 'qr' ? 'Đang lưu…' : 'Lưu mã QR'}</button>
      </section>

      <section className="form-card flat">
        <h2>Thông báo trên banner</h2>
        <p className="field-help">
          Hiện thành dải thông báo trên đầu các trang khách (tiếng Việt, Anh, Trung). Mặc định hiện trước ngày bắt đầu 7 ngày và tự ẩn sau
          ngày nghỉ cuối cùng (ngày trước ngày mở lại) hoặc ngày cập nhật cuối cùng.
        </p>
        {data.active.length > 0 && <p className="alert info">Đang hiện hôm nay: {data.active.length} thông báo.</p>}
        {notices.length === 0 && <p className="muted">Chưa có thông báo nào.</p>}
        <div className="business-notices">
          {notices.map((n, i) => (
            <fieldset key={i} className={`business-notice ${n.kind}`}>
              <legend>{n.kind === 'holiday' ? '🏮 Nghỉ lễ / Tết' : '🛠️ Cập nhật trang web'}</legend>
              <div className="business-notice-grid">
                {n.kind === 'holiday' && (
                  <label className="wide">Tên dịp nghỉ
                    <input className="input" value={n.title} maxLength={120} placeholder="VD: Nghỉ Tết Nguyên Đán" onChange={(e) => setNotice(i, { title: e.target.value })} />
                  </label>
                )}
                <label>{n.kind === 'holiday' ? 'Nghỉ từ ngày' : 'Cập nhật từ ngày'}
                  <input className="input" type="date" value={n.start} onChange={(e) => setNotice(i, { start: e.target.value })} />
                </label>
                <label>Đến hết ngày
                  <input className="input" type="date" value={n.end} min={n.start || undefined} onChange={(e) => setNotice(i, { end: e.target.value })} />
                </label>
                {n.kind === 'holiday' && (
                  <label>Mở cửa lại ngày
                    <input className="input" type="date" value={n.reopen} min={n.end || undefined} onChange={(e) => setNotice(i, { reopen: e.target.value })} />
                  </label>
                )}
                <label>Hiện thông báo từ ngày <small>(trống = trước 7 ngày)</small>
                  <input className="input" type="date" value={n.show_from} max={n.start || undefined} onChange={(e) => setNotice(i, { show_from: e.target.value })} />
                </label>
                <label className="wide">Ghi chú thêm <small>(không bắt buộc)</small>
                  <input className="input" value={n.note} maxLength={300} placeholder="VD: Đơn đặt trong thời gian nghỉ sẽ giao từ ngày mở lại." onChange={(e) => setNotice(i, { note: e.target.value })} />
                </label>
              </div>
              <p className="business-notice-preview">Khách thấy: “{noticeSentence(n)}”</p>
              <button type="button" className="link-button danger" onClick={() => setNotices((cur) => cur.filter((_, j) => j !== i))}>Xoá thông báo này</button>
            </fieldset>
          ))}
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setNotices((cur) => [...cur, blank('holiday')])}>+ Thông báo nghỉ lễ / Tết</button>
          <button type="button" className="btn btn-secondary" onClick={() => setNotices((cur) => [...cur, blank('maintenance')])}>+ Thông báo cập nhật trang web</button>
        </div>
        {errors.notices && <p className="alert error" role="alert">{errors.notices}</p>}
        <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save('notices')}>{busy === 'notices' ? 'Đang lưu…' : 'Lưu thông báo'}</button>
      </section>

      <section className="form-card flat">
        <h2>Khoá Google Maps (không bắt buộc)</h2>
        <p className="field-help">
          Bản đồ ở trang Đơn hàng đã là <b>bản đồ đường phố thật, miễn phí, không cần khoá</b>. Chỉ dán khoá vào đây nếu muốn dùng thêm <b>Google Maps</b>;
          có khoá thì trên bản đồ có nút đổi qua lại giữa hai loại.
          Cách lấy khoá: vào console.cloud.google.com → tạo dự án → APIs &amp; Services → bật <b>Maps JavaScript API</b> → Credentials → <b>Create API key</b>.
          Nên giới hạn khoá: Application restrictions = <b>Websites</b>, thêm <code>https://gaokinhbac.com/*</code> và <code>https://www.gaokinhbac.com/*</code>.
          Chỉ cần bật <b>Maps JavaScript API</b> (trang không dùng Geocoding của Google — định vị theo địa chỉ dùng bản đồ miễn phí OpenStreetMap).
          Google yêu cầu gắn thẻ thanh toán; miễn phí 10.000 lượt tải bản đồ mỗi tháng (mỗi lần mở trang Đơn hàng có bản đồ tính 1 lượt,
          shipper di chuyển không tính thêm). Để chắc chắn không mất tiền: vào Google Cloud → Maps JavaScript API → <b>Quotas</b>,
          đặt giới hạn khoảng <b>300 lượt / ngày</b> — chạm ngưỡng thì Google tạm ngừng hiện bản đồ tới hôm sau, không phát sinh cước.
        </p>
        <label className="business-maps-key">Khoá API (bắt đầu bằng AIza…)
          <input className="input" value={mapsKey} maxLength={60} placeholder="AIzaSy…" autoComplete="off" spellCheck={false}
                 onChange={(e) => setMapsKey(e.target.value)} aria-invalid={!!errors.maps_api_key} />
          {errors.maps_api_key && <small className="err">{errors.maps_api_key}</small>}
        </label>
        {errors.maps && !errors.maps_api_key && <p className="alert error" role="alert">{errors.maps}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save('maps')}>{busy === 'maps' ? 'Đang lưu…' : 'Lưu khoá Google Maps'}</button>
          {data.maps_api_key && <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={() => { setMapsKey(''); }}>Xoá khoá (bấm Lưu để áp dụng)</button>}
        </div>
      </section>

      <section className="form-card flat">
        <h2>Google Sheet chấm công (tự cập nhật, tự tính công lương)</h2>
        <p className="field-help">
          Mỗi lần quản lý chấm công, web tự gửi cả bảng công của tháng sang file Google Sheet của cửa hàng: trang tính <b>"Chấm công MM-YYYY"</b>
          (và <b>"Chấm công tháng này"</b> — tên cố định để công thức lương ở trang khác tham chiếu). Cột <b>Công tính lương</b>: làm <b>trên 27 công</b> một tháng thì
          phần vượt tính <b>×1,5</b> (vd. 29 công → 27 + 2 × 1,5 = 30). Chỉ gửi tên, chức vụ và số công.
        </p>
        <ol className="sheets-steps">
          <li>Mở file Google Sheet → <b>Tiện ích mở rộng → Apps Script</b>, xoá hết, dán đoạn dưới đây (bấm <b>Chép đoạn script</b>) → Lưu.</li>
          <li><b>Triển khai → Tùy chọn triển khai mới → Ứng dụng web</b>; Thực thi với tư cách: <b>Tôi</b>; Người có quyền truy cập: <b>Bất kỳ ai</b> → Triển khai → cho phép quyền.</li>
          <li>Chép <b>URL ứng dụng web</b> (kết thúc bằng <code>/exec</code>) dán vào ô dưới → <b>Lưu</b>. Sang trang Chấm công bấm <b>Đồng bộ Google Sheet</b> để gửi thử.</li>
        </ol>
        {data.sheets?.secret ? (
          <>
            <textarea className="input sheets-script" readOnly rows={8} value={scriptWithSecret(data.sheets.secret)} aria-label="Đoạn Apps Script để dán vào Google Sheet" />
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { navigator.clipboard?.writeText(scriptWithSecret(data.sheets.secret)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }).catch(() => {}); }}>
                {copied ? '✓ Đã chép' : '📋 Chép đoạn script'}
              </button>
              <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => { if (window.confirm('Tạo mã bí mật mới? Phải dán lại script (có mã mới) vào Apps Script và Triển khai lại, nếu không Sheet sẽ từ chối dữ liệu.')) save('sheets-secret'); }}>Tạo mã bí mật mới</button>
            </div>
          </>
        ) : (
          <div className="form-actions">
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save('sheets-secret')}>{busy === 'sheets-secret' ? 'Đang tạo…' : 'Tạo đoạn script (kèm mã bí mật)'}</button>
          </div>
        )}
        <label className="business-maps-key">URL ứng dụng web (https://script.google.com/macros/s/…/exec)
          <input className="input" value={sheetsUrl} maxLength={300} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" spellCheck={false}
                 onChange={(e) => setSheetsUrl(e.target.value)} aria-invalid={!!errors.sheets_url} />
          {errors.sheets_url && <small className="err">{errors.sheets_url}</small>}
        </label>
        {data.sheets?.last && (
          <p className={`field-help ${data.sheets.last.ok ? '' : 'err'}`}>Lần gửi gần nhất: {new Date(data.sheets.last.at).toLocaleString('vi-VN')} · {data.sheets.last.ok ? '✓ ' : '⚠️ '}{data.sheets.last.message}</p>
        )}
        {(errors.sheets || errors['sheets-secret']) && !errors.sheets_url && <p className="alert error" role="alert">{errors.sheets || errors['sheets-secret']}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => save('sheets')}>{busy === 'sheets' ? 'Đang lưu…' : 'Lưu'}</button>
          {data.sheets?.url && <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={() => setSheetsUrl('')}>Ngắt Google Sheet (bấm Lưu để áp dụng)</button>}
        </div>
      </section>
    </div>
  );
}
