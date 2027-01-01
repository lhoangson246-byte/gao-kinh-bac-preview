/**
 * Dựng danh sách tên đường, số nhà, thôn phố, chợ, trường, công ty… quanh Bắc Ninh cho ô tìm kiếm trên bản đồ điều phối
 * (02/01/2027): tải từ OpenStreetMap, gọn lại rồi ghi frontend/src/dispatch/places.json. Trình duyệt tự tìm trong tệp
 * này (frontend/src/dispatch/places.js) nên gõ tới đâu gợi ý tới đó, không phụ thuộc dịch vụ nào và không gửi chữ gõ
 * (thường là địa chỉ khách) ra ngoài.
 *
 * Chạy tay khoảng mỗi năm một lần, không chạy trong lúc build trên Vercel:
 *   node frontend/scripts/build-places.mjs
 *
 * Dữ liệu © những người đóng góp OpenStreetMap, giấy phép ODbL 1.0 — https://www.openstreetmap.org/copyright
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpass } from './overpass.mjs';
import { fold } from '../src/dispatch/places.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/dispatch/places.json');
const BOX = [20.95, 105.88, 21.45, 106.55];   // nam, tây, bắc, đông
const HOME = 'Bắc Ninh';                      // trong tỉnh lấy hết; ngoài tỉnh chỉ lấy đường lớn và nơi lớn
const NEAR_STREET_M = 60;                     // nơi không ghi tên đường: lấy đường có tên trong vòng 60 m
const SAME_PLACE_M = 200;                     // hai mục cùng tên gần nhau hơn mức này là một nơi
const NOT_STREETS = /^(motorway|motorway_link|construction|proposed|platform|services|rest_area|corridor|elevator|raceway)$/;
const BIG_STREETS = /^(trunk|primary|secondary|tertiary)$/;
/** Nơi lớn: xếp trên khi trùng tên, và lấy cả ngoài tỉnh. */
const BIG = { place: /./, landuse: /^industrial$/, amenity: /^(hospital|marketplace|university|college|bus_station|townhall)$/, railway: /^(station|halt)$/, shop: /^(mall|supermarket|department_store)$/ };
const OTHER = {
  amenity: /^(?!atm$|bbq$|bench$|charging_station$|drinking_water$|parking_space$|shelter$|toilets$|vending_machine$|waste)/,
  shop: /./, office: /./, tourism: /^(?!artwork$|information$)/, leisure: /^(?!pitch$|garden$)/, healthcare: /./, craft: /./, historic: /./,
  man_made: /^(works|bridge)$/, building: /./, natural: /^water$/, landuse: /^(residential|commercial|retail|cemetery|military|farmyard)$/, industrial: /./, club: /./,
};
const has = (tags, kinds) => Object.entries(kinds).some(([key, value]) => tags[key] && value.test(tags[key]));

const MX = 111320 * Math.cos((21.2 * Math.PI) / 180);
const MY = 110570;
const metres = (p, q) => Math.hypot((p[0] - q[0]) * MX, (p[1] - q[1]) * MY);
const clean = (name) => String(name || '').normalize('NFC').replace(/\s+/g, ' ').replace(/[\s,;.]+$/, '').trim();
const nameOf = (tags) => clean(tags['name:vi'] || tags.name);
const at = (el) => (el.type === 'node' ? [el.lon, el.lat] : [el.center.lon, el.center.lat]);

const box = BOX.join(',');
const borders = await overpass('bien-gioi', `rel["boundary"="administrative"]["admin_level"~"^(4|6)$"]["name"](${box});out geom;`);
const roads = await overpass('ten-duong', `way["highway"]["name"](${box});out tags geom qt;`);
const named = await overpass('dia-diem', `nwr["name"][!"highway"][!"waterway"][!"boundary"][!"route"][!"power"](${box});out tags center qt;`);
const numbered = await overpass('so-nha', `nwr["addr:housenumber"][!"name"](${box});out tags center qt;`);

