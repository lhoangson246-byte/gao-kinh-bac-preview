/**
 * Tìm tên đường, số nhà, thôn phố, chợ, trường, công ty… quanh Bắc Ninh cho ô tìm kiếm trên bản đồ (02/01/2027).
 * Tìm ngay trong trình duyệt trên tệp places.json (dựng bằng frontend/scripts/build-places.mjs) nên không phụ thuộc
 * dịch vụ nào và không gửi địa chỉ khách ra ngoài. Gõ không dấu, gõ dở chữ cuối, dán cả địa chỉ đều được.
 * Máy chủ cũng dùng bộ tìm này để tự dò vị trí cho đơn chưa có định vị (backend/src/geocode.js).
 */
const UNIT = 1e5;
const CENTER = { lat: 21.1639, lng: 106.0529 };   // trùng tên thì chỗ gần kho đứng trước
const HOUSE_NEAR = 50;   // không có đúng số nhà thì lấy số gần nhất, lệch tối đa từng này

/** Bỏ dấu, chữ thường, chỉ giữ chữ / số / khoảng trắng. */
export const fold = (text) => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
const wordsOf = (folded) => (folded ? folded.split(' ') : []);
/** Chữ có ở rất nhiều tên thì tính nhẹ: khớp "đường" không có nghĩa gì, khớp "Trãi" mới có. */
const COMMON = new Set('duong pho so nha ngo ngach hem phuong xa thon xom khu to dan tinh tp thanh huyen quan thi tran viet nam bac ninh giang cong ty tnhh co phan chung cu toa'.split(' '));
const weigh = (word) => (COMMON.has(word) ? 0.3 : /^\d/.test(word) ? 0.5 : 1);
const total = (words) => words.reduce((sum, word) => sum + weigh(word), 0);
/** Chữ viết tắt hay gặp: tên ghi kiểu nào cũng tìm được bằng kiểu kia. */
const SHORT = [['kcn', 'khu cong nghiep'], ['ccn', 'cum cong nghiep'], ['kdt', 'khu do thi'], ['ql', 'quoc lo'], ['tl', 'duong tinh'], ['dt', 'duong tinh'], ['bv', 'benh vien'], ['dh', 'dai hoc'],
  ['cd', 'cao dang'], ['thcs', 'trung hoc co so'], ['thpt', 'trung hoc pho thong'], ['ubnd', 'uy ban nhan dan'], ['nvh', 'nha van hoa']];
const LANE = / (ngo|ngach|hem) \d/;   // phải có số đi sau: bỏ dấu thì "ngõ" trùng với họ "Ngô"
/** Khoảng cách đường chim bay, đủ đúng trong một tỉnh. */
export const kmBetween = (a, b) => Math.hypot((a.lng - b.lng) * 103.8, (a.lat - b.lat) * 110.6);

