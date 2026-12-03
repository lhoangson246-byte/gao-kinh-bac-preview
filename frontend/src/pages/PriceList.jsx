import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api, formatDateTime, formatNumber, formatVND } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import StaffNav from '../components/StaffNav.jsx';
import { DashboardSkeleton } from '../components/Skeleton.jsx';
import { useShopInfo } from '../shopInfo.js';
import { PRICE_VIEW_PERMISSIONS } from '../priceAccess.js';

/*
 * /quan-tri/bang-gia — BẢNG GIÁ (30/11/2026).
 *  - Giá lẻ = giá web và giá bán tại quầy; sửa ở đây là khách trên web thấy giá mới ngay.
 *  - Giá buôn chia bậc theo số kg khách buôn mua mỗi tháng (mốc sửa được). Kế toán tạo đơn cho khách buôn thì form
 *    tự điền giá theo bậc của khách (giá riêng cố định của khách, nếu có, được ưu tiên).
 *  - Mọi lần sửa giá / mốc bậc / bậc của khách ghi vào nhật ký; bảng giá và nhật ký in ra giấy được.
 */

const fold = (value) => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
const digits = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 9);
const kg = (v) => `${formatNumber(Math.round((Number(v) || 0) * 10) / 10)} kg`;
const perKg = (price, weight) => (weight > 0 && price > 0 ? `${formatNumber(Math.round(price / weight))}₫/kg` : '');
const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 7 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const KIND_LABEL = { retail: 'Giá lẻ (web)', tier: 'Giá buôn', tier_rule: 'Mốc bậc', customer_tier: 'Bậc của khách' };
const SOURCE_LABEL = { 'bang-gia': 'Bảng giá', 'san-pham': 'Trang Sản phẩm', 'khach-buon': 'Khách buôn' };
const keyOf = (productId, col) => `${productId}:${col}`;
// Gạo hay hàng khác (03/12/2026): nhóm "Thực phẩm khô", hoặc tên là trứng, mì, miến, bún, kê… thì xếp vào "Hàng khác" (bấm mới mở).
const NOT_RICE = /(trứng|(^|\s)mì(\s|$)|miến|bún|phở|dầu|mắm|muối|đường|(^|\s)kê(\s|$)|đậu|lạc|vừng|măng|mộc nhĩ|nấm)/i;
const isRice = (p) => (p.category || 'gao') === 'gao' && (/^\s*(gạo|nếp|sén)/i.test(p.name) || !NOT_RICE.test(p.name));
// Điều kiện của một bậc theo mốc bậc kế tiếp: "100 – 499 kg/tháng"; bậc cao nhất "từ 1.000 kg/tháng".
const tierCondition = (tiers, i) => {
  const next = tiers[i + 1];
  return next ? `${formatNumber(tiers[i].min_kg)} – ${formatNumber(Math.max(tiers[i].min_kg, next.min_kg - 1))} kg/tháng` : `từ ${formatNumber(tiers[i].min_kg)} kg/tháng`;
};
const retailCondition = (tiers) => (tiers.length ? `dưới ${formatNumber(tiers[0].min_kg)} kg/tháng, hoặc khách lẻ` : 'mọi khách');

/** Bảng "Mức giá — Điều kiện (kg/tháng)" như bảng của chủ cửa hàng; kế toán dựa vào đây xếp bậc cho khách. */
function TierRules({ tiers, className = 'price-rules' }) {
  return (
    <table className={className}>
      <thead><tr><th>Mức giá</th><th>Điều kiện (kg/tháng)</th></tr></thead>
      <tbody>
        <tr><td>Giá lẻ</td><td>{retailCondition(tiers)}</td></tr>
        {tiers.map((t, i) => <tr key={t.id}><td>{t.name}</td><td>{tierCondition(tiers, i)}</td></tr>)}
      </tbody>
    </table>
  );
}

/** In một phần của trang: đặt nội dung vào thẻ riêng ngoài ứng dụng, chỉ thẻ đó hiện khi in. */
function PrintPortal({ children, onDone }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    document.documentElement.classList.add('printing-prices');
    const finish = () => { document.documentElement.classList.remove('printing-prices'); done.current?.(); };
    window.addEventListener('afterprint', finish, { once: true });
    const timer = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', finish); document.documentElement.classList.remove('printing-prices'); };
  }, []);
  return createPortal(<div className="price-print-root">{children}</div>, document.body);
}

