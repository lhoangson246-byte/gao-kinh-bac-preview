/**
 * Hình vẽ cho trang đầu Bảng tin (14/12/2026). Dùng khi cửa hàng chưa tải ảnh thật lên; có ảnh thật thì ảnh thật thay thế.
 * Tất cả chỉ để trang trí (aria-hidden), chữ nội dung nằm ở HTML.
 */
const G = '#173d2c';
const G2 = '#2e6247';
const G3 = '#5d9270';
const GOLD = '#d9a73e';
const SKIN = '#f3c9a5';
const svg = (viewBox, children, props = {}) => <svg viewBox={viewBox} aria-hidden="true" focusable="false" {...props}>{children}</svg>;

/* ---------- Dải con số: nét vàng ---------- */
const STAT = {
  years: <><rect x="6" y="10" width="36" height="32" rx="4" /><path d="M6 19h36M15 6v8M33 6v8" /><path d="m24 23 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" /></>,
  partners: <><path d="M4 14l9-4 8 5 7-4 8 3 8 0M4 32h5l11 9c2 1.500 4 0 4-1.500 2 1.500 4.500 0 4.200-2 2 .8 4.200-.8 3.800-2.800 2 .4 3.600-1.200 3-3.200L27 21l-6 4c-2 1.200-5-1-3.500-3.200L24 14" /><path d="M44 31h-8" /></>,
  truck: <><path d="M3 12h25v23H3zM28 19h9l8 8v8H28z" /><circle cx="12" cy="37" r="4.500" fill={G} /><circle cx="36" cy="37" r="4.500" fill={G} /><path d="M7 18h10M7 23h6" /></>,
  clock: <><circle cx="24" cy="27" r="16" /><path d="M24 17v10l7 5M19 5h10M24 5v6M37 13l3-3" /></>,
  rice: <><path d="M6 24h36c0 9-6 16-13 17H19C12 40 6 33 6 24z" /><path d="M10 24c1-8 7-13 14-13s13 5 14 13M18 18l2 2M26 15l1 3M31 19l-2 2" /></>,
  star: <path d="m24 5 5.800 12 13.200 1.800-9.600 9.200 2.400 13.200L24 34.800 12.200 41.200 14.600 28 5 18.800 18.200 17z" />,
};
export const StatIcon = ({ name }) => svg('0 0 48 48', STAT[name] || STAT.star, { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'nl-stat-icon' });

/* ---------- Khách hàng chưa có logo ---------- */
const KIND = {
  school: <><path d="M8 54V30l24-12 24 12v24z" fill="#fff6dc" /><path d="M5 32 32 18l27 14-3 4-24-12L8 36z" fill={G2} /><path d="M32 18V7" stroke={G} strokeWidth="2" /><path d="M32 7h11l-3 3.500 3 3.500H32z" fill="#c8402f" /><rect x="27" y="42" width="10" height="12" fill={G} /><g fill={GOLD}><rect x="14" y="38" width="7" height="7" /><rect x="43" y="38" width="7" height="7" /></g><circle cx="32" cy="33" r="4" fill="#fff" stroke={G} strokeWidth="1.500" /></>,
  hotel: <><rect x="14" y="12" width="36" height="42" fill="#fff6dc" /><rect x="11" y="8" width="42" height="6" rx="1" fill={G2} /><g fill={GOLD}>{[19, 28.5, 38].flatMap((x) => [19, 27, 35].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="6" height="5" rx=".5" />))}</g><rect x="27" y="44" width="10" height="10" fill={G} /><path d="M22 44h20l3 3H19z" fill="#c8402f" /></>,
  restaurant: <><ellipse cx="32" cy="46" rx="24" ry="6" fill="#e8dcc0" /><path d="M14 32h36c0 10-8 16-18 16s-18-6-18-16z" fill={G2} /><path d="M16 32c2-9 8-13 16-13s14 4 16 13z" fill="#fff" stroke="#e8dcc0" /><path d="M24 13c-2-3 2-4 0-7M32 12c-2-3 2-4 0-7M40 13c-2-3 2-4 0-7" stroke={GOLD} strokeWidth="2" fill="none" strokeLinecap="round" /></>,
  company: <><path d="M8 54V32l12-8v8l12-8v8l12-8v8h12v22z" fill="#fff6dc" stroke="#e8dcc0" /><rect x="44" y="10" width="7" height="22" fill={G2} /><g fill={GOLD}><rect x="13" y="38" width="7" height="6" /><rect x="25" y="38" width="7" height="6" /><rect x="37" y="38" width="7" height="6" /></g><rect x="48" y="42" width="6" height="12" fill={G} /><path d="M6 54h52" stroke={G} strokeWidth="2" /></>,
  kitchen: <><rect x="12" y="26" width="40" height="24" rx="4" fill="#cfd8d2" /><rect x="8" y="30" width="48" height="4" rx="2" fill={G2} /><path d="M18 26c0-7 6-11 14-11s14 4 14 11z" fill="#e9efea" stroke="#b9c6bd" /><circle cx="32" cy="13" r="3" fill={GOLD} /><path d="M20 55h24" stroke="#c8402f" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 7" /></>,
  shop: <><rect x="10" y="26" width="44" height="28" fill="#fff6dc" /><path d="M8 14h48l3 12H5z" fill={G2} /><path d="M17 14h8l-1 12H14zM39 14h-8l1 12h10z" fill={GOLD} /><rect x="34" y="34" width="12" height="20" fill={G} /><rect x="15" y="34" width="14" height="11" fill="#cfe3d6" stroke={G2} /></>,
};
export const KindIcon = ({ kind }) => svg('0 0 64 64', KIND[kind] || KIND.company, { className: 'nl-kind' });

