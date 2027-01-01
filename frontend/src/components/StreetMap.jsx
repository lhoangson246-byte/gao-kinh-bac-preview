import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAP_TEXT, NORTH, ROUTE_SOURCE } from '../dispatch/streetMap.js';

/*
 * Bản đồ đường phố (02/01/2027): kéo, phóng to, toàn màn hình, vị trí của tôi như Google Maps. Thành phần này chỉ lo
 * việc vẽ, nơi gọi đưa vào:
 *  - pins:  [{ key, lat, lng, z, node, glide }] — node là nội dung ghim (React); glide: lướt tới chỗ mới thay vì nhảy.
 *  - lines: [{ points: [[lng, lat]…], color, strong, faint, dashed }].
 *  - bounds: [tây nam, đông bắc] — vùng hiện lúc mới mở và khi bấm "Tất cả".
 *  - focus: { lat, lng } dời tới một điểm, { lat, lng, keep: true } chỉ dời khi điểm đó bị bảng thông tin che, hoặc
 *    { bounds } cho vừa cả một vùng. Đưa đối tượng mới thì bản đồ dời.
 *  - pick:  khác null là đang chọn vị trí: chạm bản đồ hoặc kéo ghim đỏ (ở pick.lat, pick.lng) thì gọi onPick.
 *  - panel: bảng thông tin đang mở hay không (bên phải; trên điện thoại là phía dưới), để chừa chỗ.
 *  - frame: ref tới khung chứa cả bảng thông tin, để xem toàn màn hình vẫn thấy bảng.
 *  - onFail(lý do): không vẽ được bản đồ (máy không có WebGL2, mất mạng…).
 */

const NARROW = 560;          // khung hẹp hơn mức này (điện thoại) thì bảng thông tin nằm dưới (khớp staff.css)
const FAR_ZOOM = 12;         // thu nhỏ hơn mức này thì ẩn tên trên ghim cho đỡ chồng chữ
const GLIDE_MS = 1200;
const START_LIMIT_MS = 20_000;
const TILES = 'openmaptiles';
const CORNER = 'top-left';   // nút bản đồ nằm dưới ô tìm, bên trái: bên phải và phía dưới là chỗ của bảng thông tin

/*
 * Trang Đơn hàng dựng lại khung bản đồ sau mỗi thao tác với đơn. Giữ MỘT bản đồ cho cả lần mở trang rồi gắn lại vào
 * khung mới, để không phải tải lại và không mất chỗ đang xem.
 */
const kept = { map: null, div: null, fit: null, fail: null };

function discard() {
  kept.map?.remove();
  kept.div?.remove();
  Object.assign(kept, { map: null, div: null });
}

/** Phần phải chừa khi đưa cả một vùng vào khung: ô tìm ở trên, nút bên trái và bảng thông tin nếu đang mở. */
const room = ({ clientWidth: w, clientHeight: h }, panel) => (w < NARROW
  ? { top: 90, right: 40, bottom: panel ? h * 0.5 : 50, left: 60 }
  : { top: 90, right: panel ? 370 : 70, bottom: 50, left: 70 });

function createMap({ lib, style }, host, bounds) {
  const div = document.createElement('div');
  div.className = 'street-map';
  host.append(div);
  let map;
  try {
    map = new lib.Map({
      container: div, style, locale: MAP_TEXT, bounds, fitBoundsOptions: { padding: room(div), maxZoom: 15 },
      maxBounds: NORTH, minZoom: 7, maxZoom: 20, attributionControl: false,
      // Bản đồ luôn nhìn thẳng, hướng bắc ở trên: không xoay, không nghiêng cho dễ dùng.
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
    });
  } catch (err) {
    div.remove();
    throw err;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new lib.NavigationControl({ showCompass: false }), CORNER);
  map.addControl(new lib.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 10_000 }, fitBoundsOptions: { maxZoom: 16 } }), CORNER);
  map.addControl({
    onAdd() {
      this.box = document.createElement('div');
      this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'street-fit';
      button.textContent = 'Tất cả';
      button.title = 'Xem hết đơn và shipper';
      button.setAttribute('aria-label', button.title);
      button.addEventListener('click', () => kept.fit?.());
      this.box.append(button);
      return this.box;
    },
    onRemove() { this.box.remove(); },
  }, CORNER);
  map.addControl(new lib.AttributionControl(), 'bottom-left');
  map.addControl(new lib.ScaleControl({ unit: 'metric' }), 'bottom-left');
  const farther = () => div.classList.toggle('far', map.getZoom() < FAR_ZOOM);
  map.on('zoom', farther);
  farther();

  // Nền bản đồ không tải được mảnh nào (mất mạng, dịch vụ hỏng) thì báo để chuyển sang bản đồ dự phòng.
  let tiles = 0;
  const check = (delay = 0) => window.setTimeout(() => {
    if (tiles || kept.map !== map) return;
    if (kept.fail) kept.fail('Không tải được nền bản đồ đường phố (kiểm tra mạng).');
    else discard();   // khung đã đóng: bỏ bản đồ hỏng để lần sau mở cái mới
  }, delay);
  const timer = check(START_LIMIT_MS);
  map.on('sourcedata', (e) => { if (e.sourceId === TILES && e.tile) tiles += 1; });
  map.on('error', (e) => { if (e.sourceId === TILES && !e.tile) check(); });
  map.once('load', () => { window.clearTimeout(timer); check(); });
  return { map, div };
}

/** Lướt ghim tới chỗ mới; trả về hàm dừng giữa chừng. */
function glide(marker, to) {
  const from = marker.getLngLat();
  const started = performance.now();
  let frame;
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - started) / GLIDE_MS));
    marker.setLngLat([from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t]);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