function PrintHeader({ title, subtitle }) {
  const { invoice } = useShopInfo();
  return (
    <header className="price-print-head">
      <div>
        <strong>{invoice.company}</strong>
        <small>{[invoice.address1, invoice.address2].filter(Boolean).join(' · ')}</small>
        <small>Điện thoại: {invoice.phones}</small>
      </div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );
}

function PrintSign() {
  return (
    <div className="price-print-sign">
      <div><b>Người lập</b><small>(ký, ghi rõ họ tên)</small></div>
      <div><b>Người duyệt</b><small>(ký, ghi rõ họ tên)</small></div>
    </div>
  );
}

/* ---------------------------------- Thẻ Bảng giá ---------------------------------- */

function PriceTable({ sheet, onSaved }) {
  const [drafts, setDrafts] = useState({});    // key → chuỗi số đang sửa
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [showOther, setShowOther] = useState(false);   // nhóm "Hàng khác" (không phải gạo) — bấm mới mở
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [printOpts, setPrintOpts] = useState(null);   // { retail, tiers: Set, activeOnly }
  const [printing, setPrinting] = useState(false);
  const [tierEdit, setTierEdit] = useState(null);
  const editable = sheet.can_edit;
  const tiers = sheet.tiers;

  const rows = sheet.products.filter((p) => (showHidden || p.is_active) && (!q || fold(`${p.name} ${p.unit}`).includes(fold(q))));
  const original = (p, col) => (col === 'retail' ? p.price : p.tier_prices[col]);
  const valueOf = (p, col) => {
    const key = keyOf(p.id, col);
    return key in drafts ? drafts[key] : String(original(p, col) ?? '');
  };
  const numberOf = (p, col) => { const v = valueOf(p, col); return v === '' ? null : Number(v); };
  const changed = Object.entries(drafts).filter(([key, v]) => {
    const [pid, col] = key.split(':');
    const p = sheet.products.find((x) => x.id === Number(pid));
    const before = original(p, col === 'retail' ? 'retail' : Number(col));
    return (v === '' ? null : Number(v)) !== (before ?? null);
  });
  // Giá áp dụng của một bậc khi đang sửa: ô trống thì lấy bậc thấp hơn gần nhất, không có thì giá lẻ.
  const effective = (p, index) => {
    for (let i = index; i >= 0; i--) { const v = numberOf(p, tiers[i].id); if (v) return v; }
    return numberOf(p, 'retail') || p.price;
  };
  const setCell = (p, col, raw) => setDrafts((cur) => ({ ...cur, [keyOf(p.id, col)]: digits(raw) }));

  const save = async () => {
    setError('');
    const byProduct = new Map();
    for (const [key, v] of changed) {
      const [pid, col] = key.split(':');
      const entry = byProduct.get(pid) || { product_id: Number(pid) };
      if (col === 'retail') {
        if (!v || Number(v) <= 0) { setError('Giá lẻ không được để trống hoặc bằng 0.'); return; }
        entry.price = Number(v);
      } else {
        entry.tiers = [...(entry.tiers || []), { tier_id: Number(col), price: v === '' ? null : Number(v) }];
      }
      byProduct.set(pid, entry);
    }
    const retailCount = changed.filter(([k]) => k.endsWith(':retail')).length;
    if (!window.confirm(`Lưu ${changed.length} thay đổi giá?${retailCount ? `\n• ${retailCount} giá lẻ — khách trên web và quầy thấy giá mới NGAY.` : ''}\n• Mọi thay đổi được ghi vào nhật ký.`)) return;
    setBusy(true);
    try {
      const result = await api.priceSave([...byProduct.values()], note.trim() || null);
      setDrafts({});
      setNote('');
      onSaved(result, `Đã lưu ${result.saved} thay đổi giá${retailCount ? ' — giá web đã cập nhật' : ''}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const otherRows = rows.filter((p) => !isRice(p));
  const otherOpen = showOther || (!!q && otherRows.length > 0);   // đang tìm thì tự mở
  const renderRow = (p) => (
              <tr key={p.id} className={p.is_active ? '' : 'row-muted'}>
                <td data-label="Loại hàng"><b>{p.name}</b><small className="cell-note">{p.unit}{p.weight_kg > 0 ? ` · ${kg(p.weight_kg)}` : ''}{p.is_active ? '' : ' · đang ẩn'}</small></td>
                <PriceCell p={p} col="retail" editable={editable} value={valueOf(p, 'retail')} onChange={setCell}
                           dirty={keyOf(p.id, 'retail') in drafts && Number(valueOf(p, 'retail')) !== p.price} hint={perKg(numberOf(p, 'retail'), p.weight_kg)} label="Giá lẻ" />
                {tiers.map((t, i) => {
                  const own = numberOf(p, t.id);
                  const lower = i > 0 ? effective(p, i - 1) : numberOf(p, 'retail') || p.price;
                  return (
                    <PriceCell key={t.id} p={p} col={t.id} editable={editable} value={valueOf(p, t.id)} onChange={setCell} label={t.name}
                               dirty={keyOf(p.id, t.id) in drafts && (own ?? null) !== (p.tier_prices[t.id] ?? null)}
                               placeholder={`= ${formatNumber(effective(p, i))}`}
                               warn={own && own > lower ? `Cao hơn ${i > 0 ? 'giá bậc thấp hơn' : 'giá lẻ'} (${formatVND(lower)})` : ''}
                               hint={perKg(effective(p, i), p.weight_kg)} />
                  );
                })}
              </tr>
  );
  const printRows = printOpts ? sheet.products.filter((p) => !printOpts.activeOnly || p.is_active) : [];
  const printTiers = printOpts ? tiers.filter((t) => printOpts.tiers.has(t.id)) : [];
  return (
    <>
      <div className="price-toolbar no-print">
        <input className="input" type="search" placeholder="Tìm loại gạo…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm loại gạo" />
        <label className="price-check"><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Hiện cả hàng đang ẩn</label>
        <button type="button" className="btn btn-secondary" onClick={() => setPrintOpts((o) => (o ? null : { retail: true, tiers: new Set(tiers.map((t) => t.id)), activeOnly: true }))}>🖨️ In bảng giá</button>
        {editable && <button type="button" className="btn btn-secondary" onClick={() => setTierEdit(sheet.all_tiers.map((t) => ({ ...t, min_kg: String(t.min_kg) })))}>⚙️ Sửa mốc bậc</button>}
      </div>

      {printOpts && (
        <div className="price-print-opts no-print">
          <b>In những cột:</b>
          <label className="price-check"><input type="checkbox" checked={printOpts.retail} onChange={(e) => setPrintOpts({ ...printOpts, retail: e.target.checked })} /> Giá lẻ</label>
          {tiers.map((t) => (
            <label key={t.id} className="price-check"><input type="checkbox" checked={printOpts.tiers.has(t.id)} onChange={(e) => {
              const next = new Set(printOpts.tiers);
              if (e.target.checked) next.add(t.id); else next.delete(t.id);
              setPrintOpts({ ...printOpts, tiers: next });
            }} /> {t.name}</label>
          ))}
          <label className="price-check"><input type="checkbox" checked={printOpts.activeOnly} onChange={(e) => setPrintOpts({ ...printOpts, activeOnly: e.target.checked })} /> Chỉ hàng đang bán</label>
          <button type="button" className="btn btn-primary" disabled={!printOpts.retail && !printOpts.tiers.size} onClick={() => setPrinting(true)}>In ngay</button>
          {changed.length > 0 && <small className="err">Còn {changed.length} ô chưa lưu — bản in dùng giá ĐÃ LƯU.</small>}
        </div>
      )}

      {tierEdit && <TierEditor tiers={tierEdit} setTiers={setTierEdit} onSaved={onSaved} />}

      <div className="price-rule price-rule-box">
        <TierRules tiers={tiers} />
        <p>
          <b>Giá lẻ</b> là giá khách thấy trên web và giá bán tại quầy. <b>Giá buôn</b> áp dụng cho đơn khách buôn do cửa hàng tạo, theo bậc
          kế toán xếp cho từng khách ở thẻ <b>Khách buôn &amp; bậc</b> (kế toán tự tính sản lượng tháng, máy không tự cộng dồn).
          Ô giá buôn để trống = dùng giá bậc thấp hơn (hoặc giá lẻ).
        </p>
      </div>

      <div className="table-scroll">
        <table className="data-table price-table">
          <thead>
            <tr>
              <th>Loại hàng</th>
              <th className="num">Giá lẻ (web)</th>
              {tiers.map((t, i) => <th key={t.id} className="num">{t.name}<small>{tierCondition(tiers, i)}</small></th>)}
            </tr>
          </thead>
          <tbody>
            {rows.filter(isRice).map(renderRow)}
            {otherRows.length > 0 && (
              <tr className="price-group-toggle">
                <td colSpan={2 + tiers.length}>
                  <button type="button" onClick={() => setShowOther((v) => !v)} aria-expanded={otherOpen}>
                    🧺 Hàng khác (không phải gạo) · {otherRows.length} loại <span aria-hidden="true">{otherOpen ? '▴ Thu gọn' : '▾ Bấm để xem'}</span>
                  </button>
                </td>
              </tr>
            )}
            {otherOpen && otherRows.map(renderRow)}
          </tbody>
        </table>
        {rows.length === 0 && <p className="route-hint">Không có loại hàng nào khớp.</p>}
      </div>

      {editable && changed.length > 0 && (
        <div className="price-savebar no-print" role="region" aria-label="Lưu thay đổi giá">
          <b>{changed.length} ô đã sửa</b>
          <input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú cho nhật ký (vd. Giá nhập tăng tháng 12)" />
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setDrafts({}); setError(''); }}>Huỷ sửa</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : '💾 Lưu bảng giá'}</button>
          {error && <p className="alert error" role="alert">{error}</p>}
        </div>
      )}

      {printing && printOpts && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <PrintHeader title="BẢNG GIÁ GẠO" subtitle={`Áp dụng từ ngày ${dmy(todayVN())}`} />
          <table className="price-print-table">
            <thead>
              <tr>
                <th>STT</th><th>Tên hàng</th><th>Đơn vị</th>
                {printOpts.retail && <th>Giá lẻ</th>}
                {printTiers.map((t) => <th key={t.id}>{t.name}<br /><small>{tierCondition(tiers, tiers.indexOf(t))}</small></th>)}
              </tr>
            </thead>
            <tbody>
              {printRows.map((p, i) => (
                <tr key={p.id}>
                  <td>{i + 1}</td><td className="name">{p.name}</td><td>{p.unit}</td>
                  {printOpts.retail && <td className="num">{p.price > 0 ? formatNumber(p.price) : '—'}</td>}
                  {printTiers.map((t) => <td key={t.id} className="num">{p.tier_effective[t.id] > 0 ? formatNumber(p.tier_effective[t.id]) : '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="price-print-note">Đơn vị tiền: đồng. In lúc {formatDateTime(new Date().toISOString())}.</p>
          {printTiers.length > 0 && <TierRules tiers={tiers} className="price-print-table price-print-rules" />}
          <PrintSign />
        </PrintPortal>
      )}
    </>
  );
}

// Ô nhập luôn là số trơn (tự chèn dấu chấm khi gõ làm nhảy con trỏ); giá có dấu chấm nghìn hiện ngay dưới ô.
function PriceCell({ p, col, editable, value, onChange, dirty, hint, placeholder, warn, label }) {
  return (
    <td className={`num price-cell${dirty ? ' dirty' : ''}${warn ? ' warn' : ''}`} data-label={label}>
      {editable ? (
        <input className="input" inputMode="numeric" value={value} placeholder={placeholder || ''}
               onChange={(e) => onChange(p, col, e.target.value)} aria-label={`${label} · ${p.name}`} title={warn || undefined} />
      ) : (
        <b>{value ? formatNumber(value) : <span className="muted">{placeholder}</span>}</b>
      )}
      {editable && value && <small className="price-typed">{formatVND(value)}</small>}
      {(warn || hint) && <small className={warn ? 'err' : 'cell-note'}>{warn ? `⚠️ ${warn}` : hint}</small>}
    </td>
  );
}

function TierEditor({ tiers, setTiers, onSaved }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const patch = (i, change) => setTiers(tiers.map((t, k) => (k === i ? { ...t, ...change } : t)));
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api.priceTiersSave(tiers.map((t) => ({ ...(t.id ? { id: t.id } : {}), name: t.name.trim(), min_kg: String(t.min_kg).replace(',', '.'), is_active: t.is_active ? 1 : 0 })), note.trim() || null);
      setTiers(null);
      onSaved(result, 'Đã lưu mốc bậc giá buôn.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="price-tier-editor no-print" aria-label="Sửa mốc bậc giá buôn">
      <h3>⚙️ Mốc bậc giá buôn</h3>
      <p className="route-hint">Mốc là số kg/tháng thấp nhất của bậc (bậc 1 từ 100, bậc 2 từ 500 → bậc 1 là 100 – 499 kg). Kế toán dựa vào đây xếp bậc cho khách. Ngừng dùng một bậc thì giá đã nhập của bậc đó vẫn giữ lại; khách đang ở bậc đó tính giá lẻ cho tới khi xếp lại.</p>
      {tiers.map((t, i) => (
        <div key={t.id || `new${i}`} className="price-tier-row">
          <input className="input" value={t.name} maxLength={60} onChange={(e) => patch(i, { name: e.target.value })} aria-label="Tên bậc" placeholder="Tên bậc, vd. Từ 2 tạ/tháng" />
          <label>từ <input className="input" inputMode="decimal" value={t.min_kg} onChange={(e) => patch(i, { min_kg: e.target.value.replace(/[^\d.,]/g, '') })} aria-label="Mốc kg mỗi tháng" /> kg/tháng</label>
          <label className="price-check"><input type="checkbox" checked={!!t.is_active} onChange={(e) => patch(i, { is_active: e.target.checked ? 1 : 0 })} /> Đang dùng</label>
          {!t.id && <button type="button" className="link-button" onClick={() => setTiers(tiers.filter((_, k) => k !== i))}>Bỏ</button>}
        </div>
      ))}
      {tiers.length < 8 && <button type="button" className="link-button" onClick={() => setTiers([...tiers, { name: '', min_kg: '', is_active: 1 }])}>+ Thêm bậc</button>}
      <input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú cho nhật ký" />
      {error && <p className="alert error" role="alert">{error}</p>}
      <div className="price-tier-actions">
        <button type="button" className="btn btn-secondary" onClick={() => setTiers(null)}>Đóng</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'Đang lưu…' : 'Lưu mốc bậc'}</button>
      </div>
    </section>
  );
}

/* ---------------------------------- Thẻ Khách buôn & bậc ---------------------------------- */

function CustomerTiers({ onMessage }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [printing, setPrinting] = useState(false);
  const load = useCallback(() => api.priceCustomers().then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);
  const setTier = async (c, value) => {
    setBusyId(c.id);
    try {
      await api.priceSetCustomerTier(c.id, value ? Number(value) : null);
      onMessage(`Đã đổi bậc giá của ${c.company}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };
  if (error && !data) return <p className="alert error" role="alert">{error}</p>;
  if (!data) return <p className="route-hint">Đang tải khách buôn…</p>;
  return (
    <>
      <div className="price-toolbar no-print">
        <div className="price-rule price-rule-box">
          <TierRules tiers={data.tiers} />
          <p>Kế toán <b>tự tính sản lượng tháng</b> của khách rồi chọn mức giá ở cột bên phải — máy không tự cộng dồn kg. Chưa xếp bậc = <b>giá lẻ</b>. Đổi bậc có hiệu lực cho các đơn tạo sau đó và được ghi nhật ký.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setPrinting(true)}>🖨️ In danh sách</button>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      <div className="table-scroll">
        <table className="data-table price-table">
          <thead><tr><th>Mã</th><th>Khách buôn</th><th>Mức giá đang áp dụng</th></tr></thead>
          <tbody>
            {data.customers.map((c) => (
              <tr key={c.id}>
                <td data-label="Mã"><b>{c.code}</b></td>
                <td data-label="Khách buôn">{c.company}<small className="cell-note">{c.contact_name} · {c.phone}</small></td>
                <td data-label="Mức giá đang áp dụng">
                  {data.can_edit ? (
                    <select className="input" value={c.price_tier_id || ''} disabled={busyId === c.id} onChange={(e) => setTier(c, e.target.value)} aria-label={`Mức giá của ${c.company}`}>
                      <option value="">Giá lẻ (chưa xếp bậc)</option>
                      {data.tiers.map((t, i) => <option key={t.id} value={t.id}>{t.name} · {tierCondition(data.tiers, i)}</option>)}
                    </select>
                  ) : <b>{c.tier_name || 'Giá lẻ'}</b>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.customers.length === 0 && <p className="route-hint">Chưa có khách buôn nào đang hoạt động.</p>}
      </div>
      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <PrintHeader title="KHÁCH BUÔN VÀ BẬC GIÁ" subtitle={`Ngày ${dmy(todayVN())}`} />
          <table className="price-print-table">
            <thead><tr><th>STT</th><th>Mã</th><th>Khách buôn</th><th>Người liên hệ</th><th>Mức giá</th></tr></thead>
            <tbody>{data.customers.map((c, i) => (
              <tr key={c.id}><td>{i + 1}</td><td>{c.code}</td><td className="name">{c.company}</td><td className="name">{c.contact_name} · {c.phone}</td>
                <td>{c.tier_name || 'Giá lẻ'}</td></tr>
            ))}</tbody>
          </table>
          <PrintSign />
        </PrintPortal>
      )}
    </>
  );
}

/* ---------------------------------- Thẻ Nhật ký ---------------------------------- */

function PriceLog({ products }) {
  const [filter, setFilter] = useState({ from: daysAgo(30), to: todayVN(), product_id: '', kind: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let alive = true;
    api.priceLog({ ...filter, limit: 1000 }).then((d) => { if (alive) { setData(d); setError(''); } }).catch((err) => alive && setError(err.message));
    return () => { alive = false; };
  }, [filter]);
  const set = (k, v) => setFilter((f) => ({ ...f, [k]: v }));
  const what = (e) => (e.kind === 'retail' ? 'Giá lẻ (web)' : e.kind === 'tier' ? `Giá buôn · ${e.tier_name}` : KIND_LABEL[e.kind]);
  const change = (e) => {
    if (e.detail) return e.detail;
    const from = e.old_value == null ? '(chưa đặt)' : formatVND(e.old_value);
    const to = e.new_value == null ? '(bỏ giá)' : formatVND(e.new_value);
    return `${from} → ${to}`;
  };
  const diff = (e) => {
    if (e.kind === 'tier_rule' || e.kind === 'customer_tier' || e.old_value == null || e.new_value == null) return '';
    const d = e.new_value - e.old_value;
    return `${d > 0 ? '+' : '−'}${formatNumber(Math.abs(d))} (${d > 0 ? '+' : '−'}${formatNumber(Math.abs(Math.round((d / e.old_value) * 1000) / 10))}%)`;
  };
  const entries = data?.entries || [];
  return (
    <>
      <div className="price-toolbar no-print">
        <label>Từ <input className="input" type="date" value={filter.from} max={filter.to} onChange={(e) => set('from', e.target.value)} /></label>
        <label>đến <input className="input" type="date" value={filter.to} min={filter.from} onChange={(e) => set('to', e.target.value)} /></label>
        <select className="input" value={filter.product_id} onChange={(e) => set('product_id', e.target.value)} aria-label="Lọc theo loại hàng">
          <option value="">Mọi loại hàng</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input" value={filter.kind} onChange={(e) => set('kind', e.target.value)} aria-label="Lọc theo loại thay đổi">
          <option value="">Mọi thay đổi</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className="btn btn-secondary" disabled={!entries.length} onClick={() => setPrinting(true)}>🖨️ In nhật ký</button>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {!data ? <p className="route-hint">Đang tải nhật ký…</p> : (
        <div className="table-scroll">
          <table className="data-table price-table">
            <thead><tr><th>Thời gian</th><th>Người sửa</th><th>Loại hàng</th><th>Giá</th><th>Thay đổi</th><th className="num">Chênh lệch</th><th>Ghi chú</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td data-label="Thời gian">{formatDateTime(e.created_at)}</td>
                  <td data-label="Người sửa">{e.actor_name || '—'}<small className="cell-note">{SOURCE_LABEL[e.source] || ''}</small></td>
                  <td data-label="Loại hàng">{e.product_name ? <>{e.product_name}<small className="cell-note">{e.unit}</small></> : '—'}</td>
                  <td data-label="Giá">{what(e)}</td>
                  <td data-label="Thay đổi">{change(e)}</td>
                  <td className={`num ${diff(e).startsWith('+') ? 'price-up' : diff(e) ? 'price-down' : ''}`} data-label="Chênh lệch">{diff(e) || '—'}</td>
                  <td data-label="Ghi chú">{e.note || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries.length === 0 && <p className="route-hint">Không có thay đổi giá nào trong khoảng này.</p>}
          {data.total > entries.length && <p className="route-hint">Đang hiện {entries.length}/{data.total} dòng mới nhất — thu hẹp khoảng ngày để xem hết.</p>}
        </div>
      )}
      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <PrintHeader title="NHẬT KÝ THAY ĐỔI GIÁ" subtitle={`Từ ${dmy(filter.from)} đến ${dmy(filter.to)}`} />
          <table className="price-print-table">
            <thead><tr><th>Thời gian</th><th>Người sửa</th><th>Loại hàng</th><th>Giá</th><th>Thay đổi</th><th>Chênh lệch</th><th>Ghi chú</th></tr></thead>
            <tbody>{entries.map((e) => (
              <tr key={e.id}><td>{formatDateTime(e.created_at)}</td><td>{e.actor_name || ''}</td><td className="name">{e.product_name || ''}</td><td>{what(e)}</td>
                <td className="name">{change(e)}</td><td className="num">{diff(e)}</td><td className="name">{e.note || ''}</td></tr>
            ))}</tbody>
          </table>
          <PrintSign />
        </PrintPortal>
      )}
    </>
  );
}

