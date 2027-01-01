import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, DELIVERY_SLOT_LABEL, formatVND } from '../api';
import { createHtmlMarkerClass, effectiveMapsKey, loadGoogleMaps, onMapsAuthFailure } from '../dispatch/googleMaps.js';
import { NORTH, loadStreetMap } from '../dispatch/streetMap.js';
import { createRoads, loadRoads } from '../dispatch/roads.js';
import ProofHover, { shortTime } from './ProofHover.jsx';
import PlaceSearch from './PlaceSearch.jsx';
import StreetMap from './StreetMap.jsx';
import { applyShipperUpdate, createFleet, haversineKm, mergeFleet, nearestShippers, setShipperStatus, tickFleet } from '../dispatch/fleet.js';

/*
 * Bản đồ điều phối & giám sát giao hàng (21/11/2026) — cho kế toán và quản lý.
 *  - Bản đồ đường phố thật ngay trong trang, dùng như Google Maps, không cần khoá (StreetMap.jsx, 02/01/2027): tìm địa
 *    điểm, toàn màn hình, vị trí của tôi, chạm để đặt vị trí khách. Chủ cửa hàng dán khoá Google Maps thì có thêm Google
 *    Maps. Không mở được bản đồ nào (mất mạng, máy quá cũ) thì về bản đồ sơ đồ vẽ trong trang (SimMap).
 *  - Đường đi theo đường thật, số km, số phút (dispatch/roads.js) và ô tìm địa điểm (dispatch/places.js) đều tính ngay
 *    trong trình duyệt, không gửi địa chỉ hay vị trí khách cho dịch vụ nào.
 *  - Ghim mọi đơn giao tận nơi đã xác nhận / đang giao (không tính đơn đã hoàn thành), di chuột xem địa chỉ,
 *    bấm xem chi tiết + shipper gần nhất + giao đơn cho shipper.
 *  - Shipper: ảnh đại diện + tên, huy hiệu ✕ đỏ (đang giao) / ✓ xanh (đã giao xong), chỉ vẽ ở vị trí thật gửi từ điện
 *    thoại; chưa có vị trí thì nằm ở ghim Kho. "Chạy thử" cho shipper đi giả để xem thử, mặc định tắt (02/01/2027).
 */

const TICK_MS = 250;              // nhịp cập nhật vị trí khi chạy thử (mượt)
const BASE_KMH = 25;              // vận tốc xe máy trung bình trong phố
const REFRESH_MS = 15_000;        // tự tải lại đơn / shipper (kèm vị trí thật từ điện thoại) từ máy chủ
const SPEEDS = [1, 10, 30, 60];
const STATUS_LABEL = { confirmed: 'Chờ giao', shipping: 'Đang giao' };
// Trạng thái shipper (22/11/2026): Chờ giao = đã được giao đơn (đơn đã xác nhận) nhưng chưa bấm Bắt đầu giao.
const SHIPPER_STATUS = { waiting: 'Chờ giao', delivering: 'Đang giao hàng', done: 'Đã giao xong', idle: 'Chưa có đơn' };
const BADGE = { waiting: ['⏳', 'Chờ giao'], delivering: ['✕', 'Đang giao hàng'], done: ['✓', 'Đã giao xong'] };
function StatusBadge({ status }) {
  const badge = BADGE[status];
  return badge ? <span className={`dship-badge ${status}`} title={badge[1]}>{badge[0]}</span> : null;
}
/** Shipper có chỗ đứng trên bản đồ (vị trí thật hoặc đang chạy thử), không phải "chưa biết ở đâu". */
const onMap = (s) => s.source !== 'unknown';
const km = (v) => `${(Math.round(v * 10) / 10).toString().replace('.', ',')} km`;
const readPref = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const savePref = (key, value) => { try { localStorage.setItem(key, value); } catch { /* bỏ qua */ } };

/** Chữ viết tắt cho ảnh đại diện khi nhân viên chưa có ảnh. */
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
/*
 * Mỗi shipper một màu riêng (25/11/2026): bảng màu dễ phân biệt, gán theo thứ tự mã nhân viên nên hai shipper
 * không bao giờ trùng màu (trước đây tính màu từ mã nên có lúc hai người gần giống nhau). Màu dùng cho ảnh đại diện,
 * đường lộ trình trên bản đồ và tên người giao trong danh sách đơn.
 */
const PALETTE = ['#d64545', '#2b7bd6', '#2f9e44', '#e8890c', '#8e44ad', '#0f9d9a', '#c2255c', '#5c7cfa', '#a0522d', '#4d7c0f', '#d6336c', '#495057'];
const colorTable = (fleet) => new Map([...fleet].map((s) => s.id).sort((a, b) => (typeof a === typeof b ? (a > b) - (a < b) : typeof a === 'number' ? -1 : 1))
  // Quá 12 người thì sinh thêm màu theo góc vàng (137,5°) để vẫn không trùng.
  .map((id, i) => [id, i < PALETTE.length ? PALETTE[i] : `hsl(${Math.round((i * 137.508) % 360)} 62% ${i % 2 ? 38 : 46}%)`]));
let shipperColors = new Map();
const colorOf = (id) => shipperColors.get(id) || '#7a5b2e';

/* ---------------------------------- Ghim (dùng chung cho cả hai chế độ) ---------------------------------- */

function OrderPin({ order, active, onSelect }) {
  return (
    <button type="button" className={`dpin ${order.status}${order.shipper_id ? ' assigned' : ''}${active ? ' active' : ''}`}
            onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'order', id: order.id }); }}
            aria-label={`Đơn ${order.code} · ${order.customer_label} · ${order.address}`}>
      {/* Khách hàng: icon khách (khách buôn là toà nhà) + tên, dấu ghim đúng chỗ giao (22/11/2026) */}
      <span className="dpin-label"><span className="dpin-who" aria-hidden="true">{order.wholesale ? '🏢' : '👤'}</span>{order.customer_label}{order.geo_source === 'address' ? ' ≈' : ''}</span>
      <span className="dpin-pin" aria-hidden="true">📍</span>
      {/* Di chuột vào ghim thì hiện địa chỉ chi tiết */}
      <span className="dpin-tip" role="tooltip"><b>{order.code}</b> · {order.address}</span>
    </button>
  );
}

