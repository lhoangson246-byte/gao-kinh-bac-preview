/* Đọc và thu nhỏ ảnh ngay trên máy người dùng: ảnh sản phẩm, ảnh bảng tin, ảnh trong khung chat. */
const JPEG_QUALITY = 0.82;

/** Tệp → địa chỉ data: (được CSP cho phép, khác với blob:). */
export const toDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Không đọc được tệp này. Vui lòng thử ảnh khác.'));
  reader.readAsDataURL(file);
});

/**
 * Mở tệp ảnh ra thành thứ vẽ được lên canvas.
 *
 * KHÔNG dùng URL.createObjectURL: địa chỉ "blob:" bị Content-Security-Policy của
 * bản đã triển khai chặn (img-src chỉ cho 'self', https: và data:), nên ở máy thì
 * chạy còn trên Vercel lại báo "Không mở được tệp này". createImageBitmap không
 * cần địa chỉ nào; trình duyệt cũ thì lùi về data: URL vốn đã được CSP cho phép.
 */
async function openImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Định dạng lạ với createImageBitmap thì thử tiếp cách dưới.
    }
  }

  const dataUrl = await toDataUrl(file);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không mở được tệp này. Vui lòng chọn ảnh JPG, PNG hoặc WEBP.'));
    img.src = dataUrl;
  });
}

/**
 * Thu nhỏ ảnh ngay trên máy trước khi gửi đi.
 * Ảnh chụp bằng điện thoại thường 4–8MB; sau bước này chỉ còn khoảng 150–300KB
 * nên tải nhanh và không làm phình cơ sở dữ liệu của cửa hàng.
 */
export async function shrink(file, maxEdge = 1200, quality = JPEG_QUALITY) {
  const source = await openImage(file);
  try {
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    // Ảnh gạo hay có nền trắng; PNG trong suốt chuyển sang JPG mà không tô nền
    // sẽ ra nền đen, nên tô trắng trước.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Không xử lý được ảnh này.'))),
        'image/jpeg',
        quality
      );
    });
  } finally {
    source.close?.();
  }
}

/** Ảnh gửi trong khung chat: tối đa khoảng 600 KB để gửi nhanh bằng mạng điện thoại. Trả về data URL. */
export async function chatPhoto(file) {
  for (const [edge, quality] of [[1280, 0.8], [1000, 0.7], [760, 0.6]]) {
    const blob = await shrink(file, edge, quality);
    if (blob.size <= 600 * 1024) return toDataUrl(blob);
  }
  throw new Error('too-big');
}