/* ---------------------------------- Trang ---------------------------------- */

export default function PriceList() {
  const { user, can, logout } = useAuth();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('prices');
  const canView = PRICE_VIEW_PERMISSIONS.some((p) => can(p));

  const load = useCallback(() => api.priceSheet().then((s) => { setSheet(s); setError(''); }).catch((err) => setError(err.message)), []);
  useEffect(() => { if (canView) load(); }, [canView, load]);
  const onSaved = (result, text) => { setSheet(result); setMessage(text); window.setTimeout(() => setMessage(''), 6000); };
  const products = useMemo(() => (sheet?.products || []).filter((p) => p.is_active), [sheet]);

  if (!canView) {
    return (
      <div className="admin-app">
        <StaffNav />
        <div className="empty empty-page"><h1>Chưa có quyền xem bảng giá</h1><p>Vui lòng hỏi chủ cửa hàng cấp quyền.</p></div>
      </div>
    );
  }
  return (
    <div className="admin-app price-app">
      <header className="admin-topbar no-print">
        <div className="admin-brand"><img src="/logo-mark.png" alt="" width="38" height="38" /><div><strong>Bảng giá</strong><small>{user?.full_name}</small></div></div>
        <div className="admin-account">
          <button className="btn btn-ghost" onClick={() => { logout(); navigate('/'); }}>Đăng xuất</button>
        </div>
      </header>
      <StaffNav />
      <main className="price-main">
        <div className="price-tabs no-print" role="tablist" aria-label="Bảng giá">
          {[['prices', '💰 Bảng giá'], ['customers', '🏢 Khách buôn & bậc'], ['log', '📜 Nhật ký thay đổi']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
          ))}
          {sheet?.last_change && <small>Sửa gần nhất: {formatDateTime(sheet.last_change.created_at)}{sheet.last_change.actor_name ? ` · ${sheet.last_change.actor_name}` : ''}</small>}
        </div>
        {error && <p className="alert error" role="alert">{error} <button type="button" className="link-button" onClick={load}>Thử lại</button></p>}
        {message && <p className="alert success" role="status">{message}</p>}
        {sheet && !sheet.can_edit && tab === 'prices' && <p className="route-hint">Bạn đang xem bảng giá. Muốn sửa giá, nhờ chủ cửa hàng cấp quyền "Bảng giá".</p>}
        {!sheet ? <DashboardSkeleton label="Đang tải bảng giá…" />
          : tab === 'prices' ? <PriceTable sheet={sheet} onSaved={onSaved} />
            : tab === 'customers' ? <CustomerTiers onMessage={(t) => { setMessage(t); load(); }} />
              : <PriceLog products={products} />}
      </main>
    </div>
  );
}
