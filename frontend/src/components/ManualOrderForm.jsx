import { useEffect, useMemo, useRef, useState } from 'react';
import { api, DELIVERY_SLOTS, DELIVERY_SLOT_LABEL, formatDateTime, formatVND, isPhone, normalizePhone, pastedMapLink, shippingFeeFor } from '../api';
import { foldText } from './WholesaleManager.jsx';
import WholesaleCustomerForm from './WholesaleCustomerForm.jsx';
import MapLinkField, { addressMapProps } from './MapLinkField.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const EMPTY = {
  receiver_name: '', phone: '', home_delivery: true, address: '', map_url: '', delivery_slot: '', payment_method: 'cod',
  note: '', discount_code: '', shipper_id: '',
};
const EMPTY_LINE = { product_id: '', quantity: 1, price: '' };

/**
 * Nhân viên nhập đơn bằng tay (khách gọi điện / nhắn Zalo) rồi giao cho khách.
 *  - Khách lẻ: giá web, không sửa giá; ưu đãi đơn đầu và mã giảm giá do máy chủ tính như đơn online.
 *  - Khách buôn: chọn khách trong danh sách (tìm theo mã, công ty, tên, số điện thoại); giá tự điền theo
 *    bảng giá cố định của khách (chưa có thì giá web) và sửa được từng dòng; không mã giảm giá. Người
 *    có quyền quản lý khách buôn thêm / sửa khách ngay tại đây (định vị, gạo hay đặt, giá cố định).
 *  - Ô định vị: dán link Google Maps khách gửi để nhân viên giao hàng bấm chỉ đường.
 * Đơn được xác nhận ngay. Nút "Lưu khách mới" (16/12/2026) chỉ lưu tên, số điện thoại, địa chỉ, định vị, không tạo đơn.
 * Gõ họ tên hoặc vài số điện thoại là hiện khách đã có kèm địa chỉ đã giao (25/12/2026); bấm là điền sẵn.
 */