/* ---------- Điểm nằm trong phường / xã, tỉnh nào ---------- */
const zones = borders.elements.map((el) => {
  const sides = el.members.filter((m) => m.type === 'way' && m.geometry).flatMap((m) => m.geometry.slice(1).map((p, i) => [m.geometry[i].lon, m.geometry[i].lat, p.lon, p.lat]));
  const range = (k) => sides.reduce(([low, high], side) => [Math.min(low, side[k], side[k + 2]), Math.max(high, side[k], side[k + 2])], [Infinity, -Infinity]);
  return { name: nameOf(el.tags), level: el.tags.admin_level, sides, x: range(0), y: range(1), area: null };
});
/** Kẻ tia sang phải: cắt biên một số lẻ lần thì điểm nằm trong. */
const inside = (zone, [x, y]) => x >= zone.x[0] && x <= zone.x[1] && y >= zone.y[0] && y <= zone.y[1]
  && zone.sides.reduce((odd, [x1, y1, x2, y2]) => ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !odd : odd), false);
const provinces = zones.filter((z) => z.level === '4');
const communes = zones.filter((z) => z.level === '6');
const areas = [];   // { name: 'Phường Võ Cường, Bắc Ninh', home: trong tỉnh hay không }
const provinceOf = (point) => provinces.find((z) => inside(z, point))?.name.replace(/^(Tỉnh|Thành phố) /, '');
const outside = new Map();   // điểm không thuộc phường / xã nào: gộp theo tỉnh
function areaOf(point) {
  const commune = communes.find((z) => inside(z, point));
  if (commune?.area != null) return commune.area;
  const province = provinceOf(point);
  if (!commune && outside.has(province)) return outside.get(province);
  const index = areas.push({ name: [commune?.name, province].filter(Boolean).join(', '), home: province === HOME }) - 1;
  if (commune) commune.area = index; else outside.set(province, index);
  return index;
}

/* ---------- Tên đường: mỗi phường / xã một mục, đặt ở khoảng giữa đường ---------- */
const streets = new Map();   // "tên|phường" → { name, area, points, big, houses }
const sides = new Map();     // ô lưới → các đoạn đường đi qua, để tìm đường gần một nơi
const cellOf = ([x, y]) => `${Math.floor(x * 500)},${Math.floor(y * 500)}`;   // ô khoảng 200 m
for (const way of roads.elements) {
  const name = nameOf(way.tags);
  if (!name || NOT_STREETS.test(way.tags.highway) || !/\p{L}/u.test(name)) continue;
  const line = way.geometry.map((p) => [p.lon, p.lat]);
  for (let i = 0; i < line.length; i++) {
    const area = areaOf(line[i]);
    const key = `${name}|${area}`;
    if (!streets.has(key)) streets.set(key, { name, area, points: [], big: false, houses: [] });
    const street = streets.get(key);
    street.points.push(line[i]);
    street.big ||= BIG_STREETS.test(way.tags.highway);
    if (i) for (const cell of new Set([cellOf(line[i - 1]), cellOf(line[i])])) { if (!sides.has(cell)) sides.set(cell, []); sides.get(cell).push({ street, a: line[i - 1], b: line[i] }); }
  }
}
for (const street of streets.values()) {
  const mean = [0, 1].map((k) => street.points.reduce((sum, p) => sum + p[k], 0) / street.points.length);
  street.point = street.points.reduce((best, p) => (metres(p, mean) < metres(best, mean) ? p : best));
}
const byName = new Map();
/** Tên đường bỏ chữ "đường / phố" đứng đầu: người nhập dữ liệu ghi lẫn hai kiểu. */
const bare = (name) => fold(name).replace(/^(duong|pho) /, '');
for (const street of streets.values()) { const key = bare(street.name); if (!byName.has(key)) byName.set(key, []); byName.get(key).push(street); }
const nearest = (list, distance) => list.reduce((best, item) => { const far = distance(item); return !best || far < best.far ? { item, far } : best; }, null);
/** Đường ghi trong dữ liệu (cùng tên, gần nhất trong 3 km); không ghi thì đường có tên ở sát bên. */
function streetOf(tags, point) {
  const same = nearest(byName.get(bare(tags['addr:street'])) || [], (street) => Math.min(...street.points.map((p) => metres(p, point))));
  if (same && same.far < 3000) return same.item;
  const [cx, cy] = [Math.floor(point[0] * 500), Math.floor(point[1] * 500)];
  const around = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => sides.get(`${cx + dx},${cy + dy}`) || []));
  const side = nearest(around, ({ a, b }) => {
    const [dx, dy] = [(b[0] - a[0]) * MX, (b[1] - a[1]) * MY];
    const [px, py] = [(point[0] - a[0]) * MX, (point[1] - a[1]) * MY];
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - t * dx, py - t * dy);
  });
  return side && side.far < NEAR_STREET_M ? side.item.street : null;
}