function ShipperPin({ shipper, active, onSelect }) {
  return (
    <button type="button" className={`dship ${shipper.status}${active ? ' active' : ''}`}
            onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'shipper', id: shipper.id }); }}
            aria-label={`${shipper.full_name}: ${SHIPPER_STATUS[shipper.status]}`}>
      <span className="dship-avatar" style={{ background: colorOf(shipper.id) }}>
        {shipper.avatar_url ? <img src={shipper.avatar_url} alt="" /> : initials(shipper.full_name)}
        {/* Huy hiệu trạng thái góc trên ảnh: ⏳ chờ giao, ✕ đỏ đang giao, ✓ xanh đã giao xong */}
        <StatusBadge status={shipper.status} />
      </span>
      <span className="dship-name" style={{ borderColor: colorOf(shipper.id) }}>{shipper.source === 'live' ? '📡' : '🛵'} {shipper.full_name}</span>
    </button>
  );
}

/** Ghim kho, kèm các shipper chưa có vị trí thật: không bịa chỗ đứng của họ trên đường (02/01/2027). */
function WarehousePin({ warehouse, fleet, selected, onSelect }) {
  const crew = fleet.filter((s) => !onMap(s));
  return (
    <span className="dwh" title={warehouse.address}>
      <span>🏭 <b>{warehouse.name}</b></span>
      {crew.length > 0 && (
        <span className="dwh-crew">
          {crew.map((s) => {
            const label = `${s.full_name}: ${SHIPPER_STATUS[s.status].toLowerCase()}, chưa có vị trí thật`;
            return (
              <button key={s.id} type="button" className={`dship-avatar tiny${selected?.kind === 'shipper' && selected.id === s.id ? ' active' : ''}`} style={{ background: colorOf(s.id) }}
                      title={label} aria-label={label} onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'shipper', id: s.id }); }}>
                {initials(s.full_name)}
                <StatusBadge status={s.status} />
              </button>
            );
          })}
        </span>
      )}
    </span>
  );
}

/* ---------------------------------- Bản đồ sơ đồ (dự phòng khi không mở được bản đồ thật) ---------------------------------- */

/**
 * Bản đồ sơ đồ: chiếu kinh độ / vĩ độ ra mặt phẳng quanh kho (đủ chính xác trong phạm vi một tỉnh), có lưới,
 * vòng khoảng cách 1 / 2 / 5 / 10 km từ kho, đường lộ trình của shipper. Kéo để di chuyển, cuộn chuột hoặc
 * nút +/− để phóng to.
 */
