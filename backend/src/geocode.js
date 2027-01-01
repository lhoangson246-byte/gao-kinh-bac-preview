import { readFile } from 'node:fs/promises';
import { createPlaces, kmBetween } from '../../frontend/src/dispatch/places.js';

/**
 * Tự tìm định vị từ địa chỉ chữ (22/11/2026): đơn không có vị trí khách ghim và không có link Google Maps thì
 * tra địa chỉ trên bản đồ OpenStreetMap, chỉ lấy kết quả trong tỉnh Bắc Ninh, rồi chọn kết quả khớp địa chỉ nhất
 * (số nhà + tên đường, phường, tên toà nhà / chung cư). Tra danh sách đóng gói sẵn trước (02/01/2027), không chắc mới
 * hỏi dịch vụ Photon (miễn phí, không cần khoá, có lúc ngừng chạy).
 *
 * Kết quả là định vị GẦN ĐÚNG: nhân viên xem lại và sửa được (dán link Google Maps) ở thẻ đơn hàng.
 * Chỉ gửi đi phần địa chỉ (không gửi tên, số điện thoại khách). Tắt bằng GEO_RESOLVE=0 (bộ kiểm thử).
 */
const PHOTON_URL = 'https://photon.komoot.io/api/';
// Khung tỉnh Bắc Ninh (cả phần sáp nhập Bắc Giang ở phía bắc): minLng, minLat, maxLng, maxLat.
const BBOX = [105.85, 20.9, 106.75, 21.55];
const MIN_SCORE = 3;
const SURE_SCORE = 6;      // khớp tên đường kèm phường / số nhà
const MIN_GAP_MS = 1100;   // tối đa ~1 yêu cầu / giây theo quy định dùng chung của dịch vụ miễn phí

/** Bỏ dấu, chữ thường, chỉ giữ chữ / số / khoảng trắng. */
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['duong', 'pho', 'so', 'ngo', 'ngach', 'hem', 'thon', 'xom', 'khu', 'phuong', 'xa', 'thi', 'tran', 'thanh', 'quan', 'huyen', 'tinh', 'tp', 'viet', 'nam', 'bac', 'ninh']);
const words = (s) => fold(s).split(' ').filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
const contains = (haystack, needle) => needle && ` ${haystack} `.includes(` ${needle} `);

/** Chuỗi gửi đi tìm: bỏ ký tự thừa, chắc chắn có "Bắc Ninh". */
export function searchText(address) {
  const text = String(address || '').replace(/[|;]+/g, ',').replace(/\s+/g, ' ').trim();
  return /bac ninh/.test(fold(text)) ? text : `${text}, Bắc Ninh`;
}

/** Điểm khớp giữa một kết quả bản đồ và địa chỉ khách ghi. */
export function scoreCandidate(props, address) {
  const addr = fold(address);
  const house = (addr.match(/^(?:so\s+)?(\d+[a-z]?)\b/) || [])[1] || null;
  let score = 0;
  const street = fold(props.street || '').replace(/^(duong|pho)\s+/, '');
  const streetHit = street && contains(addr, street);
  if (streetHit) score += 3;
  if (streetHit && house && fold(props.housenumber || '') === house) score += 4;
  for (const area of [props.district, props.locality]) {
    const a = fold(area || '');
    if (a && contains(addr, a)) { score += 3; break; }
  }
  const nameWords = words(props.name || '');
  if (nameWords.length) {
    const hit = nameWords.filter((w) => contains(addr, w)).length / nameWords.length;
    score += 3 * hit;
  }
  return score;
}

const inBox = ([lng, lat]) => lng >= BBOX[0] && lng <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3];

