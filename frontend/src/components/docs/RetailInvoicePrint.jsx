import { useEffect, useState } from 'react';
import { parseServerTime } from '../../api';
import { moneyInWords } from '../../moneyWords.js';
import { DEFAULT_INVOICE, loadShopSettings, vatRate, vatSplit } from '../../shopInfo.js';
import DocPrint from './DocPrint.jsx';
import { dateInWords, docNumber } from './Editable.jsx';

const PAYMENT_LABEL = { cash: 'Tiền mặt', transfer: 'Chuyển khoản' };
const vnTime = (value) => {
  const date = parseServerTime(value);
  return date ? new Date(date.getTime() + 7 * 3600_000).toISOString() : '';
};

/**
 * Hoá đơn bán hàng tại quầy theo mẫu phiếu xuất kho của cửa hàng (14/12/2026), khổ A5 ngang. Tên công ty, địa chỉ, mã số
 * thuế, điện thoại lấy từ Quản trị → CẬP NHẬT; hàng hoá và số tiền lấy nguyên từ hoá đơn đã lưu trên máy chủ.
 */
export function RetailInvoiceSheet({ invoice, shop }) {
  const at = vnTime(invoice.created_at);
  const date = dateInWords(at.slice(0, 10));
  const quantity = invoice.items.reduce((sum, item) => sum + item.quantity, 0);
  const deductions = [
    invoice.discount > 0 && [`Giảm giá${invoice.discount_percent > 0 ? ` (${docNumber(invoice.discount_percent)}%)` : ''}`, invoice.discount],
    invoice.voucher_discount > 0 && ['Voucher đổi điểm', invoice.voucher_discount],
  ].filter(Boolean);
  // Giá đã gồm thuế GTGT: tách giá chưa thuế và tiền thuế (khách công nợ có tên công ty thì không tách).
  const split = vatSplit(invoice.total, vatRate(shop), !!invoice.debt_company);
  return (
    <article className="doc-sheet slip">
      <header className="slip-head">
        <p className="upper">{shop.company}</p>
        <p>Địa chỉ: {[shop.address1, shop.address2].filter(Boolean).join('; ')}</p>
        <p>{shop.tax_code && <>Mã số thuế: {shop.tax_code} &nbsp;·&nbsp; </>}Điện thoại: {shop.phones}</p>
      </header>
      <div className="slip-title">
        <h2>HOÁ ĐƠN BÁN HÀNG</h2>
        <p><i>N{date.slice(1)}</i></p>
        <p>Số hoá đơn: {invoice.code}</p>
      </div>
      <div className="slip-info">
        <span>Người mua :</span><p>{invoice.customer_name || 'Khách lẻ'}</p>
        <span>Địa chỉ:</span><p>{invoice.customer_address}</p>
        <span>Điện thoại :</span><p className="slip-pair"><span>{invoice.customer_phone}</span><span>Giờ bán: {at.slice(11, 16)}</span></p>
        <span>Thanh toán :</span><p>{PAYMENT_LABEL[invoice.payment_method] || invoice.payment_method}</p>
      </div>
      <table className="slip-table">
        <colgroup><col className="c-no" /><col /><col className="c-unit" /><col className="c-qty" /><col className="c-price" /><col className="c-amount" /></colgroup>
        <thead><tr><th>Số TT</th><th>Tên sản phẩm, hàng hoá</th><th>Đơn vị tính</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
        <tbody>
          {invoice.items.map((item, i) => (
            <tr key={item.id}>
              <td className="mid">{i + 1}</td>
              <td>{item.product_name}{item.promo ? ' (quà khuyến mãi)' : item.is_reward ? ' (quà đổi điểm)' : ''}</td>
              <td className="mid">{item.unit}</td>
              <td className="num">{docNumber(item.quantity)}</td>
              <td className="num">{docNumber(item.price) || '-'}</td>
              <td className="num">{docNumber(item.price * item.quantity) || '-'}</td>
            </tr>
          ))}
          {invoice.items.length < 2 && <tr className="filler"><td className="mid">&nbsp;</td><td /><td /><td /><td /><td className="num">-</td></tr>}
        </tbody>
        <tbody className="slip-total">
          <tr><td /><td className="mid"><b>Cộng</b></td><td className="mid">x</td><td className="num"><b>{docNumber(quantity)}</b></td><td className="mid">x</td><td className="num"><b>{docNumber(invoice.subtotal) || '-'}</b></td></tr>
          {deductions.map(([name, amount]) => <tr key={name}><td /><td className="mid">{name}</td><td /><td /><td /><td className="num">- {docNumber(amount)}</td></tr>)}
          {split && <tr><td /><td className="mid">Giá chưa thuế GTGT</td><td /><td /><td /><td className="num">{docNumber(split.before)}</td></tr>}
          {split && <tr><td /><td className="mid">Thuế GTGT ({split.rate}%)</td><td /><td /><td /><td className="num">{docNumber(split.tax)}</td></tr>}
          {(deductions.length > 0 || split) && <tr><td /><td className="mid"><b>{split ? 'Khách trả (đã gồm thuế)' : 'Khách trả'}</b></td><td /><td /><td /><td className="num"><b>{docNumber(invoice.total) || '0'}</b></td></tr>}
        </tbody>
      </table>
      <p className="slip-words"><span>Tổng số tiền bằng chữ:</span> <i>{moneyInWords(invoice.total)}</i></p>
      {invoice.note && <p className="slip-words"><span>Ghi chú:</span> {invoice.note}</p>}
      <footer className="slip-sign">
        <div><b>NGƯỜI MUA HÀNG</b></div>
        <div><b>NGƯỜI BÁN HÀNG</b></div>
      </footer>
    </article>
  );
}

/** Mở hộp in của trình duyệt với hoá đơn này; in xong hoặc huỷ thì gọi onDone. */
export default function RetailInvoicePrint({ invoice, onDone }) {
  const [shop, setShop] = useState(null);
  useEffect(() => {
    let alive = true;
    // Lấy mới mỗi lần in: vừa sửa ở mục CẬP NHẬT thì hoá đơn in ra đúng ngay. Mất mạng thì dùng thông tin mặc định.
    loadShopSettings({ fresh: true }).then((s) => alive && setShop({ ...DEFAULT_INVOICE, ...(s.invoice || {}) }));
    return () => { alive = false; };
  }, []);
  return shop && <DocPrint onDone={onDone}><RetailInvoiceSheet invoice={invoice} shop={shop} /></DocPrint>;
}
