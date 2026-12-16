import { mergeRuns } from './docImport.js';

/*
 * "Sửa format": trình bày lại văn bản bị mất định dạng (thường do dán từ nơi khác) theo lối văn bản hành chính: quốc hiệu và
 * tên văn bản ở giữa, đề mục in đậm, nội dung căn đều hai bên và thụt đầu dòng. Chỉ đổi cách trình bày, không đổi chữ; bảng,
 * chỗ ký và ô điền giữ nguyên.
 */
const textOf = (runs) => runs.map((run) => (run.f ? '□' : run.s)).join('');
const bold = (runs) => runs.map((run) => ({ ...run, b: true }));
const LETTER = /\p{L}/gu;
const isUpper = (text) => (text.match(LETTER) || []).length >= 4 && text === text.toUpperCase() && text !== text.toLowerCase();
const ROMAN_HEADING = /^[IVXLC]{1,5}\s*[.)-]\s*\S/;
const HEADING = { test: (text) => ROMAN_HEADING.test(text) || /^((PHẦN|CHƯƠNG|MỤC)\s+[\dIVXLC]+|Điều\s+\d+)/i.test(text) };

/** Mỗi dòng (Shift+Enter hoặc xuống dòng khi dán) thành một đoạn riêng, bỏ dòng trống và khoảng trắng thừa hai đầu. */
function lines(block) {
  const out = [[]];
  for (const run of block.runs) {
    if (run.f) { out.at(-1).push(run); continue; }
    run.s.split('\n').forEach((s, i) => { if (i) out.push([]); if (s) out.at(-1).push({ ...run, s }); });
  }
  return out.map((runs) => {
    const list = mergeRuns(runs).map((run) => ({ ...run }));
    while (list.length && !list[0].f && !(list[0].s = list[0].s.trimStart())) list.shift();
    while (list.length && !list.at(-1).f && !(list.at(-1).s = list.at(-1).s.trimEnd())) list.pop();
    return list;
  }).filter((runs) => runs.length);
}

/** Ngắt giữa câu khi chép từ PDF thì không nối lại: đoán sai sẽ làm dính hai ý, người dùng xem rồi tự nối. */
export function autoFormat(blocks, newId, whole = true) {
  const flat = blocks.flatMap((block) => {
    if (block.k !== 'text') return [block];
    return lines(block).map((runs, i) => ({ ...block, _id: i ? newId() : block._id, runs }));
  });
  const texts = flat.map((block) => (block.k === 'text' ? textOf(block.runs) : ''));
  // Phần đầu văn bản: từ trên cùng tới đề mục đầu tiên (hoặc đoạn văn dài đầu tiên).
  const bodyStart = whole ? texts.findIndex((text, i) => i > 0 && (HEADING.test(text) || text.length > 110 || flat[i].k !== 'text')) : 0;
  const top = bodyStart < 0 ? Math.min(6, texts.length) : bodyStart;
  return flat.map((block, i) => {
    if (block.k !== 'text') return block;
    const { fs: _fs, ...rest } = block;
    const text = texts[i];
    const make = (a, d, runs = block.runs, fs = 0) => ({ ...rest, a, d, z: 'n', runs, ...(fs ? { fs } : {}) });
    if (/^CỘNG\s+H(ÒA|OÀ)\s+XÃ\s+HỘI/i.test(text) || /^Độc lập\s*[-–—]\s*Tự do/i.test(text)) return make('c', 0, bold(block.runs));
    if (/^[-–—_=*.~o○\s]{3,}$/i.test(text)) return make('c', 0);
    if (/^Mẫu số(\s|:|$)/i.test(text) && i < top) return make('r', 0);
    if (i < top) {
      if (/^Số\s*[:：]/i.test(text)) return make('c', 0);
      if (/ngày\s+\S+\s+tháng\s+\S+\s+năm/i.test(text) && text.length < 90) return make('r', 0, block.runs.map((run) => ({ ...run, i: true })));
      if (isUpper(text) && text.length < 120) return make('c', 0, bold(block.runs), 14);
      if (/^(Kính gửi|V\/v|Về việc)/i.test(text)) return make('c', 0);
    }
    if (HEADING.test(text) && text.length < 160) return make('l', 0, bold(block.runs));
    const nearEnd = whole && i >= flat.length - 8;
    if (nearEnd && text.length < 90 && /ngày\s+\S+\s+tháng\s+\S+\s+năm/i.test(text)) return make('r', 0, block.runs.map((run) => ({ ...run, i: true })));
    if (nearEnd && /^\(.*(ký|đóng dấu).*\)$/i.test(text)) return make('r', 0, block.runs.map((run) => ({ ...run, i: true })));
    if (nearEnd && isUpper(text) && text.length < 90) return make('r', 0, bold(block.runs));
    if (isUpper(text) && text.length < 120) return make('l', 0, bold(block.runs));
    return make('j', 1);
  });
}
