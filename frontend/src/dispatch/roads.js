/**
 * Tìm đường đi xe máy trên mạng đường thật quanh Bắc Ninh (02/01/2027), chạy ngay trong trình duyệt nên không gửi vị
 * trí khách cho dịch vụ chỉ đường nào. Dữ liệu là roads.json, dựng bằng frontend/scripts/build-roads.mjs.
 *
 * Kết quả là đường nhanh nhất theo loại đường, có tính đường một chiều. KHÔNG biết tắc đường, biển cấm rẽ, đường đang
 * sửa. Điểm ở xa mọi con đường có trong tệp thì trả về đường chim bay, kèm exact = false và không có số phút.
 */

/** Tốc độ trung bình của xe máy (km/h) theo mã loại đường trong tệp (xem KIND trong build-roads.mjs). */
const KMH = [0, 40, 32, 30, 26, 18, 12];
const TOP_KMH = Math.max(...KMH);
const ACCESS_KMH = 8;      // quãng từ mặt đường vào tới nhà khách
const MAX_ACCESS_M = 1500; // xa đường hơn mức này thì coi như ngoài vùng có dữ liệu
const CACHE_SIZE = 500;
// Toạ độ trong tệp là số nguyên 1/100.000 độ. Đổi ra mét quanh vĩ độ 21,2° (sai dưới 0,5% trong cả vùng).
const UNIT = 1e5;
const MX = (111320 * Math.cos((21.2 * Math.PI) / 180)) / UNIT;
const MY = 110570 / UNIT;

/** Hàng đợi ưu tiên (đống nhị phân): lấy ra nút có điểm nhỏ nhất. */
function createQueue() {
  const keys = [];
  const values = [];
  const swap = (i, j) => { [keys[i], keys[j]] = [keys[j], keys[i]]; [values[i], values[j]] = [values[j], values[i]]; };
  return {
    get size() { return keys.length; },
    push(key, value) {
      let i = keys.push(key) - 1;
      values.push(value);
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (keys[parent] <= keys[i]) break;
        swap(i, parent);
        i = parent;
      }
    },
    pop() {
      swap(0, keys.length - 1);
      const top = [keys.pop(), values.pop()];
      let i = 0;
      for (;;) {
        let least = i;
        for (const child of [2 * i + 1, 2 * i + 2]) if (child < keys.length && keys[child] < keys[least]) least = child;
        if (least === i) return top;
        swap(i, least);
        i = least;
      }
    },
  };
}