/** Chọn kết quả tốt nhất từ danh sách GeoJSON của Photon; null nếu không đủ khớp. */
export function pickBest(features, address) {
  let best = null;
  for (const f of features || []) {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || !inBox(coords)) continue;
    const score = scoreCandidate(f.properties || {}, address);
    if (!best || score > best.score) best = { score, lat: coords[1], lng: coords[0], label: [f.properties?.name, f.properties?.street, f.properties?.district].filter(Boolean).join(', ') };
  }
  return best && best.score >= MIN_SCORE ? best : null;
}

/** Bản rút gọn để tìm lượt hai: bỏ số nhà và các chữ "số / đường / phường…", chỉ giữ tên đường, phường, toà nhà. */
export function simplifiedText(address) {
  const text = (` ${String(address || '')} `).replace(/(?<=[\s,.\-|;])(số|so|đường|duong|phố|pho|phường|phuong|xã|xa|ngõ|ngo|ngách|ngach|thôn|thon|tp\.?|thành phố)(?=[\s,.\-|;])/giu, ' ')
    .replace(/\d+[a-zA-Z]?\/?\d*/g, ' ').replace(/[,.\-|;]+/g, ' ').replace(/\s+/g, ' ').trim();
  return searchText(text);
}

/* ---------- Danh sách đường, số nhà, địa điểm đóng gói sẵn (02/01/2027) ---------- */
const NEAR_KM = 2.5;    // cùng khu, cùng phường cũ
const FAR_KM = 12;      // quá mức này thì không cùng huyện
const SAME_KM = 0.5;    // hai nơi trùng tên cách nhau hơn mức này thì không biết là nơi nào
/** "Phường Võ Cường", "P.Võ Cường", "TP. Từ Sơn" → "vo cuong", "vo cuong", "tu son". */
const bareArea = (name) => fold(name).replace(/^((phuong|xa|thi tran|thi xa|thanh pho|huyen|quan|tp|tx|tt|p|x|h) )+/, '');
/** Bỏ chữ "đường / phố" (người này ghi, người kia không) để so tên đường. */
const bareStreet = (padded) => padded.replace(/ (duong|pho)(?= )/g, '');
/** Chữ có dấu, dấu xếp theo thứ tự cố định nên "Hoà" và "Hòa" là một, còn "Phù Lãng" khác "Phù Lang". */
const spell = (text) => ` ${text.normalize('NFD').toLowerCase().split(/[^\p{L}\p{M}\d]+/u).map((word) => word.replace(/\p{M}/gu, '') + (word.match(/\p{M}/gu) || []).sort().join('')).join(' ').trim()} `;
/** Chữ đứng trước hoặc ngay sau tên nơi mà không làm nó thành tên khác ("thôn Đa Cấu" thì được, "chung cư Hòa Long" thì không). */
const LEAD = 'so|nha|toa|tang|phong|can|lo|thon|xom|lang|khu|pho|to|dan|doi|ngo|ngach|gan|canh|doi dien|sau|truoc|cong|\\d+[a-z]?|[a-z]\\d*';
const LEAD_ONLY = new RegExp(`^( (${LEAD}))* $`);
const LEAD_FIRST = new RegExp(`^(${LEAD}) `);