/* ---------- Số nhà ---------- */
for (const el of [...numbered.elements, ...named.elements]) {
  const number = clean(el.tags['addr:housenumber']).toUpperCase();
  if (!/^\d+[A-Z]?$/.test(number) || !el.tags['addr:street']) continue;
  const point = at(el);
  const street = streetOf(el.tags, point);
  if (street && bare(street.name) === bare(el.tags['addr:street']) && !street.houses.some((h) => h.number === number)) street.houses.push({ number, point });
}

/* ---------- Địa điểm có tên ---------- */
const places = [];
const seen = new Map();
for (const el of named.elements) {
  const { tags } = el;
  const name = nameOf(tags);
  const big = has(tags, BIG);
  if (name.length < 2 || name.length > 90 || !/\p{L}/u.test(name) || /[⬅-⬇➡]|<=|=>/u.test(name) || !(big || has(tags, OTHER))) continue;
  const point = at(el);
  const area = areaOf(point);
  if (!areas[area].home && !big) continue;
  const same = seen.get(fold(name)) || [];
  if (same.some((other) => metres(other, point) < SAME_PLACE_M)) continue;
  seen.set(fold(name), [...same, point]);
  const number = clean(tags['addr:housenumber']);
  // Thôn, phường, khu công nghiệp: là cả một vùng nên không kèm tên đường.
  places.push({ name, area, point, big, street: tags.place || tags.landuse ? null : streetOf(tags, point), number: number.length <= 12 ? number : '' });
}

/* ---------- Ghi tệp: toạ độ là số nguyên 1/100.000 độ, tính từ góc tây nam ---------- */
const base = [Math.round(BOX[1] * 1e5), Math.round(BOX[0] * 1e5)];
const fix = (p) => [0, 1].map((k) => Math.round(p[k] * 1e5) - base[k]);
const keep = [...streets.values()].filter((street) => areas[street.area].home || street.big || places.some((p) => p.street === street));
const order = new Map(keep.map((street, i) => [street, i]));
const used = [...new Set([...keep, ...places].map((x) => x.area))];
const areaIndex = new Map(used.map((a, i) => [a, i]));
const byNumber = (a, b) => parseInt(a.number, 10) - parseInt(b.number, 10) || (a.number < b.number ? -1 : 1);
await fs.writeFile(OUT, `${JSON.stringify({
  source: '© OpenStreetMap contributors, ODbL 1.0', date: roads.osm3s.timestamp_osm_base.slice(0, 10), base, areas: used.map((a) => areas[a].name),
  // [tên, phường, x, y, [số nhà, x, y, số nhà, x, y…]]
  streets: keep.map((s) => [s.name, areaIndex.get(s.area), ...fix(s.point), s.houses.sort(byNumber).flatMap((h) => [h.number, ...fix(h.point)])]),
  // [tên, phường, x, y, nơi lớn 1/0, thứ tự đường hoặc -1, số nhà]
  places: places.map((p) => [p.name, areaIndex.get(p.area), ...fix(p.point), p.big ? 1 : 0, p.street ? order.get(p.street) : -1, p.number]),
})}\n`);
console.log(`${keep.length} tên đường, ${keep.reduce((sum, s) => sum + s.houses.length, 0)} số nhà, ${places.length} địa điểm → ${OUT} (${Math.round((await fs.stat(OUT)).size / 1024)} KB)`);