/** Dựng bộ tìm đường từ nội dung roads.json. */
export function createRoads({ nodes, edges }) {
  const count = nodes.length / 2;
  const X = new Float64Array(count);
  const Y = new Float64Array(count);
  for (let i = 0, x = 0, y = 0; i < count; i++) {
    x += nodes[2 * i]; y += nodes[2 * i + 1];
    X[i] = x; Y[i] = y;
  }
  // Mỗi cạnh nối nút from → to; line là các điểm của cạnh theo chiều đó, gồm cả hai đầu: [x0, y0, x1, y1…].
  const from = [];
  const to = [];
  const speed = [];    // mét / giây
  const oneway = [];
  const line = [];
  const length = [];   // mét
  for (let i = 0, a = 0; i < edges.length;) {
    a += edges[i];
    const b = a + edges[i + 1];
    const code = edges[i + 2];
    const middle = edges[i + 3];
    i += 4;
    let x = X[a];
    let y = Y[a];
    const points = [x, y];
    for (let k = 0; k < middle; k++, i += 2) { x += edges[i]; y += edges[i + 1]; points.push(x, y); }
    points.push(X[b], Y[b]);
    let metres = 0;
    for (let k = 2; k < points.length; k += 2) metres += Math.hypot((points[k] - points[k - 2]) * MX, (points[k + 1] - points[k - 1]) * MY);
    from.push(a); to.push(b); speed.push(KMH[code >> 1] / 3.6); oneway.push((code & 1) === 1); line.push(points); length.push(metres);
  }
  const exits = Array.from({ length: count }, () => []);   // nút → các cạnh đi ra được
  for (let e = 0; e < from.length; e++) {
    exits[from[e]].push(e);
    if (!oneway[e]) exits[to[e]].push(e);
  }

  /** Chỗ gần nhất trên mạng đường: cạnh, cách đầu cạnh bao nhiêu mét, và cách điểm đã cho bao nhiêu mét. */
  function snap(p) {
    const px = p.lng * UNIT;
    const py = p.lat * UNIT;
    let best = { off: Infinity };
    for (let e = 0; e < line.length; e++) {
      // Đầu cạnh xa hơn cả chỗ gần nhất đã thấy cộng chiều dài cạnh: cạnh này không thể gần hơn, khỏi tính.
      const reach = best.off + length[e];
      if (Math.abs(X[from[e]] - px) * MX > reach || Math.abs(Y[from[e]] - py) * MY > reach) continue;
      const points = line[e];
      let before = 0;
      for (let k = 2; k < points.length; k += 2) {
        const dx = (points[k] - points[k - 2]) * MX;
        const dy = (points[k + 1] - points[k - 1]) * MY;
        const ex = (px - points[k - 2]) * MX;
        const ey = (py - points[k - 1]) * MY;
        const size = Math.hypot(dx, dy);
        const t = size ? Math.max(0, Math.min(1, (ex * dx + ey * dy) / (size * size))) : 0;
        const off = Math.hypot(ex - t * dx, ey - t * dy);
        if (off < best.off) best = { off, edge: e, along: before + t * size, x: points[k - 2] + (t * dx) / MX, y: points[k - 1] + (t * dy) / MY };
        before += size;
      }
    }
    return best;
  }

  /** Các điểm dọc cạnh `e`, từ mét thứ `start` tới mét thứ `end` (start > end là đi ngược). */
  function piece(e, start, end) {
    const points = line[e];
    const low = Math.min(start, end);
    const high = Math.max(start, end);
    const out = [];
    let before = 0;
    for (let k = 2; k < points.length; k += 2) {
      const size = Math.hypot((points[k] - points[k - 2]) * MX, (points[k + 1] - points[k - 1]) * MY);
      const at = (metre) => { const t = size ? (metre - before) / size : 0; return [points[k - 2] + (points[k] - points[k - 2]) * t, points[k - 1] + (points[k + 1] - points[k - 1]) * t]; };
      if (before <= high && before + size >= low) {
        if (!out.length) out.push(at(Math.max(low, before)));
        out.push(at(Math.min(high, before + size)));
      }
      before += size;
    }
    return start > end ? out.reverse() : out;
  }

  const straight = (a, b) => ({
    points: [[a.lng, a.lat], [b.lng, b.lat]],
    km: Math.hypot((a.lng - b.lng) * UNIT * MX, (a.lat - b.lat) * UNIT * MY) / 1000, minutes: null, exact: false,
  });

  /** Đường nhanh nhất giữa hai điểm (A*: ưu tiên nút có giờ đã đi + giờ tối thiểu còn lại nhỏ nhất). */
  function search(a, b) {
    const start = snap(a);
    const end = snap(b);
    if (!(start.off <= MAX_ACCESS_M && end.off <= MAX_ACCESS_M)) return straight(a, b);
    const atLeast = (node) => Math.hypot((X[node] - end.x) * MX, (Y[node] - end.y) * MY) / (TOP_KMH / 3.6);
    const seconds = new Float64Array(count).fill(Infinity);
    const via = new Int32Array(count).fill(-1);   // cạnh vừa đi để tới nút; -1 là từ điểm xuất phát
    const queue = createQueue();
    const reach = (node, time, edge) => {
      if (time >= seconds[node]) return;
      seconds[node] = time;
      via[node] = edge;
      queue.push(time + atLeast(node), node);
    };
    reach(to[start.edge], (length[start.edge] - start.along) / speed[start.edge], -1);
    if (!oneway[start.edge]) reach(from[start.edge], start.along / speed[start.edge], -1);
    // Giờ đi nốt từ hai đầu của cạnh có điểm đến.
    const finish = new Map([[from[end.edge], end.along / speed[end.edge]]]);
    if (!oneway[end.edge]) finish.set(to[end.edge], Math.min(finish.get(to[end.edge]) ?? Infinity, (length[end.edge] - end.along) / speed[end.edge]));
    let best = Infinity;
    let last = -1;       // nút cuối trước khi vào cạnh có điểm đến; -1 là đi thẳng trên cùng một cạnh
    if (start.edge === end.edge && (end.along >= start.along || !oneway[start.edge])) best = Math.abs(end.along - start.along) / speed[start.edge];
    while (queue.size) {
      const [score, node] = queue.pop();
      if (score >= best) break;
      if (score > seconds[node] + atLeast(node) + 1e-9) continue;   // bản cũ, đã có đường nhanh hơn tới nút này
      if (finish.has(node) && seconds[node] + finish.get(node) < best) { best = seconds[node] + finish.get(node); last = node; }
      for (const e of exits[node]) reach(from[e] === node ? to[e] : from[e], seconds[node] + length[e] / speed[e], e);
    }
    if (best === Infinity) return straight(a, b);

    // Lần ngược từ điểm đến về điểm xuất phát rồi nối các đoạn lại.
    const parts = [];
    let metres = start.off + end.off;
    const add = (e, p, q) => { parts.push(piece(e, p, q)); metres += Math.abs(p - q); };
    if (last === -1) add(start.edge, start.along, end.along);
    else {
      // Cạnh cuối có thể vào được từ cả hai đầu (đường vòng khép kín): lấy đầu nhanh hơn, giống lúc tính giờ.
      const forward = from[end.edge] === last && end.along / speed[end.edge] <= finish.get(last) + 1e-9;
      add(end.edge, forward ? 0 : length[end.edge], end.along);
      let node = last;
      while (via[node] !== -1) {
        const e = via[node];
        const ahead = to[e] === node && !(from[e] === node);
        add(e, ahead ? 0 : length[e], ahead ? length[e] : 0);
        node = ahead ? from[e] : to[e];
      }
      const ahead = to[start.edge] === node && Math.abs((length[start.edge] - start.along) / speed[start.edge] - seconds[node]) < 1e-6;
      add(start.edge, start.along, ahead ? length[start.edge] : 0);
    }
    const points = [[a.lng, a.lat]];
    for (const part of parts.reverse()) for (const [x, y] of part) {
      const [lng, lat] = points[points.length - 1];
      if (Math.abs(x / UNIT - lng) > 1e-6 || Math.abs(y / UNIT - lat) > 1e-6) points.push([x / UNIT, y / UNIT]);
    }
    points.push([b.lng, b.lat]);
    return { points, km: metres / 1000, minutes: (best + (start.off + end.off) / (ACCESS_KMH / 3.6)) / 60, exact: true };
  }

  const cache = new Map();
  /** Đường đi giữa hai điểm { lat, lng } → { points: [[lng, lat]…], km, minutes, exact }. */
  function leg(a, b) {
    const key = [a.lat, a.lng, b.lat, b.lng].map((v) => v.toFixed(5)).join();
    if (!cache.has(key)) {
      if (cache.size >= CACHE_SIZE) cache.clear();
      cache.set(key, search(a, b));
    }
    return cache.get(key);
  }
  /** Đường đi lần lượt qua nhiều điểm. */
  function through(stops) {
    const legs = stops.slice(1).map((stop, i) => leg(stops[i], stop));
    const exact = legs.every((l) => l.exact);
    return {
      points: legs.flatMap((l, i) => (i ? l.points.slice(1) : l.points)),
      km: legs.reduce((sum, l) => sum + l.km, 0), minutes: exact ? legs.reduce((sum, l) => sum + l.minutes, 0) : null, exact,
    };
  }
  return { leg, through };
}

let loading = null;
/** Tải mạng đường (khoảng 410 KB đã nén) một lần cho cả lần mở trang. Hỏng mạng thì lần gọi sau tải lại. */
export function loadRoads() {
  loading ??= import('./roads.json?url')
    .then(({ default: url }) => fetch(url))
    .then((res) => { if (!res.ok) throw new Error(`Không tải được mạng đường (mã ${res.status}).`); return res.json(); })
    .then(createRoads)
    .catch((err) => { loading = null; throw err; });
  return loading;
}
