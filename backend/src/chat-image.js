import { HttpError } from './validate.js';
import { sniffImage } from './routes/images.js';

/** Ảnh trong khung chat sau khi trình duyệt thu nhỏ thường 100 – 300 KB. */
const MAX_BYTES = 700 * 1024;

/** base64 → { mime, bytes }; không có ảnh thì null. Nhận dạng bằng ruột tệp, không tin tên hay kiểu khai báo. */
export function readChatImage(base64) {
  if (!base64) return null;
  const bytes = Buffer.from(base64, 'base64');
  const mime = sniffImage(bytes);
  if (!mime) throw new HttpError(400, 'Tệp này không phải ảnh JPG, PNG hay WEBP.');
  if (bytes.length > MAX_BYTES) throw new HttpError(413, 'Ảnh quá nặng. Mình chọn ảnh khác giúp em ạ.');
  return { mime, bytes };
}