export default function ManualOrderForm({ shippers, onCreated, onClose }) {
  const [form, setForm] = useState(EMPTY);
  const [kind, setKind] = useState('retail');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [products, setProducts] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [wsList, setWsList] = useState(null);
  const [wsQuery, setWsQuery] = useState('');
  const [wsOpen, setWsOpen] = useState(false);
  const [ws, setWs] = useState(null);              // { customer, prices: Map }
  const [custForm, setCustForm] = useState(null);  // null | { customer: null } (thêm) | { customer } (sửa)
  // Kho xuất hàng (13/11/2026): mặc định Kho Bồ Sơn, nhân viên đổi bằng tay ở góc form nếu lấy ở cửa hàng.
  const [warehouse, setWarehouse] = useState('KH_BS');
  const [whStock, setWhStock] = useState(null);           // Map id → { KH_BS, KH_NC } tồn từng kho
  const [mapFromAddress, setMapFromAddress] = useState(false);
  const [profile, setProfile] = useState(null);       // hồ sơ khách cũ theo số điện thoại vừa gõ
  const [profileFilled, setProfileFilled] = useState('');   // số điện thoại đã điền sẵn (mỗi số một lần)
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [savedCustomer, setSavedCustomer] = useState(null);   // { phone, name, created } vừa lưu
  const { can } = useAuth();
  const canManageCustomers = can('wholesale.manage');
  const wholesale = kind === 'wholesale';

  useEffect(() => {
    api.products().then((d) => setProducts(d.products || [])).catch(() => {});
  }, []);
  // Tồn từng kho để biết còn bao nhiêu ở kho đang chọn (số tồn trên web chỉ là của Kho Bồ Sơn).
  useEffect(() => {
    api.inventoryStock()
      .then((d) => setWhStock(new Map(d.products.map((p) => [p.id, { KH_BS: p.stock_bs, KH_NC: p.stock_nc }]))))
      .catch(() => setWhStock(new Map()));
  }, []);
  useEffect(() => {
    if (!wholesale || wsList) return;
    api.adminWholesaleList().then((d) => setWsList(d.customers)).catch((err) => setErrors({ form: err.message }));
  }, [wholesale, wsList]);

  const set = (field, value) => setForm((cur) => ({ ...cur, [field]: value }));

  // Khách lẻ: gõ đủ số điện thoại thì tra hồ sơ đã lưu từ các đơn trước. Ô nào còn trống thì điền sẵn;
  // ô đã gõ thì giữ nguyên, có nút "Dùng thông tin đã lưu" nếu muốn thay.
  useEffect(() => {
    const phone = normalizePhone(form.phone);
    if (wholesale || !isPhone(form.phone)) { setProfile(null); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.customerProfileLookup(phone, controller.signal).then(({ profile: found }) => {
        setProfile(found);
        if (found && profileFilled !== phone) {
          setProfileFilled(phone);
          setForm((cur) => ({
            ...cur,
            receiver_name: cur.receiver_name.trim() ? cur.receiver_name : found.full_name || '',
            address: cur.address.trim() ? cur.address : found.address || '',
            map_url: cur.map_url.trim() || cur.address.trim() ? cur.map_url : found.location || '',
          }));
        }
      }).catch(() => {});
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [form.phone, wholesale]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Gợi ý khách khi gõ (25/12/2026): họ tên (kể cả họ tên đăng ký tài khoản web) hoặc vài số điện thoại.
  // Nguồn: hồ sơ khách, tài khoản khách, địa chỉ các đơn trước, sổ địa chỉ, khách buôn (máy chủ gộp trùng).
  const [suggest, setSuggest] = useState({ field: '', results: [], active: 0 });
  const [knownAddresses, setKnownAddresses] = useState([]);   // các địa chỉ đã giao cho số điện thoại này
  const typing = useRef('');                                   // ô khách đang gõ: 'name' | 'phone'
  const query = typing.current === 'phone' ? form.phone.trim() : typing.current === 'name' ? form.receiver_name.trim() : '';
  useEffect(() => {
    const field = typing.current;
    const enough = field === 'phone' ? query.replace(/\D/g, '').length >= 3 : query.length >= 2;
    if (wholesale || !field || !enough) { setSuggest((cur) => (cur.results.length ? { field: '', results: [], active: 0 } : cur)); return undefined; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.customerSearch(query, controller.signal)
        .then(({ results }) => setSuggest({ field, results: results || [], active: 0 }))
        .catch(() => {});
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, wholesale]);
  // Đủ số điện thoại: lấy các địa chỉ từng giao cho số này để bấm chọn nhanh.
  useEffect(() => {
    const phone = normalizePhone(form.phone);
    if (wholesale || !isPhone(form.phone)) { setKnownAddresses([]); return undefined; }
    const controller = new AbortController();
    api.customerSearch(phone, controller.signal).then(({ results }) => {
      const seen = new Set();
      setKnownAddresses((results || []).filter((r) => r.address && normalizePhone(r.phone) === phone && !seen.has(r.address) && seen.add(r.address)));
    }).catch(() => {});
    return () => controller.abort();
  }, [form.phone, wholesale]);   // eslint-disable-line react-hooks/exhaustive-deps
  const closeSuggest = () => { typing.current = ''; setSuggest({ field: '', results: [], active: 0 }); };
  const typeField = (field, value) => { typing.current = field; set(field === 'name' ? 'receiver_name' : 'phone', value); };
  const pickSuggestion = async (row) => {
    closeSuggest();
    if (row.kind === 'wholesale') {
      // Khách buôn: chuyển sang đơn khách buôn để lấy giá riêng.
      switchKind('wholesale');
      try {
        const list = wsList || (await api.adminWholesaleList()).customers;
        setWsList(list);
        const found = list.find((c) => c.code === row.code);
        if (found) await chooseCustomer(found);
      } catch (err) { setErrors({ form: err.message }); }
      return;
    }
    setProfileFilled(normalizePhone(row.phone));
    setForm((cur) => ({
      ...cur, receiver_name: row.name || row.alt_name || cur.receiver_name, phone: row.phone,
      ...(row.address ? { home_delivery: true, address: row.address, map_url: row.map_url || '' } : {}),
    }));
    setMapFromAddress(false);
    setErrors({});
  };
  const suggestKeys = (event) => {
    const { results, active } = suggest;
    if (!results.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setSuggest((cur) => ({ ...cur, active: (cur.active + step + cur.results.length) % cur.results.length }));
    } else if (event.key === 'Enter') { event.preventDefault(); pickSuggestion(results[active]); }
    else if (event.key === 'Escape') closeSuggest();
  };
  const suggestList = (field) => suggest.field === field && suggest.results.length > 0 && (
    <ul className="ws-options cust-suggest" id={`goi-y-${field}`} role="listbox" aria-label="Khách đã có">
      {suggest.results.map((r, i) => (
        <li key={`${r.phone}|${r.address}|${i}`} role="option" aria-selected={i === suggest.active}>
          <button type="button" className={i === suggest.active ? 'active' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pickSuggestion(r)}>
            <span><b>{r.name || r.alt_name || 'Chưa có tên'}</b> · {r.phone}
              {r.kind === 'wholesale' && <em className="cust-tag">Khách buôn {r.code}</em>}
              {r.kind === 'account' && <em className="cust-tag">Tài khoản web</em>}</span>
            <small>{r.address || 'Chưa có địa chỉ'}{r.alt_name && r.name && r.alt_name !== r.name ? ` · tên khác: ${r.alt_name}` : ''}
              {r.order_count ? ` · ${r.order_count} đơn` : ''}{r.map_url ? ' · có định vị' : ''}</small>
          </button>
        </li>
      ))}
    </ul>
  );
  const otherAddresses = knownAddresses.filter((r) => r.address !== form.address.trim());

  const useProfile = () => setForm((cur) => ({
    ...cur, receiver_name: profile.full_name || cur.receiver_name, address: profile.address || cur.address, map_url: profile.location || '',
  }));
  const profileDiffers = profile && (
    (profile.full_name && profile.full_name !== form.receiver_name.trim())
    || (profile.address && profile.address !== form.address.trim())
    || ((profile.location || '') !== form.map_url.trim() && !!profile.location));
  const byId = Object.fromEntries(products.map((p) => [String(p.id), p]));
  const fixedPrice = (productId) => ws?.prices.get(Number(productId));
  // Giá theo bậc kg/tháng của khách ở Bảng giá (30/11/2026): giá riêng cố định → giá bậc → giá web.
  const tierPrice = (productId) => ws?.tierPrices?.get(Number(productId));
  const defaultPrice = (productId) => fixedPrice(productId) ?? tierPrice(productId) ?? byId[productId]?.price ?? '';
  const setLine = (index, patch) => setLines((cur) => cur.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const pickProduct = (index, productId) => setLine(index, { product_id: productId, price: wholesale && productId ? String(defaultPrice(productId)) : '' });
  const fromMain = warehouse === 'KH_BS';
  const whName = fromMain ? 'Kho Bồ Sơn' : 'Cửa hàng';
  // Số còn ở kho xuất hàng của đơn; kho kia còn bao nhiêu để nhân viên biết mà đổi.
  const stockAt = (p, code) => Math.floor(Math.max(whStock?.get(p.id)?.[code] ?? (code === 'KH_BS' ? p.stock : 0), 0));
  const avail = (p) => stockAt(p, warehouse);
  const otherStock = (p) => stockAt(p, fromMain ? 'KH_NC' : 'KH_BS');
  // 24/11/2026: nhận đơn theo TỔNG hai nơi; kho xuất thiếu thì vẫn tạo được đơn (máy báo để điều chuyển).
  const totalStock = (p) => avail(p) + otherStock(p);
  const selectable = products.filter((p) => p.price > 0 || (wholesale && (fixedPrice(p.id) || tierPrice(p.id))));
  const pickWarehouse = (code) => {
    if (code === warehouse) return;
    setWarehouse(code);                // giữ nguyên các dòng hàng; dòng nào kho mới không đủ sẽ báo đỏ
    setErrors({});
  };
  const chosen = lines.filter((l) => l.product_id && Number(l.quantity) > 0);
  const unitPrice = (l) => (wholesale ? Number(l.price) || 0 : byId[l.product_id]?.price || 0);
  const subtotal = chosen.reduce((sum, l) => sum + unitPrice(l) * Number(l.quantity), 0);

  const matches = useMemo(() => {
    const q = foldText(wsQuery.trim());
    return (wsList || []).filter((c) => !q || [c.code, c.company, c.contact_name, c.phone].some((v) => foldText(v).includes(q))).slice(0, 8);
  }, [wsList, wsQuery]);

  const switchKind = (next) => {
    setKind(next);
    setErrors({});
    setWs(null);
    setWsQuery('');
    setLines((cur) => cur.map((l) => ({ ...l, price: '' })));
    if (next === 'wholesale') set('discount_code', '');
  };

  /** Điền khách buôn vào đơn: người nhận, địa chỉ, định vị đã lưu và giá cố định cho các dòng đã chọn. */
  const applyCustomer = (detail) => {
    const prices = new Map(detail.prices.map((p) => [p.product_id, p.price]));
    const tierPrices = new Map((detail.tier_prices || []).map((p) => [p.product_id, p.price]));
    setWs({ customer: detail.customer, prices, tierPrices, tier: detail.tier || null });
    setForm((cur) => ({
      ...cur, receiver_name: detail.customer.contact_name, phone: detail.customer.phone,
      address: detail.customer.address || cur.address, map_url: detail.customer.map_url || cur.map_url, discount_code: '',
    }));
    setLines((cur) => cur.map((l) => (l.product_id ? { ...l, price: String(prices.get(Number(l.product_id)) ?? tierPrices.get(Number(l.product_id)) ?? byId[l.product_id]?.price ?? '') } : l)));
    setErrors({});
  };

  const chooseCustomer = async (customer) => {
    setWsOpen(false);
    setWsQuery('');
    try {
      applyCustomer(await api.adminWholesaleGet(customer.id));
    } catch (err) {
      setErrors({ form: err.message });
    }
  };

  /** Vừa thêm / sửa khách ngay trong form tạo đơn: cập nhật danh sách và chọn luôn khách đó. */
  const customerSaved = (result) => {
    setCustForm(null);
    setWsOpen(false);
    setWsList((cur) => {
      const rest = (cur || []).filter((c) => c.id !== result.customer.id);
      return result.customer.is_active ? [...rest, result.customer] : rest;
    });
    if (result.customer.is_active) {
      applyCustomer(result);
      // Lấy thêm bậc giá của khách (thêm / sửa khách không trả về bậc).
      api.adminWholesaleGet(result.customer.id).then(applyCustomer).catch(() => {});
    } else setWs(null);
  };

  // Gạo hay đặt của khách (các loại có giá cố định, còn hàng, chưa có trong đơn): bấm là thêm vào đơn.
  // Loại không còn ở kho đang chọn vẫn hiện (mờ, không bấm được) để nhân viên biết vì sao không thêm được.
  const usual = ws ? products.filter((p) => ws.prices.has(p.id) && !lines.some((l) => String(l.product_id) === String(p.id))) : [];
  const addUsual = (product) => setLines((cur) => {
    const line = { product_id: String(product.id), quantity: 1, price: String(ws.prices.get(product.id)) };
    const empty = cur.findIndex((l) => !l.product_id);
    return empty >= 0 ? cur.map((l, i) => (i === empty ? { ...line, quantity: l.quantity || 1 } : l)) : [...cur, line];
  });

  /** Lưu khách vào danh sách mà không tạo đơn. Khách buôn thì mở form khách buôn (mã KB, bảng giá). */
  const saveCustomer = async () => {
    if (wholesale) { setWsOpen(false); setCustForm({ customer: null }); return; }
    const name = form.receiver_name.trim();
    const invalid = {
      ...(name.length < 2 ? { receiver_name: 'Nhập họ tên khách.' } : {}),
      ...(!isPhone(form.phone) ? { phone: 'Nhập số điện thoại 10 số của khách.' } : {}),
    };
    setSavedCustomer(null);
    setErrors(invalid);
    if (Object.keys(invalid).length) return;
    const phone = normalizePhone(form.phone);
    setSavingCustomer(true);
    try {
      const result = await api.customerProfileSave({
        phone, full_name: name,
        address: form.home_delivery ? form.address.trim() || null : null,
        map_url: form.home_delivery ? form.map_url.trim() || null : null,
        ...(profile?.phone === phone ? { update: true } : {}),
      });
      setProfile(result.profile);
      setProfileFilled(phone);
      const saved = result.profile;
      setForm((cur) => ({ ...cur, receiver_name: saved.full_name, address: saved.address || '', map_url: saved.location || '' }));
      setSavedCustomer({ phone, name: saved.full_name, created: result.created });
    } catch (err) {
      // Số vừa gõ xong, máy chưa kịp tra: hiện hồ sơ cũ để nhân viên xem rồi mới bấm cập nhật.
      if (err.status === 409) api.customerProfileLookup(phone).then((d) => setProfile(d.profile)).catch(() => {});
      setErrors({ form: err.message, ...(err.errors || {}) });
    } finally {
      setSavingCustomer(false);
    }
  };
  const nextCustomer = () => {
    setForm((cur) => ({ ...cur, receiver_name: '', phone: '', address: '', map_url: '' }));
    setSavedCustomer(null);
    setProfileFilled('');
    setMapFromAddress(false);
    setErrors({});
  };
  const justSaved = !wholesale && savedCustomer && savedCustomer.phone === normalizePhone(form.phone) && !profileDiffers;

  const submit = async (event) => {
    event.preventDefault();
    if (wholesale && !ws) { setErrors({ wholesale: 'Chọn khách buôn trong danh sách.' }); return; }
    if (!chosen.length) { setErrors({ items: 'Chọn ít nhất một loại gạo.' }); return; }
    const short = chosen.find((l) => byId[l.product_id] && Number(l.quantity) > totalStock(byId[l.product_id]));
    if (short) {
      const p = byId[short.product_id];
      setErrors({ items: `“${p.name}” cả cửa hàng và kho chỉ còn ${totalStock(p)} ${p.unit}.` });
      return;
    }
    if (wholesale && chosen.some((l) => !(Number.isInteger(Number(l.price)) && Number(l.price) > 0))) {
      setErrors({ items: 'Nhập giá bán (số nguyên lớn hơn 0) cho từng loại gạo.' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const { order } = await api.adminCreateOrder({
        receiver_name: form.receiver_name.trim(),
        phone: form.phone.trim(),
        home_delivery: form.home_delivery,
        address: form.home_delivery ? form.address.trim() : null,
        map_url: form.home_delivery ? form.map_url.trim() || null : null,
        delivery_slot: form.delivery_slot || null,
        payment_method: form.payment_method,
        note: form.note.trim() || null,
        discount_code: wholesale ? null : form.discount_code.trim() || null,
        shipper_id: form.shipper_id ? Number(form.shipper_id) : null,
        customer_type: kind,
        wholesale_customer_id: wholesale ? ws.customer.id : null,
        warehouse,
        items: chosen.map((l) => ({
          product_id: Number(l.product_id), quantity: Number(l.quantity), ...(wholesale ? { price: Number(l.price) } : {}),
        })),
      });
      setForm(EMPTY);
      setLines([{ ...EMPTY_LINE }]);
      setWs(null);
      onCreated(order);
    } catch (err) {
      setErrors({ form: err.message, ...(err.errors || {}) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    {custForm && (
      <WholesaleCustomerForm key={custForm.customer?.id || 'new'} customer={custForm.customer} onSaved={customerSaved} onCancel={() => setCustForm(null)} />
    )}
    <form className="form-card flat manual-order" onSubmit={submit} noValidate style={custForm ? { display: 'none' } : undefined}>
      <div className="manual-order-head">
        <h2>Tạo đơn (khách gọi điện, nhắn Zalo)</h2>
        <div className="warehouse-switch" role="radiogroup" aria-label="Xuất hàng từ">
          <span>Xuất từ</span>
          {[['KH_BS', '🏭 Kho'], ['KH_NC', '🏪 Cửa hàng']].map(([code, label]) => (
            <button key={code} type="button" role="radio" aria-checked={warehouse === code} className={warehouse === code ? 'active' : ''}
                    title={code === 'KH_BS' ? 'Kho Bồ Sơn' : 'Cửa hàng Nguyễn Cao'} onClick={() => pickWarehouse(code)}>{label}</button>
          ))}
        </div>
        <button type="button" className="icon-close" onClick={onClose} aria-label="Đóng">×</button>
      </div>

      <div className="customer-kind" role="radiogroup" aria-label="Loại khách">
        <button type="button" role="radio" aria-checked={!wholesale} className={!wholesale ? 'active' : ''} onClick={() => switchKind('retail')}>
          Khách lẻ <small>giá web, không sửa giá</small>
        </button>
        <button type="button" role="radio" aria-checked={wholesale} className={wholesale ? 'active' : ''} onClick={() => switchKind('wholesale')}>
          Khách buôn <small>giá riêng, sửa được giá</small>
        </button>
      </div>

      {wholesale && (
        <div className="ws-picker">
          {ws ? (
            <div className="ws-chosen">
              <span><b>{ws.customer.code}</b> · {ws.customer.company}<small>{ws.customer.contact_name} · {ws.customer.phone}{ws.prices.size ? ` · ${ws.prices.size} loại có giá riêng` : ' · chưa có giá riêng'}</small>
                <small className="ws-tier">💰 {ws.tier ? <>Giá buôn <b>{ws.tier.name}</b></> : <>Chưa xếp bậc buôn — tính giá lẻ (xếp bậc ở Bảng giá → Khách buôn &amp; bậc)</>}</small></span>
              <span className="ws-chosen-actions">
                {ws.customer.map_url && <a className="btn btn-secondary" href={ws.customer.map_url} target="_blank" rel="noopener noreferrer">📍 Định vị</a>}
                {canManageCustomers && <button type="button" className="btn btn-secondary" onClick={() => setCustForm({ customer: ws.customer })}>Sửa khách / giá</button>}
                <button type="button" className="btn btn-secondary" onClick={() => { setWs(null); setWsOpen(true); }}>Đổi khách</button>
              </span>
            </div>
          ) : (
            <label className="ws-search">Khách buôn
              <input className="input" type="search" value={wsQuery} autoComplete="off" role="combobox" aria-expanded={wsOpen} aria-controls="ws-options"
                     placeholder={wsList ? 'Gõ mã KB…, tên công ty, tên hoặc số điện thoại' : 'Đang tải danh sách…'}
                     onFocus={() => setWsOpen(true)} onChange={(e) => { setWsQuery(e.target.value); setWsOpen(true); }}
                     onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); chooseCustomer(matches[0]); } if (e.key === 'Escape') setWsOpen(false); }}
                     aria-invalid={!!(errors.wholesale || errors.wholesale_customer_id)} />
              {wsOpen && wsList && (
                <ul className="ws-options" id="ws-options" role="listbox">
                  {matches.length === 0 && <li className="muted">{canManageCustomers ? 'Không tìm thấy. Bấm "+ Thêm khách mới" bên dưới để lưu khách này.' : 'Không tìm thấy. Chủ cửa hàng thêm khách ở Quản trị → Khách buôn.'}</li>}
                  {matches.map((c) => (
                    <li key={c.id} role="option" aria-selected="false">
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseCustomer(c)}>
                        <span><b>{c.code}</b> · {c.company}</span><small>{c.contact_name} · {c.phone}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {(errors.wholesale || errors.wholesale_customer_id) && <small className="err">{errors.wholesale || errors.wholesale_customer_id}</small>}
            </label>
          )}
          {!ws && canManageCustomers && (
            <button type="button" className="link-button ws-add" onClick={() => { setWsOpen(false); setCustForm({ customer: null }); }}>
              + Thêm khách mới (tên công ty, định vị, gạo hay đặt, giá cố định)
            </button>
          )}
        </div>
      )}
      {errors.warehouse && <p className="alert error" role="alert">{errors.warehouse}</p>}

      <div className="about-admin-row">
        <label className="suggest-field">{wholesale ? 'Người nhận hàng' : 'Họ tên khách'}
          <input className="input" value={form.receiver_name} maxLength={120} autoComplete="off" aria-invalid={!!errors.receiver_name}
                 placeholder={wholesale ? '' : 'Gõ tên để tìm khách đã có (cả tên đăng ký tài khoản)'}
                 role={wholesale ? undefined : 'combobox'} aria-expanded={suggest.field === 'name' && suggest.results.length > 0} aria-controls="goi-y-name"
                 onChange={(e) => typeField('name', e.target.value)} onKeyDown={suggestKeys} onBlur={closeSuggest} />
          {suggestList('name')}
          {errors.receiver_name && <small className="err">{errors.receiver_name}</small>}
        </label>
        <label className="suggest-field">Số điện thoại
          <input className="input" type="tel" inputMode="tel" value={form.phone} autoComplete="off" placeholder="0912345678 — gõ vài số để tìm" aria-invalid={!!errors.phone}
                 role={wholesale ? undefined : 'combobox'} aria-expanded={suggest.field === 'phone' && suggest.results.length > 0} aria-controls="goi-y-phone"
                 onChange={(e) => typeField('phone', e.target.value)} onKeyDown={suggestKeys} onBlur={closeSuggest} />
          {suggestList('phone')}
          {errors.phone && <small className="err">{errors.phone}</small>}
        </label>
      </div>
      {!wholesale && profile && !justSaved && (
        <div className="profile-hit" role="status">
          <span>
            <b>{profile.order_count ? 'Khách cũ' : 'Khách đã lưu'}</b> · {profile.order_count ? `${profile.order_count} đơn` : 'chưa đặt đơn nào'}{profile.last_order_at ? ` · gần nhất ${formatDateTime(profile.last_order_at)}` : ''}
            {profile.location ? ' · có định vị' : ''}
          </span>
          {profileDiffers
            ? <button type="button" className="btn btn-secondary" onClick={useProfile}>Dùng thông tin đã lưu</button>
            : <small>Đã điền sẵn tên, địa chỉ{profile.location ? ', định vị' : ''} đã lưu</small>}
        </div>
      )}
      <label className="checkbox-label manual-delivery">
        <input type="checkbox" checked={form.home_delivery} onChange={(e) => set('home_delivery', e.target.checked)} />
        <strong>Giao hàng tận nơi</strong> <small>(bỏ tick nếu khách tự đến lấy tại cửa hàng)</small>
      </label>
      {form.home_delivery && (
        <label>Địa chỉ giao
          <textarea className="input" rows={2} value={form.address} maxLength={300} aria-invalid={!!errors.address}
                    {...addressMapProps(form.address, (v) => set('address', v), (v) => set('map_url', v), () => setMapFromAddress(true))}
                    placeholder="Số nhà, đường, phường — hoặc dán link Google Maps khách gửi" />
          {errors.address ? <small className="err">{errors.address}</small>
            : !form.address.trim() && pastedMapLink(form.map_url) && <small className="field-help">Chưa gõ địa chỉ: đơn sẽ ghi "Giao theo định vị Google Maps".</small>}
        </label>
      )}
      {form.home_delivery && otherAddresses.length > 0 && (
        <div className="known-addresses" aria-label="Địa chỉ đã giao cho số này">
          <span>{form.address.trim() ? 'Địa chỉ khác đã giao:' : 'Địa chỉ đã giao:'}</span>
          {otherAddresses.map((r) => (
            <button key={r.address} type="button" onClick={() => { setForm((cur) => ({ ...cur, address: r.address, map_url: r.map_url || '' })); setMapFromAddress(false); }}>
              📍 {r.address}{r.map_url ? ' · có định vị' : ''}
            </button>
          ))}
        </div>
      )}
      {form.home_delivery && <MapLinkField value={form.map_url} onChange={(v) => { set('map_url', v); setMapFromAddress(false); }} error={errors.map_url} fromAddress={mapFromAddress} />}

      <fieldset className="manual-lines">
        <legend>Hàng khách đặt</legend>
        {usual.length > 0 && (
          <div className="usual-rice" aria-label="Gạo khách hay đặt">
            <span>Gạo hay đặt:</span>
            {usual.map((p) => (
              <button key={p.id} type="button" disabled={avail(p) <= 0} onClick={() => addUsual(p)}>
                + {p.name} · {formatVND(ws.prices.get(p.id))}{avail(p) <= 0 ? ` · hết ở ${whName.toLowerCase()}` : ''}
              </button>
            ))}
          </div>
        )}
        {lines.map((line, index) => {
          const product = byId[line.product_id];
          return (
            <div key={index} className={`manual-line${wholesale ? ' with-price' : ''}`}>
              <select className="input" value={line.product_id} onChange={(e) => pickProduct(index, e.target.value)} aria-label={`Loại gạo ${index + 1}`}>
                <option value="">— Chọn loại gạo —</option>
                {selectable.map((p) => (
                  <option key={p.id} value={p.id} disabled={totalStock(p) <= 0 && String(p.id) !== line.product_id}>
                    {p.name} · {p.unit} · {wholesale && fixedPrice(p.id) ? `giá riêng ${formatVND(fixedPrice(p.id))}` : wholesale && tierPrice(p.id) ? `giá buôn ${formatVND(tierPrice(p.id))}` : formatVND(p.price)}
                    {avail(p) > 0 ? ` (còn ${avail(p)})` : ` (${whName.toLowerCase()} hết${otherStock(p) > 0 ? `, ${fromMain ? 'cửa hàng' : 'kho'} còn ${otherStock(p)}` : ''})`}
                  </option>
                ))}
              </select>
              <input className="input manual-qty" type="number" min="1" max="1000" value={line.quantity}
                     onChange={(e) => setLine(index, { quantity: e.target.value })} aria-label={`Số lượng ${index + 1}`} />
              {wholesale ? (
                <label className="manual-price">
                  <input className="input" inputMode="numeric" value={line.price} disabled={!line.product_id}
                         onChange={(e) => setLine(index, { price: e.target.value.replace(/\D/g, '') })} aria-label={`Giá bán ${index + 1}`} placeholder="Giá bán" />
                  {product && <small>web {formatVND(product.price)}{tierPrice(product.id) ? ` · bậc ${formatVND(tierPrice(product.id))}` : ''}{fixedPrice(product.id) ? ` · riêng ${formatVND(fixedPrice(product.id))}` : ''}</small>}
                </label>
              ) : (
                product && <span className="manual-unit-price">{formatVND(product.price)}</span>
              )}
              {lines.length > 1 && (
                <button type="button" className="icon-close" onClick={() => setLines((cur) => cur.filter((_, i) => i !== index))} aria-label="Bỏ dòng">×</button>
              )}
              {product && Number(line.quantity) > totalStock(product) && (
                <small className="err manual-short">Cả cửa hàng và kho chỉ còn {totalStock(product)} {product.unit}</small>
              )}
              {product && Number(line.quantity) > avail(product) && Number(line.quantity) <= totalStock(product) && (
                <small className="manual-short warn">⚠️ {whName} chỉ còn {avail(product)} {product.unit} — đơn vẫn tạo được; nhớ điều chuyển từ {fromMain ? 'cửa hàng' : 'kho'} (còn {otherStock(product)}) hoặc để shipper qua {fromMain ? 'cửa hàng' : 'kho'} lấy.</small>
              )}
            </div>
          );
        })}
        <button type="button" className="link-button" onClick={() => setLines((cur) => [...cur, { ...EMPTY_LINE }])}>+ Thêm loại gạo</button>
        {errors.items && <small className="err">{errors.items}</small>}
        <p className="manual-subtotal">Tiền hàng: <strong>{formatVND(subtotal)}</strong>
          {form.home_delivery && subtotal > 0 && <> · Phí giao: <strong>{shippingFeeFor(subtotal) ? formatVND(shippingFeeFor(subtotal)) : 'Freeship'}</strong></>}
          {' '}<small>{wholesale ? '(khách buôn: không áp dụng mã giảm giá, không tích điểm)' : '(đơn nhân viên tạo không áp dụng giảm 20.000đ đơn đầu — ưu đãi này chỉ cho khách tự đặt trên web; vẫn nhập được mã giảm giá)'}</small></p>
      </fieldset>

      <div className="about-admin-row">
        <label>Khung giờ giao
          <select className="input" value={form.delivery_slot} onChange={(e) => set('delivery_slot', e.target.value)}>
            <option value="">Chưa hẹn giờ</option>
            {DELIVERY_SLOTS.map(([code]) => <option key={code} value={code}>{DELIVERY_SLOT_LABEL[code]}</option>)}
          </select>
        </label>
        <label>Thanh toán
          <select className="input" value={form.payment_method} onChange={(e) => set('payment_method', e.target.value)}>
            <option value="cod">Tiền mặt khi nhận hàng</option>
            <option value="bank">Chuyển khoản</option>
          </select>
        </label>
        {!wholesale && (
          <label>Mã giảm giá (nếu có)
            <input className="input code-input" value={form.discount_code} maxLength={40} onChange={(e) => set('discount_code', e.target.value.toUpperCase())} aria-invalid={!!errors.discount_code} />
            {errors.discount_code && <small className="err">{errors.discount_code}</small>}
          </label>
        )}
        <label>Người giao
          <select className="input" value={form.shipper_id} onChange={(e) => set('shipper_id', e.target.value)} aria-invalid={!!errors.shipper_id}>
            <option value="">— Chọn sau —</option>
            {shippers.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          </select>
          {errors.shipper_id && <small className="err">{errors.shipper_id}</small>}
        </label>
      </div>
      <label>Ghi chú
        <input className="input" value={form.note} maxLength={500} onChange={(e) => set('note', e.target.value)} placeholder="VD: Khách gọi lúc 9h, giao trước 11h" />
      </label>
      {errors.form && <p className="alert error">{errors.form}</p>}
      {justSaved && (
        <div className="profile-hit" role="status">
          <span><b>{savedCustomer.created ? 'Đã lưu khách mới' : 'Đã cập nhật khách'}: {savedCustomer.name}</b> (không tạo đơn). Lần sau gõ số điện thoại là điền sẵn.</span>
          <button type="button" className="btn btn-secondary" onClick={nextCustomer}>Nhập khách khác</button>
        </div>
      )}
      <div className="form-actions">
        <button className="btn btn-primary btn-large" disabled={busy || savingCustomer}>{busy ? 'Đang tạo…' : 'Tạo đơn (đã xác nhận)'}</button>
        {(!wholesale || (!ws && canManageCustomers)) && (
          <button type="button" className="btn btn-secondary btn-large" disabled={busy || savingCustomer} onClick={saveCustomer}
                  title="Chỉ lưu tên, số điện thoại, địa chỉ, định vị của khách; không tạo đơn">
            {savingCustomer ? 'Đang lưu…' : !wholesale && profile ? 'Cập nhật khách (không tạo đơn)' : 'Lưu khách mới (không tạo đơn)'}
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose}>Huỷ</button>
      </div>
    </form>
    </>
  );
}
