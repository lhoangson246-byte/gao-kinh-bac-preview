import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/*
 * In thẳng từ trình duyệt, không tải tệp về: tờ cần in đặt trong thẻ riêng ngoài ứng dụng, khi in chỉ thẻ đó hiện.
 * Khổ giấy theo lớp của tờ (styles/documents.css): .slip = A5 ngang, .paper = A4 dọc, .doc-photo = A4.
 */
const SLIP_HEIGHT_MM = 135;   // A5 ngang 148mm trừ lề trên dưới 6mm, chừa 1mm cho sai số làm tròn
const SLIP_PT = 12;
const SLIP_MIN_PT = 8;

/** Phiếu nhiều dòng hàng: giảm cỡ chữ cho vừa một tờ; dài quá nữa thì để chữ vừa đọc và in sang tờ tiếp theo. */
function fitSlips(root) {
  const slips = root.querySelectorAll('.doc-sheet.slip');
  if (!slips.length) return;
  root.classList.add('measure');
  const probe = document.createElement('div');
  probe.style.height = `${SLIP_HEIGHT_MM}mm`;
  root.appendChild(probe);
  const limit = probe.getBoundingClientRect().height;
  probe.remove();
  for (const slip of slips) {
    let size = SLIP_PT;
    slip.style.fontSize = `${size}pt`;
    while (slip.scrollHeight > limit && size > SLIP_MIN_PT) { size -= 0.5; slip.style.fontSize = `${size}pt`; }
    if (slip.scrollHeight > limit) slip.style.fontSize = '10pt';
  }
  root.classList.remove('measure');
}

export default function DocPrint({ children, onDone }) {
  const root = useRef(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('printing-docs');
    const finish = () => { html.classList.remove('printing-docs'); done.current?.(); };
    window.addEventListener('afterprint', finish, { once: true });
    let cancelled = false;
    // Chờ ảnh tải xong (tối đa 8 giây) để bản in không bị trống.
    const images = [...root.current.querySelectorAll('img')];
    Promise.race([
      Promise.all(images.map((img) => (img.complete ? null : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; })))),
      new Promise((resolve) => { setTimeout(resolve, 8000); }),
    ]).then(() => {
      if (cancelled) return;
      fitSlips(root.current);
      window.setTimeout(() => { if (!cancelled) window.print(); }, 50);
    });
    return () => { cancelled = true; window.removeEventListener('afterprint', finish); html.classList.remove('printing-docs'); };
  }, []);
  return createPortal(<div className="doc-print-root" aria-hidden="true" ref={root}>{children}</div>, document.body);
}
