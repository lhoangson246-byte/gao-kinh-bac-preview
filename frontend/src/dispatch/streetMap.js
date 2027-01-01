/**
 * Bản đồ đường phố thật, dùng được như Google Maps mà không cần khoá (02/01/2027).
 *  - Nền bản đồ: OpenFreeMap (https://openfreemap.org) — miễn phí, không cần đăng ký, cho phép dùng kinh doanh; dữ liệu
 *    OpenStreetMap. Là dịch vụ cộng đồng nên không có cam kết chạy liên tục: hỏng thì trang tự về bản đồ sơ đồ.
 *  - Vẽ bằng MapLibre GL (mã nguồn mở), chỉ tải khi mở bản đồ.
 *  - Bắt buộc hiện dòng ghi nguồn "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" ở góc bản đồ, không được ẩn.
 */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** Lớp vẽ đường đi giao hàng, đặt sẵn trong kiểu bản đồ (dưới chữ tên đường). */
export const ROUTE_SOURCE = 'gao-duong-di';
/** Chỉ cho kéo trong khung miền Bắc [tây nam, đông bắc] để không lạc bản đồ. */
export const NORTH = [[103.4, 19.6], [108.2, 23.2]];

/** Chữ trên các nút của bản đồ. */
export const MAP_TEXT = {
  'AttributionControl.ToggleAttribution': 'Nguồn dữ liệu bản đồ',
  'FullscreenControl.Enter': 'Xem toàn màn hình',
  'FullscreenControl.Exit': 'Thoát toàn màn hình',
  'GeolocateControl.FindMyLocation': 'Vị trí của tôi',
  'GeolocateControl.LocationNotAvailable': 'Không lấy được vị trí (chưa cho phép hoặc máy không có định vị)',
  'Map.Title': 'Bản đồ giao hàng',
  'Marker.Title': 'Ghim trên bản đồ',
  'NavigationControl.ZoomIn': 'Phóng to',
  'NavigationControl.ZoomOut': 'Thu nhỏ',
  'ScaleControl.Meters': 'm',
  'ScaleControl.Kilometers': 'km',
};

const TEXT_PAINT = { 'text-halo-color': '#fff', 'text-halo-width': 1 };
const empty = { type: 'FeatureCollection', features: [] };
const routeLine = (id, filter, paint) => ({ id, type: 'line', source: ROUTE_SOURCE, filter, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint });

/** Chỉnh kiểu bản đồ có sẵn: tên tiếng Việt, bỏ nhà khối 3D, thêm số nhà và lớp đường đi giao hàng. */
function adapt(style) {
  const layers = style.layers.filter((layer) => layer.type !== 'fill-extrusion').map((layer) => {
    const text = JSON.stringify(layer.layout?.['text-field'] ?? '');
    if (text.includes('name')) return { ...layer, layout: { ...layer.layout, 'text-field': ['coalesce', ['get', 'name:vi'], ['get', 'name'], ['get', 'name_en']] } };
    // Kiểu gốc chỉ vẽ nền nhà tới mức phóng 14 rồi thay bằng nhà khối 3D: giữ nền nhà phẳng ở mọi mức.
    if (layer.id === 'building') { const { maxzoom, ...flat } = layer; return flat; }
    return layer;
  });
  const firstLabel = layers.findIndex((layer) => layer.type === 'symbol');
  layers.splice(firstLabel < 0 ? layers.length : firstLabel, 0,
    routeLine(`${ROUTE_SOURCE}-vien`, ['!', ['get', 'dashed']], { 'line-color': '#fff', 'line-width': ['case', ['get', 'strong'], 10, 7], 'line-opacity': ['case', ['get', 'faint'], 0.4, 0.95] }),
    routeLine(ROUTE_SOURCE, ['!', ['get', 'dashed']], { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'strong'], 6, 4], 'line-opacity': ['case', ['get', 'faint'], 0.35, 0.9] }),
    routeLine(`${ROUTE_SOURCE}-dut`, ['get', 'dashed'], { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [1, 2], 'line-opacity': ['case', ['get', 'faint'], 0.3, 0.8] }),
    ...(style.sources.openmaptiles ? [{
      id: 'gao-so-nha', type: 'symbol', source: 'openmaptiles', 'source-layer': 'housenumber', minzoom: 17,
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-color': '#7d7266', ...TEXT_PAINT },
    }] : []));
  return { ...style, layers, sources: { ...style.sources, [ROUTE_SOURCE]: { type: 'geojson', data: empty } } };
}

async function open() {
  const [lib, worker, res] = await Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    fetch(STYLE_URL, { signal: AbortSignal.timeout(15_000) }),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  if (!res.ok) throw new Error(`mã ${res.status}`);
  lib.setWorkerUrl(worker.default);
  return { lib, style: adapt(await res.json()) };
}

let loading = null;
/** Tải thư viện vẽ bản đồ và kiểu bản đồ một lần cho cả lần mở trang. Hỏng thì lần gọi sau tải lại. */
export function loadStreetMap() {
  loading ??= open().catch(() => {
    loading = null;
    throw new Error('Không tải được bản đồ đường phố (kiểm tra mạng).');
  });
  return loading;
}