function SimMap({ data, fleet, selected, onSelect, focus }) {
  const box = useRef(null);
  const drag = useRef(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  const [view, setView] = useState(null);   // { lat, lng, scale (px / km) }
  const wh = data.warehouse;
  const kx = 111.32 * Math.cos((wh.lat * Math.PI) / 180);
  const ky = 110.57;

  useEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width || 800, h: entry.contentRect.height || 520 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Vừa khung: thấy kho, mọi đơn và mọi shipper. */
  const fit = useCallback(() => {
    const pts = [wh, ...data.orders.filter((o) => o.located), ...fleet];
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const spanX = Math.max((Math.max(...lngs) - Math.min(...lngs)) * kx, 1.5);
    const spanY = Math.max((Math.max(...lats) - Math.min(...lats)) * ky, 1.5);
    const scale = Math.max(4, Math.min(400, Math.min(size.w / (spanX * 1.3), size.h / (spanY * 1.3))));
    setView({ lat: (Math.max(...lats) + Math.min(...lats)) / 2, lng: (Math.max(...lngs) + Math.min(...lngs)) / 2, scale });
  }, [data, fleet, size, wh, kx]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!view && size.w > 0) fit(); }, [view, size, fit]);
  // Dời tới điểm được chọn; đặt điểm lệch sang trái để bảng chi tiết (bên phải) không che.
  useEffect(() => {
    if (!focus) return;
    setView((v) => {
      const scale = Math.max(v?.scale || 0, 160);
      return { lat: focus.lat, lng: focus.lng + (size.w * 0.2) / (kx * scale), scale };
    });
  }, [focus]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Cuộn chuột để phóng to / thu nhỏ (cần listener không thụ động để chặn cuộn trang).
  useEffect(() => {
    const el = box.current;
    const onWheel = (e) => {
      e.preventDefault();
      setView((v) => v && ({ ...v, scale: Math.max(4, Math.min(600, v.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2))) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  if (!view) return <div ref={box} className="sim-map" />;
  const project = (p) => ({ x: size.w / 2 + (p.lng - view.lng) * kx * view.scale, y: size.h / 2 - (p.lat - view.lat) * ky * view.scale });
  const W = project(wh);
  const onPointerDown = (e) => {
    if (e.target.closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, view };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const d = drag.current;
    setView({ ...d.view, lng: d.view.lng - (e.clientX - d.x) / (kx * d.view.scale), lat: d.view.lat + (e.clientY - d.y) / (ky * d.view.scale) });
  };
  const onPointerUp = () => { drag.current = null; };
  const gridKm = view.scale > 120 ? 0.5 : view.scale > 40 ? 1 : view.scale > 12 ? 5 : 10;
  const lines = [];
  const halfW = size.w / 2 / (kx * view.scale);
  const halfH = size.h / 2 / (ky * view.scale);
  for (let x = Math.floor(((view.lng - halfW - wh.lng) * kx) / gridKm); x <= Math.ceil(((view.lng + halfW - wh.lng) * kx) / gridKm); x++) {
    const px = project({ lat: view.lat, lng: wh.lng + (x * gridKm) / kx }).x;
    lines.push(<line key={`x${x}`} x1={px} x2={px} y1={0} y2={size.h} />);
  }
  for (let y = Math.floor(((view.lat - halfH - wh.lat) * ky) / gridKm); y <= Math.ceil(((view.lat + halfH - wh.lat) * ky) / gridKm); y++) {
    const py = project({ lat: wh.lat + (y * gridKm) / ky, lng: view.lng }).y;
    lines.push(<line key={`y${y}`} x1={0} x2={size.w} y1={py} y2={py} />);
  }
  const located = data.orders.filter((o) => o.located);
  return (
    <div ref={box} className="sim-map" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <svg className="sim-bg" width={size.w} height={size.h} aria-hidden="true">
        <g className="sim-grid">{lines}</g>
        {[1, 2, 5, 10].map((r) => (
          <g key={r} className="sim-ring">
            <circle cx={W.x} cy={W.y} r={r * ky * view.scale} />
            <text x={W.x + 4} y={W.y - r * ky * view.scale - 4}>{r} km</text>
          </g>
        ))}
        {fleet.filter((s) => s.orderIds.length).map((s) => (
          <polyline key={s.id} className="sim-route" points={s.path.map((p) => { const q = project(p); return `${q.x},${q.y}`; }).join(' ')}
                    style={{ stroke: colorOf(s.id) }} />
        ))}
      </svg>
      <div className="sim-layer" style={{ left: W.x, top: W.y, zIndex: 2 }}><WarehousePin warehouse={wh} fleet={fleet} selected={selected} onSelect={onSelect} /></div>
      {located.map((o) => { const q = project(o); return (
        <div key={`o${o.id}`} className="sim-layer" style={{ left: q.x, top: q.y, zIndex: selected?.kind === 'order' && selected.id === o.id ? 30 : 3 }}>
          <OrderPin order={o} active={selected?.kind === 'order' && selected.id === o.id} onSelect={onSelect} />
        </div>
      ); })}
      {fleet.filter(onMap).map((s) => { const q = project(s); return (
        <div key={`s${s.id}`} className="sim-layer" style={{ left: q.x, top: q.y, zIndex: 20 }}>
          <ShipperPin shipper={s} active={selected?.kind === 'shipper' && selected.id === s.id} onSelect={onSelect} />
        </div>
      ); })}
      <div className="sim-zoom">
        <button type="button" onClick={() => setView((v) => ({ ...v, scale: Math.min(600, v.scale * 1.4) }))} aria-label="Phóng to">+</button>
        <button type="button" onClick={() => setView((v) => ({ ...v, scale: Math.max(4, v.scale / 1.4) }))} aria-label="Thu nhỏ">−</button>
        <button type="button" onClick={fit} title="Vừa khung: thấy hết đơn và shipper">⤢</button>
      </div>
      <span className="sim-credit">Bản đồ sơ đồ · lưới {String(gridKm).replace('.', ',')} km</span>
    </div>
  );
}

/* ---------------------------------- Bản đồ Google thật ---------------------------------- */

/**
 * Google Maps trong thẻ <div id="map">. Ghim là thẻ HTML (OverlayView) do React vẽ vào bằng createPortal,
 * nên giống hệt các bản đồ khác. Khoá sai / bị chặn thì DispatchMap chuyển sang bản đồ đường phố miễn phí.
 */
/**
 * Google tính phí theo LƯỢT TẠO bản đồ (Dynamic Maps; 10.000 lượt / tháng miễn phí). Trang Đơn hàng tải lại sau mỗi
 * thao tác (xác nhận, giao đơn…) làm khung bản đồ dựng lại, nên giữ MỘT bản đồ cho cả lần mở trang và gắn lại vào
 * khung mới thay vì tạo bản đồ mới (22/11/2026). Shipper di chuyển / ghim thay đổi không tính thêm lượt.
 */
const mapCache = { maps: null, map: null, div: null };

function GoogleMap({ maps, data, fleet, selected, onSelect, focus }) {
  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const Marker = useMemo(() => createHtmlMarkerClass(maps), [maps]);
  const overlays = useRef(new Map());   // key → { overlay, el }
  const [, setVersion] = useState(0);

  // Tạo bản đồ MỘT lần cho cả lần mở trang; lần sau chỉ gắn lại thẻ bản đồ cũ vào khung (không tính thêm lượt).
  useEffect(() => {
    const host = mapDiv.current;
    if (mapCache.maps !== maps || !mapCache.map) {
      const div = document.createElement('div');
      div.id = 'map';
      div.className = 'gmap-inner';
      host.appendChild(div);
      const map = new maps.Map(div, {
        center: { lat: data.warehouse.lat, lng: data.warehouse.lng }, zoom: 13,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'greedy',
      });
      const bounds = new maps.LatLngBounds();
      bounds.extend({ lat: data.warehouse.lat, lng: data.warehouse.lng });
      for (const o of data.orders) if (o.located) bounds.extend({ lat: o.lat, lng: o.lng });
      if (!bounds.isEmpty() && data.orders.some((o) => o.located)) map.fitBounds(bounds, 60);
      Object.assign(mapCache, { maps, map, div });
    } else {
      host.appendChild(mapCache.div);
    }
    mapRef.current = mapCache.map;
    const all = overlays.current;
    return () => {
      for (const { overlay } of all.values()) overlay.setMap(null);
      all.clear();
      if (mapCache.div?.parentNode === host) host.removeChild(mapCache.div);
    };
  }, [maps]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** Đồng bộ ghim với dữ liệu: thêm ghim mới, bỏ ghim không còn, dời ghim đã có. */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const wanted = new Map([
      ['wh', { pos: data.warehouse, z: 2 }],
      ...data.orders.filter((o) => o.located).map((o) => [`o${o.id}`, { pos: { lat: o.lat, lng: o.lng }, z: 3 }]),
      ...fleet.filter(onMap).map((s) => [`s${s.id}`, { pos: { lat: s.lat, lng: s.lng }, z: 20 }]),
    ]);
    let changed = false;
    for (const [key, { overlay }] of overlays.current) {
      if (!wanted.has(key)) { overlay.setMap(null); overlays.current.delete(key); changed = true; }
    }
    for (const [key, { pos, z }] of wanted) {
      const have = overlays.current.get(key);
      if (have) { have.overlay.setPosition(pos); continue; }
      const el = document.createElement('div');
      el.className = 'gm-layer';
      const overlay = new Marker(pos, el, z);
      overlay.setMap(map);
      overlays.current.set(key, { overlay, el });
      changed = true;
    }
    if (changed) setVersion((v) => v + 1);
  }, [data, fleet, Marker]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    mapRef.current.panTo({ lat: focus.lat, lng: focus.lng });
    if (mapRef.current.getZoom() < 16) mapRef.current.setZoom(16);
    // Lệch điểm sang trái để bảng chi tiết bên phải không che.
    mapRef.current.panBy(Math.round((mapDiv.current?.offsetWidth || 0) * 0.2), 0);
  }, [focus]);

  const orderById = new Map(data.orders.map((o) => [`o${o.id}`, o]));
  const shipperById = new Map(fleet.map((s) => [`s${s.id}`, s]));
  return (
    <>
      <div ref={mapDiv} className="gmap" />
      {[...overlays.current.entries()].map(([key, { el }]) => {
        if (key === 'wh') return createPortal(<WarehousePin warehouse={data.warehouse} fleet={fleet} selected={selected} onSelect={onSelect} />, el, key);
        const order = orderById.get(key);
        if (order) return createPortal(<OrderPin order={order} active={selected?.kind === 'order' && selected.id === order.id} onSelect={onSelect} />, el, key);
        const shipper = shipperById.get(key);
        return shipper ? createPortal(<ShipperPin shipper={shipper} active={selected?.kind === 'shipper' && selected.id === shipper.id} onSelect={onSelect} />, el, key) : null;
      })}
    </>
  );
}

/* ---------------------------------- Trang điều phối ---------------------------------- */

const ROUTE_COLOR = '#1a73e8';   // đường từ kho tới đơn / địa điểm đang chọn
const inNorth = ({ lat, lng }) => lng > NORTH[0][0] && lng < NORTH[1][0] && lat > NORTH[0][1] && lat < NORTH[1][1];
/** Khung nhỏ nhất chứa các điểm [lng, lat]: [tây nam, đông bắc]. */
const boxOf = (points) => [
  [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
  [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
];
const duration = (minutes) => {
  const total = Math.max(1, Math.round(minutes));
  return total < 60 ? `${total} phút` : `${Math.floor(total / 60)} giờ${total % 60 ? ` ${total % 60} phút` : ''}`;
};
const googleDirections = (from, to) => `https://www.google.com/maps/dir/?${new URLSearchParams({
  api: '1', origin: `${from.lat},${from.lng}`, destination: `${to.lat},${to.lng}`, travelmode: 'two-wheeler',
})}`;

/** Quãng đường từ kho tới một điểm (theo đường thật nếu điểm nằm trong vùng có dữ liệu), kèm nút xem cả tuyến. */
function WayFromWarehouse({ warehouse, to, way, straightKm, onShow }) {
  return (
    <div className="dispatch-way">
      {way?.exact
        ? <p>🧭 Từ {warehouse.name}: <b>{km(way.km)}</b> · khoảng <b>{duration(way.minutes)}</b> đi xe máy <small>(chim bay {km(straightKm)})</small></p>
        : <p>📏 Cách {warehouse.name} ≈ {km(straightKm)} (đường chim bay){inNorth(to) ? '' : '. Ở ngoài vùng bản đồ miền Bắc, xem bằng Google Maps'}</p>}
      <p className="dispatch-links">
        {way && onShow && <button type="button" className="link-button" onClick={() => onShow(way)}>Xem cả tuyến</button>}
        <a href={googleDirections(warehouse, to)} target="_blank" rel="noopener noreferrer">Chỉ đường bằng Google Maps</a>
      </p>
    </div>
  );
}

export default function DispatchMap({ shippers: shipperOptions = [], onOrderChange }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [fleet, setFleet] = useState([]);
  const [playing, setPlaying] = useState(false);    // chạy thử shipper di chuyển (vị trí giả)
  const [speed, setSpeedState] = useState(() => Number(readPref('gao_dispatch_speed', '30')) || 30);
  const setSpeed = (v) => { setSpeedState(v); savePref('gao_dispatch_speed', String(v)); };
  const [mode, setMode] = useState('loading');      // 'loading' | 'street' | 'google' | 'sim' — biết khoá sau khi tải dữ liệu
  const [street, setStreet] = useState(null);       // { lib, style } của bản đồ đường phố
  const [maps, setMaps] = useState(null);           // google.maps
  const [preferGoogle, setPreferGoogle] = useState(() => readPref('gao_map_kind', 'google') === 'google');
  const [googleError, setGoogleError] = useState('');
  const [mapNote, setMapNote] = useState('');
  const [attempt, setAttempt] = useState(0);        // tăng lên để thử mở lại bản đồ
  const [roads, setRoads] = useState(null);         // bộ tìm đường; null: đang tải
  const [selected, setSelected] = useState(null);   // { kind: 'order' | 'shipper', id } hoặc { kind: 'place', lat, lng, label, detail }
  const [pick, setPick] = useState(null);           // đang đặt vị trí cho một đơn: { order, lat?, lng? }
  const [focus, setFocus] = useState(null);         // { lat, lng } hoặc { bounds } — yêu cầu bản đồ dời tới (StreetMap.jsx)
  const [assignTo, setAssignTo] = useState('');
  const [busy, setBusy] = useState(false);
  const frame = useRef(null);

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      setData(await api.adminDispatch());
      if (!quiet) setError('');
    } catch (err) {
      if (!quiet) setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (!document.hidden) load({ quiet: true }); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // Có khoá Google Maps (chủ cửa hàng dán ở CẬP NHẬT, hoặc khoá lúc build) thì mở Google Maps; không có hoặc Google từ
  // chối khoá thì mở bản đồ đường phố miễn phí; cái này cũng hỏng thì dùng bản đồ sơ đồ.
  const loaded = !!data;
  const mapsKey = data ? effectiveMapsKey(data.maps_key) : '';
  const google = !!mapsKey && preferGoogle && !googleError;
  const giveUp = useCallback((message) => { setMapNote(message); setMode('sim'); setPick(null); }, []);
  useEffect(() => {
    if (!loaded) return undefined;
    let alive = true;
    setMode('loading');
    setMapNote('');
    if (google) {
      const reject = (message) => { if (alive) setGoogleError(message); };
      loadGoogleMaps({ key: mapsKey }).then((m) => { if (alive) { setMaps(m); setMode('google'); } }, (err) => reject(err.message));
      const off = onMapsAuthFailure(reject);
      return () => { alive = false; off(); };
    }
    loadStreetMap().then((s) => { if (alive) { setStreet(s); setMode('street'); } }, (err) => { if (alive) giveUp(err.message); });
    return () => { alive = false; };
  }, [loaded, mapsKey, google, attempt, giveUp]);

  // Mạng đường để tính đường đi: tải sau khi đã có bản đồ. Không tải được thì nối đường chim bay.
  useEffect(() => {
    if (mode === 'loading') return undefined;
    let alive = true;
    loadRoads().catch(() => createRoads({ nodes: [], edges: [] })).then((r) => { if (alive) setRoads(r); });
    return () => { alive = false; };
  }, [mode]);

  // Dựng đội shipper từ dữ liệu mới. Đang chạy thử thì giữ chỗ từng người đang đi; dừng chạy thử thì về vị trí thật.
  useEffect(() => {
    if (!data) return;
    const trace = roads ? (stops) => roads.through(stops).points.map(([lng, lat]) => ({ lat, lng })) : undefined;
    const fresh = createFleet(data, { simulate: playing, trace });
    setFleet((cur) => (playing && cur.length ? mergeFleet(cur, fresh) : fresh));
  }, [data, playing, roads]);

  // Nhịp chạy thử shipper di chuyển.
  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(() => setFleet((cur) => tickFleet(cur, { seconds: TICK_MS / 1000, kmh: BASE_KMH * speed })), TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  // Lối vào cho dữ liệu thật sau này (ví dụ nhận vị trí qua máy chủ): window.__gaoDispatch.update({...}).
  useEffect(() => {
    window.__gaoDispatch = { update: (patch) => setFleet((cur) => applyShipperUpdate(cur, patch)) };
    return () => { delete window.__gaoDispatch; };
  }, []);

  /** Đường đi vẽ trên bản đồ: lộ trình từng shipper (chặng về kho vẽ nét đứt) và đường từ kho tới chỗ đang chọn. */
  const lines = useMemo(() => {
    if (!data || !roads) return [];
    const colors = colorTable(data.shippers);
    const list = [];
    for (const s of data.shippers) {
      const { stops } = s.route;
      if (!stops.length) continue;
      const mine = selected?.kind === 'shipper' && selected.id === s.id;
      const look = { color: colors.get(s.id), strong: mine, faint: !!selected && !mine };
      const start = s.status === 'delivering' && s.location ? s.location : data.warehouse;
      list.push({ ...look, points: roads.through([start, ...stops]).points });
      list.push({ ...look, points: roads.leg(stops[stops.length - 1], data.warehouse).points, dashed: true });
    }
    const to = selected?.kind === 'place' ? selected : selected?.kind === 'order' ? data.orders.find((o) => o.id === selected.id && o.located) : null;
    if (to) list.push({ points: roads.leg(data.warehouse, to).points, color: ROUTE_COLOR, strong: true });
    return list;
  }, [data, roads, selected]);

  const bounds = useMemo(() => data && boxOf([data.warehouse, ...data.orders.filter((o) => o.located), ...data.shippers.flatMap((s) => s.location || [])]
    .filter(inNorth).map((p) => [p.lng, p.lat])), [data]);

  const select = (sel) => { setSelected(sel); setAssignTo(''); setMsg(''); };
  /** Dời bản đồ tới một điểm. Bản đồ đường phố chỉ có miền Bắc: điểm ở ngoài thì để yên, bảng thông tin vẫn ghi rõ. */
  const goTo = ({ lat, lng }) => { if (mode !== 'street' || inNorth({ lat, lng })) setFocus({ lat, lng }); };
  const focusOrder = (order) => {
    setPick(null);
    select({ kind: 'order', id: order.id });
    if (order.located) goTo(order);
  };
  const focusShipper = (s) => { setPick(null); select({ kind: 'shipper', id: s.id }); goTo(s); };
  const showWay = (way) => setFocus({ bounds: boxOf(way.points) });

  const assign = async (order) => {
    if (!assignTo) return;
    setBusy(true);
    try {
      const { order: updated } = await api.adminAssignShipper(order.id, Number(assignTo));
      onOrderChange?.(order.id, updated);
      setMsg(`Đã giao đơn ${order.code} cho ${updated.shipper_name}. Nhân viên nhận thông báo trên điện thoại.`);
      setAssignTo('');
      await load();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startPick = (order) => {
    setMsg('');
    setPick({ order, ...(order.located ? { lat: order.lat, lng: order.lng } : {}) });
    if (order.located) goTo(order);
  };
  const choosePlace = (place) => {
    if (pick) setPick({ ...pick, lat: place.lat, lng: place.lng });
    else select({ kind: 'place', ...place });
    goTo(place);
  };
  const savePick = async () => {
    setBusy(true);
    setMsg('');
    try {
      const { order: saved } = await api.adminSetOrderLocation(pick.order.id, `${pick.lat.toFixed(6)},${pick.lng.toFixed(6)}`);
      onOrderChange?.(pick.order.id, { map_url: saved.map_url, distance_km: saved.distance_km, geo_source: 'map', geo_label: null });
      await load();
      setPick(null);
      setMsg(`Đã lưu vị trí đơn ${pick.order.code}.`);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) return <p className="alert error" role="alert">{error} <button type="button" className="link-button" onClick={() => load()}>Thử lại</button></p>;
  if (!data) return <p className="route-hint">Đang tải bản đồ điều phối…</p>;

  const orders = data.orders;
  const warehouse = data.warehouse;
  const completed = data.completed || [];
  shipperColors = colorTable(fleet);
  const order = selected?.kind === 'order' ? orders.find((o) => o.id === selected.id) : null;
  const shipper = selected?.kind === 'shipper' ? fleet.find((s) => s.id === selected.id) : null;
  const place = selected?.kind === 'place' ? selected : null;
  const panel = !!(pick || order || shipper || place);
  const isActive = (kind, id) => selected?.kind === kind && selected.id === id;
  // Danh sách đơn: chưa giao cho ai lên đầu, rồi gần kho trước.
  const list = [...orders].sort((a, b) => (!!a.shipper_id - !!b.shipper_id) || ((a.distance_km ?? 999) - (b.distance_km ?? 999)));
  const nearestOf = (o) => (o.located ? nearestShippers(fleet, o, 3) : []);
  const delivering = fleet.filter((s) => s.status === 'delivering').length;
  /** Shipper cách đơn bao nhiêu km (chim bay); null khi không biết người đó đang ở đâu. */
  const awayKm = (id, o) => nearestShippers(fleet.filter((s) => s.id === id), o)[0]?.km ?? null;
  // Lộ trình của shipper đang xem: qua hết các đơn rồi về kho.
  const trip = shipper?.orderIds.length && roads ? roads.through([warehouse, ...shipper.orderIds.map((id) => orders.find((o) => o.id === id)).filter((o) => o?.located), warehouse]) : null;
  const next = shipper?.source === 'live' && shipper.status === 'delivering' && roads ? orders.find((o) => o.id === shipper.orderIds[0]) : null;
  const nextWay = next ? roads.leg(shipper, next) : null;

  // Bấm ghim: giữ nguyên mức phóng, chỉ dịch bản đồ khi ghim nằm đúng chỗ bảng thông tin hiện ra.
  const selectPin = (sel) => {
    select(sel);
    const { lat, lng } = (sel.kind === 'order' ? orders : fleet).find((x) => x.id === sel.id);
    setFocus({ lat, lng, keep: true });
  };
  const pins = mode !== 'street' ? [] : [
    { key: 'wh', lat: warehouse.lat, lng: warehouse.lng, z: 2, node: <WarehousePin warehouse={warehouse} fleet={fleet} selected={selected} onSelect={selectPin} /> },
    ...orders.filter((o) => o.located && o.id !== pick?.order.id).map((o) => ({
      key: `o${o.id}`, lat: o.lat, lng: o.lng, z: isActive('order', o.id) ? 30 : 3, node: <OrderPin order={o} active={isActive('order', o.id)} onSelect={selectPin} />,
    })),
    ...fleet.filter(onMap).map((s) => ({
      key: `s${s.id}`, lat: s.lat, lng: s.lng, z: 20, glide: s.source === 'live', node: <ShipperPin shipper={s} active={isActive('shipper', s.id)} onSelect={selectPin} />,
    })),
    ...(place ? [{ key: 'place', lat: place.lat, lng: place.lng, z: 31, node: <span className="dpin place"><span className="dpin-label">{place.label}</span><span className="dpin-pin" aria-hidden="true">📍</span></span> }] : []),
  ];

  return (
    <div className="dispatch">
      <div className="dispatch-toolbar">
        <span className={`dispatch-mode ${mode}`}>{{ street: '🗺️ Bản đồ đường phố', google: '🗺️ Google Maps', loading: '⏳ Đang mở bản đồ…', sim: '📐 Bản đồ sơ đồ' }[mode]}</span>
        {mapsKey && !googleError && (
          <button type="button" className="btn btn-secondary" onClick={() => { savePref('gao_map_kind', preferGoogle ? 'street' : 'google'); setPick(null); setPreferGoogle(!preferGoogle); }}>
            {preferGoogle ? 'Dùng bản đồ đường phố' : 'Dùng Google Maps'}
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={() => load()}>↻ Làm mới</button>
        <button type="button" className="btn btn-secondary" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}
                title="Cho shipper đi thử trên đường để xem cách bản đồ hoạt động (vị trí giả)">
          {playing ? '⏹ Dừng chạy thử' : '▶ Chạy thử'}
        </button>
        {playing && (
          <label className="dispatch-speed">Tốc độ
            <select className="input" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((v) => <option key={v} value={v}>×{v}</option>)}
            </select>
          </label>
        )}
        <span className="dispatch-stats">{orders.length} đơn cần giao · {delivering}/{fleet.filter((s) => !s.demo).length} shipper đang giao</span>
      </div>
      {playing && <p className="dispatch-note">🧪 <b>Đang chạy thử:</b> shipper di chuyển trên bản đồ là giả, trừ người có dấu 📡. Bấm <b>Dừng chạy thử</b> để về vị trí thật.</p>}
      {googleError && <p className="dispatch-note">⚠️ {googleError} Đang dùng bản đồ đường phố miễn phí.</p>}
      {mode === 'sim' && (
        <p className="dispatch-note">
          ⚠️ {mapNote} Tạm dùng bản đồ sơ đồ, vẫn đúng vị trí và khoảng cách.{' '}
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>Thử lại</button>
        </p>
      )}
      <p className="dispatch-legend">
        <b>Trạng thái shipper:</b>
        <span><b className="lg-wait">⏳</b> Chờ giao (đã nhận đơn, chưa đi)</span>
        <span><b className="lg-x">✕</b> Đang giao</span>
        <span><b className="lg-ok">✓</b> Đã giao xong</span>
        <span><b>📡</b> Vị trí thật từ điện thoại</span>
        <span><b>≈</b> Vị trí khách tự dò, gần đúng</span>
      </p>

      <div className="dispatch-layout">
        {/* Đánh dấu bằng data-*, không đổi className: trên iPhone, nút toàn màn hình gắn thêm class vào chính khung này. */}
        <div className="dispatch-map-wrap" data-panel={panel || undefined} data-picking={!!pick || undefined} ref={frame}>
          {mode === 'google' && maps ? (
            <GoogleMap maps={maps} data={data} fleet={fleet} selected={selected} onSelect={select} focus={focus?.bounds ? null : focus} />
          ) : mode === 'street' && street ? (
            <StreetMap street={street} frame={frame} bounds={bounds} pins={pins} lines={lines} focus={focus}
                       pick={pick} panel={panel} onPick={(point) => setPick((cur) => cur && { ...cur, ...point })} onFail={giveUp} />
          ) : (
            <div id="map" className="gmap">
              {mode === 'loading' ? <p className="route-hint">Đang mở bản đồ…</p>
                : <SimMap data={data} fleet={fleet} selected={selected} onSelect={select} focus={focus?.bounds ? null : focus} />}
            </div>
          )}
          {mode === 'street' && <PlaceSearch key={pick ? `o${pick.order.id}` : 'all'} initial={pick && !pick.order.located ? pick.order.address : ''} onChoose={choosePlace} />}

          {pick && (
            <div className="dispatch-pick" role="dialog" aria-label={`Đặt vị trí cho đơn ${pick.order.code}`}>
              <b>Đặt vị trí cho đơn {pick.order.code} · {pick.order.customer_label}</b>
              <small>🏠 {pick.order.address}</small>
              <span>{pick.lat == null ? 'Tìm tên đường ở ô trên, rồi chạm vào đúng nhà khách trên bản đồ.' : 'Chạm chỗ khác hoặc kéo ghim đỏ để chỉnh cho đúng nhà.'}</span>
              <div className="dispatch-assign">
                <button type="button" className="btn btn-primary" disabled={pick.lat == null || busy} onClick={savePick}>{busy ? 'Đang lưu…' : 'Lưu vị trí'}</button>
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setPick(null); setMsg(''); }}>Huỷ</button>
              </div>
              {msg && <p className="dispatch-msg" role="status">{msg}</p>}
            </div>
          )}

          {!pick && panel && (
            <div className="dispatch-info" role="dialog" aria-label="Thông tin chi tiết">
              <button type="button" className="dispatch-info-close" onClick={() => setSelected(null)} aria-label="Đóng">×</button>
              {order && (
                <>
                  <h3>Đơn {order.code} <span className={`status ${order.status}`}>{STATUS_LABEL[order.status]}</span></h3>
                  <p className="dispatch-info-name">{order.wholesale ? <>🏢 {order.customer_label} <small>({order.wholesale_code} · người nhận {order.receiver_name})</small></> : order.receiver_name}</p>
                  <p><a href={`tel:${order.phone}`}>📞 {order.phone}</a></p>
                  <p>🏠 {order.address}</p>
                  {order.located && order.geo_source === 'address' && (
                    <p className="geo-auto">≈ Vị trí trên bản đồ là máy tự dò theo địa chỉ{order.geo_label ? <>: <b>{order.geo_label}</b></> : ''}. Gần đúng, nên kiểm tra lại.</p>
                  )}
                  {order.delivery_slot && <p>🕒 {DELIVERY_SLOT_LABEL[order.delivery_slot]}{order.delivery_day ? ` · ngày ${order.delivery_day.slice(8)}/${order.delivery_day.slice(5, 7)}` : ''}</p>}
                  <ul className="dispatch-items">{order.items.map((i, k) => <li key={k}>{i.product_name} <b>{i.quantity} {i.unit}</b></li>)}</ul>
                  <p>Khách trả <b>{formatVND(order.total)}</b> · {order.payment_method === 'bank' ? 'chuyển khoản' : 'tiền mặt khi nhận'}</p>
                  {order.located
                    ? <WayFromWarehouse warehouse={warehouse} to={order} way={roads?.leg(warehouse, order)} straightKm={order.distance_km} onShow={mode === 'street' ? showWay : null} />
                    : <p>📍 Chưa có định vị{mode === 'street' ? '.' : ' (dán link ở thẻ "Gợi ý gom chuyến")'}</p>}
                  {mode === 'street' && <button type="button" className="link-button" onClick={() => startPick(order)}>{order.located ? '✏️ Sửa vị trí trên bản đồ' : '📍 Đặt vị trí trên bản đồ'}</button>}
                  <p>🛵 Người giao: <b style={order.shipper_id ? { color: colorOf(order.shipper_id) } : undefined}>{order.shipper_name || 'chưa giao cho ai'}</b>
                    {order.shipping_at ? <> · bắt đầu giao lúc <b>{shortTime(order.shipping_at)}</b></> : order.shipper_id ? ' · chưa bấm Bắt đầu' : ''}</p>
                  {nearestOf(order).length > 0 && (
                    <div className="dispatch-near">
                      <b>Shipper gần nhất:</b>
                      <ol>{nearestOf(order).map(({ shipper: s, km: d }) => {
                        // Đang chạy thử thì shipper đổi chỗ liên tục, chỉ đo đường chim bay cho nhẹ máy.
                        const way = playing ? null : roads?.leg(s, order);
                        return <li key={s.id}>{s.full_name} · {way?.exact ? `${km(way.km)}, ${duration(way.minutes)}` : km(d)} · {SHIPPER_STATUS[s.status].toLowerCase()}{onMap(s) ? '' : ' (tính từ kho)'}</li>;
                      })}</ol>
                    </div>
                  )}
                  <div className="dispatch-assign">
                    <select className="input" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Chọn shipper giao đơn này">
                      <option value="">— Giao đơn này cho —</option>
                      {shipperOptions.map((s) => ({ ...s, away: order.located ? awayKm(s.id, order) : null })).sort((a, b) => (a.away ?? 999) - (b.away ?? 999))
                        .map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.away != null ? ` (cách ${km(s.away)})` : ''}</option>)}
                    </select>
                    <button type="button" className="btn btn-primary" disabled={!assignTo || busy} onClick={() => assign(order)}>{busy ? 'Đang giao…' : 'Giao đơn'}</button>
                  </div>
                </>
              )}
              {shipper && (
                <>
                  <h3>🛵 {shipper.full_name}</h3>
                  <p>Trạng thái: <b className={`dship-status ${shipper.status}`}>{BADGE[shipper.status] ? `${BADGE[shipper.status][0]} ` : ''}{SHIPPER_STATUS[shipper.status]}</b></p>
                  <p>Đang giữ {shipper.active_count} đơn · đã giao xong hôm nay {shipper.done_today} đơn</p>
                  {shipper.source === 'live' ? <p className="muted">📡 Vị trí thật từ điện thoại{shipper.live_at ? ` · cập nhật ${shipper.live_at}` : ''}{shipper.accuracy ? ` · sai số ~${shipper.accuracy} m` : ''}.</p>
                    : shipper.source === 'simulated' ? <p className="muted">🧪 {shipper.demo ? 'Shipper giả để chạy thử (chưa có tài khoản giao hàng).' : 'Đang chạy thử, vị trí này là giả.'}</p>
                      : <p className="muted">Chưa có vị trí thật nên tạm để ở {warehouse.name}. Nhân viên mở trang <b>Giao hàng</b> trên điện thoại, bấm <b>Bật chia sẻ vị trí</b> và có đơn cần giao thì vị trí hiện ở đây.</p>}
                  {shipper.orderIds.length > 0 && (
                    <ol className="dispatch-items">{shipper.orderIds.map((id) => { const o = orders.find((x) => x.id === id); return o ? <li key={id}>{o.code} · {o.customer_label}</li> : null; })}</ol>
                  )}
                  {nextWay?.exact && <p>➡️ Tới đơn kế tiếp {next.code}: <b>{km(nextWay.km)}</b> · khoảng <b>{duration(nextWay.minutes)}</b></p>}
                  {trip?.exact && (
                    <div className="dispatch-way">
                      <p>🧭 Cả chuyến từ kho rồi về kho: <b>{km(trip.km)}</b> · khoảng <b>{duration(trip.minutes)}</b> chạy xe</p>
                      {mode === 'street' && <p className="dispatch-links"><button type="button" className="link-button" onClick={() => showWay(trip)}>Xem cả tuyến</button></p>}
                    </div>
                  )}
                  {playing && (
                    <div className="dispatch-assign">
                      <span>Thử trạng thái:</span>
                      <button type="button" className={`btn btn-secondary${shipper.status === 'waiting' ? ' active' : ''}`} onClick={() => setFleet((f) => setShipperStatus(f, shipper.id, 'waiting'))}>⏳ Chờ giao</button>
                      <button type="button" className={`btn btn-secondary${shipper.status === 'delivering' ? ' active' : ''}`} onClick={() => setFleet((f) => setShipperStatus(f, shipper.id, 'delivering'))}>✕ Đang giao</button>
                      <button type="button" className={`btn btn-secondary${shipper.status === 'done' ? ' active' : ''}`} onClick={() => setFleet((f) => setShipperStatus(f, shipper.id, 'done'))}>✓ Đã giao</button>
                    </div>
                  )}
                </>
              )}
              {place && (
                <>
                  <h3>📍 {place.label}</h3>
                  {place.detail && <p className="muted">{place.detail}</p>}
                  <WayFromWarehouse warehouse={warehouse} to={place} way={roads?.leg(warehouse, place)} straightKm={haversineKm(warehouse, place)} onShow={showWay} />
                </>
              )}
              {msg && <p className="dispatch-msg" role="status">{msg}</p>}
            </div>
          )}
        </div>

        <aside className="dispatch-side">
          <h3>Shipper ({fleet.length})</h3>
          {fleet.length === 0 && <p className="route-hint">Chưa có tài khoản giao hàng. Chủ cửa hàng tạo ở Quản trị → Nhân viên, chọn chức danh "Nhân viên giao hàng".</p>}
          <ul className="dispatch-shippers">
            {fleet.map((s) => (
              <li key={s.id} className={isActive('shipper', s.id) ? 'active' : ''}>
                <button type="button" onClick={() => focusShipper(s)}>
                  <span className="dship-avatar small" style={{ background: colorOf(s.id) }}>
                    {initials(s.full_name)}
                    <StatusBadge status={s.status} />
                  </span>
                  <span><b>{s.source === 'live' ? '📡 ' : ''}{s.full_name}</b><small>{SHIPPER_STATUS[s.status]} · {s.active_count} đơn · {{ live: 'vị trí thật', simulated: 'vị trí giả (chạy thử)', unknown: 'chưa có vị trí' }[s.source]}</small></span>
                </button>
              </li>
            ))}
          </ul>
          <h3>Đơn cần giao ({orders.length})</h3>
          {orders.length === 0 && <p className="route-hint">Không có đơn đã xác nhận nào đang chờ giao.</p>}
          <ul className="dispatch-orders">
            {list.map((o) => {
              const near = nearestOf(o)[0];
              return (
                <li key={o.id} className={`${isActive('order', o.id) ? 'active' : ''}${o.located ? '' : ' nolocation'}`}>
                  <button type="button" onClick={() => focusOrder(o)}>
                    <span className="dispatch-order-top"><b>{o.code}</b> <span className={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span></span>
                    <span className="dispatch-order-name">{o.wholesale ? '🏢 ' : ''}{o.customer_label}</span>
                    <small>{o.address}</small>
                    {o.shipping_at && <small className="dispatch-started">🛵 Bắt đầu giao lúc <b>{shortTime(o.shipping_at)}</b></small>}
                    <small>{o.shipper_name ? <><i className="dship-dot" style={{ background: colorOf(o.shipper_id) }} />{o.shipper_name}</> : '⚠️ Chưa giao cho ai'}{o.located
                      ? ` · cách kho ${km(o.distance_km)}${near ? ` · gần nhất: ${near.shipper.full_name} (${km(near.km)})` : ''}`
                      : ' · chưa có định vị'}</small>
                  </button>
                </li>
              );
            })}
          </ul>
          {completed.length > 0 && (
            <>
              <h3>Đã giao hôm nay ({completed.length})</h3>
              <p className="route-hint">Rê chuột (hoặc chạm) vào trạng thái để xem ảnh gạo đã giao và giờ hoàn thành.</p>
              <ul className="dispatch-orders done">
                {completed.map((o) => (
                  <li key={o.id}>
                    <div className="dispatch-done-row">
                      <span className="dispatch-order-top"><b>{o.code}</b>{' '}
                        <ProofHover className={`status completed${o.delivery_photo ? '' : ' nophoto'}`} photo={o.delivery_photo} photoAt={o.delivery_photo_at}
                                    transferProof={o.transfer_proof} transferProofAt={o.transfer_proof_at} startedAt={o.shipping_at} completedAt={o.completed_at} debt={o.debt}>
                          {o.debt ? 'Ghi nợ' : 'Đã giao'} {shortTime(o.completed_at)} {o.delivery_photo ? '📷' : ''}
                        </ProofHover>
                      </span>
                      <span className="dispatch-order-name">{o.wholesale ? '🏢 ' : ''}{o.customer_label}</span>
                      <small>{o.address}</small>
                      <small><i className="dship-dot" style={{ background: colorOf(o.shipper_id) }} />{o.shipper_name}
                        {o.shipping_at ? ` · bắt đầu ${shortTime(o.shipping_at)}` : ''} · hoàn thành {shortTime(o.completed_at)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
