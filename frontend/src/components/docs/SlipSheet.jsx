import { moneyInWords } from '../../moneyWords.js';
import { EditDate, EditNumber, EditText, docNumber } from './Editable.jsx';

export const lineAmount = (row) => Math.round((row.quantity || 0) * (row.price || 0));
export const slipTotal = (data) => data.rows.reduce((sum, row) => sum + lineAmount(row), 0);
const round3 = (n) => Math.round(n * 1000) / 1000;
export const EMPTY_ROW = { name: '', unit: 'kg', quantity: 0, price: 0 };
export const MAX_ROWS = 60;

/**
 * Phiếu có bảng hàng (phiếu xuất kho) theo mẫu giấy của cửa hàng, khổ A5 ngang. Sửa thẳng trên tờ; thành tiền, tổng và
 * số tiền bằng chữ tự tính. editLabels (chủ cửa hàng sửa mẫu): sửa được cả chữ in sẵn như tiêu đề, tên cột.
 */
export default function SlipSheet({ data, number, date, onData, onNumber, onDate, readOnly = false, editLabels = false, numberHint = '' }) {
  const set = (patch) => onData({ ...data, ...patch });
  const setRow = (index, patch) => set({ rows: data.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const label = (key) => (editLabels && !readOnly
    ? <EditText value={data.labels[key]} label="Chữ in sẵn trên mẫu" placeholder="(trống)" onChange={(v) => set({ labels: { ...data.labels, [key]: v } })} />
    : data.labels[key]);
  const field = (key, name, placeholder) => <EditText value={data[key]} label={name} placeholder={placeholder} readOnly={readOnly} onChange={(v) => set({ [key]: v })} />;
  const total = slipTotal(data);
  const quantity = round3(data.rows.reduce((sum, row) => sum + (row.quantity || 0), 0));
  // Bản in: bỏ dòng trống, rồi thêm một dòng "-" như mẫu giấy khi phiếu chỉ có một mặt hàng.
  const rows = readOnly ? data.rows.filter((row) => row.name || row.quantity || row.price) : data.rows;
  return (
    <article className={`doc-sheet slip${readOnly ? '' : ' editing'}`}>
      <header className="slip-head">
        <p>{field('company', 'Tên công ty', 'Tên công ty')}</p>
        <p>{label('company_address')} {field('company_address', 'Địa chỉ công ty', 'Địa chỉ công ty')}</p>
        <p>{label('tax')} {field('tax_code', 'Mã số thuế', 'Mã số thuế')}</p>
      </header>
      <div className="slip-title">
        <h2>{label('title')}</h2>
        <p><i><EditDate value={date} onChange={onDate} readOnly={readOnly} capital /></i></p>
        <p>{label('number')} <EditText value={number} label="Số phiếu" placeholder={numberHint || '…'} blank="…………" readOnly={readOnly || !onNumber} onChange={onNumber} /></p>
      </div>
      <div className="slip-info">
        <span>{label('receiver')}</span><p>{field('receiver', 'Người nhận', 'Bấm để nhập tên người / công ty nhận hàng')}</p>
        <span>{label('receiver_address')}</span><p>{field('receiver_address', 'Địa chỉ người nhận', 'Địa chỉ người nhận')}</p>
        <span>{label('invoice_no')}</span>
        <p className="slip-pair"><span>{field('invoice_no', 'Số hoá đơn', 'Số hoá đơn')}</span><span>{label('invoice_date')} {field('invoice_date', 'Ngày hoá đơn', 'ngày/tháng/năm')}</span></p>
        <span>{label('warehouse')}</span><p>{field('warehouse', 'Xuất tại kho', 'Tên kho')}</p>
        <span>{label('warehouse_address')}</span><p>{field('warehouse_address', 'Địa chỉ kho', 'Địa chỉ kho')}</p>
      </div>
      <table className="slip-table">
        <colgroup><col className="c-no" /><col /><col className="c-unit" /><col className="c-qty" /><col className="c-price" /><col className="c-amount" /></colgroup>
        <thead><tr>{['no', 'name', 'unit', 'quantity', 'price', 'amount'].map((key) => <th key={key}>{label(`col_${key}`)}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              <td className="mid">{i + 1}{!readOnly && data.rows.length > 1 && (
                <button type="button" className="slip-remove" aria-label={`Xoá dòng ${i + 1}`} title="Xoá dòng này" onClick={() => set({ rows: data.rows.filter((_, j) => j !== i) })}>×</button>
              )}</td>
              <td><EditText value={row.name} label={`Tên hàng dòng ${i + 1}`} placeholder="Tên hàng" readOnly={readOnly} onChange={(v) => setRow(i, { name: v })} /></td>
              <td className="mid"><EditText value={row.unit} label={`Đơn vị tính dòng ${i + 1}`} placeholder="ĐVT" readOnly={readOnly} onChange={(v) => setRow(i, { unit: v })} /></td>
              <td className="num"><EditNumber value={row.quantity} label={`Số lượng dòng ${i + 1}`} readOnly={readOnly} onChange={(v) => setRow(i, { quantity: v })} /></td>
              <td className="num"><EditNumber value={row.price} label={`Đơn giá dòng ${i + 1}`} readOnly={readOnly} onChange={(v) => setRow(i, { price: v })} /></td>
              <td className="num">{docNumber(lineAmount(row)) || '-'}</td>
            </tr>
          ))}
          {readOnly && rows.length < 2 && <tr className="filler"><td className="mid">&nbsp;</td><td /><td /><td /><td /><td className="num">-</td></tr>}
        </tbody>
        <tbody className="slip-total">
          <tr><td /><td className="mid"><b>{label('total')}</b></td><td className="mid">x</td><td className="num"><b>{docNumber(quantity) || '-'}</b></td><td className="mid">x</td><td className="num"><b>{docNumber(total) || '-'}</b></td></tr>
        </tbody>
      </table>
      {!readOnly && (
        <button type="button" className="slip-add" disabled={data.rows.length >= MAX_ROWS}
                onClick={() => set({ rows: [...data.rows, { ...EMPTY_ROW, unit: data.rows.at(-1)?.unit || 'kg' }] })}>+ Thêm dòng hàng</button>
      )}
      <p className="slip-words"><span>{label('words')}</span> <i>{total ? moneyInWords(total) : ''}</i></p>
      <p className="slip-attached"><span>{label('attached')}</span> <span className="dots">{field('attached', 'Số chứng từ kèm theo', '')}</span></p>
      <footer className="slip-sign">
        <div><b>{label('sign_left')}</b><b className="name">{field('sign_left', 'Tên người nhận hàng', 'Tên người ký')}</b></div>
        <div><b>{label('sign_right')}</b><b className="name">{field('sign_right', 'Tên người lập phiếu', 'Tên người ký')}</b></div>
      </footer>
    </article>
  );
}
