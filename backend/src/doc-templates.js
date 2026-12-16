import { HttpError } from './validate.js';

/**
 * Biểu mẫu nội bộ ở Quản trị → Giấy tờ (14/12/2026). Hai kiểu bố cục:
 *  - 'slip'  : phiếu có bảng hàng (phiếu xuất kho) — khổ A5 ngang, máy chủ tự tính thành tiền và tổng.
 *  - 'paper' : văn bản nhiều đoạn (hợp đồng) — khổ A4 dọc, gồm các khối: đoạn chữ, bảng, chữ ký, ngắt trang.
 * Chữ lưu thành từng đoạn nhỏ { s, b, i, u } hoặc ô điền { f: tên ô }, KHÔNG lưu HTML.
 *
 * Kho mã nguồn đang công khai: ở đây chỉ để thông tin công ty vốn công khai (tên, địa chỉ, mã số thuế). Tên người đại
 * diện, tên người lập phiếu, số tài khoản và thông tin khách hàng để dòng chấm — chủ cửa hàng điền trên web rồi bấm
 * "Lưu làm mẫu", dữ liệu nằm trong cơ sở dữ liệu.
 */

export const LAYOUTS = ['slip', 'paper'];
/** Các ô điền dùng chung cho văn bản (mỗi ô có thể xuất hiện nhiều chỗ, sửa một chỗ là đổi hết). */
export const PAPER_FIELDS = ['party', 'party_address', 'party_tax', 'party_rep', 'party_role', 'party_phone'];
const INLINE_FIELDS = [...PAPER_FIELDS, 'number', 'date'];

export const SLIP_LABELS = {
  company_address: 'Địa chỉ:', tax: 'Mã số thuế:', title: 'PHIẾU XUẤT KHO', number: 'Số phiếu:',
  receiver: 'Người nhận :', receiver_address: 'Địa chỉ:', invoice_no: 'Theo hóa đơn số :', invoice_date: 'Ngày:',
  warehouse: 'Xuất tại kho :', warehouse_address: 'Địa chỉ:',
  col_no: 'Số TT', col_name: 'Tên sản phẩm, hàng hoá', col_unit: 'Đơn vị tính', col_quantity: 'Số lượng xuất kho',
  col_price: 'Đơn giá', col_amount: 'Thành tiền', total: 'Cộng', words: 'Tổng số tiền bằng chữ:', attached: 'Số chứng từ kèm theo:',
  sign_left: 'NGƯỜI NHẬN HÀNG', sign_right: 'NGƯỜI LẬP PHIẾU',
};
const SLIP_TEXT = {
  company: 200, company_address: 300, tax_code: 40, receiver: 300, receiver_address: 300, invoice_no: 60, invoice_date: 40,
  warehouse: 200, warehouse_address: 300, attached: 300, sign_left: 120, sign_right: 120,
};
export const MAX_ROWS = 60;

const slipDefault = () => ({
  labels: { ...SLIP_LABELS },
  company: 'CÔNG TY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á', company_address: 'Số 51A, đường Nguyễn Cao, Phường Kinh Bắc, tỉnh Bắc Ninh', tax_code: '2300754410',
  receiver: '', receiver_address: '', invoice_no: '', invoice_date: '',
  warehouse: 'Công ty CP Lương thực Lúa vàng Châu Á', warehouse_address: 'Số 51A, đường Nguyễn Cao, Phường Kinh Bắc, tỉnh Bắc Ninh',
  rows: [{ name: '', unit: 'kg', quantity: 0, price: 0 }], attached: '', sign_left: '', sign_right: '',
});

/* ---------- Hợp đồng nguyên tắc ---------- */
const t = (s, marks = '') => ({ s, ...(marks.includes('b') ? { b: true } : {}), ...(marks.includes('i') ? { i: true } : {}), ...(marks.includes('u') ? { u: true } : {}) });
const f = (name, marks = '') => ({ f: name, ...(marks.includes('b') ? { b: true } : {}) });
const p = (runs, a = 'j', d = 1, z = 'n') => ({ k: 'text', a, d, z, runs: typeof runs === 'string' ? [t(runs)] : runs });
const dieu = (no, title, rest = '') => p([t(no, 'bu'), t(` ${title}`, 'b'), ...(rest ? [t(` ${rest}`)] : [])], 'l', 1);
const DOTS = '……………………………';