/** Dựng bộ tìm từ nội dung places.json. */
export function createPlaces({ base, areas, streets, places }) {
  const spot = (x, y) => ({ lng: (base[0] + x) / UNIT, lat: (base[1] + y) / UNIT });
  /** road: đường đi qua nơi đó (với tên đường thì là chính nó); number: số nhà của nơi đó; houses: các số nhà trên đường. */
  const entry = ({ name, road, number = '', area, x, y, houses, big = false }) => {
    const point = spot(x, y);
    const plain = ` ${fold(name)} `;
    const words = wordsOf(plain.trim());
    const key = words.filter((word) => !COMMON.has(word));
    // "Phường Võ Cường" thuộc "Phường Võ Cường, Bắc Ninh": đừng ghi lặp.
    const more = [road === name ? '' : [number, road].filter(Boolean).join(' '), area.startsWith(`${name}, `) ? area.slice(name.length + 2) : area].filter(Boolean).join(', ');
    return {
      name, road, number, area, more, ...point, houses, big, plain, key: key.length ? key : words, rank: (houses ? 0.7 : big ? 0.6 : 0) - Math.min(kmBetween(point, CENTER), 40) / 15,
      // Kèm cách ghi tắt / ghi đủ của cả tên: " khu cong nghiep que vo  kcn que vo ".
      text: SHORT.reduce((all, [short, long]) => all + (plain.includes(` ${long} `) ? plain.replace(` ${long} `, ` ${short} `) : plain.includes(` ${short} `) ? plain.replace(` ${short} `, ` ${long} `) : ''), plain),
      context: ` ${fold(more)} `, exact: new Set(name.toLowerCase().split(/[\s,.()-]+/)),
    };
  };
  const list = [
    ...streets.map(([name, area, x, y, houses]) => entry({ name, road: name, area: areas[area], x, y, houses })),
    ...places.map(([name, area, x, y, big, street, number]) => entry({ name, road: streets[street]?.[0] ?? '', number, area: areas[area], x, y, big: big === 1 })),
  ];

  /** Nhà đúng số trên đường, không có thì số gần nhất: { number, lng, lat, off } hoặc null. */
  const house = (houses, number) => {
    let best = null;
    for (let i = 0; i < houses.length; i += 3) {
      const off = houses[i] === number ? 0 : Math.abs(parseInt(houses[i], 10) - parseInt(number, 10)) + 0.5;
      if (off <= HOUSE_NEAR && (!best || off < best.off)) best = { number: houses[i], off, ...spot(houses[i + 1], houses[i + 2]) };
    }
    return best;
  };

  /** Mọi mục khớp với chữ gõ, khớp nhất đứng đầu: [{ e: mục, at: số nhà tìm được hoặc null, score }]. */
  function rank(text) {
    const typed = text.normalize('NFC');
    const start = /^\s*(?:số\s*(?:nhà\s*)?)?(\d+[a-z]?)[\s,-]+(?=\S)/iu.exec(typed);
    const number = start?.[1].toUpperCase();
    const query = fold(start ? typed.slice(start[0].length) : typed).replace(/\b(ql|tl|dt)(?=\d)/g, '$1 ');
    if (query.length < 2) return [];
    const words = wordsOf(query);
    const last = words.length - 1;
    const meant = new Set(words);
    for (const [short, long] of SHORT) if (meant.has(short) || ` ${query} `.includes(` ${long} `)) for (const word of [short, ...wordsOf(long)]) meant.add(word);
    const whole = total(words);
    const inLane = LANE.test(` ${query} `);
    const accented = new Set(typed.toLowerCase().split(/[\s,.()-]+/).filter((word) => word && fold(word) !== word));
    const found = [];
    for (const e of list) {
      let score = e.rank;
      let missing = 0;
      let hit = false;
      for (let i = 0; i <= last; i++) {
        const sought = i === last ? ` ${words[i]}` : ` ${words[i]} `;   // chữ cuối có thể đang gõ dở
        if (e.text.includes(sought)) { score += 3 * weigh(words[i]); hit = true; }
        else if (e.context.includes(sought)) score += 1.5 * weigh(words[i]);
        else missing += weigh(words[i]);
      }
      if (!hit) continue;
      // Gõ dở tên thì gần như mọi chữ đã gõ phải khớp. Đã gõ đủ tên thì chữ thừa (phường cũ, chỉ dẫn…) không sao.
      const covered = e.key.filter((word) => meant.has(word) || word.startsWith(words[last])).length / e.key.length;
      if (missing > whole * 0.25 && covered < 1) continue;
      score += 2 * covered - 2 * missing;
      if (e.text.includes(` ${query}`)) score += 1;
      for (const word of accented) if (e.exact.has(word)) score += 0.4;
      // Gõ số nhà là muốn tìm nhà trên đường. Nhà trong ngõ thì số đó không phải số nhà ngoài đường lớn.
      const at = number && e.houses && (!inLane || LANE.test(e.plain)) ? house(e.houses, number) : null;
      if (number && e.houses) score += 2;
      if (at) score += at.off ? 1.5 - at.off / HOUSE_NEAR : 5;
      found.push({ e, at, score });
    }
    return found.sort((a, b) => b.score - a.score);
  }
  /** Chữ hiện ra và toạ độ của một mục tìm được. */
  const describe = ({ e, at }) => ({
    label: at && !at.off ? `${at.number} ${e.name}` : e.name, detail: [at?.off ? `gần số ${at.number}` : '', e.more].filter(Boolean).join(', '),
    lat: (at || e).lat, lng: (at || e).lng,
  });

  return {
    areas, list, rank, describe,
    /** Trả về tối đa `limit` kết quả [{ label, detail, lat, lng }], khớp nhất đứng đầu. */
    search(text, limit = 8) {
      const results = new Map();
      const found = rank(text);
      for (const match of found) {
        if (results.size === limit || match.score < found[0].score / 2) break;
        const result = describe(match);
        const same = `${result.label}|${result.detail}`;
        if (!results.has(same)) results.set(same, result);
      }
      return [...results.values()];
    },
  };
}

let loading = null;
/** Tải danh sách địa điểm (khoảng 220 KB đã nén) một lần cho cả lần mở trang. Hỏng mạng thì lần gọi sau tải lại. */
export function loadPlaces() {
  loading ??= import('./places.json?url')
    .then(({ default: url }) => fetch(url))
    .then((res) => { if (!res.ok) throw new Error(`Không tải được danh sách địa điểm (mã ${res.status}).`); return res.json(); })
    .then(createPlaces)
    .catch((err) => { loading = null; throw err; });
  return loading;
}
