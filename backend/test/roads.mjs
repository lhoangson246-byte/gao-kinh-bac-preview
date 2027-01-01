// Tìm đường xe máy trên bản đồ điều phối (02/01/2027): đường nhanh nhất, đường một chiều, hình vẽ liền mạch. Không gọi ra mạng.
// Cách chạy: node test/roads.mjs
import { readFile } from 'node:fs/promises';
import { createRoads } from '../../frontend/src/dispatch/roads.js';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const data = JSON.parse(await readFile(new URL('../../frontend/src/dispatch/roads.json', import.meta.url), 'utf8'));
const roads = createRoads(data);

const metres = ([lng1, lat1], [lng2, lat2]) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
};
const drawn = (points) => points.slice(1).reduce((sum, p, i) => sum + metres(points[i], p), 0);
const at = ([lng, lat]) => ({ lng, lat });

/* ---------- Đọc lại mạng đường bằng cách riêng của bài thử, để so với kết quả của trang ---------- */
const KMH = [0, 40, 32, 30, 26, 18, 12];
const nodes = [];
for (let i = 0, x = 0, y = 0; i < data.nodes.length; i += 2) { x += data.nodes[i]; y += data.nodes[i + 1]; nodes.push([x / 1e5, y / 1e5]); }
const edges = [];
for (let i = 0, a = 0; i < data.edges.length;) {
  a += data.edges[i];
  const [step, code, middle] = data.edges.slice(i + 1, i + 4);
  const points = [nodes[a]];
  i += 4;
  for (let k = 0; k < middle; k++, i += 2) { const [x, y] = points[points.length - 1]; points.push([x + data.edges[i] / 1e5, y + data.edges[i + 1] / 1e5]); }
  points.push(nodes[a + step]);
  const length = drawn(points);
  edges.push({ a, b: a + step, points, length, seconds: length / (KMH[code >> 1] / 3.6), oneway: (code & 1) === 1 });
}
const exits = nodes.map(() => []);
for (const e of edges) { exits[e.a].push([e.b, e.seconds]); if (!e.oneway) exits[e.b].push([e.a, e.seconds]); }
/** Giờ đi nhanh nhất từ giữa cạnh này tới giữa cạnh kia: loang dần tới khi không còn nhanh hơn được, không đoán hướng. */
function fastest(p, q) {
  const time = new Float64Array(nodes.length).fill(Infinity);
  let front = [[p.b, p.seconds / 2], ...(p.oneway ? [] : [[p.a, p.seconds / 2]])];
  while (front.length) {
    const next = new Map();
    for (const [node, seconds] of front) if (seconds < time[node]) { time[node] = seconds; next.set(node, seconds); }
    front = [...next.keys()].flatMap((node) => exits[node].map(([to, seconds]) => [to, time[node] + seconds])).filter(([node, seconds]) => seconds < time[node]);
  }
  return Math.min(time[q.a] + q.seconds / 2, q.oneway ? Infinity : time[q.b] + q.seconds / 2);
}
/** Điểm chính giữa của cạnh thẳng (chỉ có hai đầu). */
const middle = (e) => [(e.points[0][0] + e.points[1][0]) / 2, (e.points[0][1] + e.points[1][1]) / 2];
let seed = 20270102;
const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const plain = edges.filter((e) => e.points.length === 2 && e.length > 40);

try {
  check('Tệp mạng đường có đủ đường quanh Bắc Ninh', nodes.length > 50000 && edges.length > 60000, `${nodes.length} nút, ${edges.length} đoạn`);

  const wrong = [];
  let slowest = 0;
  for (let i = 0; i < 25; i++) {
    const [p, q] = [plain[random(plain.length)], plain[random(plain.length)]];
    const started = performance.now();
    const leg = roads.leg(at(middle(p)), at(middle(q)));
    slowest = Math.max(slowest, performance.now() - started);
    const best = fastest(p, q) / 60;
    // Điểm giữa cạnh có thể nằm sát một con đường khác chạy chồng lên: cho lệch 1%.
    if (!leg.exact || Math.abs(leg.minutes - best) > 0.01 * best + 0.1) wrong.push(`${leg.minutes?.toFixed(2)} ≠ ${best.toFixed(2)} phút`);
    const shown = drawn(leg.points) / 1000;
    if (Math.abs(shown - leg.km) > 0.01 * leg.km + 0.02) wrong.push(`hình vẽ ${shown.toFixed(2)} km ≠ ${leg.km.toFixed(2)} km`);
  }
  check('25 cặp điểm bất kỳ: đúng đường nhanh nhất, hình vẽ liền mạch và dài bằng số km', !wrong.length, wrong.slice(0, 4).join(' | '));
  check('Mỗi lần tìm đường dưới 1 giây', slowest < 1000, `${Math.round(slowest)} ms`);

  const oneWay = plain.filter((e) => e.oneway && e.length > 150).slice(0, 20);
  const along = (e, t) => at([e.points[0][0] + (e.points[1][0] - e.points[0][0]) * t, e.points[0][1] + (e.points[1][1] - e.points[0][1]) * t]);
  check('Đường một chiều: đi xuôi thì thẳng một mạch', oneWay.length === 20 && oneWay.every((e) => Math.abs(roads.leg(along(e, 0.2), along(e, 0.8)).km * 1000 - e.length * 0.6) < 5));
  check('Đường một chiều: đi ngược thì phải vòng', oneWay.every((e) => { const back = roads.leg(along(e, 0.8), along(e, 0.2)); return !back.exact || back.km * 1000 > e.length * 1.1; }));

  const KHO = { lat: 21.1639226, lng: 106.0529077 };
  const vincom = { lat: 21.17853, lng: 106.07238 };
  const trip = roads.leg(KHO, vincom);
  check('Kho Bồ Sơn → Vincom: khoảng 3 km, dài hơn đường chim bay', trip.exact && trip.km > 2.6 && trip.km < 4 && trip.minutes > 4 && trip.minutes < 15, JSON.stringify({ km: trip.km, minutes: trip.minutes }));
  const back = roads.leg(vincom, KHO);
  const round = roads.through([KHO, vincom, KHO]);
  check('Cả chuyến bằng tổng các chặng', Math.abs(round.km - trip.km - back.km) < 1e-9 && Math.abs(round.minutes - trip.minutes - back.minutes) < 1e-9 && round.exact);

  const bay = { lat: 20.7, lng: 107.3 };   // ngoài biển Cát Bà, không có đường nào trong tệp
  const far = roads.leg(KHO, bay);
  check('Điểm ngoài vùng có đường: đường chim bay, không bịa số phút', far.exact === false && far.minutes === null && far.points.length === 2
    && Math.abs(far.km * 1000 / metres([KHO.lng, KHO.lat], [bay.lng, bay.lat]) - 1) < 0.01, JSON.stringify(far));
  const mixed = roads.through([KHO, vincom, bay]);
  check('Chuyến có một chặng chim bay: không ghi số phút cho cả chuyến', mixed.exact === false && mixed.minutes === null && mixed.km > far.km * 0.9);
  const same = roads.leg(KHO, KHO);
  check('Hai điểm trùng nhau: 0 phút đường chính, không lỗi', same.exact && same.km < 0.2, JSON.stringify({ km: same.km, minutes: same.minutes }));
} catch (err) {
  check('Chạy hết bài thử', false, err.stack);
}
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} đạt`);
process.exit(failed ? 1 : 0);