/** Bộ dò trên danh sách đóng gói: trả về hàm (địa chỉ) → vị trí hoặc null. */
export function createLocator({ areas, list, rank, describe }) {
  // Tên phường, xã, huyện (cả tên cũ, khách vẫn quen ghi) → nơi để đối chiếu: trụ sở, trạm y tế "… phường Vệ An", khu "Tiền An 2".
  const marks = new Map();
  const mark = (name) => { if (!marks.has(name)) marks.set(name, { areas: new Set(), offices: [], points: [] }); return marks.get(name); };
  for (const area of areas) mark(bareArea(area.split(',')[0])).areas.add(area);
  for (const e of list) {
    if (e.houses) continue;
    const office = / (?:phuong|xa|thi tran) (\D+) (?:\d+ )?$/.exec(e.plain)?.[1];
    if (office) { mark(office).offices.push(e); mark(office).points.push(e); }
    else if (e.big) mark(bareArea(e.name).replace(/ \d+$/, '')).points.push(e);
  }
  const NOTHING = { points: [] };
  /** Khu vực mang tên này; NOTHING nếu không ghi gì thêm (hoặc chỉ ghi tỉnh); undefined nếu là chữ lạ. */
  const areaNamed = (text) => {
    const name = bareArea(text).replace(/(^| )((thanh pho|tp|tinh) )?(bac ninh|bn)$/, '');
    return name ? marks.get(name) : NOTHING;
  };

  /** Tên này là tên phường, xã ở ngay đó ("Đình Bảng"): cả một vùng, chưa đủ để chấm lên bản đồ. */
  const isCommune = (name, e) => {
    const found = marks.get(name);
    return !!found && (found.areas.has(e.area) || found.offices.some((office) => kmBetween(office, e) <= NEAR_KM));
  };
  /** Các điểm của khu vực nhỏ nhất ghi trong địa chỉ. Trùng tên ("Phố Mới, Quế Võ") thì lấy chỗ gần khu vực lớn ghi sau nó. */
  const anchorOf = (named) => named.reduceRight((larger, { points }) => {
    if (!larger.length || !points.length) return points.length ? points : larger;
    const far = (point) => Math.min(...larger.map((other) => kmBetween(point, other)));
    const closest = points.reduce((best, point) => (far(point) < far(best) ? point : best));
    return far(closest) > FAR_KM ? [] : points.filter((point) => kmBetween(point, closest) <= NEAR_KM);
  }, []);

  /**
   * Địa chỉ viết tay → { lat, lng, label, detail }, CHỈ KHI chắc: địa chỉ ghi trọn tên đường / tên nơi đó và nơi đó ở đúng
   * phường, xã, khu ghi kèm. Không ghi kèm thì phải đúng cả số nhà, hoặc là tên riêng đủ dài và chỉ có một trong tỉnh.
   * Không chắc thì null, để nhân viên tự đặt.
   */
  return function locate(address) {
    const text = String(address || '').normalize('NFC');
    const parts = text.split(/[,;|]|\s[-–]\s|(?<=\s)(?=(?:phường|xã|p\.|x\.)\s)/iu).map((typed) => ({ typed, part: fold(typed) })).filter(({ part }) => part && part !== 'viet nam');
    /** Cách khu vực ghi trong địa chỉ bao nhiêu km; null nếu không phải nơi này. */
    const fit = ({ e, at }) => {
      if (!e.houses && (!/ \S+ \S/.test(e.plain) || isCommune(bareArea(e.name), e))) return null;   // "Đình", "Chợ": tên một chữ thì chưa đủ
      const names = e.houses ? [bareStreet(e.plain)] : [e.plain, e.plain.replace(/ \d+ $/, ' ')];
      for (const [i, { typed, part }] of parts.entries()) {
        if (i && areaNamed(part)) continue;   // phần này là tên khu, phường, huyện chứ không phải tên đường
        const here = e.houses ? bareStreet(` ${part} `) : ` ${part} `;
        const name = names.find((each) => here.includes(each));
        if (!name) continue;
        // Gõ có dấu thì dấu phải đúng. Gõ không dấu thì thôi.
        if (/[\p{M}đ]/iu.test(typed.normalize('NFD')) && !spell(typed.replace(/(đường|phố)(?=\s)/giu, ' ')).includes(spell(e.name.replace(/(đường|phố)(?=\s)/giu, ' ')).replace(/ \d+ $/, ' '))) return null;
        const before = here.slice(0, here.indexOf(name) + 1);
        const after = here.slice(here.indexOf(name) + name.length);
        if (e.houses && new RegExp(` (thon|xom|lang|khu|khu pho|to dan pho)${name}`).test(` ${part} `)) return null;   // "thôn Đa Cấu" không phải đường Đa Cấu
        // "Trường Hàn Thuyên" không phải đường Hàn Thuyên; "Đình Bảng" là phường chứ không phải phố Đình Bảng.
        const isStreet = e.houses && (/ \d+[a-z]? $/.test(before) || new RegExp(` (duong|pho)${name}`).test(` ${part} `));
        if (!isStreet && (!LEAD_ONLY.test(before) || (e.houses && isCommune(name.trim(), e)))) return null;
        // "Nguyễn Đăng Đạo" không phải đường "Nguyễn Đăng"; "Cao Nguyên 1" không phải "Cao Nguyên 2".
        if (!areaNamed(after) && (!LEAD_FIRST.test(after) || (name !== names[0] && /^\d/.test(after)))) return null;
        const around = [after, ...parts.slice(i + 1).map((next) => next.part)].map(areaNamed);
        const named = around.filter((area) => area && area !== NOTHING);
        if (named.length) {
          const km = named[0].areas.has(e.area) ? 0 : Math.min(...anchorOf(named).map((point) => kmBetween(point, at || e)), Infinity);
          return km <= NEAR_KM ? km : null;
        }
        const sure = at ? at.off === 0 : !e.houses && e.key.length > 2 && list.every((other) => other === e || other.plain !== e.plain);
        return sure && around.every(Boolean) ? 0 : null;
      }
      return null;
    };
    const found = rank(text).slice(0, 30).map((match) => ({ ...match, km: fit(match) })).filter(({ km }) => km !== null);
    // Một đường đi qua nhiều phường: lấy khúc có đúng số nhà, rồi khúc có số gần đó, rồi khúc gần khu vực ghi trong địa chỉ.
    const order = ({ at }) => (!at ? 2 : at.off ? 1 : 0);
    const same = found.filter(({ e }) => e.plain === found[0].e.plain).sort((a, b) => order(a) - order(b) || a.km - b.km);
    if (!same.length || same.some(({ e }) => !e.houses && kmBetween(e, same[0].e) > SAME_KM)) return null;
    return describe(same[0]);
  };
}

