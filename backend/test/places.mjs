// Ô tìm kiếm trên bản đồ điều phối và bộ tự dò vị trí từ địa chỉ viết tay (02/01/2027). Không gọi ra mạng.
// Cách chạy: node test/places.mjs
import { readFile } from 'node:fs/promises';
import { createPlaces } from '../../frontend/src/dispatch/places.js';
import { createLocator } from '../src/geocode.js';

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? `  — ${extra}` : ''}`);
const data = JSON.parse(await readFile(new URL('../../frontend/src/dispatch/places.json', import.meta.url), 'utf8'));
const places = createPlaces(data);
const locate = createLocator(places);
const show = (r) => (r ? `${r.label} · ${r.detail}` : 'không có');
const near = (r, lat, lng, km = 0.3) => !!r && Math.hypot((r.lat - lat) * 110.6, (r.lng - lng) * 103.8) < km;

/* ---------- Ô tìm kiếm ---------- */
const first = (text) => places.search(text)[0];
for (const [text, label, detail] of [
  ['241 nguyễn trãi', '241 Đường Nguyễn Trãi', 'Võ Cường'],
  ['241 nguyen trai', '241 Đường Nguyễn Trãi', 'Võ Cường'],
  ['Số nhà 48, đường Nguyễn Gia Thiều', '48 Đường Nguyễn Gia Thiều', 'Kinh Bắc'],
  ['8 ngô gia tự', '8 Đường Ngô Gia Tự', 'Vũ Ninh'],
  ['số 46 Nguyễn Đăng Đạo', 'Đường Nguyễn Đăng Đạo', 'gần số 45'],
  ['5 ngõ 314 nguyễn trãi', 'Ngõ 314 Đường Nguyễn Trãi', 'Võ Cường'],
  ['545 Hàn Thuyên, Suối Hoa', '545 Đường Hàn Thuyên', 'Kinh Bắc'],
  ['kcn que vo', 'Khu công nghiệp Quế Võ', ''],
  ['ql18', 'Quốc lộ 18', ''],
  ['chợ đọ', 'Chợ Đọ', ''],
]) {
  const r = first(text);
  check(`Tìm "${text}" → ${label}`, !!r && r.label.startsWith(label) && r.detail.includes(detail), show(r));
}
const typing = ['ng', 'nguyen t', 'nguyen tra', 'nguyen trai', 'nguyen trai v', 'nguyen trai vo cuong'].map((text) => places.search(text));
check('Gõ tới đâu có gợi ý tới đó', typing.every((list) => list.length > 0) && [typing[3], typing[5]].every(([r]) => r.label === 'Đường Nguyễn Trãi'), typing.map(([r]) => show(r)).join(' | '));
check('Gõ linh tinh, gõ trống: không có gợi ý, không lỗi', ['', ' ', 'a', '???', 'qwzxj plmk', '.*[(\\'].every((text) => places.search(text).length === 0),
  ['', ' ', 'a', '???', 'qwzxj plmk', '.*[(\\'].map((text) => `${text}: ${places.search(text).length}`).join(', '));
const many = places.search('nguyễn');
check('Tối đa 8 gợi ý, không trùng nhau, đủ tên và toạ độ trong vùng', many.length === 8 && new Set(many.map(show)).size === 8
  && many.every((r) => r.label && r.detail && r.lat > 20.9 && r.lat < 21.5 && r.lng > 105.8 && r.lng < 106.6) && places.search('nguyễn', 3).length === 3);
const started = performance.now();
for (let i = 0; i < 20; i++) places.search('số 75 phố nguyễn gia thiều phường suối hoa thành phố bắc ninh');
check('Gõ địa chỉ dài vẫn ra ngay (dưới 0,2 giây mỗi lần)', (performance.now() - started) / 20 < 200);

/* ---------- Tự dò địa chỉ viết tay: chắc thì trả lời, không chắc thì thôi ---------- */
for (const [address, lat, lng, km] of [
  ['241 đường Nguyễn Trãi, Võ Cường, Bắc Ninh', 21.1732, 106.0619],
  ['241 nguyen trai, vo cuong', 21.1732, 106.0619],
  ['241 Nguyễn Trãi Võ Cường Bắc Ninh', 21.1732, 106.0619],
  ['48 nguyễn gia thiều, bắc ninh', 21.1861, 106.0724],
  ['Số 75 Phố Nguyễn Gia Thiều P. Suối Hoa TP Bắc Ninh', 21.1855, 106.0722],
  ['Số 5 đường Vũ Ninh, phường Vũ Ninh', 21.1882, 106.0850],
  ['Số 1 đường Kinh Dương Vương, phường Vũ Ninh', 21.1837, 106.0807],
  ['12 Trần Hưng Đạo, Phố Mới, Quế Võ', 21.1539, 106.1470],        // không phải Trần Hưng Đạo ở thành phố
  ['Đường Nguyễn Cao, Ninh Xá, Bắc Ninh', 21.1771, 106.0631, 1],
  ['Nguyễn Trãi, khu 5, Võ Cường', 21.1683, 106.0640, 1],
  ['chung cư cao nguyên - võ cường - bắc ninh', 21.1675, 106.0483],
  ['nhà B2, chung cư Cao Nguyên, Võ Cường', 21.1675, 106.0483],
  ['Chung cư Hoà Long Kinh Bắc', 21.1970, 106.0645],                // "Hoà" và "Hòa" là một
  ['thôn Đa Cấu, Nam Sơn, Quế Võ', 21.1420, 106.1186],              // không phải đường Đa Cấu
  ['khu phố Đa Cấu, Nam Sơn', 21.1420, 106.1186],
  ['Thôn Dương Húc, Đại Đồng, Tiên Du', 21.0963, 105.9864, 1],
  ['chợ Đọ, Vũ Ninh', 21.1764, 106.0608],
]) check(`Dò được "${address}"`, near(locate(address), lat, lng, km), show(locate(address)));
for (const [address, why] of [
  ['Nguyễn Trãi', 'nhiều nơi có đường này'],
  ['241 Nguyễn Trãi, Từ Sơn', 'số 241 ở Võ Cường, không phải Từ Sơn'],
  ['12 Trần Hưng Đạo, Bắc Giang', 'số 12 ở Bắc Ninh'],
  ['Số 5 Nguyễn Trãi, Thanh Xuân, Hà Nội', 'ngoài tỉnh'],
  ['99 Nguyễn Trãi, Hải Dương', 'ngoài tỉnh'],
  ['Số 12 Nguyễn Trãi, Tiên Du', 'khác huyện'],
  ['77 Quang Trung, Ninh Xá', 'Quang Trung cũng là tên xã ở xa'],
  ['Phố Viềng, Đồng Kỵ, Từ Sơn', 'không có trên bản đồ'],
  ['Trường THPT Hàn Thuyên, Kinh Bắc', 'trường, không phải đường Hàn Thuyên'],
  ['chung cư cao nguyên 1, võ cường', 'bản đồ chỉ có toà số 2'],
  ['Thôn Phù Lãng, Phù Lãng, Quế Võ', 'bản đồ chỉ có Phù Lang, xã khác'],
  ['Công ty Đại Đồng Tiến, Quế Võ', 'không phải Đại Đồng'],
  ['Đình Bảng, Từ Sơn', 'chỉ có tên phường'],
  ['Kinh Bắc, Bắc Ninh', 'chỉ có tên phường'],
  ['Nhà văn hóa, Võ Cường', 'có nhiều nhà văn hoá'],
  ['Xóm Mới sau đình', 'mô tả chung chung'],
  ['(khách gửi định vị)', 'không có địa chỉ'],
  ['', 'trống'],
  ['.*[(\\ 12/5', 'ký tự lạ'],
]) check(`Không đoán bừa "${address}" (${why})`, locate(address) === null, show(locate(address)));
check('Địa chỉ trống hẳn (null) không gây lỗi', locate(null) === null && locate(undefined) === null);

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed}/${results.length} đạt`);
process.exit(failed ? 1 : 0);