const contractDefault = () => ({
  fields: {},
  blocks: [
    p([t('CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'b')], 'c', 0),
    p([t('Độc lập - Tự do - Hạnh phúc', 'b')], 'c', 0),
    p('--------o0o--------', 'c', 0),
    p([t('HỢP ĐỒNG NGUYÊN TẮC', 'b')], 'c', 0, 'l'),
    p([t('VỀ VIỆC MUA BÁN LƯƠNG THỰC', 'b')], 'c', 0, 'l'),
    p([t('Số: '), f('number')], 'c', 0),
    p([t('• Căn cứ vào Bộ luật dân sự của Quốc hội Nước CHXHCN Việt Nam.', 'i')], 'l', 2),
    p([t('• Căn cứ vào Luật thương mại của Quốc hội Nước CHXHCN Việt Nam.', 'i')], 'l', 2),
    p([t('• Căn cứ vào khả năng và nhu cầu của hai bên.', 'i')], 'l', 2),
    p([t('Hôm nay, '), f('date'), t(', tại Công ty Cổ phần lương thực lúa vàng châu Á. Chúng tôi gồm:')]),
    p([t('I. BÊN MUA (BÊN A): ', 'b'), f('party', 'b')], 'l', 0),
    p([t('Địa chỉ: '), f('party_address')], 'l', 2),
    p([t('Mã số thuế: '), f('party_tax')], 'l', 2),
    p([t('Đại diện là: '), f('party_rep'), t('          - Chức vụ: '), f('party_role')], 'l', 2),
    p([t('Điện thoại: '), f('party_phone')], 'l', 2),
    p([t('II. BÊN BÁN (BÊN B): CÔNG TY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á', 'b')], 'l', 0),
    p('Địa chỉ: Số 51A Nguyễn Cao, phường Kinh Bắc, Thành phố Bắc Ninh, Việt Nam', 'l', 2),
    p('Mã số thuế: 2300754410', 'l', 2),
    p(`Đại diện là: ${DOTS}          - Chức vụ: Giám đốc`, 'l', 2),
    p(`Tài khoản số: ${DOTS} Tại Ngân hàng ${DOTS}`, 'l', 2),
    p('Sau khi bàn bạc hai bên thống nhất ký kết hợp đồng mua bán gạo tổng hợp các loại với các điều khoản sau:'),
    dieu('Điều 1:', 'Nội dung hợp đồng :'),
    p('Bên bán (Bên B) đồng ý bán; Bên mua (Bên A) đồng ý mua các mặt hàng gạo các loại theo danh mục hàng hóa dưới đây.'),
    {
      k: 'table', width: 60, w: [22, 78], a: ['c', 'c'], head: ['STT', 'DANH MỤC HÀNG HÓA'],
      rows: [['01', 'Gạo trắng thơm (Lài)'], ['02', 'Gạo tẻ thơm'], ['03', 'Gạo trắng dài 64'], ['04', 'Gạo phù sa'], ['05', 'Gạo ST25'], ['06', 'Các loại gạo khác…']],
    },
    dieu('Điều 2:', 'Quy cách, chất lượng sản phẩm hàng hoá :'),
    p('2.1. Yêu cầu cảm quan của gạo trắng', 'l', 1),
    {
      k: 'table', width: 90, w: [28, 72], a: ['l', 'l'], head: ['Tên chỉ tiêu', 'Yêu cầu'],
      rows: [['1. Màu sắc', 'Đặc trưng cho từng giống, từng loại gạo không biến màu'], ['2. Mùi, vị', 'Không có mùi, vị lạ'], ['3. Tạp chất', 'Không có tạp chất lạ và côn trùng']],
    },
    p('2.2. Bao gói, ghi nhãn, bảo quản và vận chuyển: Bao chứa gạo trắng phải khô, sạch, nguyên vẹn, bền, đảm bảo an toàn vệ sinh. Bao bì phải được làm từ vật liệu đảm bảo an toàn và phù hợp cho mục đích sử dụng, không chứa độc tố hoặc có mùi làm ảnh hưởng đến sản phẩm. Gạo trắng được đóng gói, đóng bao với các khối lượng thích hợp.'),
    p('2.3. Vận chuyển: Phương tiện vận chuyển gạo trắng phải khô, sạch, không có mùi lạ. Phương tiện vận chuyển phải đảm bảo chống ẩm ướt, duy trì được chất lượng của sản phẩm. Không vận chuyển gạo lẫn với các hàng hoá khác có thể ảnh hưởng đến chất lượng của gạo.'),
    dieu('Điều 3:', 'Phương thức giao nhận :'),
    p('Bên B giao hàng cho Bên A trực tiếp tại cơ sở kinh doanh của Bên A.'),
    p('Số lượng hàng hóa, giá cả sẽ được 2 bên thống nhất thỏa thuận từng lần mua hàng, được thể hiện cụ thể trên hóa đơn giá trị gia tăng của Bên B xuất cho Bên A.'),
    p('Bên B chịu trách nhiệm chi phí bốc dỡ và vận chuyển hàng hóa tận nơi cho bên mua.'),
    dieu('Điều 4.', 'Kiểm tra và nghiệm thu hàng hoá'),
    p('Khi giao nhận gạo, đại diện của Bên mua và Bên bán sẽ cùng kiểm tra về chủng loại, số lượng, chất lượng gạo, quy cách sản phẩm hàng hóa tại chỗ khi giao hàng. Nếu kết quả kiểm tra không phù hợp như hàng thiếu hoặc không đúng tiêu chuẩn chất lượng theo thỏa thuận thì Bên mua có quyền đổi hàng hóa khác tương ứng hoặc từ chối nhận hàng, Bên bán có trách nhiệm bổ sung hoặc thay thế cho phù hợp.'),
    p('Sau khi kiểm nhận giao hàng xong cho Bên A, mọi rủi ro khác đều do Bên A chịu.'),
    dieu('Điều 5:', 'Thời gian giao hàng:', 'Kể từ ngày ký hợp đồng nguyên tắc mua bán'),
    dieu('Điều 6:', 'Giá cả và phương thức thanh toán:'),
    p('- Đơn giá: Giá cả theo thống nhất tại thời điểm giao hàng, có thể thay đổi theo giá thị trường, khi có thay đổi về giá, 2 Bên cùng thống nhất thỏa thuận.'),
    p('- Thanh toán: tiền mặt hoặc chuyển khoản trực tiếp vào tài khoản của Bên B'),
    p('Bên mua phải thanh toán cho Bên bán theo từng đợt giao hàng trong phạm vi 30 ngày (ba mươi ngày) kể từ thời điểm giao nhận hàng hoá.'),
    dieu('Điều 7:', 'Trách nhiệm của mỗi bên :'),
    p('- Trách nhiệm của Bên B: Có trách nhiệm giao hàng cho Bên A đủ số lượng, đúng thời gian và đảm bảo theo thoả thuận trên.'),
    p('- Trách nhiệm của Bên A: Tạo điều kiện nhận hàng nhanh gọn, thanh toán đủ tiền hàng thực nhận và đúng thời gian cho Bên B.'),
    p('- Ngoài trách nhiệm như trên Bên bán phải chịu mọi chi phí liên quan đến việc bổ sung hoặc thay thế, đồng thời phải chịu phạt và bồi thường thiệt hại cho Bên mua'),
    dieu('Điều 8.', 'Điều khoản chung'),
    p('- Hợp đồng có hiệu lực kể từ ngày ký hợp đồng, nếu không có sự chuyển đổi chủ sở hữu của hai Bên A và Bên B hoặc không có xảy ra tranh chấp, bản hợp đồng này có hiệu lực những năm tiếp theo'),
    p('- Mọi sửa đổi và bổ sung cho Hợp đồng này sẽ chỉ có hiệu lực khi được làm thành văn bản và có chữ ký đầy đủ của đại diện có thẩm quyền của hai bên. Bản sửa đổi bổ sung sẽ được coi là một phần không tách rời của Hợp đồng và có hiệu lực kể từ ngày hai bên ký.'),
    p('- Hai Bên cam kết sẽ thực hiện nghiêm chỉnh các điều khoản qui định trong Hợp đồng và các Phụ lục đính kèm theo Hợp đồng này (nếu có).'),
    p('Hợp đồng được lập thành 04 bản, mỗi bên giữ 02 bản có giá trị pháp lý như nhau.'),
    { k: 'sign', left: 'ĐẠI DIỆN BÊN MUA', right: 'ĐẠI DIỆN BÊN BÁN', left_name: '', right_name: '' },
  ],
});

/** Hai mẫu có sẵn: khoá → tên, bố cục, đuôi số phiếu, nội dung gốc. */
export const BUILTIN_TEMPLATES = {
  'phieu-xuat-kho': { name: 'Phiếu xuất kho', layout: 'slip', suffix: (year) => `/${year}`, data: slipDefault },
  'hop-dong-nguyen-tac': { name: 'Hợp đồng nguyên tắc', layout: 'paper', suffix: (year) => `/${year}/HĐLV`, data: contractDefault },
};

/** Nội dung của một mẫu: bản đã sửa, hoặc mẫu gốc nếu chưa sửa / đọc không được. */
export function templateData(row) {
  if (row.data_json) {
    try { return readDocData(row.layout, JSON.parse(row.data_json)); } catch { /* dữ liệu hỏng thì dùng mẫu gốc */ }
  }
  const builtin = BUILTIN_TEMPLATES[row.builtin_key];
  if (builtin) return builtin.data();
  return row.layout === 'slip' ? slipDefault() : { fields: {}, blocks: [p('')] };
}

/* ---------- Đọc và làm sạch dữ liệu gửi lên ---------- */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (value, max) => (typeof value === 'string' ? value.replace(CONTROL, '').replace(/ /g, ' ').slice(0, max) : '');
const oneLine = (value, max) => clean(value, max).replace(/\s+/g, ' ').trim();
const number = (value, max, digits) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new HttpError(400, 'Số lượng hoặc đơn giá chưa hợp lệ.');
  const scale = 10 ** digits;
  return Math.round(n * scale) / scale;
};

export const lineAmount = (row) => Math.round((row.quantity || 0) * (row.price || 0));
export const slipTotal = (data) => data.rows.reduce((sum, row) => sum + lineAmount(row), 0);

function readSlip(raw) {
  const labels = {};
  for (const [key, fallback] of Object.entries(SLIP_LABELS)) labels[key] = typeof raw?.labels?.[key] === 'string' ? oneLine(raw.labels[key], 80) : fallback;
  const out = { labels };
  for (const [key, max] of Object.entries(SLIP_TEXT)) out[key] = oneLine(raw?.[key], max);
  const rows = Array.isArray(raw?.rows) ? raw.rows.slice(0, MAX_ROWS) : [];
  out.rows = rows.map((row) => ({
    name: oneLine(row?.name, 200), unit: oneLine(row?.unit, 30), quantity: number(row?.quantity ?? 0, 10_000_000, 3), price: number(row?.price ?? 0, 1_000_000_000, 2),
  }));
  return out;
}

function readRuns(list) {
  const runs = [];
  for (const raw of Array.isArray(list) ? list.slice(0, 200) : []) {
    const marks = { ...(raw?.b === true ? { b: true } : {}), ...(raw?.i === true ? { i: true } : {}), ...(raw?.u === true ? { u: true } : {}) };
    if (INLINE_FIELDS.includes(raw?.f)) runs.push({ f: raw.f, ...marks });
    else {
      const s = clean(raw?.s, 6000);
      if (s) runs.push({ s, ...marks });
    }
  }
  return runs;
}
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
export const MAX_BLOCKS = 600;
export const MAX_TABLE_ROWS = 300;
export const MAX_TABLE_COLS = 15;
const size = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? { fs: value } : {});
/** Ô bảng: chữ trơn giữ dạng chuỗi; có định dạng hoặc căn lề riêng thì { r, a }. Công thức là chữ bắt đầu bằng "=" (tính ở trình duyệt). */
function readCell(raw) {
  if (typeof raw === 'string' || !raw) return clean(raw, 1000);
  const runs = readRuns(raw.r).filter((run) => !run.f).map((run) => ({ ...run, s: run.s.slice(0, 1000) })).slice(0, 60);
  const align = ['l', 'c', 'r'].includes(raw.a) ? { a: raw.a } : {};
  if (!align.a && runs.every((run) => !run.b && !run.i && !run.u)) return runs.map((run) => run.s).join('').slice(0, 1000);
  return { r: runs, ...align };
}
const percent = (value, fallback) => (Number.isFinite(Number(value)) ? Math.min(100, Math.max(4, Math.round(Number(value)))) : fallback);

function readBlock(raw) {
  if (raw?.k === 'break') return { k: 'break' };
  if (raw?.k === 'sign') return { k: 'sign', left: oneLine(raw.left, 120), right: oneLine(raw.right, 120), left_name: oneLine(raw.left_name, 120), right_name: oneLine(raw.right_name, 120) };
  if (raw?.k === 'table') {
    const head = (Array.isArray(raw.head) ? raw.head : []).slice(0, MAX_TABLE_COLS).map(readCell);
    if (!head.length) return null;
    const even = Math.round(100 / head.length);
    return {
      k: 'table', width: percent(raw.width, 100), head,
      w: head.map((_, i) => percent(raw.w?.[i], even)), a: head.map((_, i) => pick(raw.a?.[i], ['l', 'c', 'r'], 'l')),
      rows: (Array.isArray(raw.rows) ? raw.rows : []).slice(0, MAX_TABLE_ROWS).map((row) => head.map((_, i) => readCell(row?.[i]))),
      ...size(raw.fs, 6, 36), ...(raw.nb === true ? { nb: true } : {}), ...(raw.nh === true ? { nh: true } : {}),
    };
  }
  if (raw?.k !== 'text') return null;
  return { k: 'text', a: pick(raw.a, ['l', 'c', 'r', 'j'], 'j'), d: pick(raw.d, [0, 1, 2], 0), z: pick(raw.z, ['s', 'n', 'l'], 'n'), ...size(raw.fs, 8, 36), runs: readRuns(raw.runs) };
}

function readPaper(raw) {
  const fields = {};
  for (const key of PAPER_FIELDS) { const value = oneLine(raw?.fields?.[key], 300); if (value) fields[key] = value; }
  const blocks = (Array.isArray(raw?.blocks) ? raw.blocks : []).slice(0, MAX_BLOCKS).map(readBlock).filter(Boolean);
  if (!blocks.length) throw new HttpError(400, 'Văn bản đang trống.');
  return { fields, blocks };
}

export const readDocData = (layout, raw) => (layout === 'slip' ? readSlip(raw) : readPaper(raw));

/** Số phiếu kế tiếp: lấy số lớn nhất cùng năm rồi cộng 1. Chưa có phiếu nào thì trả '' để người lập tự nhập số đang dùng. */
export function nextNumber(numbers, suffix) {
  let best = 0;
  let width = 0;
  for (const value of numbers) {
    if (!String(value).endsWith(suffix)) continue;
    const digits = String(value).slice(0, -suffix.length);
    if (!/^\d{1,9}$/.test(digits)) continue;
    if (Number(digits) >= best) { best = Number(digits); width = digits.length; }
  }
  return best ? `${String(best + 1).padStart(width, '0')}${suffix}` : '';
}
export const numberSuffix = (row, year) => (BUILTIN_TEMPLATES[row.builtin_key]?.suffix || BUILTIN_TEMPLATES[row.layout === 'slip' ? 'phieu-xuat-kho' : 'hop-dong-nguyen-tac'].suffix)(year);
