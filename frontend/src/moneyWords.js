/**
 * Đọc số tiền bằng chữ tiếng Việt, theo cách ghi trên phiếu xuất kho của cửa hàng (14/12/2026):
 * 860064 → "Tám trăm sáu mươi nghìn, không trăm sáu mươi bốn đồng chẵn."
 */
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const GROUPS = ['', 'nghìn', 'triệu'];

/** Đọc một nhóm ba chữ số. full = có nhóm đứng trước nên phải đọc đủ hàng trăm ("không trăm…"). */
function readTriple(n, full) {
  const hundreds = Math.floor(n / 100);
  const tens = Math.floor((n % 100) / 10);
  const ones = n % 10;
  const words = [];
  if (full || hundreds) words.push(DIGITS[hundreds], 'trăm');
  if (tens > 1) {
    words.push(DIGITS[tens], 'mươi');
    if (ones === 1) words.push('mốt');
    // Thói quen đọc: "hai mươi tư", "ba mươi tư" nhưng "sáu mươi bốn" (đúng như phiếu mẫu của cửa hàng).
    else if (ones === 4) words.push(tens <= 3 ? 'tư' : 'bốn');
    else if (ones === 5) words.push('lăm');
    else if (ones) words.push(DIGITS[ones]);
  } else if (tens === 1) {
    words.push('mười');
    if (ones === 5) words.push('lăm');
    else if (ones) words.push(DIGITS[ones]);
  } else if (ones) {
    if (words.length) words.push('linh');
    words.push(DIGITS[ones]);
  }
  return words.join(' ');
}

/** Các nhóm dưới một tỷ, vd. ["một triệu", "hai trăm nghìn"]. */
function readBelowBillion(n, full) {
  const parts = [];
  let started = full;
  for (let i = 2; i >= 0; i -= 1) {
    const group = Math.floor(n / 1000 ** i) % 1000;
    if (group) parts.push([readTriple(group, started), GROUPS[i]].filter(Boolean).join(' '));
    if (group) started = true;
  }
  return parts;
}

export function numberInWords(value) {
  const n = Math.round(Math.abs(Number(value) || 0));
  if (!n) return 'không';
  if (n >= 1e15) return '';
  const billions = Math.floor(n / 1e9);
  const parts = [];
  if (billions) parts.push(`${readBelowBillion(billions, false).join(' ')} tỷ`);
  parts.push(...readBelowBillion(n % 1e9, billions > 0));
  return parts.join(', ');
}

export function moneyInWords(value) {
  const words = numberInWords(value);
  if (!words) return '';
  if (words === 'không') return 'Không đồng.';
  return `${words[0].toUpperCase()}${words.slice(1)} đồng chẵn.`;
}