/* ---------- Bao gạo, xe tải dùng chung ---------- */
const Sack = ({ x, y, s = 1, fill = '#f7f2e6', band = G2, label = 'GẠO' }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M6 4c14 4 34 4 48 0 5 22 5 52 1 76-16 4-34 4-50 0C1 56 1 26 6 4z" fill={fill} stroke="#cfc4a8" strokeWidth="1.500" />
    <path d="M3 30c18 4 36 4 54 0v26c-18 4-36 4-54 0z" fill={band} />
    <path d="M6 4c14 4 34 4 48 0l-3-5c-14 4-28 4-42 0z" fill="#e6dcc2" />
    <text x="30" y="49" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">{label}</text>
  </g>
);
const FlatSack = ({ x, y, w = 70, fill = '#f4eedf' }) => <g><rect x={x} y={y} width={w} height="18" rx="8" fill={fill} stroke="#d2c7aa" /><path d={`M${x + w * 0.36} ${y + 1}v16M${x + w * 0.64} ${y + 1}v16`} stroke={G3} strokeWidth="3" opacity=".55" /></g>;
const Truck = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="0" y="0" width="150" height="82" rx="4" fill="#fbfaf5" stroke="#c9cfc8" strokeWidth="2" />
    <rect x="0" y="52" width="150" height="12" fill={GOLD} /><rect x="0" y="64" width="150" height="18" fill={G2} />
    <text x="75" y="35" textAnchor="middle" fontSize="18" fontWeight="800" fill={G} fontFamily="system-ui, sans-serif">GẠO KINH BẮC</text>
    <path d="M152 24h32c5 0 8 2 10 7l10 26v25h-52z" fill="#fff" stroke="#c9cfc8" strokeWidth="2" /><path d="M160 31h22c3 0 5 2 6 4l7 19h-35z" fill="#bcd9e2" />
    <rect x="0" y="82" width="206" height="7" fill="#3a4540" />
    {[34, 172].map((cx) => <g key={cx}><circle cx={cx} cy="90" r="16" fill="#2b332f" /><circle cx={cx} cy="90" r="7" fill="#cfd6d1" /></g>)}
    <circle cx="201" cy="68" r="4" fill={GOLD} />
  </g>
);
const Stalk = ({ x, y, s = 1, flip = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s * flip} ${s})`}>
    <path d="M0 0C4-60 10-105 46-140" stroke="#8a9a3c" strokeWidth="3.500" fill="none" />
    <path d="M2-18C-14-50-34-66-52-72-34-84-8-60 4-34z" fill={G3} /><path d="M4-30c12-34 30-48 50-52C44-60 26-40 6-22z" fill="#7ba35a" />
    {[[14, -84, 62], [20, -96, 40], [24, -106, 70], [31, -116, 42], [35, -124, 74], [42, -132, 48], [49, -139, 76], [55, -143, 96]].map(([cx, cy, r], i) => <ellipse key={i} cx={cx} cy={cy} rx="10" ry="4.500" transform={`rotate(${-r} ${cx} ${cy})`} fill={i % 2 ? '#e8bb55' : GOLD} stroke="#b98522" strokeWidth=".8" />)}
  </g>
);
const Person = ({ x, y, s = 1, shirt = G2, carry = false }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M10 62h9l1 36h-10zM23 62h9l2 36H24z" fill="#3b4b58" /><path d="M8 98h13v5H8zM23 98h13v5H23z" fill="#2b332f" />
    <path d="M8 30c8-5 18-5 26 0l2 35H7z" fill={shirt} />
    {carry ? <path d="M9 33 2 14M33 33l8-19" stroke={shirt} strokeWidth="8" strokeLinecap="round" /> : <path d="M9 34 0 56M33 34l9 20" stroke={shirt} strokeWidth="8" strokeLinecap="round" />}
    <circle cx="21" cy="17" r="10" fill={SKIN} /><path d="M10 15c0-9 22-9 22 0l6 1c-9 3-20 2-28 0z" fill={GOLD} />
    <path d="M17 21c2 2 6 2 8 0" stroke="#8a4b2d" strokeWidth="1.500" fill="none" strokeLinecap="round" /><circle cx="17.500" cy="17.500" r="1.100" fill="#333" /><circle cx="24.500" cy="17.500" r="1.100" fill="#333" />
    {carry && <g><rect x="-14" y="-12" width="70" height="20" rx="9" fill="#f7f2e6" stroke="#cfc4a8" strokeWidth="1.500" /><path d="M10-11v18M32-11v18" stroke={G3} strokeWidth="4" opacity=".6" /></g>}
  </g>
);

/** Kho gạo, xe tải và đồng lúa — ảnh đầu trang mặc định. */
export function HeroArt() {
  return svg('0 0 640 470', (
    <>
      <defs>
        <linearGradient id="nl-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a9d3e6" /><stop offset="1" stopColor="#fdf3d7" /></linearGradient>
        <linearGradient id="nl-field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e3bd4f" /><stop offset="1" stopColor="#9db24a" /></linearGradient>
      </defs>
      <rect width="640" height="470" fill="url(#nl-sky)" />
      <circle cx="560" cy="78" r="30" fill="#fff3c4" /><g fill="#fff" opacity=".85"><ellipse cx="450" cy="62" rx="44" ry="11" /><ellipse cx="480" cy="52" rx="28" ry="12" /><ellipse cx="90" cy="44" rx="40" ry="9" /></g>
      <path d="M380 208c50-40 90-30 130-14s90-30 130-8v60H380z" fill="#a9c7a0" />
      <path d="M0 214h640v140H0z" fill="url(#nl-field)" />
      <g stroke="#c79a35" strokeWidth="2" opacity=".5">{[226, 240, 258, 280].map((y) => <path key={y} d={`M430 ${y}h210`} strokeDasharray="5 5" />)}</g>
      <path d="M30 116 236 62l222 54v182H30z" fill="#3f7a5a" /><g stroke="#336549" strokeWidth="2">{Array.from({ length: 20 }, (_, i) => <path key={i} d={`M${46 + i * 21} 112v186`} />)}</g>
      <path d="M14 122 236 58l238 64v14L236 74 14 136z" fill={G} />
      <rect x="132" y="90" width="208" height="32" rx="5" fill="#fffdf8" stroke={GOLD} strokeWidth="2" /><text x="236" y="112" textAnchor="middle" fontSize="18" fontWeight="800" fill={G} fontFamily="system-ui, sans-serif">KHO GẠO KINH BẮC</text>
      <rect x="70" y="150" width="170" height="148" fill="#22382d" /><rect x="64" y="142" width="182" height="10" fill={GOLD} />
      {[0, 1, 2, 3, 4, 5].map((r) => [0, 1].map((c) => <FlatSack key={`${r}-${c}`} x={78 + c * 78} y={276 - r * 19} w={74} />))}
      <path d="M0 296h640v174H0z" fill="#d9cfb8" /><path d="M0 296h640v10H0z" fill="#c5b99c" />
      <Truck x={262} y={196} s={1.08} />
      <Person x={196} y={206} s={1.02} carry /><Person x={128} y={212} s={1} shirt="#356f52" />
      <path d="M300 372h340v98H270z" fill="#a9793f" /><g stroke="#8d622f" strokeWidth="2">{[392, 414, 440].map((y) => <path key={y} d={`M290 ${y}h350`} />)}</g>
      {[0, 1, 2].map((r) => <FlatSack key={r} x={352} y={392 - r * 19} w={92} />)}
      <Sack x={430} y={316} s={1.28} /><Sack x={516} y={322} s={1.28} band="#b9452f" label="ST25" fill="#fff8e8" />
      <Stalk x={40} y={470} s={1.25} /><Stalk x={86} y={476} s={1.05} /><Stalk x={150} y={474} s={1.15} flip={-1} /><Stalk x={612} y={478} s={0.8} flip={-1} />
    </>
  ), { preserveAspectRatio: 'xMidYMid slice', className: 'nl-art' });
}

/* ---------- Nhóm gạo chuyên dụng ---------- */
const SECTOR = {
  restaurant: (
    <>
      <rect width="360" height="200" fill="#f3e3c3" /><rect y="128" width="360" height="72" fill="#9b6a3a" /><path d="M0 128h360v6H0z" fill="#7f5429" />
      <g opacity=".9"><path d="M60 0v34M300 0v34" stroke={G} strokeWidth="2" /><path d="M42 50c2-12 10-16 18-16s16 4 18 16zM282 50c2-12 10-16 18-16s16 4 18 16z" fill={G2} /><g fill="#ffe39a"><circle cx="60" cy="52" r="5" /><circle cx="300" cy="52" r="5" /></g></g>
      <path d="M128 104h104c0 34-22 54-52 54s-52-20-52-54z" fill="#27332d" /><path d="M134 104c4-30 22-44 46-44s42 14 46 44z" fill="#fff" /><g fill="#efe9da">{[[160, 84], [176, 74], [194, 82], [206, 94], [150, 96], [184, 94]].map(([x, y]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx="6" ry="2.500" transform={`rotate(${x % 50} ${x} ${y})`} />)}</g>
      <path d="M166 48c-5-7 4-10 0-18M182 46c-5-7 4-10 0-18M198 48c-5-7 4-10 0-18" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".8" />
      <ellipse cx="64" cy="150" rx="46" ry="16" fill="#fff" /><ellipse cx="64" cy="147" rx="32" ry="10" fill="#b9452f" /><g fill={G3}><circle cx="50" cy="144" r="5" /><circle cx="70" cy="148" r="5" /><circle cx="82" cy="143" r="4" /></g>
      <ellipse cx="298" cy="152" rx="44" ry="15" fill="#fff" /><ellipse cx="298" cy="149" rx="31" ry="9" fill="#6fa24d" /><g fill={GOLD}><circle cx="288" cy="147" r="4" /><circle cx="306" cy="150" r="4" /></g><path d="m238 176 78-20M240 182l80-18" stroke="#5d3b1b" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  charity: (
    <>
      <rect width="360" height="200" fill="#e4ecdf" /><rect y="152" width="360" height="48" fill="#cdbf9e" />
      {[0, 1, 2, 3, 4].map((r) => [0, 1, 2].map((c) => <FlatSack key={`${r}${c}`} x={22 + c * 72 + (r % 2) * 8} y={142 - r * 19} w={70} />))}
      <Sack x={214} y={84} s={0.95} band="#b9452f" /><Sack x={276} y={88} s={0.95} />
      <g transform="translate(150 22)"><path d="M30 46C6 30 0 20 6 10c6-9 18-7 24 3 6-10 18-12 24-3 6 10 0 20-24 36z" fill="#c8402f" /><path d="M14 14c2-4 7-5 11-2" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" /></g>
      <path d="M243 96l-12-12 12-2 4 10 4-10 12 2-12 12z" fill={GOLD} />
    </>
  ),
  industrial: (
    <>
      <rect width="360" height="200" fill="#dde6e2" /><rect x="196" y="28" width="164" height="112" fill="#f7faf8" /><g fill="#b9c8c0"><rect x="206" y="40" width="64" height="8" /><rect x="282" y="40" width="64" height="8" /></g>
      <path d="M214 96h52v30h-52zM284 92h56v34h-56z" fill="#c5d0ca" /><path d="M210 92h60v6h-60zM280 88h64v6h-64z" fill={G2} /><path d="M232 80c-4-6 3-8 0-15M248 80c-4-6 3-8 0-15M304 76c-4-6 3-8 0-15M322 76c-4-6 3-8 0-15" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="200" y="126" width="156" height="14" fill="#93a59b" /><rect y="152" width="360" height="48" fill="#b7c0b8" /><Truck x={14} y={58} s={0.96} /><Person x={252} y={74} s={0.98} shirt="#fff" /><FlatSack x={290} y={158} w={62} /><FlatSack x={294} y={140} w={54} />
    </>
  ),
  shop: (
    <>
      <rect width="360" height="200" fill="#f3e3c3" /><rect x="50" y="62" width="260" height="104" fill="#fffaf0" /><path d="M40 30h280l16 36H24z" fill={G2} /><g fill={GOLD}><path d="M82 30h44l-6 36H70zM170 30h44l4 36h-54zM258 30h42l14 36h-50z" /></g>
      <rect y="166" width="360" height="34" fill="#cdbf9e" />{[0, 1, 2].map((r) => <FlatSack key={r} x={70} y={148 - r * 19} w={84} />)}<Sack x={176} y={88} s={0.92} /><Sack x={240} y={88} s={0.92} band="#b9452f" label="ST25" />
    </>
  ),
};
export const SectorArt = ({ name }) => svg('0 0 360 200', SECTOR[name] || SECTOR.shop, { preserveAspectRatio: 'xMidYMid slice', className: 'nl-art' });

/* ---------- Lý do ---------- */
const REASON = {
  quote: <><path d="M30 92c0-20 12-28 28-28s28 8 28 28z" fill={G2} /><path d="m50 64 8 12 8-12z" fill="#fff" /><circle cx="58" cy="46" r="15" fill={SKIN} /><path d="M42 48c-3-22 35-24 32-2-6-2-10-6-12-10-4 6-12 10-20 12z" fill="#3a2a20" /><path d="M41 46c-5 1-5 9 0 10" stroke={GOLD} strokeWidth="3" fill="none" /><path d="M41 56c2 5 6 6 10 6" stroke={GOLD} strokeWidth="2" fill="none" /><circle cx="106" cy="42" r="21" fill="#fff" stroke={GOLD} strokeWidth="5" /><path d="M106 30v12l8 6M106 15v-5M100 9h12" stroke={G} strokeWidth="3.500" fill="none" strokeLinecap="round" /><path d="M72 92V74h36v18z" fill="#c9d5cf" /><path d="M66 92h48v5H66z" fill="#93a59b" /></>,
  truck: <><circle cx="112" cy="30" r="11" fill="#ffe39a" /><path d="M10 70h22M4 60h20M14 50h14" stroke={GOLD} strokeWidth="4" strokeLinecap="round" /><Truck x={30} y={34} s={0.5} /><path d="M14 90h118" stroke="#cdbf9e" strokeWidth="4" strokeLinecap="round" /></>,
  carry: <><ellipse cx="72" cy="94" rx="40" ry="5" fill="#e8dcc0" /><Person x={52} y={18} s={0.74} carry /><FlatSack x={94} y={76} w={38} /><FlatSack x={10} y={76} w={38} /></>,
  phone: <><rect x="46" y="10" width="46" height="82" rx="8" fill="#27332d" /><rect x="50" y="17" width="38" height="66" rx="3" fill="#fffdf8" /><rect x="55" y="22" width="28" height="20" rx="3" fill="#e6efe8" /><g transform="translate(62 23) scale(.23)"><Sack x={0} y={0} /></g><path d="M55 48h28M55 54h18" stroke="#b9c6bd" strokeWidth="3" strokeLinecap="round" /><rect x="55" y="64" width="28" height="11" rx="5" fill={GOLD} /><path d="M98 26h30v22h-17l-8 8v-8h-5z" fill={G2} /><path d="m106 37 5 5 9-10" stroke="#fff" strokeWidth="3.500" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M78 97c-2-12-2-20 5-20s6 8 6 8 10-2 13 4c2 4 1 8 1 11z" fill={SKIN} /></>,
  handshake: <><rect x="48" y="6" width="44" height="50" rx="4" fill="#fff" stroke="#d5dcd7" strokeWidth="2" /><path d="M56 17h28M56 25h28M56 33h16" stroke="#b9c6bd" strokeWidth="3" strokeLinecap="round" /><circle cx="82" cy="42" r="7" fill={GOLD} /><path d="m79 42 2.500 2.500 4-5" stroke="#fff" strokeWidth="2" fill="none" /><path d="M6 58l22-6 12 26-20 12z" fill={G2} /><path d="M134 58l-22-6-12 26 20 12z" fill="#3b4b58" /><path d="M32 60c10-6 18-4 26-1 8-4 22-4 34 2l10 16-8 8-30 12c-4 1-8-1-12-4L36 78z" fill={SKIN} /><path d="m58 59-8 12c4 5 10 3 14-2l22 18M72 90l-8-8M82 88l-10-9" stroke="#c98f63" strokeWidth="2.500" fill="none" strokeLinecap="round" /></>,
  rice: <><g transform="translate(40 8)"><Sack x={0} y={0} s={1.020} /></g><Stalk x={112} y={94} s={0.55} /><Stalk x={30} y={94} s={0.5} flip={-1} /></>,
};
export const ReasonArt = ({ name }) => svg('0 0 140 100', REASON[name] || REASON.rice, { className: 'nl-reason-art' });