let locator = null;
/** Đọc danh sách một lần cho cả lần chạy. Không đọc được tệp thì coi như không tìm thấy, vẫn còn Photon. */
function locateBundled(address) {
  locator ??= readFile(new URL('../../frontend/src/dispatch/places.json', import.meta.url), 'utf8')
    .then((text) => createLocator(createPlaces(JSON.parse(text)))).catch(() => () => null);
  return locator.then((locate) => locate(address));
}

/* ---------- Dịch vụ Photon ---------- */
let lastCall = 0;
async function photon(text, timeoutMs) {
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const url = `${PHOTON_URL}?${new URLSearchParams({ q: text, limit: '6', lang: 'default', bbox: BBOX.join(',') })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'GaoKinhBac-Shop/1.0 (delivery address lookup)', Accept: 'application/json' } });
  if (!res.ok) return [];
  return (await res.json()).features || [];
}

/** Tìm định vị cho địa chỉ; trả về { lat, lng, label, score } hoặc null (không ném lỗi). */
export async function geocodeAddress(address, { timeoutMs = 4000 } = {}) {
  if (process.env.GEO_RESOLVE === '0' || typeof fetch !== 'function') return null;
  const text = searchText(address);
  if (fold(text).length < 6) return null;
  const known = await locateBundled(address);
  if (known) return { lat: known.lat, lng: known.lng, label: [known.label, known.detail].join(', '), score: SURE_SCORE };
  try {
    let best = pickBest(await photon(text, timeoutMs), address);
    // Chưa khớp cả tên đường lẫn phường / số nhà: tìm thêm bằng bản rút gọn rồi lấy kết quả điểm cao hơn.
    if (!best || best.score < SURE_SCORE) {
      const short = simplifiedText(address);
      if (short !== text && fold(short).length >= 6) {
        const second = pickBest(await photon(short, timeoutMs), address);
        if (second && (!best || second.score > best.score)) best = second;
      }
    }
    return best;
  } catch {
    return null;
  }
}