export default function StreetMap({ street, frame, bounds, pins, lines, focus, pick, panel, onPick, onFail }) {
  const host = useRef(null);
  const [map, setMap] = useState(null);
  const shown = useRef(new Map());      // key → { marker, el, lat, lng, stop }
  const [, refresh] = useState(0);
  const latest = useRef({});
  latest.current = { bounds, panel, onPick, onFail };

  useEffect(() => {
    const fail = (message) => { discard(); latest.current.onFail(message); };
    if (kept.map) host.current.append(kept.div);
    else {
      try {
        Object.assign(kept, createMap(street, host.current, latest.current.bounds));
      } catch {
        fail('Trình duyệt này không bật được đồ hoạ WebGL2 nên không vẽ được bản đồ đường phố.');
        return undefined;
      }
    }
    const current = kept.map;
    kept.fail = fail;
    kept.fit = () => current.fitBounds(latest.current.bounds, { padding: room(current.getContainer(), latest.current.panel), maxZoom: 15 });
    const full = new street.lib.FullscreenControl({ container: frame.current });
    current.addControl(full, CORNER);
    setMap(current);
    const all = shown.current;
    return () => {
      Object.assign(kept, { fail: null, fit: null });
      for (const pin of all.values()) { pin.stop?.(); pin.marker.remove(); }
      all.clear();
      if (kept.map !== current) return;   // bản đồ hỏng, đã bỏ
      current.removeControl(full);
      kept.div.remove();
    };
  }, [street, frame]);

  // Ghim: thêm ghim mới, bỏ ghim không còn, dời ghim đã có. Nội dung ghim do React vẽ vào (createPortal ở dưới).
  useEffect(() => {
    if (!map) return;
    const all = shown.current;
    const wanted = new Set(pins.map((pin) => pin.key));
    let changed = false;
    for (const [key, pin] of all) if (!wanted.has(key)) { pin.stop?.(); pin.marker.remove(); all.delete(key); changed = true; }
    for (const { key, lat, lng, z, glide: smooth } of pins) {
      let pin = all.get(key);
      if (!pin) {
        const el = document.createElement('div');
        el.className = 'gm-layer';
        pin = { el, lat, lng, marker: new street.lib.Marker({ element: el, subpixelPositioning: !!smooth }).setLngLat([lng, lat]).addTo(map) };
        all.set(key, pin);
        changed = true;
      } else if (pin.lat !== lat || pin.lng !== lng) {
        pin.stop?.();
        pin.stop = null;
        if (smooth) pin.stop = glide(pin.marker, { lat, lng });
        else pin.marker.setLngLat([lng, lat]);
        Object.assign(pin, { lat, lng });
      }
      pin.el.style.zIndex = z;
    }
    if (changed) refresh((n) => n + 1);
  }, [map, pins, street]);

  useEffect(() => {
    if (!map) return undefined;
    const draw = () => map.getSource(ROUTE_SOURCE)?.setData({
      type: 'FeatureCollection',
      features: lines.map(({ points, color, strong = false, faint = false, dashed = false }) => (
        { type: 'Feature', geometry: { type: 'LineString', coordinates: points }, properties: { color, strong, faint, dashed } })),
    });
    draw();
    map.once('style.load', draw);   // vừa mở, kiểu bản đồ chưa nạp xong thì vẽ lại khi xong
    return () => map.off('style.load', draw);
  }, [map, lines]);

  useEffect(() => {
    if (!map || !focus) return;
    const box = map.getContainer();
    const { clientWidth: w, clientHeight: h } = box;
    const padding = room(box, true);
    if (focus.bounds) { map.fitBounds(focus.bounds, { padding, maxZoom: 16, duration: 900 }); return; }
    const center = [focus.lng, focus.lat];
    const offset = w < NARROW ? [0, -h * 0.2] : [-w * 0.2, 0];   // lệch về phía không có bảng thông tin
    if (!focus.keep) { map.flyTo({ center, zoom: Math.max(map.getZoom(), 16), offset, duration: 900 }); return; }
    const { x, y } = map.project(center);
    if (x < padding.left || x > w - padding.right || y < padding.top || y > h - padding.bottom) map.easeTo({ center, offset, duration: 500 });
  }, [map, focus]);

  const picking = !!pick;
  useEffect(() => {
    if (!map || !picking) return undefined;
    const choose = ({ lngLat }) => latest.current.onPick({ lat: lngLat.lat, lng: lngLat.lng });
    const canvas = map.getCanvas();
    map.on('click', choose);
    canvas.style.cursor = 'crosshair';
    return () => { map.off('click', choose); canvas.style.cursor = ''; };
  }, [map, picking]);
  const pickLat = pick?.lat ?? null;
  const pickLng = pick?.lng ?? null;
  useEffect(() => {
    if (!map || pickLat === null || pickLng === null) return undefined;
    const marker = new street.lib.Marker({ color: '#d32f2f', draggable: true }).setLngLat([pickLng, pickLat]).addTo(map);
    marker.getElement().style.zIndex = 50;
    marker.on('dragend', () => { const { lat, lng } = marker.getLngLat(); latest.current.onPick({ lat, lng }); });
    return () => marker.remove();
  }, [map, street, pickLat, pickLng]);

  const nodes = new Map(pins.map((pin) => [pin.key, pin.node]));
  return (
    <>
      <div ref={host} className="gmap" />
      {[...shown.current].map(([key, { el }]) => createPortal(nodes.get(key) ?? null, el, key))}
    </>
  );
}
