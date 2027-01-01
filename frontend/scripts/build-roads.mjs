/**
 * Dựng mạng đường quanh Bắc Ninh cho bản đồ điều phối (02/01/2027).
 *
 * Tải đường từ OpenStreetMap (máy chủ Overpass), rút gọn rồi ghi frontend/src/dispatch/roads.json. Trình duyệt tự tìm
 * đường đi trên tệp này (frontend/src/dispatch/roads.js) nên KHÔNG gửi vị trí khách cho dịch vụ chỉ đường nào; các máy
 * chủ chỉ đường miễn phí cũng cấm dùng cho kinh doanh.
 *
 * Chạy tay khi đường sá thay đổi nhiều (khoảng mỗi năm một lần), không chạy trong lúc build trên Vercel:
 *   node frontend/scripts/build-roads.mjs
 *
 * Dữ liệu © những người đóng góp OpenStreetMap, giấy phép ODbL 1.0 — https://www.openstreetmap.org/copyright
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpass } from './overpass.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/dispatch/roads.json');
/** Khung nam, tây, bắc, đông. Khu quanh cửa hàng lấy tới từng ngõ; vùng rộng hơn chỉ lấy đường lớn. */
const DETAIL = [21.05, 105.95, 21.31, 106.23];
const WIDE = [20.95, 105.85, 21.45, 106.55];
/** Loại đường → mã trong tệp (tốc độ xe máy của từng mã nằm ở roads.js). Không có cao tốc: xe máy không được đi. */
const KIND = {
  trunk: 1, trunk_link: 1, primary: 2, primary_link: 2, secondary: 3, secondary_link: 3, tertiary: 4, tertiary_link: 4,
  unclassified: 5, residential: 5, road: 5, living_street: 6, service: 6,
};
const MAIN = Object.keys(KIND).filter((k) => KIND[k] <= 4);
const SKIP_SERVICE = new Set(['driveway', 'parking_aisle', 'drive-through', 'emergency_access']);
const KEEP_OFF_M = 5;     // bỏ điểm lệch dưới 5 m so với đường thẳng
const STUB_M = 35;        // bỏ ngõ cụt ngắn hơn 35 m
// Đổi độ → mét quanh vĩ độ 21,2° (đủ đúng trong phạm vi một tỉnh).
const MX = 111320 * Math.cos((21.2 * Math.PI) / 180);
const MY = 110570;

const download = (name, kinds, [s, w, n, e]) => overpass(name, `way["highway"~"^(${kinds.join('|')})$"]["access"!~"^(private|no)$"](${s},${w},${n},${e});out body;>;out skel qt;`);

const [s, w, n, e] = DETAIL;
const midLat = (s + n) / 2;
const midLng = (w + e) / 2;
const jobs = [
  ['tay-nam', Object.keys(KIND), [s, w, midLat, midLng]], ['dong-nam', Object.keys(KIND), [s, midLng, midLat, e]],
  ['tay-bac', Object.keys(KIND), [midLat, w, n, midLng]], ['dong-bac', Object.keys(KIND), [midLat, midLng, n, e]],
  ['duong-lon', MAIN, WIDE],
];
const nodes = new Map();   // mã OSM → [lng, lat]
const ways = new Map();
let stamp = '';
for (let i = 0; i < jobs.length; i += 2) {   // Overpass cho mỗi máy hai lượt cùng lúc
  for (const data of await Promise.all(jobs.slice(i, i + 2).map((job) => download(...job)))) {
    stamp = data.osm3s.timestamp_osm_base > stamp ? data.osm3s.timestamp_osm_base : stamp;
    for (const el of data.elements) {
      if (el.type === 'node') nodes.set(el.id, [el.lon, el.lat]);
      else if (el.type === 'way') ways.set(el.id, el);
    }
  }
}

/* ---------- Cắt đường thành cạnh giữa các ngã rẽ ---------- */
const usable = [];
for (const way of ways.values()) {
  const t = way.tags;
  const kind = KIND[t.highway];
  if (!kind || t.motorcycle === 'no' || ['no', 'private'].includes(t.motor_vehicle) || SKIP_SERVICE.has(t.service) || t.area === 'yes') continue;
  const ids = way.nodes.filter((id) => nodes.has(id));
  if (ids.length < 2) continue;
  const reverse = t.oneway === '-1';
  const oneway = reverse || t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout';
  usable.push({ kind, oneway: oneway ? 1 : 0, ids: reverse ? ids.reverse() : ids });
}
const uses = new Map();
for (const { ids } of usable) ids.forEach((id, i) => uses.set(id, (uses.get(id) || 0) + (i === 0 || i === ids.length - 1 ? 2 : 1)));
let edges = [];
for (const { kind, oneway, ids } of usable) {
  let from = 0;
  for (let i = 1; i < ids.length; i++) {
    if (uses.get(ids[i]) < 2) continue;
    edges.push({ a: ids[from], b: ids[i], kind, oneway, line: ids.slice(from, i + 1).map((id) => nodes.get(id)) });
    from = i;
  }
}

const metres = (p, q) => Math.hypot((p[0] - q[0]) * MX, (p[1] - q[1]) * MY);
const lengthOf = (line) => line.slice(1).reduce((sum, p, i) => sum + metres(line[i], p), 0);
const touching = () => {
  const map = new Map();
  for (const edge of edges) for (const id of new Set([edge.a, edge.b])) { if (!map.has(id)) map.set(id, []); map.get(id).push(edge); }
  return map;
};

