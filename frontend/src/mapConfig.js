/**
 * ======================================================================================================
 *  KHOÁ GOOGLE MAPS — CHỈ SỬA Ở MỘT CHỖ NÀY
 * ======================================================================================================
 *  KHÔNG BẮT BUỘC (02/01/2027): bản đồ điều phối giao hàng (Quản trị → Đơn hàng → Bản đồ điều phối) chạy bằng bản đồ
 *  đường phố miễn phí, không cần khoá (xem dispatch/streetMap.js). Chỉ điền khoá khi muốn dùng thêm Google Maps.
 *
 *  Cách điền khoá (chọn 1 trong 2):
 *   1. Khuyên dùng: trên Vercel → Project → Settings → Environment Variables, thêm
 *        VITE_GOOGLE_MAPS_API_KEY = <khoá của chị>
 *      rồi bấm Redeploy. Khoá không nằm trong mã nguồn.
 *   2. Hoặc thay chữ YOUR_GOOGLE_MAPS_API_KEY ở dòng dưới bằng khoá rồi đưa lên lại.
 *
 *  Tạo khoá: https://console.cloud.google.com → APIs & Services → bật "Maps JavaScript API" → Credentials →
 *  Create API key. NÊN giới hạn khoá: Application restrictions = Websites, thêm
 *    https://gaokinhbac.com/*  và  https://www.gaokinhbac.com/*
 *  (khoá trình duyệt luôn nhìn thấy được trong trang, giới hạn tên miền để người khác không dùng ké được).
 *
 *  Khoá sai hoặc hết lượt: bản đồ tự về bản đồ đường phố miễn phí.
 * ======================================================================================================
 */
export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || 'YOUR_GOOGLE_MAPS_API_KEY';

/** Đã điền khoá thật chưa (còn chữ mẫu hoặc để trống thì chưa). */
export const hasGoogleMapsKey = () => !!GOOGLE_MAPS_API_KEY && GOOGLE_MAPS_API_KEY !== 'YOUR_GOOGLE_MAPS_API_KEY';