/* ---------- Chỉ giữ phần đi tới được nhau (thành phần liên thông mạnh lớn nhất) ---------- */
function largestConnected() {
  const out = new Map();
  const back = new Map();
  const link = (map, x, y) => { if (!map.has(x)) map.set(x, []); map.get(x).push(y); };
  for (const { a, b, oneway } of edges) { link(out, a, b); link(back, b, a); if (!oneway) { link(out, b, a); link(back, a, b); } }
  const all = new Set(edges.flatMap(({ a, b }) => [a, b]));
  const walk = (start, map, seen) => {
    const found = [start];
    seen.add(start);
    for (let i = 0; i < found.length; i++) for (const next of map.get(found[i]) || []) if (!seen.has(next)) { seen.add(next); found.push(next); }
    return new Set(found);
  };
  // Nút giao đông nhất chắc chắn thuộc mạng chính: lấy phần vừa đi tới được, vừa đi về được từ nút đó.
  const hub = [...all].reduce((best, id) => ((out.get(id)?.length || 0) > (out.get(best)?.length || 0) ? id : best));
  let best = new Set();
  for (const start of [hub, ...[...all].filter((_, i) => i % Math.ceil(all.size / 12) === 0)]) {
    if (best.has(start)) continue;
    const forward = walk(start, out, new Set());
    const reach = walk(start, back, new Set());
    const both = new Set([...forward].filter((id) => reach.has(id)));
    if (both.size > best.size) best = both;
  }
  return best;
}
const main = largestConnected();
edges = edges.filter(({ a, b }) => main.has(a) && main.has(b));

/* ---------- Bỏ ngõ cụt rất ngắn, nối các đoạn liền nhau không có ngã rẽ ---------- */
{
  const near = touching();
  edges = edges.filter((edge) => lengthOf(edge.line) >= STUB_M || (near.get(edge.a).length > 1 && near.get(edge.b).length > 1));
}
{
  const near = touching();
  const dead = new Set();
  for (const [id, list] of near) {
    const [x, y] = list.filter((edge) => !dead.has(edge));
    if (!x || !y || list.filter((edge) => !dead.has(edge)).length !== 2 || x.kind !== y.kind || x.oneway !== y.oneway || x.a === x.b || y.a === y.b) continue;
    // Một chiều: đoạn vào rồi tới đoạn ra. Hai chiều: lật đoạn nào ngược.
    const flip = (edge) => ({ ...edge, a: edge.b, b: edge.a, line: [...edge.line].reverse() });
    let first = x;
    let second = y;
    if (x.oneway) { if (x.a === id) { first = y; second = x; } if (first.b !== id || second.a !== id) continue; }
    else { if (first.b !== id) first = flip(first); if (second.a !== id) second = flip(second); }
    if (first.a === second.b) continue;   // đừng tạo vòng tròn khép kín
    const joined = { ...first, b: second.b, line: [...first.line, ...second.line.slice(1)] };
    dead.add(x); dead.add(y);
    edges.push(joined);
    for (const end of [joined.a, joined.b]) near.get(end).push(joined);
  }
  edges = edges.filter((edge) => !dead.has(edge));
}

/** Rút gọn đường gấp khúc (Douglas–Peucker): bỏ điểm gần như nằm trên đoạn thẳng. */
function simplify(line) {
  const keep = new Set([0, line.length - 1]);
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const ax = line[i][0] * MX; const ay = line[i][1] * MY;
    const dx = line[j][0] * MX - ax; const dy = line[j][1] * MY - ay;
    const size = Math.hypot(dx, dy);
    let far = 0; let at = -1;
    for (let k = i + 1; k < j; k++) {
      const px = line[k][0] * MX - ax; const py = line[k][1] * MY - ay;
      const off = size < 1 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / size;
      if (off > far) { far = off; at = k; }
    }
    if (far > KEEP_OFF_M) { keep.add(at); stack.push([i, at], [at, j]); }
  }
  return line.filter((_, k) => keep.has(k));
}

/* ---------- Ghi tệp: số nguyên, mỗi số là hiệu với số trước nên nén rất nhỏ ---------- */
const fix = ([lng, lat]) => [Math.round(lng * 1e5), Math.round(lat * 1e5)];
const cell = (id) => { const [x, y] = fix(nodes.get(id)); let code = 0; for (let bit = 11; bit >= 0; bit--) code = code * 4 + (((x >> (bit + 5)) & 1) * 2 + ((y >> (bit + 5)) & 1)); return code; };
const ids = [...new Set(edges.flatMap(({ a, b }) => [a, b]))].map((id) => [cell(id), id]).sort((p, q) => p[0] - q[0]).map(([, id]) => id);
const index = new Map(ids.map((id, i) => [id, i]));
const points = [];
let px = 0; let py = 0;
for (const id of ids) { const [x, y] = fix(nodes.get(id)); points.push(x - px, y - py); px = x; py = y; }
const roads = [];
let prev = 0;
for (const edge of edges.sort((p, q) => index.get(p.a) - index.get(q.a) || index.get(p.b) - index.get(q.b))) {
  const a = index.get(edge.a);
  const middle = simplify(edge.line).slice(1, -1).map(fix);
  roads.push(a - prev, index.get(edge.b) - a, edge.kind * 2 + edge.oneway, middle.length);
  prev = a;
  let [x, y] = fix(edge.line[0]);
  for (const [mx, my] of middle) { roads.push(mx - x, my - y); x = mx; y = my; }
}
await fs.writeFile(OUT, `${JSON.stringify({ source: '© OpenStreetMap contributors, ODbL 1.0', date: stamp.slice(0, 10), nodes: points, edges: roads })}\n`);
console.log(`${ids.length} ngã rẽ, ${edges.length} đoạn đường, ${Math.round(edges.reduce((sum, edge) => sum + lengthOf(edge.line), 0) / 1000)} km → ${OUT} (${Math.round((await fs.stat(OUT)).size / 1024)} KB)`);
