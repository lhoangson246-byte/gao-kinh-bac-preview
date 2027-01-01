# Bàn giao — Gạo Kinh Bắc

## Hướng sản phẩm

Đây là **ứng dụng web cài được (PWA)** cho khách mua gạo bán lẻ, không phải website giới thiệu. Phạm vi giao hàng được cố định là tỉnh Bắc Ninh. Ứng dụng khách và trang quản trị dùng chung API nhưng có giao diện và quyền truy cập riêng.

## Đã hoàn thiện

### Giao diện và trải nghiệm

- Giao diện khách hàng theo kiểu ứng dụng, màn hình đầu tiên là danh sách gạo
- Thanh điều hướng ứng dụng riêng ở đáy màn hình điện thoại
- PWA: manifest hợp lệ, service worker, biểu tượng PNG 192/512 + maskable, nút cài ứng dụng
- Giao diện responsive trên điện thoại và máy tính, đầy đủ trạng thái loading / rỗng / lỗi / thành công
- Đổi tiêu đề tab theo từng trang, có liên kết "bỏ qua phần điều hướng" cho bàn phím
- Giữ nguyên bảng màu xanh lá đậm, vàng lúa và nền kem

### Luồng mua hàng

- Tìm kiếm, lọc nhanh theo nhóm gạo và lọc "chỉ hàng còn"
- Hết hàng thì không thêm được vào giỏ; giỏ hàng tự đồng bộ giá và tồn kho mới nhất
- Địa chỉ được tách khỏi đăng ký thành **sổ địa chỉ**: mỗi tài khoản lưu tối đa 10 địa chỉ,
  chọn địa chỉ ở checkout, đặt mặc định, sửa và xoá; dữ liệu địa chỉ cũ tự chuyển sang mục mặc định
- Phí giao hàng: miễn phí, giao hoả tốc trong ngày; khách chọn khung giờ sáng hoặc chiều
- Checkout cố định khu vực Bắc Ninh, kiểm tra ở cả trình duyệt và máy chủ
- Chuyển khoản chỉ báo "cửa hàng gửi thông tin sau khi xác nhận đơn", không tạo số tài khoản giả
- Khách huỷ được đơn `pending`; số lượng được trả lại kho

### Quản trị

- Trang `/quan-tri` tách riêng, có bộ lọc đơn và nút thao tác theo từng bước
- Số điện thoại khách bấm gọi được trên điện thoại
- Xác nhận trước khi huỷ đơn hoặc ẩn sản phẩm
- Doanh thu chỉ tính đơn `completed`; thống kê cảnh báo loại gạo sắp hết

### Bảo mật và tính đúng đắn (đợt sửa gần nhất)

| Vấn đề đã xử lý | Cách xử lý |
|---|---|
| Bán vượt tồn kho khi hai người đặt cùng lúc | Đưa toàn bộ việc đọc giá, kiểm tra kho, tạo đơn và trừ kho vào **một transaction**; câu lệnh trừ kho có điều kiện `stock >= ?`, không đủ hàng thì huỷ cả transaction |
| Hoàn kho hai lần cho cùng một đơn | Đổi trạng thái bằng `UPDATE … WHERE id = ? AND status = ?` bên trong transaction — chỉ request đầu tiên đổi được trạng thái mới hoàn kho |
| Giỏ hàng gửi trùng `product_id` để vượt kho | Gộp các dòng trùng trước khi kiểm tra tồn kho |
| Địa chỉ ngoài Bắc Ninh vẫn qua được | Máy chủ kiểm tra cả `delivery_area` lẫn nội dung địa chỉ (danh sách tỉnh khác trong `constants.js`) |
| Giá / tổng tiền gửi từ trình duyệt | Máy chủ luôn tự đọc giá hiện tại và tự tính tổng tiền |
| Giá và tồn kho không hợp lệ (`NaN`, số âm) | Thêm `validate.js`, kiểm tra ở cả frontend và backend; URL ảnh chỉ nhận `http(s)` hoặc đường dẫn nội bộ bắt đầu bằng `/`, chặn `javascript:` và `//tên-miền-khác` |
| `JWT_SECRET` có giá trị mặc định | Khi `NODE_ENV=production` mà thiếu `JWT_SECRET`, API từ chối khởi động |
| Giới hạn tần suất khoá nhầm người dùng | Tách limiter: chặt cho đăng nhập/đăng ký, rộng cho phần còn lại, riêng cho việc tạo đơn |
| Sửa sản phẩm làm mất mô tả cũ | `PUT /admin/products/:id` chỉ cập nhật đúng những trường được gửi lên |
| Không xoá được SĐT / địa chỉ mặc định | `PUT /auth/me` phân biệt "không gửi" và "gửi chuỗi rỗng" |
| Ký tự `%` trong ô tìm kiếm bị hiểu là ký tự đại diện | Escape `%` và `_` trong câu `LIKE` |
| SĐT và địa chỉ admin bịa trong seed | Bỏ hẳn, để trống cho chủ cửa hàng tự điền |
| Service worker có thể trả về rỗng khi offline | Có trang dự phòng khi mất mạng; vẫn tuyệt đối không lưu đệm request `/api` |

## Đợt cập nhật: thương hiệu, ảnh thật và đăng nhập bằng số điện thoại

### Thương hiệu và hình ảnh

- Đổi tên ứng dụng thành **Gạo Kinh Bắc** theo logo cửa hàng cung cấp (`App_logo.jpg`).
- Biểu tượng ứng dụng (192/512/maskable), logo trên thanh điều hướng và trang quản trị đều
  dựng từ logo thật; đã bỏ biểu tượng vẽ tay `icon.svg` cũ.
- **22 ảnh sản phẩm thật** chụp tại cửa hàng, đặt trong `frontend/public/products/`.
  Ảnh gốc 4000×3000 (~127 MB) được thu nhỏ còn 900×900 trên nền kem, tổng **3,3 MB**.
- Danh mục trong `seed.js` viết lại theo đúng tên trên bao bì: Cỏ May, LVS, G9 (Điện Biên,
  Khang Dân, Bắc Hương, Hải Hậu), Khánh Vy TG, ST25, gạo nếp, gạo lứt…
- Mô tả sản phẩm chỉ ghi lại nội dung in trên bao bì, không thêm lời quảng cáo tự nghĩ.

### Đăng nhập không cần email

- Đăng ký chỉ cần **số điện thoại + mật khẩu**; email là tuỳ chọn.
- Đăng nhập bằng SĐT hoặc email qua cùng một ô nhập (trường `identifier`).
- SĐT được chuẩn hoá về dạng `0xxxxxxxxx`, nên `0912 345 678`, `+84912345678` và
  `0912345678` là cùng một tài khoản.
- Thêm ràng buộc **mỗi số điện thoại chỉ thuộc một tài khoản**. Nếu cơ sở dữ liệu cũ đang có
  số trùng, API sẽ in cảnh báo kèm danh sách tài khoản và bỏ qua ràng buộc thay vì xoá dữ liệu.
- Cột `email` chuyển sang cho phép để trống; `db.js` tự chuyển đổi bảng `users` cũ.
- Không cho xoá SĐT nếu tài khoản không có email (sẽ mất đường đăng nhập).

### Bảng giá (cửa hàng gửi 04/09/2026)

Danh mục có **29 loại**: **22 loại đã có giá**, **7 loại chưa có giá**.

Bảy loại chưa có giá — cần bạn bổ sung:

| Loại | Quy cách | Ghi chú |
|---|---|---|
| Gạo Quê | bao 25kg | bảng giá ghi tên nhưng bỏ trống giá |
| Gạo Cỏ May | bao 25kg | bảng giá ghi tên nhưng bỏ trống giá |
| Gạo Lài Miên | bao 25kg | bảng giá ghi tên nhưng bỏ trống giá |
| Gạo sạch G9 – ST25 (túi xanh) | túi 5kg | có ảnh nhưng không khớp dòng nào trong bảng giá |
| Gạo sạch G9 – ST25 (túi hồng) | túi 5kg | có ảnh nhưng không khớp dòng nào trong bảng giá |
| Gạo ST25 (LVS túi vàng) | túi 5kg | có ảnh nhưng không khớp dòng nào trong bảng giá |
| Gạo thơm cơm dẻo | bao 10kg | có ảnh nhưng không khớp dòng nào trong bảng giá |

Năm loại có giá nhưng **chưa có ảnh bao bì**: Kê vàng, Gạo Thái, Gạo Sén Cù, Gạo BC, Gạo Thái Hồng
— đang dùng logo cửa hàng làm ảnh tạm.

**Cơ chế “chưa có giá”** (`price = 0`):

- Khách thấy ảnh và tên, nhãn ghi **“Chưa có giá”**, nút chuyển thành **“Chưa bán”** và không thêm được vào giỏ.
- Máy chủ cũng từ chối đơn có sản phẩm giá 0, không chỉ dựa vào giao diện.
- Trang quản trị hiện cảnh báo *“N loại gạo chưa có giá bán”* kèm nút chuyển thẳng sang tab Sản phẩm.
- Khi chủ cửa hàng nhập giá và tồn kho, sản phẩm bán được ngay, không cần sửa mã nguồn.

### Giao hàng: khung giờ và phí

- Cửa hàng giao **hoả tốc trong ngày, miễn phí** → giỏ hàng và trang đặt hàng ghi rõ
  “Phí giao hàng: Miễn phí”, không còn dòng “xác nhận sau”.
- Khách chọn **khung giờ mong muốn**: Buổi sáng 07h00–11h30 hoặc Buổi chiều 13h30–18h00 (đổi từ 14h00 ngày 07/10/2026, xem mục "Giờ giao gạo").
- Khung giờ lưu ở cột `orders.delivery_slot` (`db.js` tự thêm cột cho cơ sở dữ liệu cũ),
  hiển thị lại cho khách ở trang Đơn hàng và cho cửa hàng ở trang quản trị.
- Máy chủ chỉ nhận `sang` hoặc `chieu`; không chọn cũng đặt hàng được.

## Hệ thống bán lẻ tại quầy

Màn hình riêng ở `/quan-tri/ban-hang`, chỉ tài khoản `admin` vào được (kiểm tra ở máy chủ,
không chỉ ẩn nút).

### Ba chức năng cửa hàng yêu cầu

| Yêu cầu | Cách hoạt động |
|---|---|
| Tích điểm | 1.000₫ khách **thực trả** = 1 điểm. Điểm cộng vào hồ sơ gắn với số điện thoại, xem được tổng điểm, số lần mua và tổng chi tiêu. |
| Giảm giá tại quầy | *(Chính sách này đã đổi — xem mục "Chính sách giảm giá mới" bên dưới.)* Ban đầu là giảm tự động theo bậc 300k/500k; nay chỉ giảm cho hoá đơn từ 50kg, theo % nhân viên nhập tay. Máy chủ vẫn tự tính, không tin số tiền do máy bán hàng gửi lên. |
| Tra cứu hoá đơn cũ | Tra theo mã hoá đơn (`HD000012`), số điện thoại, tên khách, hoặc lọc theo khoảng ngày. Có phân trang. |

### Bảng dữ liệu mới

- `retail_customers` — khách quen, khoá theo `phone` (duy nhất, chuẩn hoá `0xxxxxxxxx`),
  giữ `points`, `total_spent`, `visit_count`.
- `retail_invoices` — hoá đơn, có `code` dạng `HD000012` để khách đọc lại.
- `retail_invoice_items` — chi tiết từng dòng, **chép lại tên và giá lúc bán** nên sửa giá
  sau này không làm sai hoá đơn cũ.

Các bảng này được tạo tự động khi khởi động API, không cần chạy lệnh riêng.

### Điểm cần biết

- **Từ 13/11/2026 bán tại quầy TRỪ tồn Cửa hàng Nguyễn Cao** (cửa hàng đổi quy định khi làm hai kho, xem mục
  "Hai kho: Cửa hàng Nguyễn Cao và Kho Bồ Sơn"). Trước đó bán tại quầy không trừ tồn kho của web.
- Toàn bộ tiền (tiền hàng, giảm giá, điểm) đều do **máy chủ tính lại**; dữ liệu gửi từ trình duyệt bị bỏ qua.
- Loại gạo **chưa có giá** thì không bán được tại quầy.
- Khách không cho số điện thoại vẫn bán được, chỉ là không tích điểm.
- Đổi chính sách: sửa `RETAIL_DISCOUNT_MIN_KG`, `RETAIL_DISCOUNT_MAX_PERCENT` và `RETAIL_VND_PER_POINT` trong `backend/src/constants.js`,
  giao diện tự đọc theo qua `GET /api/retail/policy` nên không phải sửa hai nơi.
- Nút **In hoá đơn** dùng chức năng in của trình duyệt; CSS `@media print` đã ẩn phần giao diện thừa.

### Kiểm thử

`npm run test:retail` — 51 phép kiểm tra: phân quyền, các mốc giảm giá (kể cả đúng 300.000₫
và 500.000₫), tích điểm cộng dồn, khách vãng lai, bỏ qua giá do trình duyệt gửi, gộp dòng trùng,
không trừ tồn kho, tra cứu theo mã/SĐT/tên/ngày, phân trang.

## Báo cáo doanh thu theo ngày / tháng

Tab **Doanh thu** trong `/quan-tri`.

- Chọn nhanh: **Hôm nay · Hôm qua · 7 ngày · Tháng này · Tháng trước**, hoặc tự chọn
  một ngày, một tháng, hoặc khoảng ngày bất kỳ.
- Bốn ô tổng hợp: tổng doanh thu (kèm số giao dịch), bán online, bán tại quầy, và
  số tiền đã giảm cho khách.
- Bảng chi tiết từng ngày có cột so sánh dạng thanh ngang, kèm dòng **Cộng** ở cuối.
- Nguồn số liệu: đơn online **đã hoàn thành** (giữ nguyên quy tắc doanh thu cũ) cộng với
  toàn bộ hoá đơn bán tại quầy.

API: `GET /api/admin/revenue?period=day|month|range&date=&month=&from=&to=` (chỉ admin).

### Đã sửa kèm: lỗi lệch ngày do múi giờ

SQLite lưu `created_at` theo **giờ UTC**, trong khi cửa hàng ở **UTC+7**. Thống kê cũ của
trang bán hàng so `date(created_at)` (giờ UTC) với `date('now','localtime')` — hoá đơn bán
trước 07h00 sáng bị tính sang **ngày hôm trước**.

Nay mọi chỗ lọc theo ngày đều quy về giờ Việt Nam qua `localDate()` trong `constants.js`.
Đổi múi giờ bằng biến môi trường `REPORT_TIME_SHIFT` (mặc định `+7 hours`); giá trị sai
định dạng sẽ bị bỏ qua và quay về mặc định, vì chuỗi này được ghép vào câu SQL.

Chỗ đã sửa: `GET /api/retail/stats` (doanh thu hôm nay) và bộ lọc ngày của
`GET /api/retail/invoices`.

## Quản lý tài khoản khách hàng

Tab **Khách hàng** trong `/quan-tri`.

- Danh sách khách kèm số điện thoại, email, ngày đăng ký, **số đơn đã đặt** và **tổng đã mua**.
  Tìm theo tên, số điện thoại hoặc email; lọc riêng những tài khoản đang bị khoá.
- Nút **Chi tiết** mở ra sổ địa chỉ và 10 đơn gần nhất của khách.
- **Đặt lại mật khẩu**: mật khẩu được băm bằng bcrypt nên *không ai đọc lại được*, kể cả cửa hàng.
  Khi khách quên, cửa hàng đặt một mật khẩu mới (có nút gợi ý chuỗi dễ đọc qua điện thoại)
  rồi đọc cho khách. Giao diện nói rõ điều này để không ai hiểu nhầm là xem được mật khẩu cũ.
- **Khoá / mở khoá tài khoản**: khoá xong thì khách không đăng nhập được nữa, và
  **token đang dùng cũng hết hiệu lực ngay** (`requireAuth` kiểm tra `is_locked` mỗi lần gọi API),
  nên không phải chờ token hết hạn.

Ràng buộc an toàn:

- API chỉ thao tác trên tài khoản có `role = 'customer'`; đụng vào tài khoản quản trị trả 403.
- Không tự khoá được tài khoản của chính mình (tránh tự khoá mình ra ngoài).
- Không API nào trả về `password_hash`.

API: `GET/PUT /api/admin/customers`, `POST /api/admin/customers/:id/reset-password`,
`PATCH /api/admin/customers/:id/lock`.

## Nhập kho và giá nhập

### Nhập kho cộng dồn

Nút **Nhập kho** ở mỗi dòng sản phẩm. Gõ số lượng nhập thêm — hệ thống **cộng vào** tồn kho
hiện có chứ không ghi đè, đúng cách nghĩ "hôm nay nhập thêm 20 bao". Hộp nhập hiện luôn
"tồn kho hiện tại → sau khi nhập" để nhìn thấy kết quả trước khi bấm.

Mỗi lần nhập ghi một dòng vào bảng `stock_entries`: số lượng, giá nhập của lần đó,
tồn kho sau khi nhập, ghi chú, ai nhập, lúc nào. Lịch sử hiện ngay dưới hộp nhập.

Việc cộng tồn kho và ghi lịch sử nằm trong **cùng một transaction**.

### Giá nhập và lãi

- Mỗi loại gạo có thêm cột `cost_price` — **chỉ cửa hàng thấy**, khách không thấy.
- Nhập kho có khai giá nhập thì giá nhập của sản phẩm được cập nhật luôn.
- Danh sách sản phẩm hiện **lãi mỗi đơn vị** = giá bán − giá nhập.
- Thống kê có thêm **giá trị tồn kho** (giá nhập × số lượng) và số loại chưa khai giá nhập.
- Báo cáo doanh thu có thêm phần **lãi gộp** = doanh thu − giá vốn.

**Quan trọng:** giá nhập được **chép vào từng dòng hàng lúc bán**
(`order_items.cost_price`, `retail_invoice_items.cost_price`). Nhờ vậy đổi giá nhập về sau
không làm sai lãi của các đơn cũ — có phép kiểm tra riêng cho việc này.

API: `POST /api/admin/products/:id/stock`, `GET /api/admin/products/:id/stock`,
`GET /api/admin/stock-entries`.

### Kiểm thử

`npm run test:manage` — 59 phép kiểm tra: phân quyền, tìm kiếm, phân trang, đặt lại mật khẩu
(mật khẩu cũ hết tác dụng, mật khẩu mới dùng được), khoá tài khoản (chặn đăng nhập, vô hiệu token
cũ, chặn đặt hàng), không tự khoá mình, nhập kho cộng dồn, lịch sử, chặn số lượng âm/0,
giá trị tồn kho, lãi gộp, và đổi giá nhập không làm sai đơn cũ.

## Thể lệ tích điểm đầy đủ (cửa hàng chốt 06/09/2026)

| Nội dung | Quy tắc |
|---|---|
| Giảm giá theo hoá đơn | Từ **300.000₫** giảm **10.000₫** · từ **500.000₫** giảm **20.000₫**. Tự động, không cần tích luỹ trước. |
| Tích điểm | **1.000₫ thực trả = 1 điểm**, tính trên số tiền sau giảm giá, gắn với số điện thoại. |
| Đổi quà | Đủ **1.000 điểm** đổi **1 túi 1kg**: gạo nếp cái hoa vàng, gạo lứt, hoặc kê vàng. |

### Cách đổi quà hoạt động

- Nhân viên tra số điện thoại; nếu khách đủ điểm, khối **"Đổi được N phần quà"** hiện ra
  với ba loại quà để chọn. Không đủ điểm thì hiện dòng nhắc còn thiếu bao nhiêu.
- Quà vào hoá đơn thành **dòng giá 0₫** có nhãn *"Quà đổi điểm"*.
- Quà **không cộng vào tiền hàng và không cộng vào khối lượng**, nên không giúp khách đạt mốc giảm giá và không sinh thêm điểm.
- Khách có thể **chỉ đến lấy quà** mà không mua gì — hoá đơn 0₫ vẫn hợp lệ.
- Khách vãng lai không cho số điện thoại thì không đổi quà được.

### Bảo đảm đúng đắn

- Số điểm được kiểm tra và trừ **trong cùng transaction với việc tạo hoá đơn**, bằng câu lệnh
  có điều kiện `WHERE points >= ?`. Hai máy bán hàng cùng đổi quà cho một khách thì chỉ
  một máy thành công, không bao giờ trừ âm điểm.
- Máy chủ tự kiểm tra sản phẩm có đúng là quà (`is_reward = 1`) hay không —
  không tin danh sách gửi từ trình duyệt.
- Dòng quà vẫn lưu **giá vốn**, nên báo cáo lãi không bị thổi phồng vì hàng tặng.
- Hoá đơn lưu `points_used`; mở lại hoá đơn cũ vẫn thấy rõ phần quà và số điểm đã trừ.

### Đổi loại quà hoặc mức điểm

- Mức điểm: sửa `RETAIL_POINTS_PER_REWARD` trong `backend/src/constants.js`.
- Loại nào được làm quà: bật/tắt cột `products.is_reward`. Mặc định đã bật cho
  ba loại 1kg (nếp, lứt, kê) qua migration `2026-09-mark-default-rewards`.
- Giao diện đọc thể lệ qua `GET /api/retail/policy` nên không phải sửa hai nơi.

## Một hồ sơ điểm cho cả quầy và online (cửa hàng chốt 06/09/2026)

Yêu cầu: *"lưu data ttin sdt khách để tích điểm = sdt đăng ký = sdt tài khoản đăng nhập order online"*.

### Nguyên tắc

**Số điện thoại là chìa khoá duy nhất.** Khách mua tại quầy hay đặt "đơn hàng online – giao
hàng tận nhà" đều cộng vào cùng một hồ sơ tích điểm, tra theo số điện thoại đã chuẩn hoá
về dạng `0xxxxxxxxx`. Một khách không còn có hai sổ điểm.

Logic dùng chung nằm ở `backend/src/loyalty.js`, cả hai luồng đều gọi vào đây:

| Hàm | Việc |
| --- | --- |
| `loyaltyPhoneForOrder(order)` | Lấy SĐT **của tài khoản đặt đơn**, không lấy SĐT người nhận trên đơn |
| `creditPoints(phone, {...})` | Tạo hoặc cập nhật hồ sơ `retail_customers`, trả về số điểm vừa cộng |
| `loyaltyProfile(phone)` | Đọc hồ sơ điểm |
| `onlineAccount(phone)` | Đọc tài khoản đăng nhập gắn với số đó |

> Cố ý lấy SĐT của **tài khoản**, không lấy SĐT trên địa chỉ nhận hàng: khách hay đặt hộ
> người khác, điểm phải về đúng người mua.

### Đơn online cũng được giảm giá

> **Đã đổi 08/09/2026.** Lúc đầu đơn online dùng chung mốc 300k/500k với quầy. Nay là ưu
> đãi 20.000₫ cho đơn đầu tiên của mỗi tài khoản — xem mục *"Chính sách giảm giá mới"* bên dưới.

Bảng `orders` có thêm ba cột `subtotal`, `discount`, `points_earned`.

**Máy chủ vẫn tự tính lại toàn bộ.** Con số trên trình duyệt chỉ để khách xem trước;
`POST /api/orders` lấy giá hiện tại trong kho, tự cộng tiền hàng rồi tự áp mức giảm —
không đọc bất kỳ số tiền nào do trình duyệt gửi lên.

### Điểm cộng đúng một lần

Điểm chỉ được cộng khi cửa hàng bấm **Hoàn thành**, và ghi ngay số điểm đã cộng vào
`orders.points_earned`:

- đơn đang *chờ xác nhận / đã xác nhận / đang giao* → **chưa** cộng điểm;
- đơn *đã huỷ* → **không** cộng điểm, hàng được hoàn về kho;
- `ALLOWED_TRANSITIONS` không cho quay lại trạng thái cũ, nên không có đường nào bấm
  *Hoàn thành* hai lần cho cùng một đơn.

### Đăng ký tài khoản cho khách ngay tại quầy

Nhân viên tra số điện thoại xong:

- **Số chưa có tài khoản** → hiện ô mời *"Chưa có tài khoản đặt hàng online"*. Bấm
  **Tạo tài khoản**, nhập tên khách, bấm **Gợi ý** để hệ thống sinh mật khẩu dễ đọc qua
  điện thoại (dạng `gao123456`), rồi bấm **Tạo tài khoản**. Màn hình hiện đúng câu để
  nhân viên đọc cho khách: *"số 09xxxxxxxx, mật khẩu gaoxxxxxx"*.
- **Số đã có tài khoản** → hiện dải xanh *"Đã có tài khoản đặt hàng online"* kèm số đơn
  giao tận nhà khách đã đặt, và báo rõ nếu tài khoản đang bị khoá.

API: `POST /api/retail/customers/account` (chỉ admin). Máy chủ từ chối nếu số đó đã có
tài khoản, mật khẩu vẫn được **hash bằng bcrypt** như mọi tài khoản khác, và mật khẩu
không bao giờ được đọc ngược ra — nếu khách quên thì dùng chức năng *đặt lại mật khẩu*
trong phần Quản lý tài khoản khách.

Nhắc nhân viên: đây là mật khẩu tạm, nên dặn khách tự đổi sau lần đăng nhập đầu tiên.

### Đã sửa kèm: form đăng ký bị đóng giữa chừng

Ô số điện thoại ở quầy tra cứu lại mỗi khi mất focus. Khi nhân viên bấm vào form đăng ký,
lần tra cứu thừa đó đưa màn hình về trạng thái *đang tải* và **làm mất form đang nhập dở,
đồng thời xoá luôn phần quà đã chọn**. Nay chỉ tra lại khi nhân viên thực sự sửa số hoặc
tự bấm nút *Tra cứu*.

### Đã sửa kèm: khách nhìn thấy giá nhập của cửa hàng

`GET /api/orders` và `GET /api/orders/:id` trả dòng hàng bằng `SELECT *`, nên từ khi thêm
cột `order_items.cost_price` (giá nhập) thì **khách xem đơn của mình là đọc được giá nhập
của cửa hàng**. Nay hai API chỉ trả đúng các cột được phép; giá nhập chỉ còn xuất hiện
trong khu vực quản trị. `npm run test:smoke` có hai phép thử canh việc này.

### Kiểm thử

`npm run test:manage` — **84 PASS · 0 FAIL** (toàn bộ ba bộ: **261 PASS · 0 FAIL**), trong đó:

- Đơn online từ 300k được giảm 10.000₫
- Điểm đơn online cộng vào ĐÚNG hồ sơ SĐT
- Đơn đang giao vẫn chưa cộng điểm
- Đơn bị huỷ không cộng điểm
- Mua tại quầy cộng tiếp vào cùng hồ sơ
- Đơn hoàn thành ghi lại số điểm đã cộng

## Ảnh sản phẩm: bốn cách đưa ảnh vào thay vì gõ đường dẫn

Trước đây trang quản trị chỉ có ô **"Đường dẫn ảnh"** để gõ tay. Ô đó vẫn lưu đúng, nhưng
chủ cửa hàng có ảnh trong điện thoại thì không có cách nào đưa vào, lại không có ảnh xem
trước nên gõ sai đường dẫn cũng không biết. Nay có nút chọn ảnh thật.

### Bốn cách đưa ảnh vào, dùng cách nào cũng được

Trong **Quản trị → Sản phẩm**, mở *Thêm loại gạo* hoặc *Sửa*, tới mục **Ảnh sản phẩm**:

1. **Bấm nút "Chọn ảnh từ máy"** — hoặc bấm thẳng vào ô ảnh — rồi chọn tệp.
   Trên điện thoại sẽ hiện luôn lựa chọn chụp ảnh mới.
2. **Kéo ảnh thả vào ô** bên trái. Ô sẽ đổi màu khi ảnh được kéo tới đúng chỗ.
3. **Dán bằng Ctrl + V**: bấm vào ô ảnh rồi dán tấm ảnh vừa sao chép — tiện khi
   ảnh lấy từ Zalo, Messenger hay ảnh chụp màn hình.
4. **"Chọn từ ảnh đã có"** — mở thư viện ảnh của cửa hàng, bấm một tấm là xong.
   Thư viện gồm ảnh từng tải lên (ghi ngày tải) và ảnh của các loại gạo khác
   (ghi tên loại gạo), nên muốn dùng lại ảnh nào cũng không phải nhớ tên tệp.

Ảnh hiện ngay ở ô xem trước. **Đổi ảnh khác** / **Bỏ ảnh** khi cần; để trống thì khách
thấy ảnh gạo mặc định. Mục *"Hoặc dán đường dẫn ảnh có sẵn"* vẫn giữ cách gõ tay như cũ.

Nhớ bấm **Lưu thay đổi** — tải ảnh lên xong vẫn phải lưu sản phẩm thì khách mới thấy.

### Ảnh được cất ở đâu

Ảnh nằm trong **chính tệp SQLite** (bảng `product_images`), không nằm trong thư mục của
máy chủ. Lý do: Render dựng lại máy là xoá sạch thư mục, còn tệp SQLite đã được gắn ổ đĩa
riêng qua `DATA_DIR`. Cho ảnh đi cùng cơ sở dữ liệu thì sao lưu một tệp là xong, không phải
thuê thêm dịch vụ lưu trữ.

| | |
| --- | --- |
| Tải lên | `POST /api/admin/images` — chỉ quản trị viên, thân yêu cầu là nội dung tệp ảnh |
| Thư viện | `GET /api/admin/images` — chỉ quản trị viên; ảnh đã tải lên + ảnh các loại gạo đang dùng |
| Xem ảnh | `GET /api/images/<id>.jpg` — ai cũng xem được, giống ảnh trong thư mục public |
| Lưu vào sản phẩm | `products.image_url` giữ đường dẫn `/api/images/<id>.jpg` |

### Những chỗ đã tính trước

- **Trình duyệt thu nhỏ ảnh trước khi gửi**: cạnh dài nhất còn 1200px, nén JPEG.
  Ảnh 867KB chụp sẵn qua bước này còn 167KB, nên cơ sở dữ liệu không phình.
  Giới hạn cứng ở máy chủ là 3MB.
- **Không tin `Content-Type` trình duyệt khai**: máy chủ đọc mấy byte đầu tệp để nhận dạng
  JPG / PNG / WEBP. Đổi tên tệp HTML thành `.jpg` rồi gửi lên sẽ bị từ chối — nếu không,
  máy chủ sẽ phát lại tệp đó cho khách.
- **Chỉ quản trị viên tải lên được**: khách thường nhận 403, chưa đăng nhập nhận 401.
- **Id ảnh phải đúng 32 ký tự hex**, đường dẫn lạ trả 404 chứ không đụng tới ổ đĩa.
- Ảnh không bao giờ đổi nội dung (mỗi lần tải lên sinh id mới) nên đặt
  `Cache-Control: immutable`, trình duyệt khách chỉ tải một lần.
- Ảnh trong suốt (PNG) được tô nền trắng trước khi chuyển sang JPG, tránh ra nền đen.
- **Tải lên đúng tấm ảnh đã có thì dùng lại bản cũ**, không lưu thêm bản trùng. Máy chủ
  so sánh bằng vân tay SHA-256 của nội dung ảnh (cột `product_images.sha256`), nên thư
  viện không đầy những tấm giống hệt nhau và cơ sở dữ liệu không phình vô ích.

### Việc chưa làm

Đổi ảnh của một sản phẩm thì **ảnh cũ vẫn nằm lại** trong bảng `product_images` — đó cũng
là chủ ý, vì ảnh cũ vẫn hiện trong thư viện để chọn lại. Mỗi ảnh khoảng 150KB nên với một
cửa hàng thì không đáng kể, nhưng nếu về sau tải lên rất nhiều thì nên có lệnh dọn những
ảnh không sản phẩm nào dùng tới.

### Kiểm thử

`npm run test:manage` — **99 PASS · 0 FAIL**, thêm 15 phép thử cho phần ảnh:
tải lên, xem lại đúng nguyên vẹn, đúng kiểu ảnh, tải trùng thì dùng lại bản cũ, thư viện
liệt kê đúng và không lặp, khách không xem được thư viện, tệp giả danh bị chặn, chưa đăng
nhập, khách thường, ảnh không tồn tại, id bất thường và gắn ảnh vào sản phẩm.

Kéo thả, dán Ctrl+V và chọn từ thư viện được kiểm tra bằng Chrome thật.

## Chính sách giảm giá mới: hai kênh, hai cách (cửa hàng chốt 08/09/2026)

Trước đây cả đơn online lẫn hoá đơn quầy dùng chung mốc "từ 300k giảm 10k, từ 500k giảm 20k".
Nay hai kênh tách hẳn. **Tích điểm thì vẫn giống nhau ở cả hai kênh.**

| | Đặt online | Mua tại quầy |
| --- | --- | --- |
| Giảm giá | **20.000₫ cho đơn ĐẦU TIÊN** của mỗi tài khoản | Chỉ hoá đơn **từ 50kg**, giảm theo **% nhân viên nhập tay** (tối đa 50%) |
| Giảm tự động theo tiền | Không còn | Không còn |
| Tích điểm | Có — 1.000₫ = 1 điểm | Có — 1.000₫ = 1 điểm |

Toàn bộ nằm ở `backend/src/constants.js`: `FIRST_ORDER_DISCOUNT`,
`RETAIL_DISCOUNT_MIN_KG`, `RETAIL_DISCOUNT_MAX_PERCENT`, `RETAIL_VND_PER_POINT`.

### Đơn online: ưu đãi đơn đầu tiên

"Đơn đầu tiên" nghĩa là tài khoản **chưa có đơn nào khác đang còn hiệu lực**:

- Đơn *đã huỷ* không tính, nên khách lỡ đặt rồi huỷ vẫn được hưởng ở lần đặt sau.
- Đơn *còn chờ xác nhận* thì có tính, nên khách không thể đặt liền hai đơn để ăn ưu đãi hai lần.
- Câu lệnh kiểm tra nằm **trong cùng transaction** với lệnh tạo đơn, nên hai yêu cầu gửi
  song song cũng chỉ một đơn được giảm.
- Nếu tiền hàng nhỏ hơn 20.000₫ thì chỉ giảm bằng đúng tiền hàng, không bao giờ âm.

Giỏ hàng và trang đặt hàng hỏi `GET /api/orders/discount` để hiện trước cho khách. Đó chỉ
là con số xem trước — **máy chủ vẫn tự quyết** khi thật sự tạo đơn.

### Mua tại quầy: giảm % theo khối lượng

Máy bán hàng cộng tổng số kg của hoá đơn và hiện ngay dưới dòng *Tiền hàng*:

- Chưa đủ 50kg → ô nhập % bị **khoá**, kèm dòng nhắc còn thiếu bao nhiêu kg.
- Đủ 50kg → nhân viên gõ mức % cho hoá đơn đó. Số tiền giảm hiện ngay.
- Máy chủ **tự tính lại**: kiểm tra lại khối lượng, chặn % vượt 50, rồi tính
  `giảm = floor(tiền hàng × % / 100)`. Trình duyệt gửi sẵn số tiền giảm cũng không được tin.
- Hoá đơn lưu cả `discount_percent` và `total_kg`, nên mở lại hoá đơn cũ vẫn biết
  hôm đó cửa hàng giảm bao nhiêu phần trăm và hoá đơn nặng bao nhiêu.
- **Quà đổi điểm không tính vào khối lượng** (cũng như không tính vào tiền hàng),
  nên không ai lấy quà để đẩy hoá đơn cho đủ 50kg.

### Khối lượng mỗi loại gạo lấy từ đâu

Cột mới `products.weight_kg`. Migration tự suy từ tên đơn vị: `"bao 10kg"` → 10,
`"túi 5kg"` → 5. Toàn bộ 52 loại đang có đều suy đúng, không loại nào còn 0kg.

Form sản phẩm trong trang quản trị có thêm ô **Khối lượng (kg)** ngay cạnh *Đơn vị*.
Bỏ trống thì hệ thống tự suy lại từ đơn vị. Loại gạo nào bán theo đơn vị lạ
(ví dụ "bao" không ghi số kg) thì cửa hàng nhập tay vào đây, nếu không loại đó
sẽ được tính 0kg và không giúp hoá đơn đạt mốc 50kg.

### Trang quản trị hiện thông tin giảm giá

Thẻ đơn hàng trong **Quản trị → Đơn hàng** nay hiện đủ:

- *Tiền hàng* → *Giảm giá* (ghi rõ "đơn đầu tiên của khách") → *Khách trả*;
- dòng điểm: đơn chưa xong ghi *"Sẽ cộng N điểm khi bấm Hoàn thành"*, đơn đã xong ghi
  *"Đã cộng N điểm cho <số điện thoại>"*.

Đơn không được giảm thì chỉ hiện *Khách trả*, không bày thêm dòng thừa.

### Kiểm thử

- `npm run test:smoke` — **82 PASS · 0 FAIL**
- `npm run test:retail` — **107 PASS · 0 FAIL**, trong đó: hoá đơn to tiền nhưng chưa đủ
  50kg vẫn không giảm; nhập % khi chưa đủ 50kg bị từ chối; đủ 50kg giảm đúng %;
  đủ 50kg nhưng không nhập % thì không giảm; % vượt trần và % âm đều bị từ chối;
  hoá đơn lưu đúng `discount_percent` và `total_kg`.
- `npm run test:manage` — **104 PASS · 0 FAIL**, trong đó: đơn đầu tiên giảm 20.000₫;
  đơn thứ hai và đơn lớn về sau không giảm; tài khoản khác vẫn được ưu đãi của mình;
  huỷ đơn đầu rồi đặt lại vẫn được giảm; đơn rẻ hơn 20.000₫ chỉ giảm bằng đúng tiền hàng.
- Giao diện được kiểm bằng Chrome thật: giỏ hàng và trang đặt hàng của khách mới,
  thẻ đơn của quản trị viên, và máy bán hàng (khoá ô % ở 20kg, mở ở 50kg, nhập 10%
  ra đúng −145.000₫ trên hoá đơn 1.450.000₫).

### Điều cửa hàng nên cân nhắc

Ưu đãi 20.000₫ hiện **không kèm mức mua tối thiểu**, đúng như yêu cầu. Nghĩa là khách
đặt một túi gạo 35.000₫ cho đơn đầu vẫn được giảm 20.000₫, còn đơn dưới 20.000₫ thì
khách trả 0₫. Nếu muốn chặn, thêm mức tối thiểu (ví dụ chỉ áp dụng cho đơn từ 150.000₫)
là sửa ở `backend/src/routes/orders.js` chỗ tính `discount`.


## Sửa lỗi trên Vercel: mọi thao tác lưu đều bị chặn

Cửa hàng báo "lưu thông tin khách hàng trên Vercel không hoạt động", "sửa sản phẩm
không thay đổi được". Đọc thì thấy trang web vẫn hiện đủ dữ liệu, chỉ có lưu là hỏng.

### Nguyên nhân

Vercel kết thúc HTTPS ở lớp proxy rồi gọi hàm serverless bằng HTTP nội bộ. Express chỉ
đọc `X-Forwarded-Proto` khi được bật `trust proxy`, mà `TRUST_PROXY` không được đặt, nên
`req.protocol` luôn là `http`. Lớp chống CSRF lại so Origin theo cả giao thức:

```js
origin === `${req.protocol}://${req.get('host')}`   // "http://…" vs "https://…"
```

Trình duyệt gửi `Origin: https://<tên miền>`, không khớp `http://<tên miền>` → **403
"Nguồn yêu cầu không được phép."** cho *mọi* POST/PUT/PATCH/DELETE.

Đọc dữ liệu thì không sao: trình duyệt không gửi Origin cho GET cùng nguồn, nên trang
web trông vẫn bình thường và lỗi chỉ lộ ra khi bấm nút lưu.

Tái hiện được bằng một lệnh curl:

```
POST /api/auth/login  + Origin: https://host   ->  403
POST /api/auth/login  + Origin: http://host    ->  200
```

### Đã sửa hai chỗ

1. **Tin đúng một tầng proxy khi chạy trên Vercel.** `trustedProxy()` nay trả về `1` khi
   thấy biến `VERCEL`/`VERCEL_ENV` mà `TRUST_PROXY` bỏ trống. Đặt `TRUST_PROXY=0` vẫn tắt
   được. Việc này còn sửa luôn một lỗi thứ hai chưa ai để ý: khi không tin proxy,
   `express-rate-limit` lấy địa chỉ IP nội bộ của Vercel cho *tất cả* khách, nên giới hạn
   20 lần đăng ký / 15 phút bị gom chung và cả cửa hàng có thể bị khoá vì vài người dùng.

2. **So Origin theo host thay vì theo "giao thức://host".** Sau một proxy kết thúc TLS
   (Vercel, Render, Nginx) thì giao thức mà ứng dụng thấy không còn đáng tin để so sánh.
   Việc chống CSRF không hề yếu đi: trang của kẻ tấn công nằm ở tên miền khác nên Origin
   luôn có host khác.

### Kiểm thử

`npm run test:security` có thêm 5 phép thử dựng hẳn một bản chạy giả lập Vercel
(`VERCEL=1`, không đặt `TRUST_PROXY`, không đặt `CLIENT_ORIGIN`):

- trình duyệt trên chính tên miền đó đăng nhập được;
- quản trị viên tạo được sản phẩm qua phiên cookie;
- quản trị viên **sửa được** sản phẩm và số liệu lưu đúng;
- yêu cầu ghi từ tên miền lạ vẫn bị chặn 403;
- `trustedProxy()` trả đúng giá trị cho từng trường hợp.

Bản giả lập này chạy bằng **driver libSQL** đúng như production, nên từ nay bộ kiểm thử
bảo vệ cả đường đi Turso chứ không chỉ better-sqlite3.

Đã thử khôi phục mã cũ để chắc chắn bộ kiểm thử bắt được lỗi — nó fail đúng ở phép thử
đầu tiên.

## Xoá hẳn sản phẩm và tài khoản khách

Trước đây trang quản trị chỉ có "Ẩn" (sản phẩm) và "Khoá" (tài khoản). Nay có thêm nút
**Xoá hẳn** màu đỏ, xoá thật khỏi cơ sở dữ liệu.

### Sản phẩm — `DELETE /api/admin/products/:id/permanent`

Xoá được cả loại đã từng bán. An toàn vì đơn hàng và hoá đơn đều đã **chụp lại tên, đơn
vị và giá lúc bán** (`order_items`, `retail_invoice_items`, khoá ngoại `ON DELETE SET
NULL`), nên lịch sử mua bán và doanh thu vẫn nguyên vẹn — chỉ mất liên kết tới dòng sản
phẩm. Lịch sử nhập kho của riêng loại đó thì mất theo vì không còn ý nghĩa.

Thông báo sau khi xoá nói rõ còn bao nhiêu dòng lịch sử được giữ lại. Nút "Ẩn" vẫn còn
cho trường hợp chỉ muốn tạm ngừng bán.

### Tài khoản khách — `DELETE /api/admin/customers/:id`

**Chỉ xoá được tài khoản chưa từng đặt đơn nào.** Khoá ngoại `orders.user_id` là
`ON DELETE CASCADE`, nên xoá một khách đã mua sẽ kéo theo toàn bộ đơn của họ và làm hụt
doanh thu đã ghi nhận. Trường hợp đó máy chủ trả 409 kèm câu nhắc dùng nút *Khoá*.

Trong danh sách khách, nút *Xoá hẳn* tự mờ đi với những khách đã có đơn, kèm chú thích
nói rõ vì sao — người dùng biết trước thay vì bấm rồi mới nhận lỗi.

Điểm tích luỹ nằm ở bảng riêng theo số điện thoại nên **không mất** khi xoá tài khoản
đăng nhập.

### Kiểm thử

`npm run test:manage` thêm 13 phép thử: ẩn khác xoá hẳn, xoá hẳn thì biến mất, xoá lần
nữa trả 404, khách thường không xoá được (403), xoá hẳn loại đã bán mà hoá đơn cũ vẫn giữ
đúng tên và giá, xoá tài khoản chưa mua gì, và khách đã có đơn thì bị từ chối mà không mất
tài khoản lẫn đơn hàng.


## Sửa lỗi "Lỗi máy chủ" khi đặt hàng trên Vercel (14/09/2026)

### Triệu chứng

Trên trang Vercel, bấm *Xác nhận đặt hàng* báo **"Lỗi máy chủ. Vui lòng thử lại."**
Cùng giỏ hàng, cùng địa chỉ đó chạy ở máy thì đặt được bình thường.

### Nguyên nhân

Trên Vercel ứng dụng dùng Turso (libSQL qua HTTP). Ở chế độ này, câu lệnh được
`db.prepare()` **trước khi** mở transaction không chạy cùng phiên với transaction đó.
Route tạo đơn chuẩn bị sẵn 4 câu lệnh (đọc sản phẩm, tạo đơn, tạo dòng hàng, trừ kho)
ở ngoài rồi mới chạy bên trong `db.transaction()`, nên hỏng ngay câu đầu tiên.

better-sqlite3 ở máy không phân biệt hai trường hợp này, vì vậy lỗi lọt qua cả 5 bộ
kiểm thử. Route thêm địa chỉ không bị vì nó chuẩn bị câu lệnh ngay bên trong transaction.

### Đã sửa

- `backend/src/routes/orders.js` — đưa 4 câu lệnh vào trong transaction tạo đơn.
- `backend/src/routes/retail.js` — lưu hoá đơn bán tại quầy mắc đúng lỗi này (câu đọc
  sản phẩm); cũng đã sửa, dù chưa ai kịp gặp.
- Logic, thứ tự và điều kiện chống bán vượt kho giữ nguyên.

### Để lỗi này không lọt lại

Biến môi trường `DB_STRICT_TRANSACTIONS=1` bật một lớp kiểm tra trong
`backend/src/database.js`: câu lệnh chuẩn bị ngoài transaction mà chạy bên trong sẽ ném
lỗi ngay ở máy, kể cả với better-sqlite3. Fixture kiểm thử bật sẵn, nên `test:security`
và `test:isolated` luôn chạy ở chế độ này. Khi chạy tay `test:smoke` / `test:retail` /
`test:manage`, khởi động API kèm biến này.

Đã thử lại mã **trước khi sửa** ở chế độ nghiêm ngặt: lớp kiểm tra chặn đúng câu
`SELECT * FROM products WHERE id = ? AND is_active = 1` của luồng đặt hàng.

**Quy tắc khi viết route mới:** trong `db.transaction(() => { … })`, luôn gọi
`db.prepare()` bên trong callback.

### Log lỗi rõ hơn

Log `request_error` phía máy chủ nay ghi thêm phương thức, đường dẫn và thông báo lỗi
của driver (tối đa 200 ký tự, không có giá trị tham số). Nếu Vercel còn báo lỗi máy
chủ ở đâu đó, mở **Vercel → Logs**, tìm `request_error` là thấy ngay nguyên nhân.

## Bộ lọc danh mục và 3 sản phẩm một hàng (26/09/2026)

### Lưới sản phẩm

Danh mục hiện **3 sản phẩm một hàng** ở mọi cỡ màn hình. Trên điện thoại mỗi thẻ chỉ giữ
ảnh, tên (tối đa 2 dòng), giá và nút thêm; mô tả và xuất xứ được ẩn để vừa khung. Ảnh
WebP được khai báo lại kích thước cho lưới 3 cột nên điện thoại tải bản nhỏ hơn.

### Ba bộ lọc nhóm mặt hàng

Nằm ở hàng chip trên cùng, phía trên các chip loại gạo cũ.

| Bộ lọc | Sản phẩm nào hiện | Cửa hàng cần làm gì |
| --- | --- | --- |
| **Đang giảm giá** | Giá gốc cao hơn giá bán | Nhập ô *Giá gốc* khi sửa sản phẩm |
| **Gạo nhà hàng · bao 25kg** | Nhóm Gạo, khối lượng từ 25kg | Không cần — tự nhận từ đơn vị "bao 25kg" |
| **Thực phẩm khô** | Nhóm hàng là Thực phẩm khô | Chọn *Nhóm hàng* khi thêm sản phẩm |

Máy chủ lọc theo mã nhóm cố định trong `CATALOG_GROUPS` (`backend/src/constants.js`),
không ghép chữ khách gửi vào câu SQL; mã lạ bị từ chối 400.

### Giảm giá chỉ là nhãn hiển thị

Ô **Giá gốc** mới chỉ dùng để hiện nhãn −X% và gạch giá cũ. **Khách luôn trả đúng giá bán**,
nên cách tính tiền của đơn online, hoá đơn quầy, điểm tích luỹ và ưu đãi đơn đầu tiên đều
không đổi. Có phép thử đặt hàng một sản phẩm đang giảm giá để canh điều này.

- Giá gốc phải cao hơn giá bán, không thì báo lỗi ngay trên form.
- Muốn thôi giảm giá: xoá trống ô *Giá gốc*.
- Nâng giá bán lên vượt giá gốc cũ sẽ bị chặn, vì nhãn giảm giá khi đó sẽ sai.

### Dữ liệu chưa có

Lúc triển khai, **chưa sản phẩm nào đang giảm giá và chưa có mặt hàng đồ khô**, nên hai bộ
lọc này hiện thông báo trống. Tôi không tự đặt giá giảm hay thêm mặt hàng. *Kê vàng* đang
để ở nhóm Gạo; đổi sang Thực phẩm khô nếu cửa hàng muốn.

### Thay đổi cơ sở dữ liệu

Bảng `products` thêm `category` (mặc định `'gao'`) và `original_price` (mặc định 0). Phiên
bản schema lên `schema:2026-09-26-v1`; Production tự chạy migration khi build.


## Banner đổi ảnh, hàng giảm giá lên đầu, mã đơn online (26/09/2026)

### Ảnh banner trang chủ

*Đã thay bằng banner chạy vòng nhiều ảnh, xem mục "Banner chạy vòng và khung liên hệ tư vấn"
bên dưới.* Ảnh banner đơn cũ vẫn được giữ và tự thành ảnh đầu tiên của vòng chạy.

### Hàng đang giảm giá hiện lên đầu

Danh mục xếp hàng còn trước, rồi trong số hàng còn, **hàng đang giảm giá lên đầu tiên**. Hàng
đã hết không chiếm chỗ đầu dù đang giảm giá.

### Đợt giảm giá cửa hàng yêu cầu

Áp một lần lúc triển khai, qua migration `2026-09-26-first-sale-…`:

| Sản phẩm | Giá trước | Giảm | Giá bán mới |
| --- | --- | --- | --- |
| Gạo 4 Mùa Cỏ May · túi 5kg | 140.000₫ | 25% | 105.000₫ |
| Gạo Cỏ May thơm · túi 5kg (bao hình bông sen) | 120.000₫ | 25% | 90.000₫ |
| Gạo Cỏ May · bao 25kg | 470.000₫ | 5% | 446.500₫ |
| Gạo Quê · bao 25kg | 450.000₫ | 5% | 427.500₫ |

- Nhận đúng sản phẩm bằng **ảnh bao bì + quy cách**, không dựa vào số thứ tự, vì số thứ tự có
  thể khác giữa các cơ sở dữ liệu. "Cỏ May bông sen" được xác định từ ảnh: túi xanh có bông
  sen hồng là *Gạo Cỏ May thơm*; *Gạo 4 Mùa* là bao hình lá lúa.
- Bỏ qua sản phẩm đã đang giảm giá hoặc chưa có giá, nên không bao giờ giảm chồng.
- 5% của 470.000₫ và 450.000₫ ra số lẻ 500₫. Giữ đúng 5%; muốn làm tròn thì sửa giá bán
  trong trang quản trị.
- Kết thúc đợt giảm giá: xoá trống ô *Giá gốc* của sản phẩm, rồi đặt lại giá bán cũ.
- **Không giảm** "Gạo Cỏ May ST25 - 25KG": sản phẩm này đang có giá 750₫ với đơn vị "kg",
  gần như chắc chắn là nhập sai giá (có lẽ 750.000₫). Cần sửa giá trước.

### Mã đơn online tự tạo

Mỗi đơn online có mã dạng **DH000123**, cùng kiểu với mã hoá đơn quầy HD000123. Mã gán ngay
lúc tạo đơn, trong cùng transaction, và đơn cũ được cấp mã tự động khi triển khai. Cột
`orders.code` có ràng buộc không trùng.

Mã hiện ở trang *Đơn của tôi*, trong thông báo đặt hàng thành công, trên thẻ đơn của quản trị,
trong hộp xác nhận huỷ đơn, và trong tệp Excel (trước đây Excel tự ghép `DH` + số không đệm).


## Định vị khách, điểm theo loại gạo, nhóm khách, đổi điểm (02/10/2026)

### Lấy định vị của khách

Trong form địa chỉ (lúc đặt hàng hoặc ở trang Tài khoản) có nút **📍 Dùng vị trí hiện tại**.
Trình duyệt luôn hỏi khách có cho phép không; khách có thể bỏ qua, vì địa chỉ chữ vẫn bắt buộc
như cũ. Bấm xong sẽ hiện *Đã ghim vị trí giao hàng*, kèm sai số (ví dụ khoảng 15 m), nút
*Xem bản đồ* và *Bỏ vị trí*. Sai số trên 200 m thì trang nhắc khách bật GPS và lấy lại.

- Vị trí lưu cùng địa chỉ (làm tròn khoảng 1 m). Mỗi đơn giữ bản sao vị trí lúc đặt.
- **Quản trị → Đơn hàng**: đơn có vị trí sẽ có link *📍 Mở vị trí khách ghim trên Google Maps*
  để người giao bấm chỉ đường. Chi tiết khách và tệp Excel (cột *Vị trí giao hàng*) cũng có link.
- Chỉ chính khách và cửa hàng xem được vị trí. Không gửi vị trí cho dịch vụ bản đồ nào; link
  Google Maps chỉ mở khi người dùng bấm vào.
- Trước đây `vercel.json` chặn hẳn quyền định vị (`geolocation=()`). Giờ cho phép chính trang web
  (`geolocation=(self)`); camera và micro vẫn bị chặn.

### Cộng điểm theo loại gạo

**Quản trị → Sản phẩm → Sửa**, mục *Tích điểm cho loại này* có hai nút:

- **Theo tiền** (mặc định, giống trước đây): 1.000₫ khách thực trả = 1 điểm.
- **Điểm riêng**: tự nhập số điểm cho mỗi túi/bao, ví dụ 150 điểm mỗi bao 25kg. Khách mua bao
  nhiêu túi thì được cộng bấy nhiêu lần, không phụ thuộc giảm giá hay voucher. Nhập 0 nghĩa là
  loại này không cộng điểm.

Một đơn có cả hai kiểu thì cộng riêng từng phần. Phần theo tiền tính trên số tiền khách thực trả,
sau khi chia đều giảm giá theo tỉ lệ tiền hàng. Quà đổi điểm không sinh điểm. Áp dụng cho cả đơn
online (cộng khi bấm *Hoàn thành*) và hoá đơn quầy (cộng ngay). Mỗi dòng đơn online giữ quy tắc
điểm lúc đặt, nên đổi cài đặt sau này không làm sai điểm của đơn đang chờ. Khách thấy nhãn
*★ +150 điểm mỗi bao 25kg* trên thẻ sản phẩm. Giỏ hàng và trang đặt hàng báo trước số điểm
sẽ được cộng.

Cũng trong form đó có ô **Làm quà đổi 1.000 điểm**, để bật hoặc tắt một loại trong danh sách quà.

### Nhóm khách: thường / nhà hàng / buôn · đại lý

- **Quản trị → Khách hàng**: hàng nút lọc *Tất cả · Khách thường · Khách nhà hàng · Khách buôn ·
  đại lý*, kèm số khách mỗi nhóm. Mỗi khách có hàng nút **Thường / Nhà hàng / Buôn · đại lý**;
  bấm là xếp nhóm ngay. Danh sách cũng hiện điểm tích luỹ của từng khách.
- **Bán hàng tại quầy**: tra số điện thoại thì thấy và đổi được nhóm ngay trên thẻ khách.
- Nhóm lưu theo **số điện thoại**, cùng chỗ với điểm tích luỹ, nên online và tại quầy luôn khớp.
  Khách chưa xếp nhóm mặc định là khách thường. Tài khoản chưa có số điện thoại thì chưa xếp được.
- Hiện nhóm khách chỉ để phân loại và lọc. Chưa có giá hay chiết khấu riêng theo nhóm.

### Đổi 1.000 điểm: voucher 30.000₫ hoặc 1kg gạo nếp / gạo lứt / mì chũ

Mỗi 1.000 điểm đổi được **một** trong các lựa chọn sau:

- **Voucher giảm 30.000₫** vào đơn online hoặc hoá đơn quầy.
- **1kg quà miễn phí**: các loại đang bật *Làm quà đổi 1.000 điểm*. Lần triển khai này tự đặt
  danh sách quà đúng như yêu cầu: gạo nếp 1kg, gạo lứt 1kg và mì chũ 1kg. **Kê vàng không còn là
  quà.** Sau này bật hoặc tắt ở form sản phẩm.

**Online**: trang đặt hàng có mục *4 · Đổi điểm tích luỹ* khi khách có điểm. Khách chọn số voucher
và quà bằng nút − / +, không vượt số điểm đang có. Điểm bị trừ ngay khi đặt. **Huỷ đơn thì hoàn
lại điểm và trả quà về kho**, đúng một lần, trong cùng transaction với việc đổi trạng thái đơn.
Voucher dùng chung được với ưu đãi 20.000₫ đơn đầu, nhưng tổng voucher không được lớn hơn số tiền
còn phải trả, để khách không mất điểm oan. Quà nằm trong đơn với giá 0₫ và trừ kho như hàng bán.
Trang *Tài khoản* hiện số điểm và cách đổi.

**Tại quầy**: khung *Đổi quà* có thêm dòng *Voucher giảm 30.000₫*, cạnh các túi quà 1kg. Voucher trừ
sau giảm giá %, ghi riêng trên hoá đơn, trên bản in và trong thống kê giảm giá.

**Máy chủ tự kiểm tra hết**: đủ điểm (trừ có điều kiện, hai lần đổi cùng lúc không thể trừ quá),
quà phải nằm trong danh sách và còn hàng, voucher không vượt tiền hàng. Trình duyệt chỉ hiển thị
trước.

### Đơn huỷ không được cộng điểm (03/10/2026)

- **Online**: điểm chỉ được cộng khi admin bấm *Hoàn thành*. Đơn bị huỷ ở bất kỳ bước nào trước
  đó (chờ xác nhận, đã xác nhận, đang giao), dù khách tự huỷ hay cửa hàng huỷ, đều không được
  cộng điểm. Đơn đã hoàn thành thì không huỷ được nữa, nên không có cách cộng điểm rồi huỷ đơn.
  Điểm đã dùng để đổi voucher/quà trong đơn huỷ thì được hoàn lại như mục trên. Giỏ hàng, trang
  đặt hàng, đơn đã huỷ của khách và thẻ đơn ở trang quản trị đều ghi rõ quy tắc này.
- **Tại quầy**: lập phiếu **trả hàng** (có hoàn tiền) thì trừ lại điểm của phần hàng trả, theo tỉ
  lệ tiền hoàn trên số tiền khách đã trả. Hoàn hết tiền thì trừ hết điểm của hoá đơn đó. Trả làm
  nhiều lần cũng không bị trừ trùng. Khách đã lỡ tiêu số điểm đó thì chỉ trừ tới 0. Phiếu **đổi
  hàng** (không hoàn tiền) giữ nguyên điểm. Số điểm đã trừ ghi trên phiếu (cột
  `retail_returns.points_removed`, migration `schema:2026-10-03-v1`).

### Thay đổi cơ sở dữ liệu

Migration `schema:2026-10-02-v1` chỉ **thêm cột**, không xoá hay sửa dữ liệu cũ:

- `delivery_addresses.latitude / longitude / location_accuracy`
- `orders.delivery_lat / delivery_lng / voucher_discount / points_used / points_phone`
- `products.points_per_unit`, `order_items.points_per_unit / is_reward`
- `retail_invoices.voucher_discount`, `retail_customers.segment`

Migration dữ liệu duy nhất là danh sách quà nói trên (chạy một lần): bật mì chũ loại 1kg, tắt kê
vàng. Ở `orders`, cột `discount` vẫn là **tổng** tiền giảm (đơn đầu + voucher), còn
`voucher_discount` là phần voucher.


## Giờ giao gạo và khung nhắc ở trang đặt hàng (07/10/2026)

Giờ làm việc của cửa hàng: **sáng 07h00–11h30**, **nghỉ trưa 11h30–13h30**, **chiều 13h30–18h00**,
nghỉ từ 18h00. Khung chiều đổi từ 14h00 sang 13h30.

| Khách đặt lúc | Được giao |
|---|---|
| Trước 07h00 | Buổi sáng hôm đó, từ 7h00 |
| 07h00 – 11h30 | Trong buổi sáng |
| 11h30 – 13h30 (nghỉ trưa) | Buổi chiều, từ 13h30 |
| 13h30 – 18h00 | Trong buổi chiều |
| Từ 18h00 | Sáng hôm sau, từ 7h00 |

- Trang đặt hàng (có tài khoản) và trang đặt hàng nhanh đều có khung nhắc. Dòng đầu nói rõ
  "Đặt bây giờ (12:10): cửa hàng đang nghỉ trưa, đơn được giao chiều nay từ 13h30"; bên dưới là
  lịch trong ngày, dòng đang áp dụng được tô đậm. Ở trang đặt nhanh, lịch thu gọn sau nút
  "Xem giờ giao hàng trong ngày" để trang ngắn.
- Khung giờ được **chọn sẵn** theo giờ hiện tại (đặt giờ nghỉ trưa thì chọn sẵn buổi chiều). Mỗi
  nút ghi "Hôm nay" hoặc "Ngày mai"; ví dụ đặt lúc 15h mà chọn buổi sáng thì là sáng mai.
- Giờ luôn tính theo **giờ Việt Nam**, kể cả khi điện thoại của khách đặt múi giờ khác. Khung nhắc
  tự cập nhật mỗi phút nếu khách để trang mở lâu.
- **Trang quản trị** và trang **Đơn của tôi** ghi kèm **ngày giao**, suy ra từ giờ đặt và khung
  giờ khách chọn (ví dụ "Buổi chiều (13h30–18h00) · ngày 07/10").
- Chưa xử lý ngày nghỉ, lễ Tết hay Chủ nhật. Nếu cửa hàng có lịch nghỉ, cần báo để thêm vào.
- **Giờ theo máy chủ**: trang hỏi giờ chuẩn của máy chủ (`GET /api/time`) một lần rồi bù chênh lệch,
  nên máy khách đặt sai giờ vẫn thấy đúng giờ giao. Khung giờ chọn sẵn tự chỉnh khi đồng bộ xong
  hoặc khi qua mốc giờ, trừ khi khách đã tự bấm chọn.

## Chân trang: giờ làm việc và các cơ sở (07/10/2026)

Cuối mọi trang khách có:
- **Giờ làm việc**: sáng 07h00–11h30, nghỉ trưa 11h30–13h30, chiều 13h30–18h00, kèm ghi chú
  "Đặt online lúc nghỉ trưa giao buổi chiều; đặt sau 18h00 giao sáng hôm sau". Giờ này lấy cùng
  nguồn với khung nhắc ở trang đặt hàng; muốn đổi giờ thì sửa `SHOP_HOURS` trong
  `frontend/src/api.js` và các dòng giờ trong `Footer.jsx`, `DeliveryHours.jsx`.
- **Số điện thoại tư vấn** (nếu đã nhập), bấm là gọi.
- **Các cơ sở**: tên, địa chỉ, nút **Chỉ đường** (mở Google Maps theo địa chỉ) và số điện thoại
  từng cơ sở.

**Địa chỉ các cơ sở chưa được cung cấp nên chưa có trên trang**, mã nguồn không có địa chỉ mẫu.
Nhập ở **Quản trị → Sản phẩm → Trang chủ: banner và liên hệ → Các cơ sở cửa hàng**: bấm
"+ Thêm cơ sở", điền tên (không bắt buộc, để trống thì hiện "Cơ sở 1, 2…"), địa chỉ đầy đủ và
số điện thoại (không bắt buộc), rồi bấm **Lưu trang chủ**. Tối đa 5 cơ sở. Chưa có cơ sở nào thì
phần này được ẩn. Dữ liệu lưu ở `app_settings` (khoá `store_branches`), không đổi cấu trúc bảng.


## Đặt hàng nhanh không cần tài khoản (03/10/2026)

Khách chưa đăng nhập vào **Giỏ hàng** sẽ thấy nút chính **Đặt hàng ngay · Không cần tạo tài
khoản**, dẫn tới trang `/dat-nhanh`. Bên dưới có link nhỏ "Đã có tài khoản? Đăng nhập để dùng
điểm". Khách đã đăng nhập vẫn dùng trang đặt hàng cũ (sổ địa chỉ, đổi điểm).

### Trang `/dat-nhanh`, dành cho người không quen dùng điện thoại

- Một trang duy nhất. Chữ to (ô nhập khoảng 18px, cao 56px), nút lớn (cao 62px), ít ô nhất có
  thể: **họ tên, số điện thoại, địa chỉ**; ghim vị trí là tuỳ chọn. Giờ giao và cách trả tiền chọn
  bằng hai nút to; ghi chú ẩn sau link "+ Thêm ghi chú".
- **Máy tính** (từ khoảng 1366×768): cả form và nút "Đặt hàng ngay · tổng tiền" nằm gọn trong một
  màn hình. **Điện thoại**: phần form dài khoảng một màn hình. Thanh "Tổng tiền · Đặt hàng ngay"
  luôn dính ở đáy (thanh tab dưới cùng được ẩn ở trang này), tóm tắt đơn nằm bên dưới form.
- Khuyến khích chốt đơn: nhắc ưu đãi 20.000₫ cho đơn đầu tiên, "Cửa hàng gọi xác nhận trước khi
  giao", "Miễn phí giao hàng", "Đơn giao xong được tích điểm vào số điện thoại".
- Bấm đặt khi còn thiếu thông tin thì mỗi ô báo lỗi bằng chữ to, con trỏ nhảy vào ô đầu tiên bị sai.
- Thông tin nhận hàng được nhớ trên máy của khách (`localStorage`, khoá `gao_quick_info`) để lần
  sau khỏi gõ lại; có nút "Không phải tôi?" để xoá.
- Đủ ba ngôn ngữ.

### Sau khi đặt

Màn hình "Đặt hàng thành công" hiện mã đơn (chữ lớn), số điện thoại cửa hàng sẽ gọi, tổng tiền,
số tiền được giảm và số điểm sẽ cộng. Bên dưới là ô **Tạo tài khoản (không bắt buộc)**: tên và
số điện thoại lấy sẵn từ đơn, khách chỉ cần đặt mật khẩu. Tạo xong thì đơn vừa đặt được chuyển
vào "Đơn của tôi" của tài khoản mới. Bỏ qua thì đơn vẫn được giao bình thường.

### Quy tắc

- **Ưu đãi đơn đầu tiên 20.000₫**: mỗi tài khoản một lần **và mỗi số điện thoại một lần**. Đơn mua
  nhanh được giảm nếu số điện thoại đó chưa từng có đơn (chưa huỷ), dù là đơn mua nhanh hay của
  tài khoản mang số đó. Ngược lại, tài khoản cũng không được giảm lần nữa nếu số của tài khoản đã
  từng đặt mua nhanh.
- **Tích điểm**: đơn mua nhanh giao xong được cộng điểm vào số điện thoại trên đơn, theo đúng quy
  tắc điểm của từng loại gạo. Đơn huỷ không được cộng.
- **Đổi điểm**: mua nhanh **không** đổi điểm được (voucher/quà), vì không xác minh được người đặt
  có phải chủ số điện thoại hay không. Khách muốn đổi điểm thì đăng nhập.
- **Huỷ đơn**: khách mua nhanh không tự huỷ trên web được (gọi cửa hàng), trừ khi đã tạo tài khoản
  ngay sau khi đặt. Cửa hàng huỷ như đơn thường; kho được trả lại.
- **Chống đơn ảo**: tối đa 50 mỗi loại trong một đơn mua nhanh; tối đa 10 đơn mỗi giờ mỗi IP và 5
  đơn mỗi giờ mỗi số điện thoại. Lưu ý: trên Vercel, bộ đếm tính riêng cho từng máy chủ nên đây chỉ
  là lớp chặn cơ bản.
- Giá, giảm giá và tồn kho vẫn do máy chủ tự tính, trong cùng transaction với việc trừ kho, như đơn
  có tài khoản (hai loại đơn dùng chung một hàm tạo đơn).

### Trong trang quản trị

Đơn mua nhanh có nhãn cam **Mua nhanh** trên thẻ đơn; trong Excel, cột Kênh ghi
"Online · mua nhanh". Xử lý (xác nhận, giao, hoàn thành, huỷ) như đơn thường.

### Kỹ thuật

Bảng `orders` bắt buộc có `user_id`, nên đơn mua nhanh đứng tên một **tài khoản hệ thống**
(`role = 'guest'`, tên "Khách mua nhanh (không tài khoản)"). Tài khoản này không có email, không có
số điện thoại, bị khoá và mật khẩu không hợp lệ, nên không ai đăng nhập được. Nó không hiện trong
danh sách khách và không sửa, khoá hay xoá được. Migration `schema:2026-10-03-v2` chỉ thêm cột
`orders.is_guest`, `orders.guest_token_hash` và tạo tài khoản này; không đụng dữ liệu cũ.
Mã gắn đơn vào tài khoản là chuỗi ngẫu nhiên chỉ trình duyệt vừa đặt đơn nhận được. Máy chủ chỉ
lưu mã băm, mã dùng một lần và hết hạn sau 1 ngày.


## Duy trì đăng nhập và nhóm gạo tự tạo (21/10/2026)

### Duy trì đăng nhập cho tới khi bấm Đăng xuất

Trước đây một lần đăng nhập chỉ dùng tối đa 16 giờ. Giờ đăng nhập được **giữ cho tới khi tự bấm
Đăng xuất**, kể cả khi đóng app/trình duyệt rồi mở lại:
- Mỗi phiên sống **90 ngày** (từ 24/10/2026, trước đó 30 ngày) và được gia hạn thêm 90 ngày **mỗi
  lần mở ứng dụng** (trang để mở lâu thì gia hạn 6 giờ một lần). Chỉ khi **90 ngày liền không mở**
  mới phải đăng nhập lại.
- **Bấm Đăng xuất** thì phiên mất hiệu lực ngay **trên mọi máy** của tài khoản đó. Đổi mật khẩu hoặc
  bị khoá tài khoản cũng vậy.
- Cookie phiên vẫn là HttpOnly, Secure, SameSite=Lax như trước, chỉ đổi thời hạn.

Đánh đổi về an toàn: máy đang đăng nhập admin mà bị người khác dùng thì họ vào được trang quản
trị. Trên máy dùng chung, nên bấm Đăng xuất khi xong việc. Mất máy thì đăng nhập ở máy khác rồi
đổi mật khẩu admin để khoá mọi phiên cũ.

### Nhóm gạo do cửa hàng tự tạo (bộ lọc trang chủ)

Trang chủ có hàng **"Chọn nhóm gạo"** nằm **trước** ô tìm kiếm và các bộ lọc khác, chip to kèm
số sản phẩm: Tất cả mặt hàng · các nhóm cửa hàng tạo · Đang giảm giá. **Một sản phẩm thuộc được
nhiều nhóm**, ví dụ "Gạo Cỏ May bao 25kg" vừa ở *Gạo nhà hàng* vừa ở *Gạo Cỏ May*.

Lần triển khai này tự tạo 7 nhóm và gắn sản phẩm theo tên/quy cách. **Cửa hàng nên xem lại**:

| Nhóm | Gắn tự động theo | Sản phẩm trên trang thật lúc triển khai |
|---|---|---|
| Gạo nhà hàng | bao từ 25kg, hoặc tên có "nhà hàng" | Gạo Quê 25kg, Gạo Cỏ May 25kg, Gạo Lài Miên 25kg, Cỏ May ST25 25KG, ST25 Cỏ May 50kg, Gạo nếp cho nhà hàng |
| Gạo túi bóng 5kg | gạo túi 5kg | 8 loại túi 5kg |
| Gạo Cỏ May | tên có "Cỏ May" | 8 loại |
| Gạo thơm Thái | tên có "Thái" | Thái thơm đỏ, Thơm Thái Vàng, Thái Hồng, Thái, Thái cơm dẻo, Thơm Thái |
| Gạo đi lễ | gạo lứt, gạo nếp, gạo túi 2kg | Gạo lứt Cỏ May 2kg, Gạo lứt 1kg, 2 loại nếp, Gạo ST 2kg |
| Gạo dinh dưỡng | tên có "kê" hoặc "đường huyết" | Kê vàng (chưa có gạo đường huyết thấp) |
| Thực phẩm khô | nhóm hàng "Thực phẩm khô" | Kê vàng, Mì Chũ |

**Quản trị → Sản phẩm → khung "Nhóm gạo (bộ lọc trang chủ)"** (đầu tab):
- **+ Thêm nhóm**; **nắm biểu tượng ⠿ rồi kéo lên, xuống** để xếp thứ tự hiện trên trang chủ (chuột và điện thoại đều kéo được; bàn phím: đặt vào ⠿ rồi bấm mũi tên); **Đổi tên** (đường dẫn bộ lọc giữ nguyên);
  **Ẩn/Hiện** khỏi trang chủ; **Xoá** (sản phẩm vẫn còn, chỉ bỏ khỏi nhóm).
- **Chọn sản phẩm**: tick các sản phẩm thuộc nhóm rồi Lưu.
- Hoặc trong **form Sửa sản phẩm**, mục "Thuộc nhóm gạo" tick các nhóm của sản phẩm đó.
- Nhóm chưa có sản phẩm đang bán thì khách không thấy.
- Tên nhóm là dữ liệu cửa hàng nên hiện nguyên tiếng Việt ở cả ba ngôn ngữ (giống tên sản phẩm).

**Khác với trước**: "Gạo nhà hàng · bao 25kg" và "Thực phẩm khô" trước đây tự tính. Giờ là nhóm thường:
sản phẩm mới thêm phải tự tick nhóm trong form. Chỉ "Đang giảm giá" vẫn tự tính theo giá gốc.
Ô "Nhóm hàng" (Gạo / Thực phẩm khô) trong form sản phẩm vẫn giữ, vì khuyến mãi theo kg chỉ tính gạo.

**Kỹ thuật**: bảng `product_groups` (slug, name, sort_order, is_active) và bảng nối
`product_group_items`; migration `schema:2026-10-21-v2` chỉ thêm bảng và gắn nhóm lần đầu.
API: `GET /api/products/groups`, `GET /api/products?group=<mã>`, quản trị
`/api/admin/groups` (GET, POST, PUT /:id, POST /reorder, DELETE /:id), `group_ids` khi tạo/sửa sản phẩm.


## Khuyến mãi 20/10: mua gạo từ 15kg tặng gạo nếp hoặc gạo lứt (16/10, sửa 21/10/2026)

**Thời gian**: 19, 20 và 21/10/2026 (theo giờ Việt Nam, trọn 3 ngày).
**Quy tắc (sửa ngày 21/10)**: theo bậc trên tổng kg **gạo** của một đơn:

| Tổng kg gạo | Quà |
|---|---|
| dưới 15kg | không |
| 15kg – dưới 30kg (kể cả 25kg) | 1kg |
| 30kg – dưới 50kg | 2kg |
| từ 50kg | 3kg (tối đa) |

Quà là **gạo nếp cái hoa vàng hoặc gạo lứt**, khách chọn ở trang đặt hàng / đặt nhanh, nhân viên
chọn ở quầy (mặc định nếp). Chỉ tính gạo, không tính đồ khô, quà đổi điểm hay chính quà. Áp dụng
cho đơn online (có tài khoản và mua nhanh) và hoá đơn tại quầy.

**Lỗi đã sửa ngày 21/10**: khách mua 1 bao "Gạo Cỏ May ST25 – 25KG" mà được ghi tặng 3kg. Nguyên
nhân là sản phẩm này bị nhập **khối lượng 50kg** (đơn vị ghi "kg"), nên 1 bao bị tính là 50kg.
Migration `2026-10-21-fix-25kg-bag-weight-50` sửa khối lượng của đúng sản phẩm có tên ghi 25kg mà
đang nhập 50kg về 25kg (chạy một lần khi triển khai). Khối lượng sai cũng làm sai mốc 50kg giảm giá
tại quầy, nay đã đúng. **Đơn đặt trước khi sửa vẫn giữ dòng quà cũ**, cửa hàng cần xem lại các đơn
có bao 25kg này trong 19–21/10 (xem phần báo cáo).

**Khách thấy gì**:
- **Trang chủ**: băng rôn hồng "Khuyến mãi 20/10". Từ bây giờ đến 18/10 ghi "Từ 19/10 đến 21/10"
  để báo trước; trong 3 ngày ghi "Đang diễn ra đến hết 21/10"; từ 22/10 tự ẩn.
- **Giỏ hàng, trang đặt hàng, trang đặt nhanh** (trong 3 ngày): dòng nhắc "Đơn có 10kg gạo. Mua thêm
  5kg để được tặng 1kg…", hoặc "Được tặng 2kg… Mua thêm 15kg để được 3kg", hoặc "…mức tặng cao
  nhất". Phần tóm tắt đơn có dòng quà **0₫**.
- Sau khi đặt: màn hình thành công, "Đơn của tôi" và thẻ đơn ở trang quản trị đều có dòng
  **"Quà khuyến mãi"**.

**Máy chủ tự quyết**: quà được tính lúc tạo đơn từ hàng thật trong đơn, theo ngày của máy chủ
(giờ Việt Nam). Khách không tự thêm hay sửa quà được.
- **Online**: quà lấy từ sản phẩm *Gạo nếp cái hoa vàng* loại túi 1kg và **trừ kho** như hàng bán.
  Huỷ đơn thì hoàn túi quà về kho. Nếu túi 1kg hết hàng, quà vẫn được ghi trên đơn và thẻ đơn hiện
  "Quà khuyến mãi · giao tay" để nhân viên tự lấy hàng.
- **Tại quầy**: khung hoá đơn xem trước dòng quà và nhắc "thêm X kg để được thêm". Khi lưu, quà
  được ghi vào hoá đơn và bản in, giá 0₫. Bán tại quầy vẫn không trừ kho online như trước.
- Quà không cộng điểm tích luỹ và không tính vào tiền hàng. Excel ghi dòng quà ở cột "Quà tặng".

**Kỹ thuật**: cấu hình đợt nằm ở `backend/src/promotions.js` (ngày, các bậc `tiers`, các loại quà `gifts`).
Lần sau có đợt tương tự, chỉ cần thêm một mục vào danh sách `PROMOTIONS`. Migration
`schema:2026-10-16-v1` chỉ thêm cột `promo` vào `order_items` và `retail_invoice_items`. Kiểm thử:
`npm --prefix backend run test:promo` (ghim ngày 18, 20 và 22/10). Biến `PROMO_TODAY` chỉ dùng cho
kiểm thử và bị bỏ qua trên Vercel.


## Khung báo giá qua Zalo ở trang chủ (14/10/2026)

Ngay dưới khung "Bạn cần tìm gạo chất lượng cho nhà hàng, khách sạn? … Gọi", trang chủ có thêm
khung màu xanh Zalo: **"Bạn cần tư vấn loại gạo phù hợp cho các bếp ăn, khu công nghiệp, nhà hàng?
Liên hệ Zalo, báo giá ngay trong 2 giờ làm việc."** kèm nút **Nhắn Zalo**. Nút mở
`https://zalo.me/<số>`: trên điện thoại mở thẳng ứng dụng Zalo, trên máy tính mở Zalo web/ứng dụng.
Chân trang cũng có link Zalo. Có đủ ba ngôn ngữ.

**Số Zalo**: ô "Số Zalo nhận báo giá" trong **Quản trị → Sản phẩm → Trang chủ: banner và liên hệ**.
Để trống thì dùng **số tư vấn** (hiện là 0979 848 405). Nếu Zalo của cửa hàng dùng số khác, nhập
số đó rồi bấm Lưu trang chủ. Cả hai số đều trống thì khung Zalo được ẩn. Lưu ở `app_settings`
(khoá `zalo_phone`), không đổi cấu trúc bảng.


## Sửa lỗi admin bị đăng xuất nhanh và chuông không kêu (11/10/2026)

**Nguyên nhân chung**: mỗi phiên đăng nhập chỉ sống 1 giờ và không tự gia hạn. Sau 1 giờ admin bị
đăng xuất. Bộ hỏi đơn mới của chuông cũng bị máy chủ từ chối, nhưng lỗi bị bỏ qua trong im lặng nên
chuông không kêu mà không ai biết.

**Đã sửa**:
- **Phiên tự gia hạn**: trang đang mở tự gia hạn khoảng 15 phút một lần, và ngay khi quay lại tab,
  máy thức dậy hoặc có mạng lại (`POST /api/auth/refresh`). Mỗi token vẫn chỉ sống 1 giờ (an toàn
  nếu bị lộ), nhưng một lần đăng nhập dùng được tối đa **16 giờ**. Qua 16 giờ (ví dụ để máy qua
  đêm) thì đăng nhập lại. Đăng xuất, đổi mật khẩu hay khoá tài khoản vẫn làm mọi phiên cũ mất hiệu
  lực ngay.
- **Không còn hỏng trong im lặng**: nếu phiên vẫn hết hạn (máy ngủ quá 1 giờ, hoặc đăng xuất ở máy
  khác), trang tự về màn hình đăng nhập với lời báo "Phiên đăng nhập đã hết hạn". Đăng nhập lại thì
  quay về đúng trang đang làm. Nút chuông chuyển màu đỏ "Mất kết nối – chưa báo được đơn" khi
  không hỏi được máy chủ.

**Để chuông kêu ổn định trên máy tính của cửa hàng**:
- Mở trang quản trị và **bấm vào trang một lần** sau khi mở (trình duyệt chặn âm thanh trước lần
  bấm đầu tiên). Nút góc trên phải hiện "🔔 Âm báo đơn: bật" màu xanh.
- Để trang quản trị mở; có thể để ở tab khác hoặc thu nhỏ. Khi tab bị ẩn lâu, Chrome có thể kiểm
  tra thưa hơn (khoảng 1 phút/lần), nên chuông có thể kêu chậm tới 1 phút.
- Nếu Chrome bật **Tiết kiệm bộ nhớ (Memory Saver)**, tab để lâu có thể bị cho "ngủ" và ngừng báo.
  Vào Chrome → Cài đặt → Hiệu suất → "Luôn giữ các trang web này ở trạng thái hoạt động" và thêm
  địa chỉ trang web của cửa hàng.
- Máy không tắt tiếng, không ở chế độ ngủ.


## Bộ lọc chọn cái mới nhất, điểm trên từng sản phẩm, chuông báo đơn mới (07/10/2026)

### Bộ lọc trang chủ

Trước đây chọn "Thực phẩm khô" rồi chọn "Gạo ST25" thì ra 0 sản phẩm, vì hai bộ lọc chồng lên
nhau. Giờ **bộ lọc chọn sau thay bộ lọc chọn trước**: chọn một loại gạo (ST25, nếp, lứt, G9,
Cỏ May) thì nhóm tự về "Tất cả mặt hàng"; chọn một nhóm (giảm giá, nhà hàng, đồ khô) thì loại gạo
và từ khoá tìm kiếm được xoá. Nút "Chỉ hàng còn" vẫn dùng kèm được với mọi bộ lọc.

### Điểm tích trên từng sản phẩm

Mỗi thẻ sản phẩm có giá đều ghi **"★ Tích X điểm / túi 5kg"**. X là điểm riêng cửa hàng đặt cho
loại đó, hoặc theo giá (1.000₫ = 1 điểm; ví dụ túi 105.000₫ được 105 điểm). Đặt 0 điểm thì không
hiện nhãn. Trên danh mục có thêm dòng giải thích: điểm được tích khi đơn giao xong, 1.000 điểm đổi
voucher 30.000₫ hoặc 1kg gạo nếp, gạo lứt, mì chũ. Số điểm ghi trên thẻ là trước ưu đãi đơn đầu;
riêng đơn đầu tiên, phần tính theo tiền ít hơn một chút vì tính trên số tiền đã giảm.

### Chuông báo đơn online mới

Trang **Quản trị** và trang **Bán hàng tại quầy** tự hỏi máy chủ khoảng **20 giây một lần**. Khi có
đơn online mới (cả đơn mua nhanh):
- kêu chuông **"xịch xing – xịch xing"**, tạo ngay trên trình duyệt, không cần file âm thanh;
- hiện khung "Có đơn online mới!" (mã đơn, tên khách, tổng tiền) với nút **Xem đơn**;
- tiêu đề tab đổi thành "🔔 Đơn mới · …" để nhìn thấy cả khi đang mở tab khác;
- nếu đã cho phép thông báo, máy hiện thông báo hệ thống khi tab đang bị ẩn;
- danh sách đơn tự tải lại.

Nút **🔔 Âm báo đơn** ở góc trên dùng để bật hoặc tắt chuông (trình duyệt nhớ lựa chọn). Lưu ý:
trình duyệt **không cho phát âm thanh trước khi người dùng bấm vào trang**. Mở trang quản trị
xong, nếu nút hiện "Bấm để bật âm báo" (màu vàng) thì bấm một lần, hoặc bấm vào bất kỳ đâu trên
trang. Lần bật sẽ phát chuông thử và hỏi quyền hiện thông báo. Muốn nghe chuông thì phải để trang
quản trị mở (có thể để ở tab khác) và máy không tắt tiếng. Mỗi tab quản trị đang mở gọi máy chủ
khoảng 180 lần một giờ; một hai tab thì không đáng kể.


## Banner chạy vòng và khung liên hệ tư vấn (02/10/2026)

### Banner chạy vòng

Trước đây tiêu đề "Chọn gạo cho nhà mình" nằm đè lên ảnh banner, nên che mất chữ có sẵn trong
ảnh (ví dụ ảnh voucher giảm 20K). Giờ banner là một vòng chạy:

- Slide 1 là lời chào màu xanh. Các slide sau là từng ảnh cửa hàng tải lên, hiện **trọn vẹn và
  không có chữ đè lên**.
- Tự chuyển sau mỗi **2,5 giây** và quay vòng lại từ đầu. Dưới banner có chấm để chọn slide và
  nút tạm dừng / chạy tiếp. Trên điện thoại vuốt trái hoặc phải để đổi slide.
- Banner tự dừng khi khách rê chuột vào, khi dùng bàn phím trong banner (phím ← → để đổi
  slide), và khi khách chuyển sang tab khác. Máy đặt "giảm chuyển động" thì banner không tự
  chạy, khách vẫn bấm chấm để xem.
- Ảnh có tỉ lệ khác khung thì phần thừa hai bên được lấp bằng bản mờ của chính ảnh đó. Ảnh
  ngang tỉ lệ khoảng 3 : 1 (ví dụ 1500 × 500 px) sẽ lấp kín khung.

**Quản trị → Sản phẩm**, ô đầu tiên *Trang chủ: banner và liên hệ*:

- **+ Thêm ảnh banner** để thêm ảnh (tối đa 6), chọn ảnh bằng bốn cách như ảnh sản phẩm.
- **↑ ↓** để đổi thứ tự, **Đổi ảnh** để thay, **Bỏ** để xoá khỏi vòng chạy.
- Bấm **Lưu trang chủ** thì khách mới thấy thay đổi. Không còn ảnh nào thì trang chủ chỉ hiện
  slide lời chào.

### Khung liên hệ tư vấn

Ngay dưới banner có khung *"Bạn cần tìm gạo chất lượng cho nhà hàng, khách sạn? Liên hệ để
được tư vấn ngay hôm nay."* kèm nút **Gọi** (bấm trên điện thoại là gọi luôn). Khung có đủ
ba ngôn ngữ.

**Số điện thoại cửa hàng chưa được cung cấp**, nên khung này **đang ẩn** trên trang thật và
mã nguồn không có số giả nào. Nhập số ở ô *Số điện thoại tư vấn* trong cùng khung quản trị
rồi bấm Lưu thì khung hiện ra. Xoá số rồi Lưu để ẩn lại. Số được kiểm tra ở máy chủ và tự
chuẩn hoá (`+84 912 345 678` thành `0912345678`).

### Lưu ở đâu

Vẫn là bảng `app_settings`, không đổi cấu trúc cơ sở dữ liệu. Có thêm khoá `banner_images`
(danh sách JSON) và `contact_phone`. Khoá `banner_image_url` vẫn được giữ bằng ảnh đầu tiên,
để bản ứng dụng cũ còn trong bộ nhớ đệm của khách không bị lỗi. `PUT /api/admin/settings/storefront`
chỉ đổi những trường được gửi lên, mỗi đường dẫn ảnh được kiểm tra như ảnh sản phẩm (một ảnh
sai thì cả lần lưu bị từ chối), và mỗi lần đổi đều ghi nhật ký.

## Báo đơn khi điện thoại tắt màn hình — Web Push + Telegram (24/10/2026)

### Vấn đề cũ

Chuông "xịch xing" chỉ kêu khi trang quản trị **đang mở trên màn hình**: trang hỏi máy chủ 20 giây
một lần, nên khoá máy hoặc đóng app là không biết có đơn. Ngoài ra, mở app lúc điện thoại vừa mở
khoá (Wi-Fi/4G chưa kịp nối) thì lần kiểm tra đăng nhập đầu tiên thất bại vì mạng, và app coi đó
là "chưa đăng nhập" nên đẩy về `/dang-nhap`. Đây là lý do admin trên Android hay "bị đăng xuất".

### Đã sửa

- **Không bị đẩy về trang đăng nhập vì mạng chập chờn.** Chỉ khi máy chủ trả lời rõ ràng 401/403
  mới coi là hết phiên. Mất mạng hoặc máy chủ chưa phản hồi thì hiện màn hình "Đang chờ kết nối
  mạng… Bạn vẫn đang đăng nhập", tự thử lại (1, 2, 4… tối đa 30 giây, và ngay khi có mạng / quay
  lại app), có nút Thử lại.
- **Phiên 90 ngày, tự gia hạn.** Cookie `__Host-gao_session`: HttpOnly, Secure (production),
  SameSite=Lax, Max-Age 90 ngày. Mở app, quay lại app, máy có mạng lại thì gia hạn âm thầm
  (`POST /api/auth/refresh`) nếu đã quá 15 phút từ lần trước; gia hạn lỗi vì mạng thì im lặng thử
  lại lần sau.
- **Thông báo đẩy (Web Push, chuẩn VAPID).** Nút **📲 Bật báo khi tắt màn hình** (trên điện thoại:
  **📲 Bật báo đơn**) cạnh chuông ở trang quản trị và trang bán tại quầy:
  - Chưa bật: nút "🔔 Bật thông báo khi tắt màn hình" → máy hỏi quyền → đăng ký với dịch vụ push của
    trình duyệt (Google FCM trên Android) → lưu ở máy chủ.
  - Đã bật: "✅ Đã kết nối thông báo đẩy trên thiết bị này", nút "🔔 Gửi thông báo thử nghiệm" và
    "Tắt trên máy này".
  - Mở app mà máy đã cho phép thì **tự đăng ký lại**, không cần bấm.
- **Mỗi đơn mới** (đặt nhanh không tài khoản `/dat-nhanh` và đặt có tài khoản `/gio-hang`) gửi
  thông báo tới mọi máy quản trị đã bật:
  - Tiêu đề `🌾 ĐƠN HÀNG MỚI #DH000123 - 250.000đ`; nội dung `Khách: Tên (SĐT)` và
    `Giờ giao: Sáng: 07h00 – 11h30 | Đ/c: …`.
  - Rung `300-100-300-100-400-100-400`, nằm lại trên màn hình tới khi bấm (requireInteraction), kêu
    lại nếu cùng đơn (renotify), icon logo và badge bông lúa trắng `badge-96.png`.
  - Hai nút: **✅ Xem & Xác nhận đơn** (mở đơn, con trỏ ở nút Xác nhận đơn) và **📞 Mở chi tiết**
    (mở đơn, con trỏ ở số điện thoại để bấm gọi). Bấm vào thông báo: app đang mở thì đưa lên trước
    và chuyển tới đơn, chưa mở thì mở `/quan-tri?orderId=…`; đơn được làm nổi viền vàng.
  - App đang mở thì chuông trong trang kêu **ngay** (service worker báo lại), không chờ 20 giây.
- **Telegram dự phòng (không bắt buộc).** Có `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` thì mỗi đơn
  mới còn gửi một tin vào nhóm Telegram: mã đơn, tên, số gọi được (+84…), địa chỉ, link Google Maps
  từ vị trí khách ghim, giờ giao, thanh toán, danh sách hàng, tổng tiền, link mở đơn. Chuyển khoản chỉ
  ghi "cửa hàng gửi thông tin sau khi xác nhận", không có số tài khoản.

### Cách hoạt động (kỹ thuật)

- Bảng mới `admin_push_subscriptions` (endpoint duy nhất, p256dh, auth, user_agent, user_id,
  created_at, updated_at). **Không gắn với phiên đăng nhập**: hết phiên hay đăng xuất thì máy vẫn
  nhận báo đơn. Máy chủ chỉ gửi cho tài khoản **còn là quản trị và chưa bị khoá**; tối đa 20 máy mỗi
  tài khoản.
- API (chỉ quản trị, kiểm tra ở máy chủ): `GET /api/push/config` (khoá công khai, Telegram đã bật
  chưa), `POST /api/push/subscribe` (lưu/cập nhật theo endpoint), `DELETE /api/push/unsubscribe`,
  `POST /api/push/test` (giới hạn 10 lần/10 phút).
- Chỉ nhận endpoint của dịch vụ push thật (FCM `*.googleapis.com`, Mozilla, Windows, Apple), qua
  HTTPS cổng mặc định, để địa chỉ lạ không biến máy chủ thành công cụ gọi vào mạng nội bộ (SSRF).
  Khoá trình duyệt được kiểm tra đúng chuẩn P-256.
- Gửi bằng thư viện `web-push` (mã hoá aes128gcm, ký VAPID), header `TTL: 86400` và
  `Urgency: high`, mỗi lần gửi tự cắt sau 5 giây. Dịch vụ push trả 404/410 (máy đã gỡ app / tắt) thì
  xoá máy đó khỏi danh sách.
- Gửi báo chạy **sau khi đơn đã lưu xong** (transaction đã commit) và được **chờ xong trước khi trả
  lời khách** (`Promise.allSettled`), vì Vercel có thể dừng hàm ngay sau khi trả lời. Gửi báo lỗi
  không bao giờ làm hỏng việc đặt hàng.
- Service worker `public/sw.js` (bản cache v6): sự kiện `push`, `notificationclick`,
  `pushsubscriptionchange`.
- Kiểm thử: `npm --prefix backend run test:push` (dựng dịch vụ push và Telegram giả, giải mã đúng gói
  tin trình duyệt nhận để kiểm tra nội dung), `test:session` (90 ngày, cookie, gia hạn).

### Biến môi trường cần đặt trên Vercel

| Biến | Bắt buộc | Ghi chú |
|---|---|---|
| `VAPID_PUBLIC_KEY` | có | Khoá công khai. API tự gửi cho trình duyệt, không cần biến `VITE_`/`NEXT_PUBLIC_`. |
| `VAPID_PRIVATE_KEY` | có | **Bí mật.** Chỉ đặt trên Vercel, không đưa vào Git. |
| `VAPID_SUBJECT` | có | `mailto:admin@gaokinhbac.vn` |
| `TELEGRAM_BOT_TOKEN` | không | Token từ @BotFather. |
| `TELEGRAM_CHAT_ID` | không | Chat id của nhóm/người nhận (nhóm thường là số âm). |
| `PUBLIC_SITE_URL` | không | Tên miền cho link "Mở đơn" trong Telegram; để trống thì dùng tên miền Vercel. |

Tạo cặp khoá VAPID một lần: `cd backend && npx web-push generate-vapid-keys`. **Không đổi khoá khi
đã chạy thật**: đổi khoá thì mọi máy phải mở lại app một lần (app tự đăng ký lại với khoá mới).
Đặt biến xong phải **Redeploy** để có hiệu lực.

### Hướng dẫn cho chủ cửa hàng (Android)

1. **Cài app**: mở trang bằng **Chrome** → menu ⋮ → **Cài đặt ứng dụng / Thêm vào màn hình chính**.
   Từ đó luôn mở Gạo Kinh Bắc bằng biểu tượng ngoài màn hình.
2. **Đăng nhập admin → bật thông báo**: vào Quản trị → bấm **📲 Bật báo đơn** → **🔔 Bật thông báo
   khi tắt màn hình** → **Cho phép**. Thấy "✅ Đã kết nối…" thì bấm **🔔 Gửi thông báo thử nghiệm**,
   tắt màn hình và chờ vài giây: máy phải rung và hiện thông báo.
3. **Tắt tối ưu pin**: Cài đặt → Ứng dụng → **Gạo Kinh Bắc** (và **Chrome**) → **Pin** → **Không hạn
   chế**. Trong Thông báo của app, bật **Hiện trên màn hình khoá** và **Âm thanh**. Máy Xiaomi/Oppo/
   Vivo: bật thêm **Tự khởi chạy**.

Trên iPhone (iOS 16.4 trở lên): phải "Thêm vào MH chính" từ Safari rồi mở app từ biểu tượng đó mới
bật được thông báo.

## Ai cập nhật trạng thái đơn, cách xem đơn (02/11/2026)

- **Chờ xác nhận → Đã xác nhận → Đang giao**: luôn hiện **dạng thẻ** (mọi ngày, không sót đơn cũ); **kế toán**
  cập nhật (mẫu Kế toán có thêm quyền xử lý đơn: xác nhận, phân công người giao, chuyển đang giao, huỷ).
- **Hoàn thành**: **nhân viên giao hàng** bấm trên tài khoản của mình, kèm ảnh. Thẻ "Đang giao" ở trang quản trị
  không còn nút hoàn thành, chỉ báo "⏳ Chờ nhân viên giao bấm hoàn thành". Máy chủ chặn người khác hoàn thành
  đơn giao tận nơi; ngoại lệ: đơn **khách lấy tại cửa hàng** (nút "Khách đã nhận hàng") và chủ cửa hàng
  ("Hoàn thành thay", khi nhân viên giao không bấm được).
- **Hoàn thành, Đã huỷ** (và **Tất cả**): luôn hiện **dạng bảng**, mở ra là hôm nay; đổi ngày hoặc "Mọi ngày".

## Ảnh giao hàng, công nợ duyệt nhiều cấp, đóng ngày (12/11/2026)

### Giao xong phải chụp ảnh

Trên trang giao hàng, đơn đang giao có nút **📷 Chụp ảnh gạo đã giao** (mở thẳng camera). Chưa có ảnh thì
nút **✅ Hoàn thành đơn** bị khoá. Ảnh lưu kèm đơn; trang quản trị có link **📷 Ảnh giao hàng** trên thẻ đơn.
Ảnh chứng từ lưu riêng (bảng `proof_photos`), chỉ người trong cửa hàng có quyền mới xem được.

### Công nợ

Quy trình (mỗi bước ghi tên người, giờ; bước nào cũng bình luận được):
1. Nhân viên giao bấm **📝 Khách nợ (công nợ)** → chụp **gạo đã giao tới nơi** + **hoá đơn nợ**, ghi tên công
   ty, ghi chú → **Gửi kế toán duyệt**. Đơn chuyển "đã giao" và đánh dấu **Công nợ** (không tính vào tiền mặt).
2. **Kế toán duyệt** (hoặc trả lại kèm lý do).
   Duyệt xong là "Đang nợ" (từ 09/11/2026 bỏ bước mẹ duyệt ở giữa).
3. Đòi được tiền: **kế toán ký đã thu tiền** (tiền mặt / chuyển khoản).
4. **Mẹ duyệt tất toán** → khoản nợ chuyển sang mục "Đã tất toán". Mẹ chưa đồng ý thì quay lại "Đang nợ".
Khoản bị trả lại: kế toán bấm **Gửi duyệt lại** sau khi xử lý.

Trang **📒 Theo dõi công nợ** (`/quan-tri/cong-no`, link ở tab Đơn hàng ngay sau nút "Đã huỷ"):
- Gom theo khách (tên — công ty, SĐT), mỗi khách một sơ đồ các đơn nợ đang tồn đọng: ngày giao, số tiền,
  hạn trả, 5 bước duyệt, ảnh (bấm để xem lớn), dòng thời gian bình luận; cuối khối là **tổng công nợ**.
- **Hạn công nợ** đặt riêng từng khách (mặc định 15 ngày, kế toán / chị Linh sửa). Hạn trả = ngày giao + số
  ngày. Quá hạn thì trang hiện **cảnh báo đỏ** (và tab Đơn hàng hiện "N khoản công nợ quá hạn").
- Ai thấy gì: kế toán và mẹ (và chị Linh) xem; nút duyệt chỉ hiện cho đúng người.

Quyền mới: **Xem công nợ**, **Kế toán duyệt công nợ** (thêm vào mẫu Kế toán), **Duyệt cuối (mẹ)** — mẫu mới
"Duyệt cuối (mẹ)": xem đơn, xem doanh thu, xem và duyệt cuối công nợ.
Dữ liệu: `debt_accounts`, `debt_records`, `debt_events`; `orders.payment_status = 'debt'`.
Kiểm thử: `npm --prefix backend run test:debts`.

### Đóng ngày (kế toán)

Nút **🧾 Đóng ngày** ở tab Đơn hàng (người được xem doanh thu) → `/quan-tri/dong-ngay`:
- Chọn ngày; các mục mở / thu gọn: **Doanh thu hôm nay** (tổng; đơn online tiền mặt / chuyển khoản / công nợ,
  bán quầy, trả hàng), **Chuyển khoản**, **Tiền mặt** (sổ sách + **kê loại tiền** 500.000đ → 1.000đ, tổng đếm
  được, chênh lệch thừa/thiếu), **Công nợ** (phát sinh, thu nợ, tổng đang mở), ghi chú.
- **Lưu phiếu đóng ngày** (lưu lại người đóng, giờ; mở lại ngày cũ thấy phiếu) và **🖨️ In báo cáo**.
- Quy ước: đơn online tính vào ngày **giao xong**; bán quầy / trả hàng theo ngày lập; thu nợ theo ngày kế toán ký.
- **Điều kiện đóng ngày** (cập nhật): (1) mọi đơn nợ tính tới ngày đó phải duyệt xong (không còn khoản chờ
  kế toán / chờ mẹ / bị trả lại / chờ duyệt tất toán) — mục "Tổng công nợ" liệt kê khoản còn chờ; (2) tiền mặt đếm
  được phải khớp sổ sách, lệch thì phải ghi giải trình (≥ 10 ký tự). Đủ điều kiện mới bấm **✅ Đóng ngày**.
- Đóng xong mới **In báo cáo** và **📥 Tải tệp Excel** (bản lưu trữ số). Mục "Các ngày đã đóng" xem lại / tải lại
  ngày cũ. Nếu sau khi đóng lại phát sinh thêm giao dịch, trang báo số liệu đã đổi và phải đóng lại.
- Quyền mới **Đóng ngày** (`closing.manage`, có trong mẫu Kế toán). Người chỉ được xem doanh thu (mẹ) xem được
  báo cáo nhưng không đóng ngày.

### Tài khoản "Duyệt cuối (mẹ)"

Chỉ: xem đơn hàng (không xử lý), xem doanh thu, xem báo cáo đóng ngày, xem và **duyệt công nợ**. Trang quản trị
hiện nhắc "🔔 Có N đơn nợ chờ bạn duyệt → Duyệt ngay". Bật **📲 Thông báo** để điện thoại báo khi có đơn nợ chờ
mẹ duyệt tất toán. Thông báo theo bước: đơn nợ mới → kế toán; đã thu tiền, chờ tất toán → mẹ. Báo **đơn mới** chỉ gửi
người xử lý đơn (chủ cửa hàng, nhân viên bán hàng), không gửi kế toán / mẹ.

## Mã giảm giá, tài khoản nhân viên, tạo đơn bằng tay (01/11/2026)

### Mã giảm giá

- Trang đặt hàng (mua nhanh và có tài khoản) có ô **Mã giảm giá** + nút **Áp dụng**.
- Mã **GAOKINHBAC11**: giảm **10.000đ**, từ 01/11 đến hết 30/11/2026, không giới hạn lượt (tạo sẵn
  bằng migration; sửa / tắt ở **Quản trị → Mã giảm giá**).
- **Mỗi đơn chỉ 1 khuyến mãi**: ưu đãi đơn đầu tiên (20.000đ) HOẶC mã — máy chủ chọn cái lợi hơn cho
  khách. Đơn đầu nhập GAOKINHBAC11 vẫn chỉ giảm 20.000đ và mã không bị tính lượt; từ đơn thứ hai mới
  giảm 10.000đ bằng mã. Voucher đổi điểm là quà khách đổi bằng điểm của mình nên vẫn dùng kèm được.
- Mỗi mã đặt được: số tiền, từ ngày – đến hết ngày (giờ Việt Nam), đơn tối thiểu, số lần mỗi SĐT,
  tổng số lượt. Đơn huỷ trả lại lượt. Danh sách mã có số đơn đã dùng và tổng tiền đã giảm.
- API: `POST /api/orders/discount-code` (xem trước, giới hạn 30 lần / 15 phút), `/api/admin/discount-codes`.
  Kiểm thử: `npm --prefix backend run test:codes`.

### Tài khoản nhân viên và phân quyền

- **Quản trị → Nhân viên** (chỉ chị Linh, tài khoản chủ): tạo tài khoản, tick quyền hoặc chọn mẫu,
  đặt lại mật khẩu, khoá khi nghỉ việc. Nhân viên đăng nhập ở trang Đăng nhập chung bằng **số điện thoại**
  (hoặc email). Số điện thoại phải chưa có tài khoản khách.
- Mẫu quyền:
  - **Kế toán**: xem đơn hàng, xuất Excel, xem doanh thu (không sửa được gì).
  - **Nhân viên giao hàng**: chỉ trang giao hàng (đơn được phân công cho mình).
  - **Nhân viên bán hàng**: xem / xác nhận / huỷ đơn, phân công giao, tạo đơn bằng tay, bán tại quầy.
- Các quyền: xem đơn · xử lý đơn (xác nhận, huỷ, phân công giao) · tạo đơn bằng tay · xuất Excel ·
  xem doanh thu · sửa sản phẩm / giá / kho · quản lý khách · bán tại quầy · giao hàng.
- **Chỉ chủ cửa hàng**: cài đặt cửa hàng (banner, số điện thoại, cơ sở), mã giảm giá, trang Về chúng tôi,
  nhật ký, quản lý nhân viên.
- Máy chủ kiểm tra quyền ở **mọi** API; đường dẫn quản trị không có trong bảng quyền thì chỉ chủ cửa hàng
  vào được. Quyền đọc lại mỗi lần gọi nên đổi quyền / khoá có hiệu lực ngay. Kế toán không thấy giá trị
  vốn tồn kho; người không có quyền doanh thu không thấy số doanh thu.
- Dữ liệu: `users.role = 'staff'`, `users.permissions` (JSON), `users.staff_title`.
  Kiểm thử: `npm --prefix backend run test:staff`.

### Quy trình giao hàng (mặc định — chờ cửa hàng bổ sung)

1. Đơn mới về → người xử lý đơn **xác nhận** và chọn **Người giao** ngay trên thẻ đơn (hoặc chọn khi tạo
   đơn tay). Nhân viên giao nhận thông báo đẩy "🛵 GIAO ĐƠN #…" trên điện thoại.
2. Nhân viên giao đăng nhập → vào thẳng **/quan-tri/giao-hang**: thấy đơn của mình với tên khách,
   nút **📞 Gọi**, **🗺️ Chỉ đường** (tới vị trí khách ghim nếu có), hàng, **số tiền mặt phải thu**.
3. Bấm **🛵 Bắt đầu giao** (khách tra cứu thấy "Đang giao hàng") → giao xong bấm **✅ Đã giao xong**
   (khách thấy "Đã giao xong", được cộng điểm như khi cửa hàng bấm).
4. Đầu trang có tổng số đơn cần giao, tiền mặt cần thu, số đơn đã giao hôm nay.
- Nhân viên giao chỉ thấy và chỉ đổi được đơn của chính mình, không huỷ được đơn.
- API: `/api/delivery/orders`, `PATCH /api/admin/orders/:id/shipper`, `GET /api/admin/shippers`.

### Tạo đơn bằng tay, xem đơn theo ngày, xuất Excel

- Tab **Đơn hàng** có thanh công cụ: **Từ ngày / Đến ngày**, nút **Hôm nay / Hôm qua**, chuyển **Dạng thẻ**
  (xử lý từng đơn) ↔ **Bảng theo ngày**, **📥 Xuất Excel**, **+ Tạo đơn**.
- **+ Tạo đơn** (khách gọi điện / nhắn Zalo): họ tên, SĐT, tick **Giao hàng tận nơi** (bỏ tick = khách lấy
  tại cửa hàng, không cần địa chỉ), chọn gạo + số lượng, khung giờ, thanh toán, mã giảm giá, người giao,
  ghi chú. Giá, tồn kho, ưu đãi đơn đầu / mã do máy chủ tính như đơn online; đơn **đã xác nhận ngay** và
  ghi nguồn "Nhân viên tạo" + tên người tạo.
- **Bảng theo ngày**: mỗi đơn một dòng (mã, giờ, khách, SĐT, nhận hàng, hàng, tiền, thanh toán, trạng thái,
  nguồn, người giao); cuối bảng có tổng tiền (không tính đơn huỷ) và tiền mặt cần thu. Kế toán mở ra là
  bảng mọi đơn của hôm nay.
- **Xuất Excel** xuất đúng mục đang xem: trạng thái đang lọc (ví dụ **Hoàn thành**) và khoảng ngày (chưa
  chọn ngày thì hôm nay). Lọc theo **ngày đặt đơn** như báo cáo doanh thu; tệp có thêm cột mã giảm giá,
  nguồn đơn, cách nhận, người giao và **giờ giao xong**. Xuất theo trạng thái thì chỉ có đơn online.
- Kiểm thử: `npm --prefix backend run test:manual`.

## Hẹn giờ giao, tra cứu đơn, trang "Về chúng tôi" (24/10/2026)

### Sau khi khách đặt hàng

Màn hình "Đặt hàng thành công" (mua nhanh) và "Đơn của tôi" ngay sau khi đặt có **hình anh shipper
chèo thuyền rồng** (`frontend/public/shipper.webp`, cắt từ ảnh cửa hàng gửi) và lời hẹn giờ giao:
- Đặt trong giờ làm việc, còn ít nhất 1 tiếng rưỡi trước giờ nghỉ (11h30 / 18h00) và khách không
  chọn buổi khác: **"Gạo của bạn sẽ được giao đến trong vòng 1 tiếng – 1 tiếng rưỡi."**
- Còn lại hẹn buổi kế tiếp kèm ngày: đặt 10h15 – 13h30 → chiều nay; đặt sau 16h30 hoặc buổi tối →
  sáng mai; khách chọn buổi thì theo buổi khách chọn.
- Câu "giao hàng trong ngày" cũ được bỏ vì không đúng với đơn đặt buổi tối.

### Tra cứu đơn (`/tra-cuu-don`)

- Khách nhập **số điện thoại + mã đơn** (ví dụ DH000236). Phải đúng cả hai, để người biết số điện
  thoại không dò được đơn của người khác. Nhận cả `+84…`, `dh 000236`, hoặc chỉ gõ số.
- Nút **📦 Theo dõi đơn hàng** ở màn hình đặt thành công mở trang này và tra luôn, không cần gõ.
- Hiện 4 bước kèm giờ: Đã nhận đơn → Cửa hàng đã xác nhận → Đang giao hàng → Đã giao xong (hoặc
  Đã huỷ). Giờ mỗi bước ghi lúc chị Linh bấm ở trang quản trị (cột mới `confirmed_at`, `shipping_at`,
  `completed_at`, `cancelled_at`; đơn cũ chưa có giờ các bước đã qua). Trang tự cập nhật mỗi phút.
- Không trả địa chỉ hay số điện thoại. `POST /api/orders/track` (không cần đăng nhập), giới hạn
  30 lần / 15 phút mỗi địa chỉ IP.
- Menu: khách chưa đăng nhập thấy "Tra cứu đơn" (máy tính) và tab "Đơn hàng" mở trang này (điện thoại).

### Về chúng tôi (`/ve-chung-toi`, trang con `/ve-chung-toi/danh-gia`)

- Thêm vào menu máy tính và thanh dưới điện thoại (tab "Giới thiệu").
- **Giới thiệu & giấy tờ**: lời giới thiệu, ảnh giấy tờ (an toàn thực phẩm, công bố sản phẩm, giấy tờ
  khác; bấm để xem lớn), nút gọi / Zalo của cửa hàng.
- **Khách đánh giá**: ý kiến khách viết tự do, điểm **từ 1 đến 6** (có thể không chấm), điểm trung bình.
- Chị Linh nhập ở **Quản trị → Về chúng tôi**: sửa lời giới thiệu; thêm / sửa / ẩn / sắp xếp / xoá
  giấy tờ (chụp ảnh tải lên); chép ý kiến từ nhóm Zalo vào đánh giá (tên khách, ngày, điểm, nội dung).
  Mọi thay đổi ghi nhật ký. Chưa nhập gì thì trang khách báo "đang cập nhật", không có dữ liệu mẫu.
- Giấy tờ hiện nhận **ảnh** (JPG/PNG/WebP, tự thu nhỏ). Chưa nhận tệp PDF.
- Dữ liệu: bảng `about_documents`, `service_reviews`; lời giới thiệu ở `app_settings.about_intro`.
- Kiểm thử: `npm --prefix backend run test:about`.

## Đổi ngôn ngữ: Tiếng Việt · English · 中文 (26/09/2026)

Nút **VI · EN · 中** nằm ở mép phải thanh trên cùng, hiện cả trên điện thoại. Mặc định là
tiếng Việt, kể cả khi điện thoại khách để tiếng Anh; ngôn ngữ chỉ đổi khi khách tự bấm. Lựa
chọn được lưu trên thiết bị (`localStorage`, khoá `gao_lang`), tải lại trang vẫn giữ.

### Phạm vi dịch

- **Được dịch:** trang chủ, bộ lọc, thẻ sản phẩm, giỏ hàng, đặt hàng, đơn của tôi, đăng nhập,
  đăng ký, tài khoản, đổi mật khẩu, sổ địa chỉ, tiêu đề tab trình duyệt và thanh điều hướng.
- **Giữ tiếng Việt:** trang quản trị và bán tại quầy, vì đó là trang cho nhân viên. Khi vào
  `/quan-tri` giao diện luôn là tiếng Việt và nút đổi ngôn ngữ được ẩn. Ra khỏi trang quản trị
  thì trở lại ngôn ngữ khách đã chọn.
- **Dữ liệu cửa hàng giữ nguyên:** tên sản phẩm, mô tả, xuất xứ, tên và địa chỉ người nhận.
  Riêng quy cách được dịch phần danh từ: `túi 5kg` hiện là *5kg bag* hoặc *袋（5kg）*.
- **Tiền và ngày giờ theo ngôn ngữ:** 105.000₫ (VI), 105,000₫ (EN/中).
- **Thông báo lỗi từ máy chủ:** máy chủ vẫn trả tiếng Việt, còn trình duyệt dịch những câu khách
  hay gặp (sai mật khẩu, hết hàng, chỉ còn N túi, số điện thoại đã đăng ký…). Câu nào chưa có
  trong bảng dịch thì hiện nguyên tiếng Việt, để khách vẫn đọc được đúng nội dung.

### Dữ liệu vẫn lưu tiếng Việt

Loại địa chỉ (Nhà riêng/Văn phòng…), khung giờ giao, trạng thái đơn và cách thanh toán vẫn
lưu bằng mã hoặc chữ tiếng Việt như cũ. Chỉ phần hiển thị được dịch, nên đơn đặt bằng tiếng Anh
hay tiếng Trung vẫn hiện đúng tiếng Việt ở trang quản trị và trong tệp Excel.

### Thêm hoặc sửa câu dịch

Toàn bộ chữ nằm trong `frontend/src/i18n/messages.js`, gồm ba bảng `vi`, `en`, `zh` dùng chung
khoá. Muốn thêm câu mới thì viết bảng `vi` trước; bảng nào thiếu khoá sẽ tự lùi về tiếng Việt.
Câu lỗi từ máy chủ được dịch trong `frontend/src/i18n/server.js`. Bản tiếng Trung dùng chữ giản
thể. Nếu có người đọc tiếng Trung hoặc tiếng Anh, nên nhờ họ đọc soát lại một lượt.


## Hai kho: Cửa hàng Nguyễn Cao và Kho Bồ Sơn (13/11/2026)

Trang **Kho hàng** (`/quan-tri/kho`, mục "Kho hàng" ở trang quản trị và thanh tab nhân viên) thay cho việc theo dõi tồn kho trên AppSheet.

### Cửa hàng đã chốt

- **Bán tại quầy trừ tồn Cửa hàng Nguyễn Cao** (trước đây không trừ). Quầy vẫn bán được khi số trên máy đã hết, vì hàng thật đang ở quầy: tồn hiện số âm màu đỏ để biết cần kiểm kê.
- **Khách đặt trên web chỉ mua theo tồn Nguyễn Cao.** Nguyễn Cao hết thì web báo hết hàng dù Bồ Sơn còn; bảng tồn kho nhắc "Chuyển từ Bồ Sơn".

### Dữ liệu

| Bảng | Nội dung |
| --- | --- |
| `warehouses` | Hai kho: `KH_NC` Cửa hàng Nguyễn Cao, `KH_BS` Kho Bồ Sơn |
| `products.stock` | Tồn **Nguyễn Cao** (số khách thấy trên web, ý nghĩa không đổi so với trước) |
| `products.stock_bs` | Tồn **Bồ Sơn** |
| `products.sku` | Mã sản phẩm của cửa hàng (SP014…), không bắt buộc, không trùng nhau |
| `stock_movements` | **Nhật ký kho**: mỗi lần tồn thay đổi là một dòng (kho, loại việc, số lượng ±, tồn sau đó, mã phiếu/đơn, người làm, lúc nào) |
| `stock_receipts`, `stock_receipt_items` | Phiếu nhập `NK000123`: loại phiếu, nguồn nhập, số xe, từng dòng hàng vào kho nào |
| `stock_transfers`, `stock_transfer_items` | Lệnh chuyển `DC000123`: kho xuất, kho nhận, trạng thái, số chuyển và số thực nhận |
| `orders.warehouse` | Kho xuất hàng của đơn |

Tồn đang có lúc cập nhật được coi là tồn đầu kỳ của Nguyễn Cao (số không đổi, chỉ ghi thêm dòng nhật ký mở đầu). Bồ Sơn bắt đầu từ 0.

### Công thức

Mọi thay đổi tồn đi qua một hàm duy nhất, `moveStock` trong `backend/src/inventory.js`, vừa đổi số tồn vừa ghi nhật ký trong cùng transaction. Vì vậy:

- **Tồn một kho = tổng số lượng của mọi dòng nhật ký thuộc kho đó** = tồn đầu kỳ + nhập + chuyển đến − chuyển đi − bán.
- Tồn Nguyễn Cao giảm theo: đơn web, đơn nhân viên tạo cho khách lẻ, hoá đơn bán tại quầy, chuyển đi.
- Tồn Bồ Sơn giảm theo: đơn khách buôn xuất từ Bồ Sơn, chuyển đi.
- Tổng tồn hệ thống = Nguyễn Cao + Bồ Sơn. Hàng đang trên xe (lệnh chưa xác nhận) không nằm trong kho nào, hiện ở cột "Đang chuyển".

### Cách dùng

- **📥 Nhập kho**: chọn "Nhập công gạo" (về Bồ Sơn, mỗi dòng ghi được cả phần giao thẳng Nguyễn Cao, kèm số xe) hoặc "Nhập hàng cửa hàng" (về Nguyễn Cao). Nhiều loại hàng trên một phiếu. Người có quyền quản lý sản phẩm ghi được giá nhập.
- **🔄 Điều chuyển hàng**: chọn chiều, loại hàng, số lượng rồi gửi. **Kho xuất bị trừ ngay**; kho nhận chỉ cộng khi người nhận bấm **Xác nhận đã nhận đủ**. Đếm thiếu thì bấm "Nhận thiếu…", gõ số thực nhận; phần thiếu được ghi lại trên lệnh và trong nhật ký. Lệnh còn đang chuyển thì huỷ được, hàng trả về kho xuất. Mỗi lệnh chỉ xác nhận hoặc huỷ được một lần.
- **📋 Kiểm kê**: chọn kho, gõ số đếm được, máy tự tính chênh lệch. Chọn lý do "Tồn đầu kỳ" cho lần đầu nhập số thật.
- **Bảng tồn kho**: lọc Tất cả / Nguyễn Cao / Bồ Sơn; cảnh báo xanh (đủ), vàng (Nguyễn Cao còn từ 20 trở xuống), xanh dương (chỉ có ở Bồ Sơn), đỏ (hết hàng hoặc âm kho). Mức 20 đặt ở `LOW_STOCK_AT` trong `backend/src/inventory.js`.
- **📒 Nhật ký kho**: ai làm gì, ở kho nào, bao nhiêu, tồn sau đó. Lọc theo kho, theo việc, hoặc bấm "Xem lịch sử" ở một loại hàng.
- **Đơn khách buôn**: form tạo đơn có "Xuất hàng từ: Kho Bồ Sơn / Cửa hàng Nguyễn Cao" (mặc định Bồ Sơn khi Bồ Sơn đã có hàng). Huỷ đơn thì hàng trả về đúng kho đã xuất. Nhân viên giao hàng thấy "Lấy hàng ở Kho Bồ Sơn".
- Ô "Số lượng còn lại" và nút "Nhập kho" ở trang Sản phẩm vẫn dùng được (là tồn Nguyễn Cao) và cũng ghi vào nhật ký kho.

### Quyền (chủ cửa hàng tick ở mục Nhân viên)

| Quyền | Làm được |
| --- | --- |
| `inventory.view` | Xem bảng tồn và nhật ký kho |
| `inventory.receive` | Tạo phiếu nhập |
| `inventory.transfer` | Tạo lệnh chuyển, xác nhận đã nhận, huỷ lệnh |
| `inventory.count` | Kiểm kê, đặt tồn đầu kỳ |

Mẫu "Kế toán" và "Nhân viên bán hàng" có sẵn ba quyền đầu cho tài khoản **tạo mới**. Tài khoản nhân viên đang có **chưa được tự cấp**: chủ cửa hàng phải tick thêm. Kiểm kê mặc định chỉ chủ cửa hàng.

### Việc cửa hàng cần làm sau khi cập nhật

1. Nhập **tồn đầu kỳ thật** cho cả hai kho (Kho hàng → Kiểm kê → lý do "Tồn đầu kỳ").
2. Gõ **mã sản phẩm** đang dùng trên AppSheet (bấm "+ mã" ở bảng tồn kho).
3. Cấp quyền kho cho kế toán và nhân viên cửa hàng.

### Chưa làm

- Đổi/trả hàng tại quầy chưa tự cộng lại tồn (hàng trả có thể là hàng lỗi). Hàng trả về bán lại được thì dùng Kiểm kê.

Kiểm thử: `npm --prefix backend run test:inventory` (55 kiểm tra).

## Mua kèm (upsale) ở giỏ hàng, nhãn HOT, tìm khách cho nhân viên giao hàng (13/11/2026)

### Mua kèm và nhãn HOT

- **Quản trị → Sản phẩm → "Sản phẩm mua kèm (upsale)"**: chọn sản phẩm trong danh sách thả xuống rồi bấm "+ Thêm vào mua kèm"; mũi tên ↑ ↓ đổi thứ tự, "Bỏ" để gỡ. Lưu ngay mỗi lần bấm (quyền quản lý sản phẩm). Tối đa 12 sản phẩm.
- Sản phẩm mua kèm hiện ở **giỏ hàng của khách** (khung "Mua kèm cho tiện", nút "+ Thêm vào giỏ") và có **nhãn HOT** trên thẻ sản phẩm ở trang chủ. Dòng sản phẩm trong quản trị có nhãn "HOT · mua kèm ở giỏ hàng".
- Khách đã có sản phẩm đó trong giỏ thì không mời lại; hàng hết, đang ẩn hoặc chưa có giá thì khách không thấy.
- Lúc cập nhật, **Trứng gà Dabaco - 30 quả (92.000đ/khay)** được tự đặt làm mua kèm, đúng yêu cầu của cửa hàng.
- Danh sách sản phẩm của khách được lưu đệm ngắn như trước nay (khoảng 30 giây), nên đổi mua kèm, giá hay nhãn HOT có thể mất chừng đó mới hiện ở trang khách.
- Dữ liệu: cột `products.upsell_rank` (để trống = không mua kèm; số = thứ tự). API: `PUT /api/admin/upsell { ids }`.

### Tìm khách, địa chỉ cho nhân viên giao hàng

- Trang **Giao hàng** (`/quan-tri/giao-hang`) có ô **"Tìm khách, địa chỉ để chỉ đường"** ở trên cùng: gõ tên, số điện thoại, địa chỉ hoặc mã khách buôn (gõ không dấu cũng được), chọn trong danh sách thả xuống, rồi bấm **Gọi** hoặc **Chỉ đường** (mở định vị đã lưu; chưa có định vị thì tìm địa chỉ trên Google Maps). Mục cuối danh sách luôn là "Tìm … trên Google Maps" cho địa chỉ chưa có trong dữ liệu.
- Tìm được **cả khách không có đơn giao cho mình**. Nguồn: khách buôn, địa chỉ khách đã từng nhận hàng (đơn chưa huỷ, giao tận nơi), sổ địa chỉ của tài khoản khách. Cùng số điện thoại và địa chỉ thì gộp một dòng, lấy định vị gần nhất từng có.
- Chỉ người có quyền **Giao hàng** (và chủ cửa hàng) dùng được. Kết quả chỉ có tên, số điện thoại, địa chỉ, định vị, số đơn; không có ghi chú hay tiền. Tối đa 12 kết quả, gõ ít nhất 2 ký tự.
- Mã: `backend/src/customer-search.js`, `GET /api/delivery/search?q=`, giao diện `frontend/src/components/CustomerFinder.jsx`.

Kiểm thử: `npm --prefix backend run test:upsell` (24 kiểm tra).

## Hạn nhận đơn giao trong ngày 17h30, in đơn theo mẫu hoá đơn, số đơn mỗi ngày (13/11/2026)

### Hạn nhận đơn giao trong ngày: 17h30

- Đặt trước 17h30: giao trong ngày như cũ (đặt buổi chiều mà không kịp giao nhanh 1 – 1,5 tiếng thì vẫn hẹn chiều nay).
- Đặt từ 17h30: đơn hẹn **sáng hôm sau từ 7h00**. Khung giờ ở trang đặt hàng có dòng mới "17h30 – 18h00: hết nhận đơn giao trong ngày, giao sáng mai hoặc ghé cửa hàng lấy ngay", kèm link "Xem địa chỉ cửa hàng". Từ 18h00 lời nhắc như cũ (cửa hàng nghỉ, giao sáng mai), thêm gợi ý ghé cửa hàng khi mở cửa.
- Giờ giao buổi chiều vẫn là 13h30 – 18h00. Mốc 17h30 nằm ở `SHOP_HOURS.cutoff` trong `frontend/src/api.js`. Đơn nhân viên tạo bằng tay không bị giới hạn giờ.

### In đơn theo mẫu hoá đơn bán hàng

- Thẻ đơn **Đã xác nhận / Đang giao** có nút **🖨️ In đơn**. Ở mục **Đã xác nhận** có thêm nút **🖨️ In N đơn đã xác nhận** để in hết các đơn đang xem, mỗi đơn một trang.
- Bản in theo đúng mẫu hoá đơn giấy cửa hàng gửi: tên công ty, CS1, CS2, số tài khoản Vietcombank, số điện thoại, ngày, "Hóa đơn bán hàng" kèm mã đơn, tên khách, SĐT, địa chỉ, bảng STT / Tên sản phẩm / Số lượng / Giá tiền / Thành Tiền, Tổng tiền, chỗ ký Khách hàng / Người bán.
- Góc phải là **mã QR chuyển khoản** (ảnh QR ở cài đặt trang chủ, mặc định `bank-qr.png`) kèm dòng "Nội dung: DH…" để khách ghi khi chuyển. Đơn đã xác nhận nhận tiền thì ghi "Đã nhận chuyển khoản"; đơn trả tiền mặt ghi "Thu khi giao hàng: …".
- Thông tin công ty, địa chỉ, số tài khoản, số điện thoại chép từ hoá đơn mẫu, nằm ở `INVOICE_HEADER` trong `frontend/src/components/OrderPrint.jsx`; đổi thông tin thì sửa ở đó.
- Bấm in là mở hộp in của trình duyệt (chọn máy in hoặc lưu PDF), dùng được trên máy tính và điện thoại.

### Số đơn mỗi ngày ở trang Doanh thu

- Bảng doanh thu theo ngày có thêm cột **Số đơn** (đơn online đã hoàn thành + hoá đơn tại quầy, ghi rõ bao nhiêu online, bao nhiêu tại quầy), dòng Cộng có tổng số đơn. Đếm cùng quy tắc với tiền doanh thu.

## Xuất từ Kho / Cửa hàng ở form tạo đơn, giỏ hàng gọn với nút đặt hàng cố định (13/11/2026)

### Form tạo đơn: xuất từ Kho hoặc Cửa hàng
- Góc trên form **Tạo đơn** có nút **Xuất từ: 🏭 Kho | 🏪 Cửa hàng**, **mặc định Kho (Kho Bồ Sơn)** cho cả khách lẻ và khách buôn. Hàng lấy ở cửa hàng thì nhân viên bấm "Cửa hàng".
- Danh sách gạo ghi số còn ở kho đang chọn. Loại hết ở kho đó thì mờ, kèm "cửa hàng còn N" (hoặc ngược lại) để biết mà đổi. Nhập quá số còn thì báo đỏ ngay dưới dòng và không cho tạo đơn.
- Đổi kho không xoá các dòng hàng đã nhập. Huỷ đơn thì hàng trả về đúng kho đã xuất.
- Máy chủ: đơn nhân viên tạo cho khách lẻ giờ xuất được từ Kho Bồ Sơn (trước chỉ khách buôn). Không gửi kho thì vẫn là Cửa hàng Nguyễn Cao; đơn khách tự đặt trên web luôn là cửa hàng.
- **Lưu ý**: Kho Bồ Sơn chưa nhập tồn đầu kỳ thì mọi loại đều báo "kho hết"; nhập tồn ở Kho hàng → Kiểm kê, hoặc bấm "Cửa hàng".

### Giỏ hàng
- Bỏ ô xanh "Giao hàng tại Bắc Ninh". Khung tóm tắt gọn lại: Tiền hàng, Giảm giá (nếu có), **Phí giao hàng chỉ hiện khi phải trả**, Tạm tính.
- Phí giao: đủ 100.000đ thì chỉ **một dòng "Đơn của bạn được FREESHIP"**. Chưa đủ thì có dòng phí giao 10.000đ và một dòng "Mua thêm X để được FREESHIP" kèm thanh tiến độ.
- Điểm tích luỹ và ưu đãi đơn đầu thu thành hai dòng chữ nhỏ.
- **Nút "Đặt hàng ngay" cố định**: trên điện thoại là thanh có tổng tiền nằm ngay trên thanh tab dưới đáy màn hình, cuộn thế nào cũng thấy. Trên máy tính, khung tóm tắt dính theo khi cuộn.
- Khung mua kèm (HOT) gọn hơn: tiêu đề và mô tả trên một dòng.

## Tra cứu đơn chỉ bằng số điện thoại, khách cũ không thấy ưu đãi đơn đầu, các trang khách gọn hơn (13/11/2026)

### Tra cứu đơn chỉ bằng số điện thoại
- Trang **Tra cứu đơn** (`/tra-cuu-don`) chỉ còn ô số điện thoại, không cần mã đơn. Kết quả là các đơn trong **60 ngày gần đây** (tối đa 5 đơn), đơn mới nhất mở sẵn tiến độ; bấm đơn khác để xem. Đơn chưa xong thì trang tự cập nhật mỗi phút.
- **Đánh đổi riêng tư**: ai biết số điện thoại cũng tra được, nên máy chủ **che tên người nhận** ("Chị L***") và **không bao giờ trả địa chỉ, số điện thoại** hay mã nội bộ; chỉ có tiến độ, tên hàng, số lượng, tổng tiền. Mỗi IP tra tối đa 30 lần / 15 phút. Muốn chặt hơn thì quay lại bắt buộc mã đơn (`backend/src/order-tracking.js`).
- Màn hình đặt hàng thành công vẫn mở thẳng đúng đơn vừa đặt (số điện thoại + mã đơn).
- Trang gọn vừa một màn hình điện thoại: hình giao hàng thu nhỏ, bỏ chân trang.

### Khách cũ không thấy "đơn đầu tiên giảm 20.000đ"
- Máy đã từng đặt hàng (khách mua nhanh hoặc có tài khoản) thì giỏ hàng và trang đặt nhanh **không mời** "đơn đầu tiên giảm 20.000đ" nữa. Khách có tài khoản đã mua thì vốn không hiện.
- Chỉ là ẩn lời mời trên máy đó (`isReturningCustomer` trong `frontend/src/api.js`); ai được giảm vẫn do máy chủ quyết theo số điện thoại / tài khoản, như trước.

### Giao diện
- Trang đăng nhập: bỏ dòng "Chỉ cần tên, số điện thoại và địa chỉ nhận hàng…" và dòng "Đăng nhập (không bắt buộc) để dễ nhận mã giảm giá…".
- Bỏ chân trang ở **giỏ hàng** và **tra cứu đơn**.
- Điện thoại: **Chọn nhóm gạo** thành một hàng vuốt ngang, nút nhỏ hơn, thay vì nhiều hàng chồng nhau.

## Nâng cấp giao diện toàn diện (14–15/11/2026)

Giữ nguyên toàn bộ nghiệp vụ, API, đường dẫn, quyền, ba ngôn ngữ và in ấn; chỉ đổi cách trình bày và thao tác.

### Cấu trúc CSS
- `frontend/src/styles/tokens.css` (nạp trước): font (`--font-display`, `--font-sans`; **không dùng Georgia**), cỡ chữ, khoảng cách, bóng đổ, **thang z-index** (`--z-mascot` 24 → `--z-modal` 200), vùng bấm tối thiểu `--tap: 44px`, và chiều cao các thanh cố định ở đáy điện thoại (`--nav-h`, `--stack`).
- `frontend/src/styles.css`: giao diện gốc, **giữ nguyên thứ tự** (các luật đan xen theo thời gian, đổi thứ tự là đổi hiển thị). Mọi luật `@media print` vẫn ở đây.
- Ba module mới nạp sau: `styles/chrome.css` (dùng chung: focus, hiệu ứng bấm, khung xương, thông báo nổi, đáy màn hình), `styles/storefront.css` (trang khách), `styles/staff.css` (trang nội bộ). Sửa giao diện mới thì viết vào đúng module, không chắp thêm vào cuối `styles.css`.

### Dùng chung
- Thanh tab dưới đáy điện thoại dùng icon SVG (`components/Icons.jsx`) thay ký tự Unicode.
- `components/Toasts.jsx`: thông báo nổi dùng chung, gọi `toast(message, { action, tone })`; thay `window.alert`.
- `components/Skeleton.jsx`: khung xương khi tải ở lưới sản phẩm trang chủ, lúc mở trang quản trị, trang kho, trang giao hàng.
- **Đáy màn hình điện thoại**: mọi thanh cố định (thanh tab, giỏ nổi, thanh đặt hàng, thông báo nổi, cô bé linh vật) tính vị trí từ biến `--stack`, không còn các con số 76 / 92 / 134 / 158px rải rác. Linh vật thu nhỏ vào góc khi khách cuộn xuống, và không tự bật lời nhắc ở giỏ hàng.
- Tôn trọng "giảm chuyển động" của máy và vùng an toàn đáy màn hình (`env(safe-area-inset-bottom)`).

### Trang khách
- Trang chủ điện thoại: lưới **2 cột** ở màn ≤ 480px, ảnh vuông, mỗi ảnh **một nhãn** (hết hàng / chưa có giá > giảm giá > HOT > sắp hết), nút thêm cao 44px. Món đã trong giỏ thì nút thành **bộ đếm − / +** ngay trên thẻ.
- Giỏ hàng: xoá món (hoặc xoá cả giỏ) có nút **Hoàn tác** trong 7 giây; khung mua kèm theo tông kem – vàng.
- Đặt nhanh: thanh tiến trình 3 bước; khung giờ giao đổi tông vàng sau 17h30; vị trí đã ghim thành thẻ xanh; khung chuyển khoản có **số tài khoản** và nút **Sao chép số tài khoản / Sao chép nội dung** báo "Đã chép!".
- Tra cứu đơn: nút **Gọi cửa hàng để sửa đơn** (khi cửa hàng đã nhập số tư vấn).
- Tên công ty, địa chỉ, số tài khoản dùng cho bản in và khung chuyển khoản nằm một chỗ: `frontend/src/shopInfo.js`.

### Trang nội bộ
- Thanh tab quản trị / trang làm việc trên điện thoại: tab đang chọn tự cuộn vào giữa, mép có mũi tên báo còn tab khuất (`components/useScrollTabs.js`).
- Bảng đơn theo ngày, bảng doanh thu, bảng mã giảm giá thành **thẻ** trên điện thoại (class `responsive-table` + `data-label`).
- Kho: hai kho hai màu (Nguyễn Cao vàng nâu, Bồ Sơn xanh dương) ở cột bảng, nhật ký, lệnh chuyển; dòng hết hàng / sắp hết có vạch màu; khung "Đang chuyển" nổi bật.
- Bán tại quầy: ô gạo cao hơn, 2 cột trên điện thoại, ghi rõ "Bán tại Cửa hàng Nguyễn Cao".
- Giao hàng: địa chỉ chữ đậm to, hai nút **Gọi** và **Chỉ đường** cao 64px cạnh nhau, tiền thu hộ cỡ chữ lớn.

### Sửa lỗi có sẵn
- **In trang Đóng ngày ra giấy trắng** (từ 01/11): luật in hoá đơn quầy ẩn mọi thứ khác. Đã cho trang Đóng ngày hiện lại khi in.
- Số KPI trang Kho rơi về font Georgia vì thiếu biến `--font-display`.

### Làm nốt ngày 16/11/2026
- **Khung xương thay nốt vòng xoay** ở doanh thu, khách hàng, nhật ký, mã giảm giá, nhân viên, về chúng tôi, sổ địa chỉ, công nợ, đóng ngày, đơn của tôi, bán tại quầy, đặt nhanh (17 chỗ). Chỉ còn vòng xoay lúc chuyển trang và lúc kiểm tra đăng nhập, vốn rất ngắn.
- **Bán tại quầy**: loại gạo đã có trong hoá đơn có viền xanh và số lượng "×2" ngay trên ô; ô giảm giá % có ba trạng thái rõ (khoá khi chưa đủ kg, mở, đang áp dụng màu xanh); thẻ khách quen / khách mới có viền; nút − / + và hình thức thanh toán đang chọn rõ hơn.
- **Hàng nút lọc trạng thái đơn** trên điện thoại: mờ mép báo còn nút khuất, nút đang chọn tự cuộn vào giữa.
- Đã soát thêm 8 trang (về chúng tôi, đăng ký, đặt hàng có tài khoản, đơn của tôi, tài khoản, công nợ, đóng ngày, chấm công) ở 375×812 và 1280×800: không tràn ngang, không đè nhau.

### Chưa làm
- Chưa tách vật lý `styles.css` thành nhiều file (lý do ở trên).
- Thanh tab quản trị dùng chỉ báo cuộn, chưa làm menu ngăn kéo.

## Chấm công do quản lý tích, hồ sơ khách tự lưu, sửa lọc "Hoàn thành hôm nay" (18/11/2026)

### Chấm công do quản lý tích (thay cho tự chấm vào / ra)
- **Chỉ quản lý chấm công** (người có quyền `attendance.manage`, mẫu Kế toán có sẵn; muốn giao cho quản lý thì tick quyền này ở mục Nhân viên). Nhân viên **không tự chấm vào / ra nữa**; trang Chấm công của nhân viên chỉ hiện "Công của tôi" theo tháng, ghi ai chấm và ghi chú.
- Quản lý mở **Chấm công → Bảng công tháng**: bấm một ô (người × ngày) rồi chọn **1 công**, **0,5 công** hoặc **Nghỉ**, ghi chú tuỳ chọn; ô đã tích có nút **Bỏ chấm**. Bấm **số ngày ở đầu cột** để tích nhanh cho những người chưa có công hôm đó (người đã có công giữ nguyên).
- Quản lý không tự chấm cho chính mình (chủ cửa hàng chấm được cho mọi người). Không chấm trước cho ngày chưa tới. Mỗi lần chấm ghi vào Nhật ký.
- Bảng cả tháng có cột **Tổng công** và **Nghỉ**. Dữ liệu tự chấm vào / ra cũ (trước 18/11) vẫn được tính cho những ngày quản lý chưa tích (từ 7 tiếng = 1 công, dưới 7 tiếng = 0,5 công).
- Dữ liệu: bảng `attendance_marks` (người, ngày, số công 1 / 0,5 / 0, ghi chú, ai chấm). API: `PUT /api/attendance/mark`. API chấm vào / ra cũ trả lỗi "Chấm công do quản lý thực hiện".

### Hồ sơ khách tự lưu
- Mỗi đơn (khách đặt trên web, mua nhanh, nhân viên tạo) **tự lưu hồ sơ theo số điện thoại**: tên, địa chỉ giao, định vị (link Google Maps nhân viên dán, hoặc vị trí khách tự ghim lúc đặt), số lần đặt, đơn gần nhất. Đơn sau **tự cập nhật**: tên theo đơn mới nhất; địa chỉ mới thay địa chỉ cũ; định vị mới thay định vị cũ; đổi sang địa chỉ khác mà không có định vị thì bỏ định vị cũ; đơn lấy tại cửa hàng giữ nguyên địa chỉ.
- **Tạo đơn**: gõ số điện thoại khách cũ là hiện "Khách cũ · N đơn" và **điền sẵn** tên, địa chỉ, định vị vào ô còn trống; ô đã gõ thì có nút "Dùng thông tin đã lưu".
- **Quản trị → Khách hàng → "Khách đã đặt hàng (tự lưu)"**: danh sách, tìm theo tên / số / địa chỉ (gõ không dấu được), có link mở định vị.
- Lúc cập nhật đã dựng sẵn hồ sơ từ các đơn cũ. Chỉ nhân viên có quyền tạo đơn hoặc quản lý khách hàng xem được; khách trên web không tra được hồ sơ người khác.
- Dữ liệu: bảng `customer_profiles`; cập nhật trong `backend/src/customer-profiles.js` (gọi trong cùng transaction tạo đơn).

### Sửa lỗi: chọn "Hôm nay" ở mục Hoàn thành không thấy đơn vừa giao xong
- Nguyên nhân: lọc ngày luôn theo **ngày đặt**, nên đơn đặt tối hôm trước, giao xong hôm nay không hiện ở "Hoàn thành hôm nay".
- Nay: **Hoàn thành** lọc theo ngày giao xong, **Đã huỷ** theo ngày huỷ, các mục còn lại theo ngày đặt; số đếm từng mục và **Xuất Excel** dùng cùng cách tính. Màn hình có dòng ghi chú cách lọc ngày.
- Báo cáo Doanh thu và Đóng ngày giữ nguyên cách tính như trước.

Kiểm thử: `npm --prefix backend run test:attendance` (27), `test:profiles` (17).

## Nhập kho theo kg, số lượng lẻ; danh sách chọn hàng chỉ còn tên (18/11/2026)

- **Phiếu nhập, Điều chuyển, Kiểm kê** có nút **"Nhập theo: Bao / túi | Kg"**. Chọn **Kg** rồi gõ số kg: máy tự đổi ra số bao / túi theo khối lượng một đơn vị (ví dụ 582 kg gạo bao 10kg = **58,2 bao**) và hiện dòng "= 58,2 bao" ngay dưới ô. Chọn Bao / túi thì dòng dưới hiện số kg tương ứng.
- Ô số lượng nhận **số lẻ** (58,2 hoặc 58.2; tối đa 3 chữ số sau dấu phẩy). Xác nhận nhận hàng chuyển cũng gõ được số lẻ.
- Hàng không có khối lượng (miến, trứng, nếp gói…) luôn tính theo đơn vị của nó, kể cả khi đang chọn Kg.
- Tồn kho lưu được số lẻ (làm tròn 3 chữ số, mọi phép cộng trừ đều làm tròn nên tồn vẫn khớp nhật ký kho). **Khách trên web chỉ thấy số nguyên**: còn 12,5 bao thì web hiện còn 12 và bán tối đa 12 bao.
- **Danh sách chọn hàng** ở Phiếu nhập và Điều chuyển chỉ còn **tên** (kèm mã nếu có), bỏ "· bao 10kg". Hai loại trùng tên (ví dụ Gạo Lài Miên túi 5kg và bao 10kg) thì vẫn ghi quy cách trong ngoặc để khỏi chọn nhầm. Điều chuyển ghi số còn kèm kg: "còn 58,2 bao (582 kg)".
- Mã: `toQty`, `roundQty` trong `backend/src/inventory.js`; giao diện ở `frontend/src/components/InventoryForms.jsx`.

## Web bán từ Kho Bồ Sơn; 5 khung giờ giao (18/11/2026)

**Đổi vai hai kho.**
- Số tồn khách thấy trên web là tồn **Kho Bồ Sơn** (`products.stock_bs`). Đơn khách đặt online (đặt nhanh, đặt có tài khoản) trừ ở Bồ Sơn; huỷ đơn hoàn về đúng kho đã trừ (cột `orders.warehouse`).
- **Cửa hàng Nguyễn Cao** chỉ bán cho khách tới mua tại cửa hàng: hoá đơn bán tại quầy trừ ở đây. Tồn Nguyễn Cao không ảnh hưởng số trên web.
- Đơn nhân viên tạo: trừ ở kho chọn ở góc form (mặc định Bồ Sơn). Không gửi kho lên thì máy chủ cũng lấy Bồ Sơn.
- Ô "Số lượng còn lại" và nút "Nhập kho" ở trang Sản phẩm giờ là tồn Bồ Sơn; danh sách sản phẩm ghi "Còn trên web (Bồ Sơn)".
- Bảng tồn kho cảnh báo theo vai mới: "Web báo hết (chỉ còn ở cửa hàng)" (đỏ), "Sắp hết ở Bồ Sơn (web)", "Cửa hàng hết, chỉ có ở Bồ Sơn", "Sắp hết ở cửa hàng"; có nút "Chuyển từ cửa hàng" khi web hết mà cửa hàng còn.
- Hằng số `ONLINE` / `ONLINE_COLUMN` trong `backend/src/inventory.js`. Muốn đổi kho bán online thì đổi một chỗ đó.
- Dữ liệu mẫu (`seed.js`) đặt tồn vào Bồ Sơn.
- **Lưu ý khi đưa lên:** đơn cũ đã trừ Nguyễn Cao vẫn hoàn về Nguyễn Cao khi huỷ. Tồn Bồ Sơn trên trang thật phải được nhập (Kho hàng → Kiểm kê → Kho Bồ Sơn, hoặc Nhập kho), không thì web báo hết hàng.

**Khung giờ giao.**
- Sáng: 07h00–09h30 (`sang1`), 09h30–11h30 (`sang2`).
- Chiều: 13h30–15h00 (`chieu1`), 15h00–17h30 (`chieu2`), 17h30–18h40 (`chieu3`).
- Mã cũ `sang` / `chieu` vẫn được nhận và hiện đúng trên đơn cũ.
- **Tự chọn sẵn:** khung sớm nhất còn ít nhất 1 tiếng (`SLOT_LEAD_MIN` trong `frontend/src/api.js`).
- **Khung còn dưới 1 tiếng:** ghi "Ngày mai". Sau 17h30 mọi khung là ngày mai, giữ nguyên hạn nhận đơn.
- **Trang đặt nhanh và trang đặt hàng:** hai hàng "Buổi sáng" (2 nút) và "Buổi chiều" (3 nút). Cỡ chữ co theo bề rộng khung nên vừa cả màn 360px lẫn ô hẹp trên máy tính.
- **Form tạo đơn của nhân viên, thông báo đơn mới, file xuất Excel:** dùng đủ 5 khung.
- Danh sách khung nằm ở hai nơi phải sửa cùng nhau: `backend/src/constants.js` (`DELIVERY_SLOTS`) và `frontend/src/api.js` (`DELIVERY_SLOTS`).
- **Chưa đổi:** chân trang "Giờ làm việc" vẫn ghi buổi chiều 13h30–18h00, chờ chủ cửa hàng xác nhận giờ đóng cửa.

**Kiểm tra.**
- Kho: `test:inventory` 71/71, gồm đơn web trừ Bồ Sơn, web báo hết khi Bồ Sơn hết dù cửa hàng còn, và ô tồn kho trang Sản phẩm sửa Bồ Sơn.
- Các bộ smoke / retail / manage / shipping / manual đã cập nhật theo vai mới.
- Thử trên trình duyệt: 5 khung ở đặt nhanh và đặt hàng (360px và 1280px), đặt đơn khung 17h30–18h40 lưu `chieu3` và trừ Bồ Sơn.

## Đóng ngày theo mẫu bảng tính; tên công ty ở khung chuyển khoản (19/11/2026)

**Trang Đóng ngày (`/quan-tri/dong-ngay`) dựng lại theo 4 bảng kế toán đang dùng:**
- **TỔNG NHÀ NỢ NGÀY dd/mm** (máy tự tổng hợp): từng đơn giao xong trong ngày mà khách nợ. Tên lấy theo tài khoản công nợ / khách buôn, không có thì lấy người nhận; kèm địa chỉ, mã đơn, số tiền.
- **TỔNG CHUYỂN KHOẢN** (tự tổng hợp): đơn online chuyển khoản, hoá đơn quầy chuyển khoản, thu nợ bằng chuyển khoản. Hoàn tiền chuyển khoản trừ ở cuối.
- **TỔNG TIỀN MẶT — Diễn giải / Thu / Chi:**
  - Phần thu máy tự ghi: từng đơn online trả tiền mặt, một dòng gộp "Bán lẻ tại quầy", thu nợ tiền mặt. Hoàn tiền mặt ghi ở cột chi.
  - Kế toán bấm "+ Thêm khoản chi" (đổ xăng…) hoặc "+ Thêm khoản thu khác", gõ diễn giải và số tiền (tự thêm dấu chấm).
  - Dòng TỔNG (đỏ) và CÒN LẠI (vàng) = thu − chi.
- **TỔNG TIỀN MẶT — kê loại tiền** (kế toán kê): số tờ từng mệnh giá. Dòng TỔNG (nền đỏ) phải khớp CÒN LẠI; lệch thì ghi giải trình như trước.

**Lưu, in, xuất:**
- Phiếu lưu thêm `extras` (khoản thu / chi thêm) và `expected_cash` (CÒN LẠI). Bảng kê từng dòng nằm trong `figures.details`.
- Đầu trang và đầu bản in ghi "CTY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á".
- Bản in: một trang A4, 4 bảng xếp 2×2, có chỗ ký người lập / chủ cửa hàng.
- File Excel cũng theo đúng 4 bảng này. Phiếu cũ (trước 19/11) vẫn tải được.
- Màn điện thoại: 4 bảng xếp một cột.

**Khung chuyển khoản:** thêm dòng "Chủ tài khoản: CTY CP LƯƠNG THỰC LÚA VÀNG CHÂU Á" dưới số tài khoản (có cả bản tiếng Anh và tiếng Trung). Tên nằm ở `COMPANY_SHORT` trong `frontend/src/shopInfo.js`.

**Kiểm tra:**
- `test:debts` 64/64: tổng mỗi bảng khớp số tổng; chi đổ xăng 70.000 làm CÒN LẠI giảm đúng; khoản chi thiếu số tiền hoặc sai loại thì bị từ chối.
- Thử trên trình duyệt 18/18: đóng ngày có khoản chi, mở lại vẫn còn, bản in 2×2, điện thoại một cột, khung chuyển khoản có tên công ty.

## Đóng ngày tách theo nơi: Kho Bồ Sơn / Cửa hàng Nguyễn Cao (19/11/2026)

**Chọn nơi:**
- Ở đầu trang Đóng ngày có nút chọn **🏭 Kho Bồ Sơn | 🏪 Cửa hàng Nguyễn Cao**. Máy nhớ lựa chọn lần trước trên máy đó.
- Mỗi nơi một phiếu riêng: 4 bảng, kê tiền, khoản chi, ghi chú, bản in và tệp Excel chỉ có số liệu của nơi đó.

**Tiền tính về nơi nào:**
- Đơn online (và đơn nhân viên tạo) tính về kho đã xuất hàng (`orders.warehouse`).
- Hoá đơn bán tại quầy và phiếu trả hàng tính về Cửa hàng Nguyễn Cao.
- Tiền thu nợ và nợ chờ duyệt tính theo kho của đơn nợ. Đơn nợ của kho chưa duyệt thì chỉ chặn phiếu kho, không chặn phiếu cửa hàng.

**Lưu và xem lại:**
- Phiếu lưu ở bảng mới `location_closings`, khoá chính `(day, location)`. Bảng `day_closings` cũ (phiếu gộp hai nơi trước 19/11/2026) giữ nguyên.
- Mục "Các ngày đã đóng" hiện cả phiếu cũ, ghi "Gộp hai nơi (bản cũ)" và vẫn tải được Excel.
- API thêm `location` (`KH_BS` / `KH_NC`, mặc định `KH_BS`) cho `GET /api/admin/closing`, `POST /api/admin/closing` và `/export` (thêm `ALL` cho phiếu cũ).
- Tên tệp Excel ghi rõ nơi: `dong-ngay-YYYY-MM-DD-kho-bo-son.xlsx` / `…-cua-hang-nguyen-cao.xlsx`.

**Bản in một tờ A4:**
- Tiêu đề có tên công ty và tên nơi.
- Mỗi khách in một dòng: tên · địa chỉ · mã đơn, quá dài thì cắt bớt.
- Có dòng "Diễn giải" nói số liệu lấy từ đâu, và chỗ ký người lập / chủ cửa hàng.

**Ô ghi chú:** ví dụ đổi thành "VD: Chú Mạnh nộp cô Dung ngày dd/mm", theo ngày đang đóng.

**Kiểm tra:**
- `test:debts` 71/71: phiếu kho không có hoá đơn quầy; phiếu cửa hàng có hoá đơn quầy và không có đơn của kho; đóng riêng từng nơi; lịch sử hai phiếu cùng ngày; Excel riêng.
- Thử trên trình duyệt 23/23. Bản in PDF là một trang A4.
- Cấu trúc cơ sở dữ liệu lên phiên bản `schema:2026-11-19-v1`. Vercel tự chạy cập nhật khi build.

## Hoá đơn giao hàng A5 ngang; xem đơn cũ của khách; giao xong chọn tiền mặt / chuyển khoản (19/11/2026)

**In hoá đơn giao hàng (nút "In đơn" / "In N đơn đã xác nhận"):**
- Mỗi đơn in một tờ **A5 nằm ngang** (`@page invoice` trong `styles.css`). Chrome tự chọn khổ giấy theo lệnh này; nếu máy in chưa có khổ A5 thì chọn A5 trong hộp in.
- Đơn nhiều món tự vừa một tờ: trước khi in, `OrderPrint.jsx` (`fitSheets`) đo từng tờ và hạ cỡ chữ từ 11pt, mỗi lần 0,5pt, thấp nhất 6,5pt. Vẫn dài thì thu nhỏ cả tờ. Đơn 18 món in thử vẫn gọn một tờ.
- Ghi chú nằm bên trái phần tổng tiền cho đỡ tốn chiều cao.
- Khổ A4 của báo cáo Đóng ngày đổi thành trang có tên (`@page closing`). Trước đó lệnh A4 áp nhầm cho cả hoá đơn in tại quầy.

**Quản trị → Khách hàng → "Khách đã đặt hàng":**
- Bấm vào tên khách ("▼ Xem N đơn") mở bảng các đơn khách đó đã đặt, mới nhất trước, tối đa 100 đơn.
- Các cột: ngày đặt, mã đơn, hàng đã đặt (tên, quy cách, số lượng, đơn giá), tổng tiền, thanh toán (tiền mặt / chuyển khoản ✓ hoặc chờ xác nhận / công nợ), trạng thái, giao hàng (địa chỉ, khung giờ, người giao, giờ giao xong, kho xuất).
- Đầu bảng có tổng đơn, số đơn đã giao và tổng tiền đã mua.
- API `GET /api/admin/customer-profiles/orders?phone=`: cần quyền tạo đơn hoặc quản lý khách; không trả giá vốn.

**Trang Giao hàng, lúc hoàn thành đơn:**
- Nhân viên chọn **💵 Tiền mặt** hoặc **🏦 Chuyển khoản**, mặc định theo cách khách chọn lúc đặt.
- **Tiền mặt:** chụp ảnh gạo đã giao (camera sau). Đơn tính là tiền mặt.
- **Chuyển khoản:** chụp ảnh màn hình chuyển khoản của khách, hoặc chọn ảnh khách gửi. Ảnh lưu thành ảnh chuyển khoản, trang Đơn hàng hiện "Khách báo đã chuyển khoản · Xem ảnh" để cửa hàng kiểm tra tiền về rồi bấm xác nhận. Đơn tính là chuyển khoản.
- Đổi cách trả thì ảnh vừa chụp bị bỏ để chụp lại cho đúng loại. Dòng tiền ở thẻ đơn cũng đổi theo ("Thu tiền mặt" / "Khách chuyển khoản").
- Đơn cửa hàng đã xác nhận nhận tiền thì không hỏi, ghi "Cửa hàng đã nhận tiền chuyển khoản", ảnh chụp là ảnh gạo đã giao.
- Đơn đổi cách trả lúc giao thì Đóng ngày tự tính theo cách trả thật (tiền mặt / chuyển khoản).
- API: `PATCH /api/delivery/orders/:id/status` nhận thêm `paid_by: 'cash' | 'transfer'`. Không gửi thì theo cách khách chọn lúc đặt.

**Kiểm tra:**
- `test:debts` 78/78: chuyển khoản lưu ảnh chuyển khoản và đổi đơn sang chuyển khoản; tiền mặt lưu ảnh giao hàng; bảng đơn của khách không lộ giá vốn; nhân viên giao không xem được (403).
- Thử trên trình duyệt 13/13: in A5 ngang đúng 1 tờ cho đơn 2 món và đơn 18 món; Đóng ngày vẫn A4; bảng đơn khách; luồng giao hàng chọn chuyển khoản và tải ảnh.

## Trả / đổi hàng đơn online; giờ hoàn thành; chọn kho bán web từng sản phẩm; xếp thứ tự bảng kho (19/11/2026)

**Trả / đổi hàng (đơn đã giao xong):**
- Mở ở Quản trị → mục "Hoàn thành": bảng đơn có cột "Thao tác" với nút **↩️ Trả / đổi**. Thẻ đơn (khi mở đơn từ thông báo) có nút "↩️ Trả / đổi hàng".
- Trong phiếu:
  - gõ số lượng khách trả từng món;
  - chọn **Trả hàng, hoàn tiền** (tiền mặt / chuyển khoản) hoặc **Đổi hàng** (không hoàn tiền);
  - tick "Nhập lại kho" và chọn kho;
  - ghi lý do.
- Tiền hoàn tự tính = tiền các món trả. Sửa bớt được, nhưng tổng các phiếu không vượt số tiền khách đã trả.
- Hàng hỏng hoặc đổi cùng loại cho khách: bỏ tick "Nhập lại kho" để tồn không đổi.
- Mã phiếu `TD000001`. Phiếu hiện trên dòng / thẻ đơn ("↩️ trả, hoàn 105.000đ").
- Nhật ký kho ghi "Khách trả hàng, nhập lại kho". Điểm tích luỹ bị trừ lại theo tỉ lệ tiền hoàn, như phiếu trả ở quầy.
- Tiền hoàn trừ vào Đóng ngày của kho đã xuất đơn, theo ngày lập phiếu:
  - hoàn tiền mặt hiện ở cột Chi của bảng Tiền mặt;
  - hoàn chuyển khoản là dòng âm ở bảng Chuyển khoản.
- Báo cáo Doanh thu trừ tiền hoàn của cả đơn online lẫn hoá đơn quầy, ghi "trừ hoàn …".
- Đơn công nợ chưa trả hàng ở đây được: báo kế toán điều chỉnh công nợ.
- API: `POST /api/admin/orders/:id/returns` (quyền xử lý đơn). Bảng `order_returns`, `order_return_items`. Mã nằm ở `backend/src/order-returns.js`.

**Giờ hoàn thành:** bảng đơn có cột "Giờ hoàn thành": giờ nhân viên giao bấm Hoàn thành, hoặc giờ cửa hàng bấm "Khách đã nhận hàng". Thẻ đơn ghi "✓ Hoàn thành dd/mm hh:mm".

**Bán web từ kho nào (từng sản phẩm):**
- Trang Kho có cột **"Bán web từ"** (Bồ Sơn / Nguyễn Cao). Hàng đã chuyển sang Cửa hàng Nguyễn Cao mà vẫn muốn bán online thì chọn Nguyễn Cao: khách thấy tồn cửa hàng và đơn web trừ ở cửa hàng.
- Quyền đổi: điều chuyển kho hoặc quản lý sản phẩm. Cột `products.online_warehouse`, mặc định `KH_BS`.
- Đơn web có món ở hai kho: mỗi dòng trừ đúng kho của nó (`order_items.warehouse`), huỷ đơn hoàn về đúng kho từng dòng. Cả đơn tính là đơn Kho Bồ Sơn khi đóng ngày; đơn chỉ có hàng bán ở cửa hàng tính cho Cửa hàng Nguyễn Cao.
- Cảnh báo tồn, nút chuyển hàng nhanh, ô tồn kho / nút nhập kho ở trang Sản phẩm, danh sách "Đang upsale" đều theo kho bán web của từng sản phẩm.

**Xếp thứ tự bảng kho:**
- Nút **↕ Sắp xếp thứ tự** ở trang Kho: kéo tay nắm ⠿ (hoặc mũi tên lên / xuống), thả tay là lưu.
- Thứ tự này riêng cho bảng kho (`products.stock_sort`), không đổi thứ tự trên web.

**Kiểm tra:**
- `test:returns` (mới) 26/26: kho bán web từng sản phẩm, đơn hai kho, huỷ hoàn đúng kho, xếp thứ tự, trả / đổi hàng (vượt số lượng, vượt tiền, chưa giao, phân quyền), đóng ngày và doanh thu trừ tiền hoàn.
- Các bộ kiểm thử cũ vẫn đạt. Thử trên trình duyệt 9/9.
- Cấu trúc cơ sở dữ liệu lên `schema:2026-11-19-v2`, Vercel tự cập nhật khi build.

## Khách buôn: xem đơn cũ, bảng giá 1kg theo loại gạo (20/11/2026)

- **Mở:** ở Quản trị → Khách buôn, bấm tên công ty ("▼ Xem đơn đã đặt") để mở phần đơn cũ ngay dưới dòng khách.
- **Bảng giá đã mua theo loại gạo** (không tính đơn huỷ và quà 0đ): số lần mua, số lượng, tổng kg, thành tiền, **đơn giá 1kg = thành tiền ÷ số kg**.
- **Hoá đơn đã đặt:** từng đơn theo mẫu hoá đơn bán hàng, gồm STT, Tên sản phẩm, SL, Đơn giá, Thành tiền, **Số kg**, **Giá 1kg**.
  - Kèm tiền hàng, phí giao, giảm giá, tổng tiền, trạng thái, cách thanh toán, người giao.
  - Có nút "🖨️ In hoá đơn" (in A5 ngang như các hoá đơn khác).
  - Hiện 10 đơn, bấm "Xem thêm" để mở tiếp.
- **Đơn được tính là của khách:** đơn nhân viên tạo cho khách buôn, đơn khách tự đặt bằng tài khoản khách buôn, và đơn mang số điện thoại của khách. Tối đa 200 đơn gần nhất.
- **Số kg một túi / bao:** lấy theo khối lượng khai ở sản phẩm, không có thì đọc từ quy cách ("bao 25kg"). Hàng không có khối lượng thì ghi "—".
- **API:** `GET /api/admin/wholesale/:id/orders`. Người tạo đơn hoặc quản lý khách buôn xem được; không trả giá vốn.
- **Kiểm tra:**
  - `test:wholesale` 38/38, gồm: 10 bao 25kg giá 4.000.000đ ra 16.000đ/kg; bình quân 2 đơn ST25 ra 15.933đ/kg; không lộ giá vốn.
  - Thử trên trình duyệt 6/6.

## Quản trị → CẬP NHẬT: thông tin hoá đơn, mã QR, thông báo nghỉ lễ / cập nhật web (20/11/2026)

- **Điện thoại trên hoá đơn:** đổi `02223.813.566` thành **0986.407.975** (hoá đơn in: "Điện thoại: 0986.407.975 - 0979.848.405").
- **Mục CẬP NHẬT** trong thanh menu quản trị, chỉ chủ cửa hàng thấy và sửa được (máy chủ kiểm tra).
  - **Thông tin trên hoá đơn:** tên công ty, tên viết tắt, địa chỉ cơ sở 1 và 2, điện thoại, ngân hàng, số tài khoản, chủ tài khoản, ảnh mã QR chuyển khoản. Có khung xem trước đầu hoá đơn.
    - Dùng cho hoá đơn in (lấy mới mỗi lần in), khung chuyển khoản của khách (số tài khoản, chủ tài khoản, mã QR) và đầu báo cáo Đóng ngày.
    - Lưu ở `app_settings.invoice_info`. Chưa lưu thì dùng mặc định trong `backend/src/shop-info.js`.
  - **Thông báo trên banner:** thêm nhiều thông báo cùng lúc.
    - **Nghỉ lễ / Tết:** tên dịp, nghỉ từ ngày, đến hết ngày, mở cửa lại ngày.
    - **Cập nhật trang web:** từ ngày, đến ngày.
    - Có ghi chú thêm và ô "Hiện thông báo từ ngày" (trống thì hiện trước 7 ngày). Thông báo tự ẩn sau ngày nghỉ cuối (ngày trước ngày mở lại) hoặc ngày cập nhật cuối.
    - Có dòng "Khách thấy: …" để xem trước câu khách sẽ đọc.
    - Trang khách hiện dải thông báo dưới thanh trên cùng ở mọi trang (tiếng Việt / Anh / Trung): nghỉ lễ nền đỏ, cập nhật web nền vàng.
    - Lưu ở `app_settings.shop_notices`. Máy chủ chỉ trả thông báo đang trong khoảng hiện. Trang khách cập nhật trong khoảng 30 giây (bộ nhớ đệm).
- **API:** `GET` và `PUT /api/admin/settings/business`, trả thêm `invoice` và `notices` trong `/api/settings/storefront`.
- **Sửa thêm:** ngày không có thật (ví dụ tháng 13) ở trang Đóng ngày trước đây làm máy chủ lỗi 500, giờ báo 400.
- **Kiểm tra:**
  - `test:business` (mới) 19/19: mặc định số mới; lưu và trang khách nhận ngay; thiếu hoặc sai số tài khoản; QR không an toàn; nhân viên bị chặn (403); khoảng hiện thông báo; ngày sai.
  - Thử trên trình duyệt 9/9: menu CẬP NHẬT, lưu, hoá đơn in theo số mới, dải thông báo trên điện thoại.

## 20/11/2026 — Gom đơn và lộ trình giao từ Kho Bồ Sơn

- Kho Bồ Sơn: 168 Đ. Triệu Việt Vương, Võ Cường (toạ độ 21.1639226, 106.0529077, lấy từ link https://maps.app.goo.gl/TdFAuS1vNaZfY88u5). Sửa ở `backend/src/route-plan.js` (WAREHOUSE).
- Toạ độ của đơn lấy theo thứ tự: vị trí khách ghim lúc đặt → toạ độ có trong link Google Maps → link rút gọn maps.app.goo.gl (máy chủ đọc địa chỉ chuyển hướng của Google, không tải trang, chỉ đi tới tên miền Google; kết quả lưu ở `orders.geo_lat/geo_lng`) → định vị đã lưu của khách quen cùng số điện thoại và cùng địa chỉ. Đơn chỉ có địa chỉ chữ thì nhân viên dán link ở mục "Chưa có định vị".
- Khoảng cách là đường chim bay (haversine), không dùng dịch vụ bản đồ trả phí. Đường đi thật xem bằng nút "Xem lộ trình trên Google Maps" (đã có sẵn các điểm dừng theo thứ tự).
- Quản trị / kế toán (quyền orders.manage), trang Đơn hàng → "Gợi ý gom đơn và lộ trình giao": gom các đơn chưa giao cho ai và cách nhau tối đa 1/2/3/5 km (có thể chỉ gom cùng ngày + khung giờ giao), thứ tự đi từ kho qua mọi đơn rồi về kho ngắn nhất (chính xác tới 10 đơn), so với đi riêng từng đơn; chọn nhân viên giao rồi bấm "Giao cả chuyến". Có thêm lộ trình hiện tại của từng nhân viên giao.
- Thẻ đơn ghi "Cách Kho Bồ Sơn ≈ x km".
- Trang nhân viên giao: từ 2 đơn trở lên thì đơn xếp theo Điểm 1, 2, 3…, có tổng km khứ hồi, chặng cuối về kho, nút mở lộ trình trên Google Maps; vừa giao xong một đơn (trong 2 tiếng) thì phần còn lại tính từ chỗ đơn đó.
- API: `GET /api/admin/routes`, `POST /api/admin/routes/assign`, `PATCH /api/admin/orders/:id/location`; `GET /api/delivery/orders` trả thêm `route`. Kiểm thử: `npm --prefix backend run test:routes` (24 mục, không gọi ra mạng nhờ GEO_RESOLVE=0).

## 21/11/2026 — Chấm công: người cần chấm công, giờ chấm cuối ngày

- Tạo / sửa tài khoản nhân viên có ô "Cần kế toán chấm công" (mặc định tích, cột `users.attendance_tracked`). Bỏ tích thì người đó không hiện trong bảng chấm công (kể cả khi tháng đó đã có công) và không tích công được. Các tài khoản đang có vẫn để "cần chấm công"; chủ cửa hàng tự bỏ tích cho mẹ, tài khoản Testing ở Quản trị → Nhân viên → Sửa quyền.
- Quy định: chấm công vào cuối ngày. Bảng mở lúc 17h00 và đóng lúc 24h00 cùng ngày (giờ Việt Nam); kế toán / quản lý chỉ chấm và sửa được công của chính ngày hôm đó trong khung này, quá hạn máy chủ từ chối (403). Chủ cửa hàng vẫn sửa được ngày cũ để đính chính (có nhật ký).
- Kiểm thử đặt giờ giả bằng biến `ATTENDANCE_TEST_NOW=HH:MM` (chỉ dùng trong `backend/test/attendance.mjs`, 37 mục).

## 21/11/2026 — Bản đồ điều phối & giám sát giao hàng

- Trang Đơn hàng → khung "Bản đồ điều phối & giám sát giao hàng" (quyền orders.manage: chủ cửa hàng, kế toán, quản lý) có hai thẻ: "Bản đồ trực tiếp" và "Gợi ý gom chuyến" (phần gom đơn cũ).
- Bản đồ nhúng trong trang (`<div id="map">`), dùng Google Maps JavaScript API. Khoá điền ở MỘT chỗ: `frontend/src/mapConfig.js` (`YOUR_GOOGLE_MAPS_API_KEY`), hoặc biến môi trường Vercel `VITE_GOOGLE_MAPS_API_KEY` rồi Redeploy. Nên giới hạn khoá theo tên miền gaokinhbac.com. Google Maps tính phí theo lượt mở bản đồ khi vượt hạn mức miễn phí của Google.
- Chưa có khoá / khoá sai / bị chặn → tự chuyển "Chế độ mô phỏng": bản đồ sơ đồ vẽ trong trang (lưới, vòng 1–2–5–10 km quanh kho, kéo / phóng to), đủ mọi chức năng.
- Ghim mọi đơn giao tận nơi Đã xác nhận / Đang giao (không tính chờ xác nhận, hoàn thành, huỷ): nhãn tên khách (khách buôn hiện tên công ty), di chuột xem địa chỉ, bấm xem chi tiết (mã đơn, khách, địa chỉ, hàng, trạng thái, khoảng cách, 3 shipper gần nhất) và giao đơn cho shipper ngay tại đó.
- Shipper: ảnh đại diện (chữ viết tắt khi chưa có ảnh) + tên; huy hiệu ✕ đỏ = đang giao (có đơn đã bấm "Bắt đầu giao"), ✓ xanh = hôm nay đã giao xong hết. Vị trí đang MÔ PHỎNG theo lộ trình (kho → các đơn → về kho), có Chạy / Dừng, tốc độ tua, nút thử đổi trạng thái. Chưa có GPS thật: máy chủ trả `location: null` cho mỗi shipper; khi có nguồn vị trí thì điền trường này hoặc gọi `applyShipperUpdate` (`frontend/src/dispatch/fleet.js`).
- API: `GET /api/admin/dispatch`. Kiểm thử trong `test:routes` (30 mục).
- CSP: chỉ đường dẫn `/quan-tri(.*)` (vercel.json, và vite.config.js cho máy dev) được nạp script từ maps.googleapis.com / maps.gstatic.com; trang khách giữ `script-src 'self'`. Vào quản trị bằng cách bấm từ trang đăng nhập (chuyển trang trong ứng dụng) thì trang vẫn mang CSP cũ → bản đồ báo không tải được và có nút "Tải lại trang".

## 21/11/2026 — Chống flood / DDoS / bot

- `protectBrowserRequests` (security.js): mọi POST/PUT/PATCH/DELETE tới /api phải có `X-CSRF-Protection: 1` (403 nếu thiếu); trên Vercel còn phải có `Origin` đúng tên miền. Trang web (api.js, sw.js) đã luôn gửi.
- Giới hạn tần suất mới (server.js, ngưỡng ở `backend/src/abuse.js`): đăng ký 5 lần / giờ / IP; ảnh chuyển khoản 6 lần / 15 phút / IP; tra cứu đơn 15 lần / 15 phút / IP. Các giới hạn này nằm trong RAM của từng bản máy chủ.
- Cầu dao đọc thẳng cơ sở dữ liệu (đúng cả khi Vercel chạy nhiều bản / bot xoay IP): quá 15 tài khoản khách mới trong 5 phút → tạm dừng đăng ký (429); quá 15 đơn mua nhanh chờ xác nhận trong 10 phút → tạm dừng đặt nhanh; cùng SĐT hoặc cùng địa chỉ đã có 3 đơn chờ xác nhận (24 giờ) → không cho đặt thêm. Kiểm tra trước khi trừ kho và trước khi gửi thông báo.
- bcrypt chạy qua hàng đợi: tối đa 3 phép tính cùng lúc, hàng đợi 8; đầy thì 429 ngay. Mọi kiểm tra nhẹ (dữ liệu, trùng SĐT, cầu dao) chạy trước bcrypt.
- Ô bẫy bot "website" ẩn ngoài màn hình trên Đăng ký, Mua nhanh, Thanh toán (`components/Honeypot.jsx`); có giá trị → 400. Không dùng CAPTCHA.
- `normalizePhone` (validate.js) chỉ nhận đầu số di động VN `03[2-9] 05[25689] 07[06-9] 08[1-9] 09[0-46-9]`, chặn số lặp 8 chữ số cuối. Tra cứu dữ liệu đã lưu (đăng nhập, tra đơn, tích điểm, tìm khách, số liên hệ cửa hàng) dùng `phoneKey` (kiểu cũ) để khách cũ có số lạ vẫn đăng nhập / tích điểm được.
- Mọi ngưỡng chỉnh bằng biến môi trường (REGISTER_LIMIT_PER_HOUR, TRACK_LIMIT_PER_15M, TRANSFER_PROOF_LIMIT_PER_15M, REGISTRATION_BREAKER_PER_5M, GUEST_PENDING_BREAKER_PER_10M, GUEST_SAME_CONTACT_PENDING, BCRYPT_CONCURRENCY, BCRYPT_QUEUE). Máy dev (NODE_ENV=development) dùng ngưỡng rộng; bộ kiểm thử đặt ngưỡng rộng trong fixture.mjs, security.mjs có bài đặt ngưỡng chặt để chứng minh bị chặn.
- Bài kiểm thử: số điện thoại thử luôn có chữ số thứ ba là 6 (hợp lệ với mọi đầu số); `call()` trong fixture tự gửi X-CSRF-Protection (truyền `''` để bỏ).

## 21/11/2026 — Khoá Google Maps trong CẬP NHẬT, vị trí GPS thật của nhân viên giao, ghim 🔥

- Quản trị → CẬP NHẬT → "Khoá Google Maps": chủ cửa hàng dán khoá trình duyệt (AIza…, 39 ký tự) — lưu ở app_settings `maps_api_key`, gửi kèm `GET /api/admin/dispatch` (`maps_key`, chỉ người có orders.manage). Không cần Redeploy. Khoá build `VITE_GOOGLE_MAPS_API_KEY` vẫn là dự phòng. Nhật ký chỉ ghi 4 ký tự cuối.
- Trang Giao hàng: khi có đơn cần giao, mặc định bật "Chia sẻ vị trí" — `navigator.geolocation.watchPosition`, gửi `POST /api/delivery/location` khi đi ≥ 40 m hoặc sau 20 giây; nhân viên bấm "Tắt chia sẻ" thì `DELETE /api/delivery/location` (xoá vị trí). Bảng `shipper_locations` chỉ giữ vị trí mới nhất (không lưu lịch sử). Bản đồ điều phối dùng vị trí trong 10 phút gần nhất (📡), cũ hơn thì quay về mô phỏng (🛵); tự tải lại 15 giây / lần.
- Ghim đơn chưa có người giao trên bản đồ: icon lửa 🔥.
- Kiểm thử: test:routes (34), test:business (26).

## 22/11/2026 — Tự tìm định vị theo địa chỉ chữ; địa chỉ và khung giờ to, đậm

- Đơn không có vị trí khách ghim / link Google Maps / định vị khách quen: máy chủ tra địa chỉ chữ trên bản đồ OpenStreetMap (dịch vụ Photon, miễn phí, không khoá) trong khung tỉnh Bắc Ninh, chấm điểm khớp (số nhà + tên đường, phường, tên toà nhà) rồi gắn vào đơn (`orders.geo_source = 'address'`, `geo_label` = tên chỗ tìm được). Ví dụ "chung cư cao nguyên - võ cường" → Chung cư Cao Nguyên 2, Đường Lê Thái Tổ, Võ Cường (không lấy toà cùng tên ở Từ Sơn). Code: `backend/src/geocode.js`; chạy trong `ensureOrderPoints` (route-plan.js). Chỉ gửi đi địa chỉ, không gửi tên / SĐT. Tối đa ~1 yêu cầu / giây.
- Mở trang Đơn hàng: tự tìm cho tối đa 2 đơn đang xử lý chưa có định vị mỗi lượt tải (mỗi đơn 6 tiếng mới thử lại). Bản đồ điều phối / gợi ý gom chuyến cũng tự tìm.
- Thẻ đơn: "📍 Định vị tự tìm theo địa chỉ: … — gần đúng, nên kiểm tra" + "Xem trên Google Maps"; nút "✏️ Sửa định vị / Thêm định vị" dán link Google Maps hoặc toạ độ (PATCH /api/admin/orders/:id/location) để sửa sau khi cần.
- Thẻ đơn: địa chỉ giao hàng và khung giờ giao chữ to (~17px), in đậm, khung giờ có nền vàng nhạt.
- Kiểm thử: `test:geocode` (10 mục, không gọi mạng).

## 22/11/2026 (2) — Trạng thái shipper trên bản đồ, ghim khách, giảm giá đơn đầu chỉ cho đơn web

- Sửa lỗi: mô phỏng đi hết lộ trình từng tự đổi shipper sang "Đã giao xong" dù đơn chưa giao. Giờ trạng thái luôn theo đơn thật (`GET /api/admin/dispatch`): ⏳ Chờ giao (`waiting` — đã được giao đơn, chưa bấm Bắt đầu giao), ✕ Đang giao (`delivering`), ✓ Đã giao xong (`done` — hết đơn đang giữ, hôm nay đã giao xong). Shipper chưa đi giao đứng chờ quanh kho; chỉ shipper đang giao mới chạy (hết vòng thì chạy lại).
- Chú thích bản đồ chỉ còn 3 trạng thái shipper. Ghim khách: icon khách 👤 (khách buôn 🏢) + tên + dấu ghim 📍 (bỏ màu trạng thái đơn và icon 🔥).
- Giảm 20.000đ đơn đầu chỉ cho đơn khách tự đặt trên web; đơn nhân viên / kế toán / chủ cửa hàng tạo (`source = 'staff'`) không giảm và không tính là đã dùng ưu đãi (khách vẫn được giảm ở đơn web đầu tiên). Mã giảm giá vẫn dùng được cho đơn nhân viên tạo.
- Tự tìm định vị theo địa chỉ chạy NGẦM: `POST /api/admin/orders/locate` (tối đa 3 đơn / lần), trang Đơn hàng gọi sau khi danh sách đã hiện — mở trang không còn bị chậm vì tra bản đồ.

## 22/11/2026 (3) — Bản đồ Google: một lượt tải cho mỗi lần mở trang

- Google tính phí Maps JavaScript API theo lượt TẠO bản đồ (miễn phí 10.000 lượt / tháng). Trang Đơn hàng tải lại sau mỗi thao tác làm khung bản đồ dựng lại; giờ giữ một bản đồ (`mapCache` trong DispatchMap.jsx) và gắn lại vào khung mới, nên mỗi lần mở trang chỉ tính 1 lượt. Shipper di chuyển, ghim đổi không tính thêm.
- Trang CẬP NHẬT hướng dẫn: chỉ cần bật Maps JavaScript API (không dùng Geocoding của Google); nên đặt Quotas khoảng 300 lượt / ngày.

## 24/11/2026 — Kho hàng: nút ▲▼, cột Tổng tồn, số tồn theo kg, điều chuyển theo kg, thêm mặt hàng mới khi nhập

- Bảng tồn: cột Tổng tồn đứng trước Tồn Nguyễn Cao / Tồn Bồ Sơn; số tồn, tổng, đang chuyển ghi theo KG (số bao × kg mỗi bao); hàng không có khối lượng (miến, trứng…) ghi theo đơn vị của nó. Máy chủ vẫn lưu số bao / túi.
- Bấm "Sắp xếp thứ tự" → mỗi dòng có nút ▲ / ▼ (và tay nắm ⠿ kéo thả); đổi là lưu ngay (`useDragReorder().move`).
- Điều chuyển chỉ nhập KG (bỏ chọn bao / túi); lệnh đang chuyển và ô "Thực nhận" cũng theo kg. Phiếu nhập kho vẫn chọn được Bao / túi hoặc Kg.
- Phiếu nhập: nút "➕ Mặt hàng mới (chưa có trên web)" — `POST /api/admin/inventory/products` (quyền inventory.receive hoặc products.manage): tạo mặt hàng ĐANG ẨN trên web, giá 0đ (tên, quy cách, kg mỗi bao — gõ "bao 25kg" tự điền 25, nhóm hàng); chủ cửa hàng đặt giá, ảnh ở trang Sản phẩm rồi bật hiện. Trùng tên + quy cách → 409.
- Kiểm thử: test:inventory (77).

## 24/11/2026 (2) — Web bán theo tổng hai nơi, kho thiếu vẫn nhận đơn + cảnh báo, lọc kho theo nơi

- Khách thấy trên web TỔNG tồn cửa hàng + kho (`ONLINE_STOCK_SQL` = stock + stock_bs). Đơn web trừ ở kho của sản phẩm (cột "Đơn web trừ ở", mặc định Bồ Sơn); đơn kế toán tạo trừ ở kho chọn khi tạo đơn.
- Kho xuất thiếu mà tổng hai nơi còn đủ: VẪN nhận đơn (`moveStock({ totalGuard: true })` chỉ chặn khi vượt tổng), tồn kho đó âm. `GET /api/admin/orders` trả `stock_warnings` cho đơn đang xử lý; thẻ đơn hiện "⚠️ Kho … đang hết / thiếu hàng" (thiếu bao nhiêu kg, nơi kia còn bao nhiêu) + nút mở trang Kho để điều chuyển, hoặc để shipper qua cửa hàng lấy sau khi điều chuyển. Đầu trang Đơn hàng có dải báo số đơn thiếu hàng. Form Tạo đơn chỉ chặn khi vượt tổng, kho xuất thiếu thì báo vàng.
- Bán tại quầy trừ tồn Cửa hàng Nguyễn Cao (đã có từ trước, nay web cũng giảm theo vì web thấy tổng).
- Trang Kho: lọc "Cửa hàng Nguyễn Cao" = hàng chọn đơn web trừ ở Nguyễn Cao + hàng đang có ở cửa hàng; lọc "Kho Bồ Sơn" = chỉ hàng của Kho Bồ Sơn. Cảnh báo: kho của sản phẩm hết mà nơi kia còn → vàng "… hết (còn ở …, web vẫn bán)"; tồn âm → đỏ "… thiếu hàng cho đơn — điều chuyển".
- Kiểm thử: test:inventory (82), returns, retail, isolated cập nhật theo quy tắc mới.

## 24/11/2026 (3) — Ô tồn trang Sản phẩm = tổng, cảnh báo theo tổng, nhật ký kho theo kg

- Trang Sản phẩm: ô "Số lượng còn lại" và thẻ "Còn (cửa hàng + kho)" là TỔNG hai nơi (`webStock` = stock + stock_bs); bỏ dòng ghi chú dưới ô. Sửa số này thì phần chênh lệch ghi vào kho trừ đơn web của sản phẩm (mặc định Bồ Sơn), có nhật ký kho.
- Cảnh báo bảng tồn chỉ theo tổng: Hết hàng (đỏ), một nơi âm kho → "… âm kho — điều chuyển từ … hoặc kiểm kê" (đỏ), Sắp hết (vàng, tổng ≤ 20), Đủ hàng (xanh). Bỏ "Cửa hàng hết, chỉ có ở Bồ Sơn" / "Sắp hết ở cửa hàng".
- Nhật ký kho quy ra kg: "−20 kg → tồn 280 kg" (`GET /api/admin/inventory/movements` trả thêm `weight_kg`).

## 25/11/2026 — Bỏ cột "Đơn web trừ ở"; lệnh lấy hàng ở Cửa hàng Nguyễn Cao cho đơn giao

- Trang Kho bỏ cột "Đơn web trừ ở". Đơn khách đặt trên web LUÔN trừ ở Kho Bồ Sơn (`onlineWarehouseOf` luôn trả KH_BS; cột `products.online_warehouse` không còn dùng). Lọc "Cửa hàng Nguyễn Cao" / "Kho Bồ Sơn" = hàng đang có ở nơi đó.
- Kho Bồ Sơn hết vẫn nhận đơn (tổng còn đủ). Thẻ đơn: dòng sản phẩm báo "⚠️ Kho Bồ Sơn hết — thiếu … kg · cửa hàng còn … kg" + nút "📦 Lấy từ Cửa hàng Nguyễn Cao" mở form nổi (điền sẵn số kg thiếu).
- Lệnh lấy hàng (`store_pickups` / `store_pickup_items`, mã LH000123): `POST /api/admin/inventory/pickups` (orders.manage / inventory.transfer) — chưa trừ kho; trang Bán hàng tại quầy hiện "📦 Lệnh lấy hàng cho đơn giao" (tự tải 30 giây), nhân viên bấm "Nhận lệnh" → `/pickups/:id/accept` (retail.sell / inventory.transfer): Cửa hàng Nguyễn Cao trừ đúng số (`pickup_out`), Kho Bồ Sơn được bù phần âm (`pickup_cover`), một lần duy nhất; "Từ chối" → `/reject` không đổi kho. Thẻ đơn hiện trạng thái lệnh; trang shipper hiện "🏬 Qua Cửa hàng Nguyễn Cao lấy: …".
- Lưu ý có từ trước: trang Bán hàng tại quầy tải danh sách gạo qua `GET /api/admin/products` (cần products.manage) — tài khoản chỉ có retail.sell bị báo lỗi quyền ở đầu trang.
- Kiểm thử: test:returns (34, có luồng lấy hàng), test:inventory (83).

## 25/11/2026 (tối) — Shipper bấm "Bắt đầu" để nhận đơn, bắt buộc ảnh gạo, giờ bắt đầu / hoàn thành, màu shipper

- **Trang shipper:** đơn mới giao cho shipper chỉ hiện mã đơn, địa chỉ, khoảng cách, khung giờ (và hàng cần qua Cửa hàng Nguyễn Cao lấy) cùng nút **🛵 Bắt đầu**. Bấm Bắt đầu (= nhận đơn, ghi `orders.shipping_at`) mới hiện tên, số điện thoại, chỉ đường, hàng, tiền thu. Thẻ đơn ghi "Bắt đầu giao lúc HH:MM".
- **Hoàn thành đơn:** tiền mặt hay chuyển khoản đều **bắt buộc ảnh gạo đã giao tới nơi** (`delivery_photo`). Chuyển khoản mà cửa hàng chưa nhận tiền và khách chưa gửi ảnh trên web thì thêm ảnh chuyển khoản (`transfer_photo` → `transfer_proof`, phải khác ảnh gạo). `PATCH /api/delivery/orders/:id/status` từ chối 400 nếu thiếu.
- **Giờ chụp ảnh:** lấy `proof_photos.created_at` (giờ tải ảnh lên) — `delivery_photo_at`, `transfer_proof_at` trong danh sách đơn quản trị và bản đồ điều phối.
- **Bản đồ điều phối:** "Đơn cần giao" ghi giờ shipper bấm bắt đầu; thêm mục **"Đã giao hôm nay"** (`completed` trong `GET /api/admin/dispatch`). Rê chuột / chạm vào trạng thái "Đã giao HH:MM" hiện ảnh gạo đã giao, giờ chụp, ảnh chuyển khoản (nếu có), giờ bắt đầu và giờ hoàn thành (`components/ProofHover.jsx`, khung nổi `position: fixed`, ảnh chỉ tải khi mở).
- **Trang Đơn hàng:** bảng Hoàn thành — rê chuột vào trạng thái "Hoàn thành" xem ảnh như trên, cột Giờ hoàn thành ghi thêm giờ bắt đầu giao; thẻ đơn ghi "🛵 Bắt đầu giao" và giờ hoàn thành rê chuột xem ảnh.
- **Màu shipper:** mỗi shipper một màu riêng từ bảng 12 màu dễ phân biệt, gán theo thứ tự mã nhân viên (quá 12 người thì sinh thêm theo góc vàng) — dùng cho ảnh đại diện, đường lộ trình, chấm màu cạnh tên người giao.
- `GET /api/proofs/:id` cho thêm quyền `orders.manage` (người điều phối xem được ảnh).
- Kiểm thử: `test/debts.mjs` 82/82 (thêm: chuyển khoản thiếu ảnh / trùng ảnh bị chặn, giờ chụp, mục đã giao hôm nay trên bản đồ).

## 30/11/2026 — Bảng giá: giá lẻ (web) + giá buôn theo bậc kg/tháng, nhật ký thay đổi giá, in ra giấy

- **Trang mới `/quan-tri/bang-gia`** (thanh bên Quản trị và hàng tab nhân viên: "💰 Bảng giá"), ba thẻ:
  - **Bảng giá:** mỗi loại hàng một dòng, cột Giá lẻ (web) và một cột cho mỗi bậc giá buôn. Sửa nhiều ô rồi bấm "Lưu bảng giá" (kèm ghi chú) — một transaction. Ô bậc để trống = dùng giá bậc thấp hơn gần nhất, không có nữa thì giá lẻ (ô hiện gợi ý "= 305.000"). Giá bậc cao hơn bậc dưới được tô đỏ cảnh báo (không chặn). Hiện giá/kg dưới mỗi ô. "Sửa mốc bậc": đổi tên, mốc kg/tháng, thêm, ngừng bậc (tối đa 8).
  - **Khách buôn & bậc:** kg tháng trước / tháng này, bậc đang áp dụng; chọn "Tự xếp theo kg" hoặc "Cố định: bậc …".
  - **Nhật ký thay đổi:** lọc theo ngày, loại hàng, loại thay đổi; cũ → mới, chênh lệch (số và %), người sửa, nơi sửa, ghi chú.
  - Cả ba thẻ có nút **In** (portal `.price-print-root`, `html.printing-prices`): đầu trang lấy thông tin công ty ở CẬP NHẬT → Hoá đơn, chân trang ký Người lập / Người duyệt. In bảng giá chọn được cột (giá lẻ, từng bậc) và chỉ hàng đang bán.
- **Giá lẻ = `products.price`**: sửa ở Bảng giá là giá web, giá quầy đổi ngay. Giá lẻ không được ≥ giá gạch (original_price) — báo lỗi, cả lô không lưu.
- **Giá buôn theo bậc** (bảng `price_tiers`, `tier_prices`; mặc định 3 bậc theo ví dụ của chủ cửa hàng: từ 100 kg, 500 kg, 1.000 kg mỗi tháng, CHƯA có giá — kế toán nhập).
  - Bậc của khách buôn (`wholesale_customers.price_tier_id`, NULL = tự xếp): tự xếp theo **số lớn hơn giữa kg tháng trước và kg tháng này** (đơn chưa huỷ, tính đến trước đơn đang tạo; tháng theo giờ VN). Chưa đạt bậc thấp nhất → giá lẻ.
  - Đơn khách buôn do nhân viên tạo (`POST /api/admin/orders`): giá nhân viên sửa tay → giá riêng cố định của khách (`wholesale_prices`) → giá bậc → giá lẻ (`pricing.js` `wholesalePriceMap`). Form tạo đơn hiện bậc của khách, kg tháng này/tháng trước và điền sẵn giá bậc.
  - Khách buôn tự đặt trên web vẫn trả giá web (như trước).
- **Nhật ký `price_changes`**: kind `retail` / `tier` / `tier_rule` / `customer_tier`, nguồn `bang-gia` / `san-pham` / `khach-buon`. Sửa giá ở trang Sản phẩm cũng ghi vào đây. Mỗi lần lưu cũng ghi `admin_audit_logs`.
- **API** `/api/admin/prices`: `GET /`, `PUT /`, `PUT /tiers`, `GET /log`, `GET /customers`, `PUT /customers/:id`. Xem: prices.manage, products.manage, wholesale.manage, orders.create, orders.manage, retail.sell, inventory.view (không trả giá vốn). Sửa: quyền mới **`prices.manage`** (đã thêm vào mẫu quyền Kế toán; tài khoản kế toán đang có phải được chủ cửa hàng tick thêm ở Nhân viên). Đặt bậc cho khách: prices.manage hoặc wholesale.manage.
- Schema `schema:2026-11-30-v1`. Kiểm thử: `test/prices.mjs` 34/34 (`npm run test:prices`).

## 30/11/2026 (tối) — Bậc giá buôn do kế toán xếp tay (bỏ tự cộng dồn kg)

- Theo chủ cửa hàng: kế toán **tự tính nhẩm** sản lượng tháng rồi xếp bậc cho từng khách buôn; máy **không** tự cộng dồn kg nữa. Thay cho dòng "tự xếp theo số lớn hơn giữa kg tháng trước và tháng này" ở mục 30/11/2026 phía trên.
- Mức giá: **Giá lẻ** = dưới 100 kg/tháng hoặc khách lẻ; **Buôn bậc 1** = 100 – 499 kg; **Buôn bậc 2** = 500 – 999 kg; **Buôn bậc 3** = từ 1.000 kg mỗi tháng. Mốc lưu ở `price_tiers.min_kg` (sửa được ở "Sửa mốc bậc"); điều kiện "100 – 499" tính từ mốc bậc kế tiếp. Migration đổi tên 3 bậc mặc định "Từ 1 tạ/tháng"… thành "Buôn bậc 1/2/3" (chỉ khi chưa ai sửa tên). Schema `schema:2026-11-30-v2`.
- `wholesale_customers.price_tier_id`: NULL = giá lẻ (chưa xếp bậc). `pricing.js` `tierOfCustomer` chỉ đọc bậc đã xếp; bỏ `monthlyKg`. `GET /api/admin/wholesale/:id` trả `tier`, `tier_prices` (bỏ `tier_mode`, `month_kg`); `GET /api/admin/prices/customers` trả `price_tier_id`, `tier_name`.
- Trang Bảng giá: bảng "Mức giá — Điều kiện (kg/tháng)" ở thẻ Bảng giá và thẻ Khách buôn & bậc (in kèm bảng điều kiện); thẻ Khách buôn & bậc chỉ còn ô chọn "Giá lẻ (chưa xếp bậc)" / "Buôn bậc N · điều kiện". Form tạo đơn: "Chưa xếp bậc buôn — tính giá lẻ" khi khách chưa được xếp.
- Kiểm thử: `test/prices.mjs` 34/34 (mua 1.000 kg vẫn không tự lên bậc; kế toán xếp bậc 1 → 2 → 3 → bỏ bậc, giá đơn đổi theo; nhật ký "Giá lẻ → Buôn bậc 1").

## 30/11/2026 (khuya) — Trang chủ 4 sản phẩm/hàng, hàng "Đi chợ hộ" lướt ngang, tồn theo kg; tồn ở trang Sản phẩm chỉ xem

- **Trang chủ (khách):** máy tính (> 980px) hiện **4 sản phẩm một hàng** (thẻ gọn hơn một chút); máy tính bảng 3, điện thoại 2 như cũ.
- **Hàng "Đi chợ hộ":** nhóm nhận theo tên (bỏ dấu, chứa "di cho ho", như nhãn HOT). Ở "Tất cả mặt hàng" (không tìm kiếm / lọc) có một hàng **lướt ngang** các sản phẩm của nhóm ngay trên lưới, nút ‹ › trên máy tính, vuốt ngang trên điện thoại (scroll-snap), link "Xem cả N sản phẩm". Bấm chip nhóm Đi chợ hộ thì cả nhóm cũng xếp ngang. `Home.jsx`: `ScrollRow`, `renderCard` dùng chung cho lưới và hàng ngang. Chữ mới có đủ vi/en/zh (`home.swipeHint`, `home.seeGroup`, `home.scrollPrev/Next`).
- **Tồn trên thẻ sản phẩm quy ra kg:** "Còn 480 kg" thay cho "Còn 96 túi 5kg" (`card.leftKg`; hàng không có khối lượng vẫn hiện theo đơn vị). Giỏ hàng vẫn đếm theo túi/bao.
- **Trang Sản phẩm (quản trị):** ô "Số lượng còn lại" thành **chỉ xem** — Cửa hàng Nguyễn Cao / Kho Bồ Sơn / Tổng (kg), số lấy từ Kho hàng, link sang Kho hàng. Dòng sản phẩm ghi tổng kg và "Nguyễn Cao … · Bồ Sơn …". Bỏ nút "Nhập kho" nhanh ở trang Sản phẩm (thay bằng nút "📦 Kho hàng"; component `StockReceive.jsx` không còn dùng).
- **Máy chủ:** `PUT /api/admin/products/:id` gửi `stock` → 400 "Tồn kho chỉ sửa ở trang Kho hàng" (mọi thay đổi tồn đi qua nhập kho / điều chuyển / kiểm kê, có nhật ký kho). Tạo sản phẩm (`POST`) vẫn nhận tồn ban đầu qua API (form không gửi). Test `inventory.mjs` (84/84) và `group-order.mjs` cập nhật theo.

## 01/12/2026 — Tồn kho không âm, sửa Kiểm kê (gõ 1.250 bị hiểu thành 1,25), quyền Kiểm kê

- **Tồn không bao giờ âm** (chỉ 0 hoặc số dương, được lẻ 3 chữ số). `moveStock` mọi lần xuất đều có điều kiện "đủ hàng", không đủ thì trả false (bỏ `totalGuard` / `strict: false`).
  - Đơn web / đơn nhân viên: trừ ở kho của đơn (Kho Bồ Sơn) phần còn có, **phần thiếu trừ ngay ở nơi kia** (Cửa hàng Nguyễn Cao); tổng hai nơi không đủ thì không nhận. Dòng đơn ghi `order_items.other_qty` / `other_warehouse`; nhật ký kho ghi dòng "đơn" ở cửa hàng kèm lý do "Kho Bồ Sơn thiếu…". Huỷ đơn trả đúng nơi đã trừ.
  - Thẻ đơn (kế toán): "⚠️ Kho Bồ Sơn thiếu 10 kg — đã trừ ở Cửa hàng Nguyễn Cao", vẫn có nút gửi lệnh lấy hàng để cửa hàng chuẩn bị, shipper qua lấy. Nhận lệnh **không trừ lần hai** (đơn cũ trước 01/12 có Bồ Sơn âm thì vẫn như cũ: cửa hàng trừ, Bồ Sơn bù — cửa hàng không đủ thì báo lỗi). Trang shipper hiện "🏬 Qua Cửa hàng Nguyễn Cao lấy…" từ `store_take`.
  - Bán tại quầy: không bán quá tồn cửa hàng trên máy (400 "chỉ còn … — điều chuyển từ Kho Bồ Sơn hoặc kiểm kê").
  - Số âm còn từ trước (vd. Sén Gù −10 kg) không tự sửa — kiểm kê lại cho đúng hàng thật.
- **Kiểm kê**: lỗi thật là ô số hiểu "1.250" thành 1,25 (dấu chấm thành phần lẻ) và form mặc định nhập theo túi trong khi bảng kho ghi kg → lưu sai, trông như không cập nhật. Sửa: `parseQty` kiểu Việt Nam (dấu chấm phân nghìn, dấu phẩy phần lẻ; "1.5" vẫn là 1,5), áp cho nhập kho / điều chuyển / kiểm kê; form Kiểm kê mặc định **kg**, cột Trên máy / Chênh lệch theo kg, dưới ô luôn hiện số máy hiểu ("= 1.250 kg · 250 túi"); không gõ được dấu trừ. Lưu xong bảng kho và số trên web đổi ngay (tồn đầu kỳ cũng vậy).
- **Quyền Kiểm kê** = quyền `inventory.count` (kiểm tra ở máy chủ, nút ẩn khi không có quyền). Không mẫu quyền nào có sẵn quyền này. Chủ cửa hàng chỉ tick cho Nguyễn Thị Dung; kế toán không tick.
- Migration `schema:2026-12-01-v1` (2 cột order_items). Test: inventory 86/86, returns 34/34, retail 111/111 (test tự kiểm kê cho cửa hàng đủ hàng trước khi bán), manage/promo cập nhật, isolated 281/281.

## 01/12/2026 (chiều) — Phiếu nhập chỉ kg, sửa tồn âm cũ, Chấm công → Google Sheet (trên 27 công ×1,5)

- **Phiếu nhập kho chỉ nhập theo kg** (bỏ nút Bao / túi); hàng không có khối lượng (trứng, miến…) nhập theo đơn vị của nó, nhãn ô ghi rõ "(kg)" / "(khay)". Kiểm kê vẫn có nút chọn, mặc định kg.
- **Sửa tồn âm cũ khi nâng cấp** (`migrate.js`, `schema:2026-12-01-v2`, chạy lại vô hại): nơi âm mà nơi kia còn hàng thì lấy bù từ nơi kia (vd. Trứng gà: cửa hàng 100, Bồ Sơn −100 → 0 / 0), không còn gì để bù thì đưa về 0. Mỗi bước ghi nhật ký kho loại mới `fix_negative` "Sửa tồn âm cũ", người làm "Hệ thống". Nhận lệnh lấy hàng của đơn cũ chỉ bù phần Bồ Sơn còn đang âm.
- **Chấm công → Google Sheet** (`backend/src/sheets-sync.js`, `frontend/src/attendanceSheetScript.js`):
  - Nối bằng Google Apps Script dán vào chính file Sheet (không cần Google Cloud). Quản trị → CẬP NHẬT → "Google Sheet chấm công": bấm "Tạo đoạn script" (mã bí mật `app_settings.sheets_secret`), chép script dán vào Tiện ích mở rộng → Apps Script → Triển khai "Ứng dụng web" (Tôi / Bất kỳ ai) → dán URL `https://script.google.com/macros/s/…/exec` (`sheets_url`, máy chủ chỉ nhận đúng dạng này). "Tạo mã bí mật mới" thì phải dán lại script.
  - Mỗi lần chấm công có thay đổi (PUT `/api/attendance/mark`) và khi bấm "🔄 Đồng bộ Google Sheet" (POST `/api/attendance/sync {month}`, quyền attendance.manage), máy chủ gửi cả bảng công tháng đó (tên, chức vụ, công từng ngày, tổng, công tính lương; không gửi SĐT). Script ghi trang tính "Chấm công MM-YYYY" và, nếu là tháng hiện tại, "Chấm công tháng này" (tên cố định để công thức lương tham chiếu). Cột Tổng công = SUM, Công tính lương = IF(tổng<=27; tổng; 27+(tổng−27)×1,5).
  - Sheet lỗi / không trả lời (8 giây) thì công vẫn lưu, trang Chấm công báo lần gửi gần nhất (`sheets_last`).
  - **Công tính lương** (cả trên web): trên 27 công/tháng thì phần vượt ×1,5 (`payableCong`), cột mới ở bảng công tháng.
  - CHƯA nối với công thức lương có sẵn trong file của chủ cửa hàng (file chưa mở chia sẻ, không đọc được): cần chủ cửa hàng chia sẻ file hoặc cho biết cột công trong bảng lương để trỏ công thức sang trang "Chấm công tháng này".
- Test: `test/sheets.mjs` 19/19 (Google Sheet giả trên 127.0.0.1 qua `SHEETS_TEST_ENDPOINT` — chỉ nhận địa chỉ 127.0.0.1).

## 01/12/2026 (tối) — Quy trình đơn web: Bồ Sơn hết thì "chưa trừ kho" + lệnh chuyển từ cửa hàng

Thay cho cách sáng 01/12 (Bồ Sơn thiếu thì tự trừ ngay ở cửa hàng). Theo quy trình chủ cửa hàng chốt:
- **Bồ Sơn còn hàng** → trừ thẳng ở Kho Bồ Sơn.
- **Bồ Sơn hết** → phần thiếu **không trừ kho** (không âm, không tự trừ cửa hàng): dòng đơn ghi `order_items.pending_qty`, giữ chỗ trên tồn cửa hàng `products.pending_bs` (web hiện `MAX(nc,0)+MAX(bs,0)−pending_bs`; quầy không bán phần đang giữ). Cửa hàng (trừ phần đang giữ) cũng không đủ thì không nhận đơn.
- **Thẻ đơn (kế toán)**: "⚠️ Kho Bồ Sơn hết — chưa trừ kho 15 kg · cửa hàng còn …", nút **🚚 Tạo lệnh chuyển Cửa hàng → Kho Bồ Sơn** (tạo lệnh chuyển gắn đơn, `stock_transfers.order_id`, cửa hàng trừ ngay như mọi lệnh chuyển). Khi Bồ Sơn bấm **Xác nhận đã nhận đủ** ở trang Kho, máy tự trừ cho đơn (`fulfillPending`), thẻ đơn hết cảnh báo. Nhập kho vào Bồ Sơn cũng tự trừ cho các đơn đang chờ (đơn cũ trước). Nút "✅ Kho Bồ Sơn đã có hàng — trừ kho cho đơn" (`POST /api/admin/inventory/orders/:id/fulfill`) khi hàng về theo đường khác.
- **Chưa trừ đủ thì chưa giao**: `changeOrderStatus` chặn chuyển sang Đang giao / Hoàn thành; trang shipper hiện "⏳ Chờ hàng về Kho Bồ Sơn" và khoá nút Bắt đầu.
- Huỷ đơn: phần đã trừ hoàn về đúng kho; phần chưa trừ chỉ bỏ giữ chỗ.
- Đơn nhân viên chọn xuất từ **Cửa hàng Nguyễn Cao**: trừ thẳng cửa hàng, không đủ thì báo chọn Kho Bồ Sơn / điều chuyển (409).
- Đơn tạo sáng 01/12 theo cách cũ (`other_qty`, đã trừ ở cửa hàng) vẫn hoàn đúng khi huỷ; lệnh lấy hàng cũ vẫn xử lý được.
- Trang Kho: ô tồn Nguyễn Cao ghi "giữ … cho đơn". Ô "Thực nhận" khi nhận lệnh chuyển hiểu số kiểu Việt Nam (1.250 = 1250).
- Migration `schema:2026-12-01-v3`. Test: inventory 87/87, returns 38/38 (đủ luồng: giữ chỗ, chặn giao, quầy không bán phần giữ, lệnh chuyển gắn đơn → nhận → tự trừ, nhập kho tự trừ, huỷ), isolated 281/281.

## 02/12/2026 — Sửa lỗi khách không đặt hàng được (Origin: null)

- Nguyên nhân: trang gửi `Referrer-Policy: no-referrer`; theo chuẩn Fetch, Firefox / Safari khi đó gắn `Origin: null` vào yêu cầu POST ngay trên chính trang. Lớp chống flood (21/11) chỉ nhận Origin đúng tên miền → trả 403 "Nguồn yêu cầu không được phép" cho đặt hàng, đăng nhập, đăng ký trên các trình duyệt này (Chrome máy tính không bị nên kiểm tra không thấy).
- Sửa: `Referrer-Policy: same-origin` (vercel.json + helmet) — không gửi địa chỉ trang ra web khác, nhưng gửi đúng Origin trong trang. `security.js`: nhận `Origin: null` hoặc thiếu Origin khi trình duyệt gắn `Sec-Fetch-Site: same-origin` (trình duyệt tự gắn, trang ngoài không giả được); `null` từ trang khác / iframe sandbox / script vẫn bị chặn.
- Test `security.mjs` 97 (thêm 5 kiểm tra Origin: null / Sec-Fetch-Site).
- Lưu ý vẫn còn quy tắc chống spam: cùng số điện thoại hoặc cùng địa chỉ đang có từ 3 đơn "chờ xác nhận" trong 24 giờ thì đơn mới bị từ chối (429, có câu báo) — `GUEST_SAME_CONTACT_PENDING`.

## 02/12/2026 — Màn hình chào, ghi chú bậc buôn, sửa trang chủ chậm trên điện thoại

- **Màn hình chào** (`components/Splash.jsx`): khách mở link → logo (1,3 giây) → anh shipper thuyền rồng (`/shipper.webp`) + "Giao hàng tại thành phố Bắc Ninh" + "⚡ Giao trong ngày" + hai dòng gạo lẻ / khu công nghiệp (2 giây) → mờ dần. Một lần mỗi phiên (`sessionStorage gao_splash_seen`), chạm để bỏ qua, chỉ ở trang khách. Chữ vi/en/zh (`splash.sameDay`, `splash.skip`).
- **Bậc buôn có ghi chú**: migration đổi tên "Buôn bậc 1" → "Buôn bậc 1 (nhà hàng)", "Buôn bậc 2" → "Buôn bậc 2 (đại lý)" khi chưa ai sửa tên (`schema:2026-12-02-v1`).
- **Trang chủ điện thoại bị đơ**: hàng "Đi chợ hộ" (`ScrollRow`) có useEffect không deps đặt state mới mỗi lần vẽ → vẽ lại vô tận (CPU 100%, bấm Giỏ hàng không chuyển trang). Nhãn HOT nhấp nháy bằng box-shadow và chấm banner đổi width cũng bắt vẽ lại mỗi khung hình → đổi sang transform/opacity. Tải sẵn Cart / QuickCheckout / Checkout lúc rảnh. CPU khi đứng yên trên web thật ~100% → ~11%.
- Điện thoại: lưới 3 sản phẩm / hàng; hàng "Đi chợ hộ" mỗi thẻ 1/3 màn hình. Chữ đơn vị dưới giá to hơn. Ghi chú "Công tính lương" ở Chấm công chỉ admin thấy.
- Referrer-Policy `same-origin` + nhận `Origin: null` khi `Sec-Fetch-Site: same-origin` (Safari/Firefox không đặt hàng được) — xem mục 02/12 phía trên.

## 03/12/2026 — Trang đặt hàng thành công một màn hình, màu cách trả, nhóm hàng khác ở Bảng giá

- **Trang đặt hàng thành công** (`components/OrderSuccess.jsx`, dùng cho Đặt nhanh và Đặt hàng khi đã đăng nhập — trước đây chuyển sang trang Đơn hàng): gói trong một màn hình điện thoại (390×844: khối kết thúc ~690px). Anh shipper + "Đặt hàng thành công!" + cảm ơn tên khách, mã đơn có nút Chép mã, giờ giao dự kiến, 4 bước (Đã tiếp nhận → Đóng gói → Shipper đang giao → Giao thành công), tóm tắt hàng (2 dòng) / địa chỉ (1 dòng) / phí ship, giảm giá, điểm / tổng tiền + cách trả, nút Theo dõi đơn, Zalo + Gọi cửa hàng (số ở cài đặt cửa hàng, không có thì ẩn), "Tiếp tục mua gạo". Chuyển khoản: số tài khoản & QR gập lại, bấm mới mở. Khách đặt nhanh: mời tạo tài khoản gập ở cuối. Chữ vi/en/zh (`osp.*`).
- **Cột Thanh toán** (bảng đơn và thẻ đơn): nhãn màu — 💵 Tiền mặt xanh lá, 🏦 Chuyển khoản xanh dương, 📒 Công nợ cam đỏ (`.pay-tag`).
- **Bảng giá**: hàng không phải gạo (nhóm Thực phẩm khô, hoặc tên trứng / mì / miến / bún / kê / đậu…, trừ tên bắt đầu bằng Gạo / Nếp / Sén) gom vào dòng "🧺 Hàng khác (không phải gạo)" — bấm mới mở; đang tìm thì tự mở.

## 03/12/2026 — Logo mới, kiểm kê kho ghi nhật ký cả dòng khớp số

- **Logo mới** (bát cơm + bông lúa + chữ "GẠO KINH BẮC", ảnh gốc 208×227 px chủ cửa hàng gửi): thay `logo-mark.png` (chỉ phần hình, bỏ chữ — logo tròn trên thanh menu, đầu trang quản trị, ảnh thay thế khi sản phẩm chưa có ảnh), `logo-full.png` (màn hình chào, thẻ bo góc nền kem), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (icon app / tab trình duyệt). Nền kem `#f9f3ea` lấy đúng màu nền ảnh gốc. `badge-96.png` (biểu tượng nhỏ trên thông báo, một màu) và `og.png` (ảnh khi chia sẻ link) giữ nguyên. Service worker lên `gao-kinh-bac-v7` để máy đã cài app lấy icon mới. Ảnh gốc nhỏ nên trên màn hình nét cao logo màn hình chào hơi mờ — có bản gốc lớn hơn (≥ 1000 px, tốt nhất nền trong suốt) thì thay lại các tệp trên.
- **Kiểm kê kho**: đã kiểm tra trên trình duyệt (admin, nhập theo kg): lưu xong tồn ở bảng kho đổi ngay, số khách thấy trên web đổi theo, nhật ký kho có dòng "Kiểm kê" ghi người kiểm, số chênh (+112,5 kg / −62,5 kg) và tồn sau đó. Bổ sung: dòng có gõ số mà **khớp** số trên máy giờ cũng được lưu vào nhật ký ("±0 kg (khớp)", ghi chú "Đếm khớp số trên máy") để biết ai đã kiểm lúc nào; trước đây dòng khớp bị bỏ qua và nếu mọi dòng đều khớp thì không lưu được. Nút lưu ghi "Lưu kiểm kê (N dòng, M thay đổi)". Máy chủ: mọi dòng đều qua `moveStock` trong cùng transaction; tồn đổi giữa chừng (không trừ được) thì trả 409 và không lưu gì.

## 04/12/2026 — Sửa nút Kiểm kê trên web thật, logo nét cao, favicon

- **Kiểm kê báo lỗi, không cập nhật trên gaokinhbac.com**: ở máy vẫn chạy đúng, nhưng trên Turso mỗi câu lệnh là một lượt gọi qua mạng; kiểm kê cũ chạy 3 câu cho MỖI dòng trong một transaction (kiểm 100 loại = 300 lượt) → transaction quá lâu, Turso huỷ, báo "Lỗi máy chủ" và không lưu gì. Nay `applyStockCount` (`backend/src/inventory.js`) gộp cả lần kiểm: 1 câu đọc tồn, 1 câu sửa tồn (`CASE id WHEN … THEN …`), 1 câu ghi nhật ký (`WITH v(...) AS (VALUES …) INSERT … SELECT`) cho mỗi lô 150 dòng. Có loại hàng không còn → 400, không lưu dòng nào. Kiểm thử mới: kiểm 160 dòng một lần (80 đổi + 80 khớp). `TEST_LIBSQL=1 node test/inventory.mjs` chạy bộ kiểm qua driver libSQL (giống Turso) thay vì better-sqlite3.
- **Logo nét cao** (ảnh 1024 px chủ cửa hàng gửi; nền ô caro vẽ sẵn trong ảnh đã được tách thành nền trong suốt): màn hình chào dùng `logo-full.webp` (nền trong suốt, chữ "GẠO KINH BẮC" màu vàng `#e8b648` trên nền xanh, 78 KB); `logo-mark.png` (phần hình, không chữ, 160 px) cho thanh menu / đầu trang quản trị; `icon-192/512/maskable` (nền kem, chữ xanh). `logo-full.png` cũ đã bỏ.
- **Favicon** (biểu tượng trên tab, kết quả Google): trước đây không có `/favicon.ico` (đường này trả về trang HTML) nên Google vẫn giữ biểu tượng cũ. Nay có `favicon.ico` (16/32/48) và `favicon-48.png` (Google cần bội số của 48 px), khai báo trong `index.html`. Google cập nhật biểu tượng trong kết quả tìm kiếm sau vài ngày đến vài tuần khi thu thập lại trang. Service worker `gao-kinh-bac-v8`.

## 09/12/2026 — Kế toán tự chấm công, ô Nghỉ màu đỏ nhạt

- **Kế toán tự chấm công cho mình** (và cho kế toán khác): máy chủ cho phép người có quyền `debt.accounting` (mẫu Kế toán có sẵn quyền này) tích công cho chính mình — `canSelfMark` trong `backend/src/routes/attendance.js`; bảng tháng trả `self_mark` để mở ô của mình trên giao diện. Vẫn theo hạn như mọi người: chỉ ngày hôm nay, 17h00 – 24h00; ngày cũ chỉ chủ cửa hàng sửa. Quản lý khác (không phải kế toán) vẫn không tự chấm cho mình. Nếu một kế toán chưa tự chấm được, kiểm tra ở Quản trị → Nhân viên xem tài khoản đó đã có quyền "Kế toán: duyệt đơn nợ…" chưa.
- **Ô Nghỉ**: nền đỏ nhạt + chữ **N** đỏ (bảng tháng, chú thích, danh sách công của mình). Ô "ngày cũ chưa chấm ra" (cách chấm cũ) đổi sang tím nhạt để khỏi lẫn với Nghỉ.

## 09/12/2026 — Tìm ra lỗi Kiểm kê trên web thật: tên cột `current`

- **Nguyên nhân thật** (sửa lần trước — gộp câu lệnh — không phải gốc): câu đọc tồn khi kiểm kê đặt tên cột `... AS current`. `CURRENT` là từ khoá SQL; driver libSQL khi nói chuyện với Turso qua mạng trả tên cột thành **`CURRENT`** (chữ hoa) → `row.current` = undefined → chênh lệch NaN. Bản cũ bỏ qua dòng đó (kho "không tự cập nhật"), bản sau báo "Lỗi máy chủ". Ở máy (better-sqlite3, hoặc libSQL chế độ tệp) tên cột giữ nguyên nên mọi kiểm thử đều đạt. Đã đổi thành `on_hand`, thêm chốt chặn: tồn đọc ra không phải số thì báo lỗi rõ ràng.
- **Máy chủ Turso giả** `backend/test/fake-turso.mjs`: nói giao thức Hrana v3 qua HTTP (`/v3/pipeline`, `/v3/cursor`, có `describe` khi prepare) như Turso, phía sau là SQLite. Chạy bất kỳ bộ kiểm thử nào qua đó: `TEST_TURSO=1 node test/inventory.mjs` (thêm `SHOW_SERVER_ERRORS=1 FAKE_TURSO_LOG=1` để xem lỗi máy chủ). Đã chạy qua Turso giả: inventory 90, isolated 281, attendance 41, debts 82, returns 38, group-order 22, prices 34, sheets 19, business 26, discount-codes 28, manual-orders 26 — đều đạt (security.mjs có bài tự dựng database riêng nên không hợp chế độ này).
- **Chốt chặn**: `test/bindings.mjs` quét `backend/src` — tên cột (`AS …`) trùng từ khoá SQL thì báo lỗi.

## Khung chat tư vấn gạo — bấm vào cô bé mascot (12/12/2026)

- Khách bấm vào cô bé ở góc màn hình → mở khung chat "Bé Gạo tư vấn" (điện thoại: khung gần hết màn hình, ngay trên thanh tab). Có sẵn gợi ý: gạo dẻo thơm, gạo nếp nấu xôi, phí giao hàng, hướng dẫn đặt hàng (4 bước, trả lời tại chỗ). Gợi ý sản phẩm hiện thành thẻ có ảnh, giá, nút **Thêm vào giỏ** và link **Xem giỏ hàng**. Lịch sử chat giữ trong phiên trình duyệt (chuyển trang / tải lại vẫn còn), nút "Hỏi lại từ đầu" để xoá. Bong bóng lời chào có thêm nút "Hỏi em nhé".
- Máy chủ: `POST /api/chat` (backend/src/routes/chat.js, backend/src/chat.js). Giới hạn 20 câu / 15 phút / IP; câu hỏi tối đa 600 ký tự; chỉ nhận vai user/assistant.
- **Hai chế độ:**
  - *Cơ bản (đang chạy, miễn phí):* chưa có `ANTHROPIC_API_KEY` thì trả lời theo từ khoá — phí ship 10.000đ / miễn phí từ 100.000đ, số liên hệ trong Cài đặt trang chủ, cách thanh toán, cách đặt hàng, gợi ý hàng khớp tên (gõ không dấu cũng được). Có tiếng Việt / Anh / Trung.
  - *AI (cần chủ cửa hàng bật):* thêm `ANTHROPIC_API_KEY` trên Vercel → Settings → Environment Variables rồi Redeploy. Dịch vụ của Anthropic **tính phí theo lượt dùng**. Mặc định mô hình `claude-opus-5-5`, ước khoảng 1–3 xu Mỹ (khoảng 250–750đ) một câu trả lời (phần danh mục được lưu đệm nên rẻ hơn từ câu thứ hai); `CHAT_MODEL=claude-haiku-5-5` rẻ hơn nhiều. `CHAT_DAILY_LIMIT` (mặc định 500 câu / ngày) chặn chi phí; quá hạn mức, khoá sai hoặc dịch vụ lỗi thì tự về chế độ cơ bản, khách không thấy lỗi.
- Trợ lý AI chỉ được đọc: tên, giá bán, quy cách, còn / hết hàng, xuất xứ, mô tả, phí giao, khung giờ giao, số liên hệ và địa chỉ cơ sở. **Không** có giá nhập, số tồn chính xác, giá sỉ hay số tài khoản ngân hàng. Mã sản phẩm AI nêu được máy chủ đối chiếu với danh mục thật trước khi hiện thẻ; giá trên thẻ lấy từ database, đơn hàng vẫn do máy chủ tính lại như cũ. Lời trợ lý hiện dạng chữ thường (không HTML).
- Nội dung khách gõ vào chat được gửi tới Anthropic khi bật chế độ AI; khung chat có dòng nhắc không gửi mật khẩu hay thông tin ngân hàng.
- Kiểm thử: `npm --prefix backend run test:chat` (24 mục, có máy chủ Anthropic giả trên máy nên không tốn tiền; chạy thêm `TEST_TURSO=1` qua Turso giả).

## Bảng tin trong "Về chúng tôi" — giá gạo và bài viết chuẩn SEO (13/12/2026)

- Khách: tab mới **Bảng tin** trong Về chúng tôi (menu "Về chúng tôi" vẫn sáng khi đang đọc tin).
  - `/bang-tin`: danh sách bài. Chuyên mục: `/bang-tin/chuyen-muc/gia-gao`, `kien-thuc`, `tin-tuc`.
  - `/bang-tin/gia-gao-hom-nay`: bảng giá bán lẻ các loại gạo, **tự cập nhật** theo giá đang bán. Không cần viết bài; không có giá nhập, không có tồn.
  - `/bang-tin/<đường-dẫn>`: từng bài, kèm bài liên quan và link về trang giá hôm nay / trang đặt hàng.
- Quản trị → **Bảng tin** (chỉ chủ cửa hàng; mọi thao tác ghi Nhật ký):
  - Viết bài: tiêu đề, chuyên mục, đường dẫn tự tạo không dấu (sửa được), mô tả ngắn, ảnh bìa, nội dung.
  - Nội dung gõ chữ thường: `## mục`, `- gạch đầu dòng`, `**đậm**`, `[chữ](/link)`, chèn ảnh.
  - Tuỳ chọn **đính kèm bảng giá hôm nay**: chụp giá lúc lưu, giữ nguyên trong bài dù sau này đổi giá. Hợp với bài "giá gạo tuần này".
  - Có ô xem trước trên Google và danh sách gợi ý SEO (độ dài tiêu đề / mô tả, số chữ, có mục, có link nội bộ, có ảnh bìa).
  - Nút: Đăng / Lưu nháp / Gỡ / Xoá. Bài nháp khách không thấy.
- SEO (máy chủ dựng sẵn HTML, Google đọc được không cần chạy JavaScript):
  - Các đường dẫn `/bang-tin…`, `/sitemap.xml`, `/robots.txt` được vercel.json chuyển về hàm API.
  - Mỗi trang có sẵn `<title>`, meta description, canonical về https://gaokinhbac.com, Open Graph / Twitter (ảnh khi chia sẻ Zalo / Facebook), nội dung bài trong `#root`.
  - JSON-LD: BlogPosting + BreadcrumbList cho bài; CollectionPage cho danh sách; Product/Offer (VND) + thông tin cửa hàng cho trang giá hôm nay.
  - `/sitemap.xml`: trang chủ, bảng tin, chuyên mục, giới thiệu, từng bài đã đăng. `/robots.txt`: chặn /api, /quan-tri, giỏ hàng, đặt hàng, tài khoản. RSS: `/bang-tin/rss.xml`.
  - Khách mở link xong React vẽ lại trang như bình thường.
  - Trang được CDN giữ 2 phút. Sửa bài xong, tối đa khoảng 2 phút sau mới thấy trên link công khai.
- Việc chủ cửa hàng nên làm (cần tài khoản Google của cửa hàng, em không tự làm):
  1. Vào Google Search Console, thêm `gaokinhbac.com` (xác minh bằng bản ghi TXT ở Nhân Hòa).
  2. Gửi `https://gaokinhbac.com/sitemap.xml`.
  3. Đăng bài đều đặn (ví dụ mỗi tuần một bài giá gạo), mỗi bài nhắm một cụm từ khách hay tìm.
- Kỹ thuật: bảng `news_posts`, schema `schema:2026-12-13-v1`. Code ở `backend/src/news.js`, `backend/src/seo.js`, `backend/src/routes/news.js`, `frontend/src/pages/News.jsx`, `frontend/src/components/NewsManager.jsx`. Nội dung bài không nhận HTML: máy chủ tách thành khối, link `javascript:` bị bỏ. Service worker v9 không lưu trang bảng tin / sitemap làm bản offline.
- Kiểm thử: `npm --prefix backend run test:news` (35 mục, chạy thêm `TEST_TURSO=1`).

## Bé Gạo bán hàng theo kịch bản + chat với nhân viên (14/12/2026)

**Kịch bản của trợ lý** (`backend/src/chat.js`, chạy cả khi chưa có khoá AI):
- Khách nhà hàng, quán ăn, bếp ăn, công ty… hoặc hỏi "bao to / bao 25kg" → gợi ý bao gạo lớn còn hàng, nhóm "Gạo nhà hàng" đứng trước. Đậu, đỗ và hàng hết không được gợi ý. Trợ lý nhớ khách là quán trong cả cuộc trò chuyện.
- Khách nói rõ loại và số lượng ("5 bao Gạo Quê và 2 bao Lài Hồng", "100kg gạo quê") → lên đơn nháp, khách chỉnh số rồi bấm "Thêm tất cả và đặt hàng". Đơn chỉ có khi khách tự bấm đặt ở trang đặt hàng; giá và tồn vẫn do máy chủ tính lại.
- Chưa rõ loại hoặc cỡ bao thì hỏi lại. Quá số hàng sẵn thì mời chat nhân viên, không tự giảm số.
- Giá sỉ, khiếu nại, đổi trả, hoá đơn, công nợ → mời chat nhân viên.
- `backend/src/pack.js`: bao nhập nhầm đơn vị "kg" (ví dụ bao 25kg giá 720.000đ) hiện đúng "bao 25kg" trong chat và trang "Giá gạo hôm nay". Dữ liệu sản phẩm không bị sửa; trang bán hàng vẫn hiện đơn vị đã nhập.

**Chat với nhân viên**
- Khách: nút "Chat với nhân viên" trong khung chat mascot; điền tên, câu hỏi, số điện thoại (không bắt buộc). Đóng web rồi quay lại trên cùng máy vẫn xem được, có số tin mới trên cô bé.
- Quyền mới `support.chat` ("Chat với khách"): có trong mẫu Kế toán; tài khoản nào đang có quyền kế toán (`debt.accounting`) được thêm một lần khi cập nhật. Bật / tắt ở Quản trị → Nhân viên.
- Nhân viên: khách nhắn thì cửa sổ chat tự bật kèm chuông ở mọi trang quản trị (điện thoại: thanh báo phía trên, bấm vào mới mở). Đang gõ cho khách khác thì không nhảy cửa sổ. Máy đã bật thông báo đẩy nhận được cả khi tắt màn hình.
- Bảng `support_threads`, `support_messages`. Mã bí mật của khách chỉ lưu bản băm. Tên và số điện thoại là khách tự khai, chưa xác minh.
- Giới hạn: 8 cuộc mới / giờ / IP, 60 tin / 15 phút / IP, 30 cuộc mới / 10 phút toàn hệ thống (`SUPPORT_THREADS_PER_10M`).

Kiểm thử: `npm run test:chat`, `npm run test:support` (thêm `TEST_TURSO=1` để chạy qua Turso giả).

## Chấm công mở từ 16h00 (14/12/2026)

Bảng chấm công mở lúc 16h00 thay cho 17h00, vẫn đóng lúc 24h00 cùng ngày. Giờ mở nằm ở `MARK_OPEN_MINUTES` trong `backend/src/routes/attendance.js`; các mục cũ ở trên ghi 17h00 không còn áp dụng.

## Trang Bảng tin theo thiết kế mới (14/12/2026)

- `/bang-tin` là trang giới thiệu theo mẫu chủ cửa hàng gửi: đầu trang, dải con số, đối tác, khách hàng (tách riêng, cuộn ngang), gạo chuyên dụng, giá gạo hôm nay, lý do chọn, bài viết, khung mời chat. Trang chuyên mục, bảng giá và bài viết dùng chung thanh mục và khung mời chat.
- **Sửa nội dung**: đã thay bằng trình thiết kế kéo thả, xem mục "Bảng tin kéo thả, ảnh trong khung chat (16/12/2026)".
- Nội dung mẫu ban đầu: `backend/src/news-landing.js`. Bản cũ lưu ở `app_settings` khoá `news_landing` được chuyển sang bố cục mới khi mở trình thiết kế; API `/api/admin/news/landing` đã bỏ.
- Số điện thoại và Zalo lấy từ Cài đặt cửa hàng. Giá lấy theo giá bán lẻ trên web; **không hiện giá buôn**. Hỏi giá buôn thì Bé Gạo cho xem giá web rồi mời chat với nhân viên.
- Ô "Hỏi Bé Gạo" gửi sự kiện `gao:ask` (`{ text, view }`), `Mascot.jsx` mở khung chat và gửi câu hỏi.
- Hình kho, xe, bàn ăn là hình vẽ (`NewsArt.jsx`); tải ảnh thật lên thì ảnh thật thay thế.
- `backend/src/seo.js` dựng sẵn cùng nội dung cho Google.
- Kiểm tra: `node test/news.mjs`, `node test/chat.mjs` (thêm `TEST_TURSO=1` để chạy qua Turso giả).

## Banner và liên hệ chuyển sang CẬP NHẬT, thêm email (14/12/2026)

- Khung "Trang chủ: banner và liên hệ" (ảnh banner, số tư vấn, Zalo, các cơ sở) chuyển từ Quản trị → Sản phẩm sang **Quản trị → CẬP NHẬT**, nằm đầu trang. Mã QR chuyển khoản chỉ còn một chỗ sửa: khung "Thông tin trên hoá đơn" cùng trang.
- Thêm **email liên hệ** (`contact_email`, mặc định `gaoketoan@gmail.com`): hiện ở chân trang, Về chúng tôi, cuối trang Bảng tin, dữ liệu Store cho Google, và Bé Gạo trả lời khi khách hỏi cách liên hệ. Để trống thì ẩn.

## Giấy tờ nội bộ: phiếu xuất kho, hợp đồng, in thẳng trên web; hoá đơn quầy theo mẫu mới (14/12/2026)

- Trang mới **Quản trị → Giấy tờ** (`/quan-tri/giay-to`). Quyền mới `documents.manage` ("Giấy tờ nội bộ"): chủ cửa hàng luôn có; nhân viên chỉ vào được khi chủ cửa hàng tick ở Quản trị → Nhân viên. Mẫu quyền Kế toán có sẵn quyền này, nhưng **tài khoản kế toán đang có KHÔNG tự được thêm** vì ở đây có hợp đồng.
- **Biểu mẫu và in**: Phiếu xuất kho (A5 ngang, đúng bố cục phiếu giấy) và Hợp đồng nguyên tắc (A4, đủ 8 điều). Bấm thẳng vào chữ trên tờ để sửa, bấm **In ngay** là mở hộp in, không tải tệp về. Phiếu tự tính thành tiền, tổng, số tiền bằng chữ (`frontend/src/moneyWords.js`). Có lấy người nhận và hàng từ mã đơn DH… / HD…, nhân bản phiếu cũ, số phiếu tự tăng sau phiếu đầu tiên.
- Hợp đồng: Enter thêm đoạn, Ctrl+B / I / U, thanh công cụ căn lề, thêm bảng, ngắt trang, chỗ ký, hoàn tác. Số, ngày và thông tin bên mua là ô điền, sửa một chỗ là đổi ở mọi chỗ.
- **Sửa mẫu** (chỉ chủ cửa hàng): sửa cả chữ in sẵn rồi bấm Lưu mẫu; "Về mẫu gốc" để lấy lại. Thêm được biểu mẫu khác từ trang trắng hoặc chép từ mẫu có sẵn. Phiếu đã lập giữ nội dung riêng, không đổi theo mẫu.
- Kho mã GitHub đang công khai nên mẫu gốc (`backend/src/doc-templates.js`) **không** chứa tên người đại diện, người lập phiếu, số tài khoản, thông tin khách. Chủ cửa hàng điền một lần ở "Sửa mẫu"; dữ liệu nằm trong cơ sở dữ liệu.
- Phiếu xuất kho ở đây là giấy in, **không trừ tồn kho**.
- **Giấy tờ đã tải lên**: PDF hoặc ảnh, tối đa 4 MB, chỉ chủ cửa hàng tải lên / sửa / xoá. Lưu trong bảng `doc_files`, chỉ mở qua `/api/admin/documents/files/:id/content` khi đã đăng nhập và có quyền, `Cache-Control: no-store`. Không dùng `/api/images` (đường dẫn công khai). Khác mục "Về chúng tôi", nơi giấy chứng nhận hiện cho khách.
- Bảng mới `doc_templates`, `doc_forms`, `doc_files` (schema `2026-12-14-v2`). Chữ lưu thành đoạn `{ s, b, i, u }`, không lưu HTML. Máy chủ tự tính tổng; hai người sửa cùng phiếu thì người lưu sau được báo (cột `version`). Mọi thay đổi ghi nhật ký.
- **Hoá đơn tại quầy** in theo bố cục phiếu xuất kho (`frontend/src/components/docs/RetailInvoicePrint.jsx`), A5 ngang: mã số thuế, bảng hàng, giảm giá, voucher, số tiền bằng chữ, chỗ ký. Mã số thuế sửa ở CẬP NHẬT → Thông tin trên hoá đơn.
- Kiểm thử: `node backend/test/documents.mjs` (chạy thêm với `TEST_TURSO=1`).

## Bảng tin lên đầu, lưu khách không cần tạo đơn (16/12/2026)

- **Bảng tin:** mục "Về chúng tôi" trên menu (máy tính và điện thoại) mở thẳng `/bang-tin`. Thứ tự tab: Bảng tin, Giới thiệu & giấy tờ, Khách đánh giá; ba mục này cũng đứng đầu thanh mục của Bảng tin. Link cũ `/ve-chung-toi` và `/ve-chung-toi/danh-gia` vẫn chạy.
- **Lưu khách mới (không tạo đơn):** nút cạnh "Tạo đơn" trong form tạo đơn. Khách lẻ cần tên và số điện thoại; địa chỉ, định vị không bắt buộc. Khách buôn thì nút mở form thêm khách buôn (cần quyền quản lý khách buôn).
- Số đã có hồ sơ: nút đổi thành "Cập nhật khách". Máy chủ trả 409 nếu không kèm `update: true`, nên không ghi đè nhầm. Để trống địa chỉ / định vị thì giữ cái đã lưu; đổi địa chỉ mà không có định vị thì bỏ định vị cũ. Số đơn và ngày đặt không đổi.
- API: `POST /api/admin/customer-profiles` (quyền `orders.create` hoặc `customers.manage`), có ghi Nhật ký. Không thêm bảng hay cột mới.
- Khách chưa có đơn hiện trong Quản trị → Khách hàng → "Khách hàng đã lưu", ghi "Chưa đặt đơn nào".
- Kiểm tra: `npm run test:profiles` (29 mục).

## Giấy tờ: thanh công cụ soạn thảo, công thức, tệp Word / Excel (16/12/2026)

- **Thanh công cụ** (`PaperSheet.jsx`): hoàn tác / làm lại, cắt / chép / dán / chọn hết, cỡ chữ, "Sửa format", "Xoá format". Không bôi đen chữ thì cắt / chép cả đoạn; giữ Shift rồi bấm để chọn nhiều đoạn. Dán từ Word, Excel giữ đậm / nghiêng / gạch chân, căn lề, cỡ chữ và bảng (`docImport.js`), không bao giờ đưa HTML dán vào vào trang.
- **Sửa format** (`autoFormat.js`): tách từng dòng thành đoạn, quốc hiệu và tên văn bản ra giữa, đề mục in đậm, nội dung căn đều. Chỉ đổi cách trình bày, không đổi chữ.
- **Công thức trong bảng** (`formula.js`): `=D2*E2`, `=SUM(F2:F6)`, AVERAGE, MIN, MAX, COUNT, PRODUCT, ROUND, ABS, BANGCHU (đọc số tiền bằng chữ), `%`, `^`. Bộ đọc công thức tự viết, không dùng eval. Dòng tiêu đề là dòng 1. Ô số trên phiếu xuất kho nhận phép tính kiểu `=25*4`.
- **Tệp Word / Excel** dưới 50 MB: lưu ở "Giấy tờ đã tải lên", hoặc lấy nội dung thành biểu mẫu sửa được. Vercel giới hạn khoảng 4,5 MB mỗi lần gửi nên tệp lớn chia phần 3 MB (`doc_uploads`, `doc_file_parts`); tổng dung lượng tối đa 2 GB. Server kiểm tra ruột tệp, không tin đuôi tệp; tệp Office luôn tải về chứ không mở trong trang.
- **Giới hạn:** `.doc` / `.xls` đời cũ chỉ lưu và tải về. Không lấy hình và khung chữ trong Word. Công thức Excel lấy vào là kết quả, không phải công thức. Ô gộp được tách ra.
- Schema `2026-12-16-v1`. Kiểm thử: `npm run test:documents`.

## Bảng tin kéo thả, ảnh trong khung chat (16/12/2026)

- **Trình thiết kế** `/quan-tri/bang-tin` (`NewsBuilder.jsx`, chỉ quản trị viên). Mở từ Quản trị → Bảng tin → "Mở trình thiết kế", hoặc nút "Sửa trang này" trên `/bang-tin`. Bấm vào chữ để sửa tại chỗ, kéo phần tử từ thanh bên thả vào trang, hoàn tác / làm lại. Nút "Thiết kế / Xem thử" và ba cỡ màn hình.
- **Bản nháp** tự lưu sau 2 giây, khách không thấy. Bấm "Đăng lên web" thì trang mới đổi. Giữ 20 bản đã đăng để lấy lại; có ghi nhật ký (`news.layout.publish`).
- **Cấu trúc trang** là cây phần tử `{ id, t, s, p, x, c }`: loại, kiểu dáng, thuộc tính, chữ, phần tử con. Bảng kiểu dáng nằm ở ba nơi, thêm kiểu mới phải sửa cả ba: `backend/src/news-layout.js`, `frontend/src/components/news/layout.js`, `frontend/src/styles/news-elements.css`. Máy chủ kiểm tra từng phần tử và không nhận HTML.
- **Ảnh và tệp trên Bảng tin**: mỗi tệp tối đa 20 MB, tổng 500 MB, gửi theo phần 3 MB (`news_files`, `news_file_parts`). Tệp trên Bảng tin **ai cũng tải được**, không đưa giấy tờ nội bộ lên đây.
- **Điện thoại** giữ cách xếp của máy tính, thu nhỏ theo bề ngang (container query). Hàng có nhiều thẻ thì vuốt ngang.
- `seo.js` dựng sẵn trang từ cùng cây phần tử cho Google (HTML tạo trong `news-layout.js`). Thêm loại phần tử mới thì sửa cả `Elements.jsx` và phần dựng HTML trong `news-layout.js`.
- **Ảnh trong khung chat** (`ChatPhoto.jsx`, `chat-image.js`): khách gửi ảnh cho Bé Gạo và cho nhân viên, nhân viên gửi ảnh lại được. Ảnh thu nhỏ trên máy khách trước khi gửi, tối đa 700 KB; 40 ảnh mỗi cuộc chat, 60 ảnh khách mỗi 10 phút, tổng 500 MB (`support_images`). Ảnh chat chỉ người trong cuộc chat và nhân viên xem được.
- Bé Gạo chỉ hiểu nội dung ảnh khi có `ANTHROPIC_API_KEY`. Chưa có thì Bé Gạo mời khách chuyển ảnh cho nhân viên, ảnh được đính sẵn. Phần đọc ảnh chưa thử với khoá thật.
- Schema `2026-12-16-v2`. Kiểm thử: `test/news.mjs`, `test/chat.mjs`, `test/support.mjs` trong `backend` (thêm `TEST_TURSO=1` để chạy qua Turso giả).

## Soạn thảo kiểu Lark, trang "Về chúng tôi" kéo thả được (18/12/2026)

- **Cách sửa giống Lark Docs** (`NewsBuilder.jsx`, `Menus.jsx`, `RunsEditor.jsx`): rê chuột vào phần tử thì bên trái hiện **＋** (chèn bên dưới) và **⋮⋮** (kéo để dời, bấm để mở menu khối). Menu khối có: chuyển thành loại khác (tiêu đề 1–3, đoạn, gạch đầu dòng, đánh số, trích dẫn, khung ghi chú), màu chữ, tô nền chữ, màu nền, căn lề, thêm ảnh, đặt ảnh nền, chèn trên/dưới, nhân đôi, cắt, chép, dán, xoá.
- Gõ **"/"** ở đoạn trống thì mở menu chèn, gõ tiếp để tìm (không cần dấu, ví dụ "3 cot"). Gõ tắt kiểu Markdown ở đầu dòng: `#`, `##`, `###`, `-`, `*`, `1.`, `>` rồi dấu cách.
- Bôi đen chữ thì hiện **thanh nổi**: đổi loại, đậm, nghiêng, gạch chân, gạch ngang (Ctrl+Shift+X), màu chữ, tô nền (5 màu), gắn link (Ctrl+K), xoá định dạng. Thanh nổi chỉ có trên màn hình rộng.
- **Cột**: thả phần tử sát mép trái/phải của phần tử khác thì thành cột (tối đa 10). Kéo vạch giữa hai cột để đổi bề rộng.
- **Link**: dán một đường link vào đoạn trống thì hỏi hiện dạng Link / Tiêu đề / Thẻ. Link trong web (bài viết, `/bang-tin`, `/san-pham`…) tự điền tiêu đề. Link ngoài thì phải tự gõ tiêu đề và mô tả, vì máy chủ không đi đọc trang của người khác. Phần tử "Link web" chỉ nhận `http(s)`, `mailto:`, `tel:` và đường dẫn trong web.
- **Ảnh**: mỗi khối, thẻ và khung đều thêm được ảnh ("🖼＋"). Ảnh có hai dạng **Chèn** (nằm trong dòng chữ) và **Thẻ** (có khung, bóng, chú thích bên dưới). Kéo góc ảnh để đổi cỡ, cỡ nhảy theo nấc 25/33/50/66/75/100%. Khối và thẻ có **ảnh nền** (thêm lớp tối để chữ dễ đọc). Chữ không chạy vòng quanh ảnh (Lark cũng vậy).
- **Trang "Về chúng tôi"** dùng chung trình thiết kế: `/quan-tri/bang-tin/gioi-thieu` (Giới thiệu & giấy tờ) và `/quan-tri/bang-tin/danh-gia` (Khách đánh giá). Chuyển trang bằng ô chọn trên đầu trình thiết kế, hoặc nút "✏️ Sửa trang này" trên trang khách. Bảng `news_layouts` có thêm cột `page` (`news`, `about`, `reviews`). Mỗi trang có bản nháp và 20 bản đã đăng riêng.
- Hai phần tử mới **Giấy tờ** và **Đánh giá** tự lấy dữ liệu từ Quản trị → Về chúng tôi (`backend/src/layout-data.js`). Ảnh giấy tờ và đánh giá vẫn nhập ở đó như cũ. Trang Giới thiệu chưa đăng lần nào thì tự dựng từ đoạn giới thiệu cũ, giấy tờ và nút liên hệ. Các tiêu đề dựng sẵn để trống và tự dịch theo ngôn ngữ của khách (thuộc tính `auto`). Gõ chữ vào tiêu đề thì chữ gõ thay thế.
- API: các route `/api/admin/news/layout*` nhận thêm `page` (query khi GET/DELETE, body khi lưu/đăng), thiếu thì là `news`. `/api/about` và `/api/about/reviews` trả thêm `layout`. Schema `2026-12-18-v1`.
- Kiểm thử: `test/news.mjs` (72 mục, có phần trang Về chúng tôi, giá trị lạ bị bỏ, link `javascript:` bị chặn), `test/about-track.mjs`.

## Nhân viên Bảng tin, khoá bố cục, khối đã lưu; công thức từ Word (24/12/2026)

- Làm theo gợi ý tham khảo Puck / Editor.js / GrapesJS, nhưng **không thêm thư viện**: trình thiết kế đã có kéo thả, cột, màu, khoảng cách và lưu JSON. Thêm ba phần còn thiếu dưới đây.
- **Quyền mới `news.edit`** ("Bảng tin"): nhân viên Marketing / bán hàng viết, đăng bài và sửa trang Bảng tin, Giới thiệu, Đánh giá. Chủ cửa hàng tick ở Quản trị → Nhân viên. Nhân viên chỉ có quyền này thì Quản trị chỉ hiện tab Bảng tin. Tải ảnh (`POST /api/admin/images`) nay nhận `products.manage` **hoặc** `news.edit`. `adminNews` gắn trước `/api/admin` trong `server.js`, vì bảng quyền của `/api/admin` chỉ cho chủ cửa hàng.
- **Khoá bố cục** (giống quyền từng khối của Puck): chủ cửa hàng bấm 🔓 trên thanh công cụ hoặc trong menu ⋮⋮. Khung khoá và mọi thứ bên trong, nhân viên chỉ sửa được chữ, ảnh, link (`x`, `p`); không dời, xoá, đổi kiểu (`s`), thêm bớt phần tử con, không bỏ khoá. Chỉ chủ cửa hàng đặt khoá. Máy chủ kiểm tra lại khi lưu nháp và khi đăng (`lockProblem` trong `news-layout.js`; bản giống hệt trong `components/news/layout.js` để báo ngay trên màn hình). Thuộc tính `lock: true` nằm trên phần tử, khách không thấy gì khác.
- **Khối đã lưu** (thư viện khối): menu ⋮⋮ → "Lưu thành khối để dùng lại…". Khối hiện ở bảng Thành phần → Khối đã lưu và trong menu "/" và "＋" (gõ tìm không dấu). Bảng mới `news_blocks`, tối đa 100 khối, mỗi khối 60 KB, làm sạch như trang thật, bỏ khoá. Nhân viên chỉ xoá khối mình lưu; chủ cửa hàng xoá được hết. API `GET/POST /api/admin/news/blocks`, `DELETE /api/admin/news/blocks/:id`, có ghi nhật ký.
- **Giấy tờ**: khi lấy tệp Word thành biểu mẫu, công thức Word trong ô bảng (`{ =D2*E2 }`) thành công thức web, nên đổi số lượng / đơn giá thì thành tiền tự tính lại. Công thức kiểu LEFT / ABOVE giữ kết quả Word đã tính. Dòng trống giữa bảng (chỗ ký) được giữ, tối đa 4 dòng liền nhau. Ô tên biểu mẫu rộng hơn.
- Bộ giấy tờ của đối tác lớn (giấy đề nghị thanh toán, biên bản nghiệm thu, phụ lục hợp đồng) có tên người và số tài khoản nên **không** nằm trong kho mã: chủ cửa hàng tự tải tệp Word lên ở Quản trị → Giấy tờ.
- Schema `2026-12-24-v1`. Kiểm thử: `test/news.mjs` (86 mục, có phần nhân viên, khoá, khối đã lưu).

## Mã QR chuyển khoản tự sửa ở Cập nhật (25/12/2026)

- Quản trị → Cập nhật có mục riêng **"Mã QR chuyển khoản"** (`#ma-qr-chuyen-khoan`), tách khỏi phần hoá đơn và có nút "Lưu mã QR" riêng. Nút chỉ bật khi đã đổi ảnh. Bên cạnh là khung xem trước giống hệt khách thấy: ảnh QR, ngân hàng, số tài khoản, chủ tài khoản (lấy từ phần hoá đơn). Bấm "Bỏ ảnh" rồi lưu thì quay về mã mặc định.
- Máy chủ không đổi: `PUT /api/admin/settings/business` nhận riêng `{ bank_qr_url }` và vẫn chỉ chủ cửa hàng gọi được.
- Phía khách (đặt hàng, đặt nhanh, sau khi đặt): mã QR giữ đúng tỉ lệ của thẻ VCB OneQR, rộng 200–220px (trước đây bị nén vào ô vuông 168px nên phần mã chỉ khoảng 100px). Thêm nút "Lưu ảnh QR" để khách đặt bằng điện thoại lưu ảnh rồi mở bằng app ngân hàng. Chữ có đủ vi/en/zh.
- `frontend/public/bank-qr.png` (mã mặc định khi chưa tải ảnh riêng) được thay bằng mã VCB OneQR mới, nén còn khoảng 24 KB. Đã giải mã: nội dung trùng với ảnh đang dùng trên trang thật, nên không phải sửa dữ liệu trên máy chủ.
- Nếu đổi tài khoản: tải ảnh QR mới ở mục này **và** sửa ngân hàng / số tài khoản / chủ tài khoản ở mục hoá đơn để hai bên khớp nhau.

## Tạo đơn tra khách, việc cần làm, thuế GTGT trên hoá đơn (25/12/2026)

- **Tạo đơn: tra khách khi gõ.** Ô "Họ tên khách" và "Số điện thoại" hiện gợi ý khi gõ từ 2 chữ (hoặc 3 số). Tìm không dấu, kể cả **họ tên khách đăng ký tài khoản web**. Mỗi gợi ý là một cặp khách + địa chỉ đã giao. Bấm (hoặc ↓ rồi Enter) là điền tên, số điện thoại, địa chỉ và định vị. Khách buôn thì form tự chuyển sang Khách buôn để lấy giá riêng. Đủ 10 số thì dưới ô địa chỉ có các nút "Địa chỉ khác đã giao" để đổi nhanh.
  - Nguồn: hồ sơ khách, tài khoản khách, địa chỉ các đơn trước, sổ địa chỉ, khách buôn (`customer-search.js`, máy chủ gộp trùng theo số điện thoại + địa chỉ). API mới `GET /api/admin/customer-profiles/search?q=` chỉ cho người có quyền tạo đơn hoặc quản lý khách hàng. Trang Giao hàng vẫn chỉ thấy khách có địa chỉ.
- **Ghi chú, hạn chót, việc cần làm.** Nút "📝 Việc cần làm" ở góc trái dưới mọi trang quản trị, cho mọi tài khoản nhân viên (chat với khách vẫn ở góc phải).
  - Thêm việc, chọn **người làm** (danh sách nhân viên kèm chức danh, ví dụ "Thủ kho" đặt ở Quản trị → Nhân viên), đặt hạn (ngày, giờ nếu cần), ghi chú thêm.
  - Ba tab: Của tôi / Tất cả / Đã xong (3 ngày gần nhất). Quá hạn tô đỏ, hạn hôm nay tô vàng; số trên nút là việc của mình, chuyển đỏ khi có việc quá hạn.
  - Ai cũng tick xong được, máy ghi ai tick và lúc nào. Sửa và xoá chỉ người tạo việc hoặc chủ cửa hàng (kiểm tra ở máy chủ).
  - Danh sách tự làm mới mỗi phút. Bảng mới `staff_tasks`, tối đa 300 việc chưa xong. API `/api/staff-tasks` (GET, POST, PATCH `/:id`, DELETE `/:id`).
- **Thuế GTGT 5% trên hoá đơn.** Theo chủ cửa hàng: **giá bán đã gồm thuế**, nên khách vẫn trả đúng tổng tiền. Doanh thu, công nợ, số tiền thu khi giao và mã QR không đổi. Hoá đơn in (đơn hàng và hoá đơn tại quầy) thêm dòng "Giá chưa thuế GTGT" và "Thuế GTGT (5%)", tổng ghi "đã gồm thuế". Ví dụ 145.000đ = 138.095đ + 6.905đ.
  - **Không tách thuế**: đơn khách buôn, và khách công nợ có tên công ty. Khách công nợ nhận theo số điện thoại (`debt_accounts.company`), nên mọi đơn của số đó đều không tách. Máy chủ gửi kèm `debt_company` ở danh sách đơn và hoá đơn tại quầy (`tax-exempt.js`).
  - Mức thuế sửa ở Quản trị → Cập nhật → Thông tin trên hoá đơn → "Thuế GTGT trên hoá đơn" (5 / 8 / 10% hoặc "Không tách thuế"). Lưu trong `invoice_info.vat_percent`, mặc định 5.
- Schema `2026-12-25-v1`. Kiểm thử: `test/staff-tasks.mjs` (31 mục: việc cần làm, tra khách, thuế; chạy được với `TEST_TURSO=1`).

## Bản đồ điều phối dùng bản đồ đường phố thật (02/01/2027)

- Quản trị → Đơn hàng → "Bản đồ điều phối & giám sát giao hàng" mở ra là **bản đồ đường phố thật**, dùng như Google Maps: kéo, phóng to, toàn màn hình, "Vị trí của tôi", "Tất cả" (xem hết đơn và shipper). **Không cần khoá, không mất phí.** Thay cho "Chế độ mô phỏng" của mục 21/11/2026.
- **Bấm một đơn**: thấy đường đi từ Kho Bồ Sơn theo đường thật, số km, số phút xe máy, shipper gần nhất, nút giao đơn và "Chỉ đường bằng Google Maps". **Bấm một shipper**: thấy cả chuyến rồi về kho.
- **Ô tìm trên bản đồ**: gõ tên đường, số nhà, chợ, trường, công ty, khu công nghiệp. Không cần dấu, gõ dở cũng gợi ý, hiểu chữ viết tắt (kcn, ql18, bv).
- **Đặt / sửa vị trí khách** ngay trên bản đồ: bấm đơn → "Đặt vị trí trên bản đồ" → tìm đường → chạm đúng nhà → "Lưu vị trí". Vị trí nhân viên sửa nay được ưu tiên hơn vị trí khách ghim lúc đặt (trước đây sửa xong bản đồ và lộ trình vẫn theo ghim cũ).
- **Shipper chỉ hiện ở vị trí thật** gửi từ điện thoại (trang Giao hàng → bật chia sẻ vị trí, trong 10 phút gần nhất). Chưa có vị trí thì nằm ở ghim kho và ghi rõ "chưa có vị trí". Nút "▶ Chạy thử" cho shipper đi giả để xem thử, mặc định tắt.
- **Khoá Google Maps** ở Cập nhật thành không bắt buộc. Có khoá thì trên bản đồ có nút đổi qua lại; khoá sai thì tự về bản đồ miễn phí. Ảnh vệ tinh, tình trạng tắc đường và Street View chỉ có khi dùng Google Maps.
- **Nguồn dữ liệu**: nền bản đồ của OpenFreeMap (miễn phí, được dùng cho kinh doanh, không cam kết chạy liên tục), vẽ bằng MapLibre GL. Hỏng dịch vụ, mất mạng hoặc máy quá cũ thì trang dùng bản đồ sơ đồ và có nút "Thử lại". Dòng ghi nguồn ở góc dưới bản đồ là bắt buộc, không được ẩn.
- **Tìm đường và tìm địa chỉ chạy ngay trong trình duyệt**, không gửi địa chỉ khách cho dịch vụ nào. Dữ liệu là hai tệp dựng sẵn từ OpenStreetMap (giấy phép ODbL 1.0): `frontend/src/dispatch/roads.json` (mạng đường, 11.366 km) và `places.json` (4.649 tên đường, 7.432 số nhà, 6.351 địa điểm). Khoảng mỗi năm chạy lại một lần để có đường mới:
  - `node frontend/scripts/build-roads.mjs`
  - `node frontend/scripts/build-places.mjs`
- Giới hạn: không biết tắc đường, biển cấm rẽ, đường đang sửa. Nhiều nhà chưa có số trên OpenStreetMap, khi đó ô tìm đưa tới số gần nhất và ghi "gần số …".
- **Tự dò vị trí đơn từ địa chỉ chữ** (mục 22/11/2026): máy chủ tra danh sách dựng sẵn trước, không chắc mới hỏi dịch vụ Photon. Ngày 02/01/2027 Photon không trả lời. Chỉ nhận khi địa chỉ ghi trọn tên đường / tên nơi và nơi đó ở đúng phường, xã ghi kèm (kể cả tên phường cũ); không chắc thì để trống cho nhân viên đặt.
- `GET /api/admin/dispatch` trả thêm `geo_source`, `geo_label` cho mỗi đơn. Schema và CSP không đổi.
- Kiểm thử: `test:roads` (10 mục, so với cách tính độc lập trên 25 cặp điểm), `test:places` (51), `test:geocode` (13), `test:routes` (41).

## Tự kiểm tra an toàn

Có hai nhóm việc: nhóm máy kiểm tra hộ được, và nhóm chỉ chủ cửa hàng kiểm tra được.

### Máy kiểm tra hộ

Chạy trong thư mục `backend`:

```bash
npm run check:live                          # kiểm tra trang đang chạy thật
npm run check:live https://ten-mien-khac    # hoặc chỉ định địa chỉ khác
```

Lệnh này **chỉ đọc**: không tạo tài khoản, không đặt đơn, không sửa gì. Nó kiểm 37 điểm
trên chính trang đang phục vụ khách:

| Nhóm | Kiểm cái gì |
| --- | --- |
| Header trình duyệt | Chặn nhúng trang vào iframe, chặn đoán kiểu tệp, ép HTTPS, không rò địa chỉ, khoá camera/micro/vị trí, chỉ nạp mã từ chính trang |
| HTTPS | Vào bằng `http` có bị chuyển sang `https` không |
| Rò rỉ dữ liệu | Danh mục công khai không lộ giá nhập, không lộ mật khẩu; trang health không lộ phiên bản |
| Phân quyền | 12 đường dẫn quản trị, bán quầy và dữ liệu cá nhân đều trả 401 khi chưa đăng nhập |
| Tệp bí mật | `.env`, `.git/config`, tệp cơ sở dữ liệu… không tải được từ ngoài |
| Chống giả mạo | Yêu cầu ghi từ tên miền lạ bị chặn 403, từ chính trang thì chạy |
| Thông báo lỗi | Sai mật khẩu không tiết lộ tài khoản có tồn tại hay không; đường dẫn lạ không lộ cấu trúc |
| Bộ nhớ đệm | Dữ liệu tài khoản gửi kèm `no-store` |

Kèm theo là các bộ kiểm thử chạy ở máy:

```bash
npm run test:security     # 64 phép thử bảo mật, tự dựng máy chủ riêng
npm run test:db-config    # 7 phép thử cấu hình cơ sở dữ liệu
npm run test:isolated     # chạy lại toàn bộ trong môi trường sạch
```

### Chỉ bạn kiểm tra được

Máy không thể thay bạn làm năm việc dưới đây, và đây mới là chỗ rủi ro thật.

1. **Mật khẩu quản trị.** Đây là chìa khoá vào toàn bộ dữ liệu khách. Nếu nó ngắn, dễ
   đoán, hoặc trùng mật khẩu bạn dùng ở nơi khác, thì mọi lớp bảo vệ khác đều vô nghĩa.
   Đổi bằng `npm run rotate:admin`; lệnh này đồng thời đăng xuất mọi phiên cũ.
2. **Ai có quyền vào Vercel, GitHub và Turso.** Ba nơi này cộng lại là toàn quyền với
   cửa hàng. Bật xác thực hai bước cho cả ba, và gỡ những người không còn cần.
3. **Kho mã đang để công khai.** Tôi đã quét toàn bộ lịch sử git và **không có** khoá
   JWT, token Turso hay mật khẩu nào bị commit — chỉ có `.env.example` để trống. Nhưng
   người ngoài đọc được toàn bộ mã nguồn. Nếu không có nhu cầu chia sẻ, chuyển kho sang
   riêng tư trong phần Settings của GitHub.
4. **Sao lưu cơ sở dữ liệu.** Mất cơ sở dữ liệu là mất sạch đơn hàng, tài khoản khách và
   điểm tích luỹ. Đây là rủi ro lớn nhất còn lại và không có lớp bảo mật nào thay thế
   được. Đặt lịch sao lưu Turso định kỳ và **thử phục hồi một lần** để biết bản sao lưu
   dùng được thật.
5. **Token Turso.** Nếu từng dán token vào chat, email hay máy người khác, hãy tạo token
   mới trong Turso rồi cập nhật biến môi trường trên Vercel.

### Giới hạn đã biết

**Giới hạn số lần đăng nhập đếm riêng theo từng máy chủ.** Vercel chạy nhiều bản hàm
song song, mỗi bản giữ bộ đếm riêng trong bộ nhớ, nên mức chặn thực tế lỏng hơn con số
20 lần / 15 phút ghi trong mã. Với quy mô một cửa hàng thì chấp nhận được; nếu về sau cần
chặt hơn thì phải chuyển bộ đếm sang lưu trong cơ sở dữ liệu.


## Việc bạn cần tự làm trước khi chạy thật

1. **Đổi `JWT_SECRET`** thành chuỗi dài ngẫu nhiên và **đổi mật khẩu quản trị mẫu**.
2. Nếu chạy toàn bộ trên Vercel, kết nối Turso Cloud trong Marketplace và kiểm tra project
   có `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`; thêm biến xong phải redeploy.
3. Đặt `NODE_ENV=production`; `CLIENT_ORIGIN` chỉ cần khai báo thêm khi frontend khác tên miền API.
4. Để trống `VITE_API_URL` khi frontend/API cùng project Vercel và đặt `VITE_SITE_URL`.
5. Nếu backend chạy riêng trên Railway/Render/VPS, đặt `TRUST_PROXY=1`, dùng `DATA_DIR`
   trên ổ đĩa bền vững và lên lịch sao lưu `backend/data/app.db`.
6. Điền các thông tin kinh doanh còn để trống (xem mục dưới).
7. Ảnh sản phẩm hiện nhận qua URL; có thể bổ sung Cloudinary hoặc dịch vụ lưu ảnh ở giai đoạn sau.

## Thông tin kinh doanh chưa có — đang để trống có chủ đích

Những mục sau **cố tình không có dữ liệu giả**. Khi bạn cung cấp, chúng sẽ được đưa vào giao diện:

- **Số lượng tồn kho thật**: hiện đặt tạm 100 cho mỗi loại đã có giá. Phải nhập số thật ở trang
  **Kho hàng → Kiểm kê → Tồn đầu kỳ** (cho cả Nguyễn Cao và Bồ Sơn), nếu không cửa hàng sẽ nhận đơn nhiều hơn số hàng đang có.
- **Mã sản phẩm (SP014…)**: chưa có mã nào. Bấm "+ mã" ở bảng tồn kho để gõ mã đang dùng trên AppSheet.
- **Giá của 7 loại còn lại** (xem mục "Bảng giá" bên dưới).
- **Số điện thoại cửa hàng**: chưa hiển thị ở đâu. Cần có để khách gọi khi muốn đổi đơn đã xác nhận.
- **Địa chỉ cửa hàng**: chưa hiển thị ở footer hay trang liên hệ.
- **Tài khoản ngân hàng**: khách chọn chuyển khoản chỉ được báo "cửa hàng sẽ gửi thông tin". Chưa có số tài khoản nào trong mã nguồn.
- **Chính sách đổi trả / thời gian giao**: chưa có trang nào.

## Backend serverless trên Vercel

Backend đã có entrypoint `api/index.js` và dùng Turso/libSQL làm database SQLite từ xa.
Vercel Marketplace đặt tên biến là `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`; mã cũng nhận
tên cũ `LIBSQL_URL`, `LIBSQL_AUTH_TOKEN`. Không được bỏ cả hai bộ biến vì filesystem của
Vercel Function không phải nơi lưu database bền vững.

Giới hạn tần suất hiện còn nằm trong bộ nhớ từng Function. Nếu lượng truy cập tăng hoặc cần
giới hạn tuyệt đối giữa nhiều instance, chuyển phần này sang Redis dùng chung như Upstash.

## Tài khoản mẫu

Không còn tài khoản mặc định. Đặt `ADMIN_EMAIL` và `ADMIN_PASSWORD` riêng trước lần seed đầu. Xem `SECURITY_AUDIT.md` để biết các thay đổi bảo mật và việc cần làm khi triển khai.
# Bổ sung triển khai 14/09/2026

Xem phần “Triển khai Vercel và migration (09/2026)” trong README trước khi deploy. Migration đã tách khỏi boot, Production build chạy migrate có kiểm tra môi trường; Preview thiếu DB riêng sẽ không phục vụ API. Không seed lại dữ liệu thật. Đã thêm xuất Excel có giới hạn, phân trang đơn quản trị và tải ảnh WebP/chunk Admin-POS riêng. Các thay đổi xoá hẳn và sửa ghi 403 trong working tree được giữ lại và bổ sung transaction, kiểm thử hồi quy.

### Phí giao hàng và freeship (09/11/2026)

- Tiền hàng **dưới 100.000đ** thu phí giao **10.000đ** (trước 12/11/2026 là 15.000đ); **từ 100.000đ** được freeship. Khách tự đến lấy tại cửa hàng không mất phí.
- Mức xét là tiền hàng **trước giảm giá**, nên dùng mã giảm giá không làm khách mất freeship.
- Máy chủ tự tính và lưu ở `orders.shipping_fee` (đã cộng trong `orders.total`). Đổi mức phí: sửa `SHIPPING_FEE`, `FREE_SHIPPING_MIN` ở cả `backend/src/constants.js` và `frontend/src/api.js`.
- Phí giao tính vào doanh thu và tiền cần thu, **không** tích điểm. Đơn cũ giữ phí 0đ.
- Áp dụng cả đơn nhân viên nhập tay có tích giao tận nơi.

Nhãn **HOT** đỏ tự hiện ở ô nhóm có tên chứa "Đi Chợ Hộ" (đổi phần đuôi tên vẫn giữ nhãn).

### Cô bé đi chợ hộ ở góc màn hình (09/11/2026)

- Hiện ở các trang khách hàng, ẩn ở giỏ hàng, đặt hàng, đăng nhập, đăng ký và khu quản trị (danh sách `MASCOT_HIDDEN` trong `frontend/src/App.jsx`).
- Ảnh gồm 3 lớp trong `frontend/public/mascot/` (thân, đầu, mắt nhắm); chu kỳ chớp mắt và gập đầu 8 giây trong `styles.css` (`mascot-nod`, `mascot-eyes`).
- Lời chào tự hiện một lần mỗi lượt vào, sửa chữ ở khoá `mascot.greeting` trong `frontend/src/i18n/messages.js`. Bấm vào cô bé để xem lại.

### Chấm công (11/11/2026)

- Trang **/quan-tri/cham-cong** cho mọi tài khoản nhân viên và chủ cửa hàng: bấm **Chấm công vào** đầu ca, **Chấm công ra** cuối ca. Giờ lấy theo máy chủ, điện thoại không gửi giờ được. Mỗi người mỗi ngày một lần.
- Quy đổi số công: làm **từ 7 tiếng trở lên = 1 công**, **dưới 7 tiếng = 0,5 công**, chưa chấm ra = chưa tính công. Đổi ngưỡng ở `FULL_DAY_MINUTES` trong `backend/src/routes/attendance.js`.
- Nhân viên xem lịch sử của mình theo tháng (cột Số giờ, Số công).
- Quyền mới **Chấm công** (`attendance.manage`, có sẵn trong mẫu Kế toán): xem bảng công cả tháng của mọi người, bấm vào ô để sửa / bổ sung giờ cho người quên chấm (bắt buộc ghi lý do, có nhật ký). Không tự sửa công của chính mình, trừ chủ cửa hàng.
- **Tài khoản kế toán tạo trước ngày này chưa có quyền Chấm công**: vào Quản trị → Nhân viên, tick "Chấm công" cho kế toán / quản lý.
- Trang giao hàng, công nợ, chấm công có hàng tab dưới thanh trên cùng để chuyển qua lại, hiện cả trên điện thoại.

### Sản phẩm theo nhóm, kéo thả thứ tự (11/11/2026)

- Tab **Sản phẩm** chia sản phẩm theo nhóm gạo. Mỗi nhóm gập lại, **bấm vào nhóm mới hiện sản phẩm**; bấm lần nữa để gập. Cuối danh sách có "Chưa thuộc nhóm nào" và "Tất cả sản phẩm".
- Trong nhóm, **nắm ⠿ rồi kéo lên, xuống** để đổi thứ tự (chuột, ngón tay, hoặc mũi tên lên/xuống). Khách lọc theo nhóm trên trang chủ thấy đúng thứ tự này; hàng hết vẫn xuống cuối.
- Thứ tự lưu ở `product_group_items.sort_order`. Thêm sản phẩm vào nhóm (nút "Chọn sản phẩm" hoặc tick trong form sửa) thì xếp cuối nhóm, bỏ bớt thì phần còn lại giữ nguyên thứ tự.
- Một sản phẩm thuộc nhiều nhóm thì có thứ tự riêng trong từng nhóm. Muốn chuyển sản phẩm sang nhóm khác: dùng "Chọn sản phẩm" hoặc tick nhóm trong form sửa.

### Khách buôn (11/11/2026)

- Quản trị → **Khách buôn** (quyền `wholesale.manage`, mặc định chỉ chủ cửa hàng): thêm khách với tên công ty, người liên hệ, SĐT, địa chỉ. Mã khách **KB0001, KB0002…** tự cấp và không đổi.
- **Bảng giá** của từng khách: mỗi loại gạo một giá cố định; để trống = dùng giá web.
- **Đăng nhập bằng mã**: đặt mật khẩu cho khách buôn thì khách đăng nhập bằng mã KB… (ô "Số điện thoại, email hoặc mã khách buôn") để xem đơn của mình. SĐT đã có tài khoản khách thì gắn vào tài khoản đó, khách dùng mật khẩu cũ.
- **Tạo đơn**: chọn Khách lẻ / Khách buôn. Khách buôn: chọn trong danh sách thả xuống (gõ mã, công ty, tên, SĐT; không cần gõ dấu), giá tự điền theo bảng giá và sửa được từng dòng cho riêng đơn đó. Khách lẻ: giá web, không sửa giá.
- Máy chủ chỉ nhận giá riêng cho đơn khách buôn do nhân viên tạo. Khách buôn **không dùng mã giảm giá**, không có ưu đãi đơn đầu, không quà khuyến mãi theo đợt, **không tích điểm**. Khách buôn tự đặt trên web: trả đúng giá web.
- Đơn khách buôn hiện nhãn "🏢 Khách buôn KB… · tên công ty" trong danh sách đơn quản trị.

- (11/11/2026) Cô bé hiện thêm ở **giỏ hàng**: tự nói bước 1, mỗi lần bấm là bước kế tiếp (kéo xuống chọn Đặt hàng → thêm tên, SĐT, địa chỉ → nhập mã giảm giá trong nhóm Zalo nếu có → ấn Đặt hàng ngay), hết thì quay lại bước 1. Ở **tra cứu đơn**: "Mình nhập số điện thoại và mã đơn hàng để xem thời gian nhận hàng nhé!". Lời từng trang ở `MASCOT_SCRIPTS` (`frontend/src/components/Mascot.jsx`), chữ ở các khoá `mascot.*` trong `messages.js`.

### Thứ tự toàn bộ sản phẩm, giỏ hàng có ảnh, phí giao 10k (12/11/2026)

- Tab Sản phẩm → mở **"Tất cả sản phẩm"** → nắm ⠿ kéo lên, xuống: đây là thứ tự khách thấy ở "Tất cả mặt hàng" trên trang chủ (lưu ở `products.sort_order`). Hàng hết vẫn tự xuống cuối. Sản phẩm mới thêm xếp cuối.
- Thay quy tắc cũ "hàng giảm giá tự lên đầu": lần chuyển đổi đầu tiên giữ nguyên thứ tự khách đang thấy (giảm giá trước), sau đó cửa hàng tự sắp; hàng mới giảm giá không tự nhảy lên đầu nữa.
- Giỏ hàng hiện ảnh sản phẩm, mỗi dòng gọn hơn trên điện thoại (nút "Xoá khỏi giỏ" nằm cạnh giá).
- Phí giao đơn dưới 100.000đ: **10.000đ** (`SHIPPING_FEE` ở `backend/src/constants.js` và `frontend/src/api.js`). Đơn cũ giữ phí đã tính lúc đặt.

### Chuyển khoản bằng mã QR, khách gửi ảnh đã chuyển (12/11/2026)

- Khách chọn **Chuyển khoản ngân hàng**: thấy mã QR tài khoản cửa hàng và số tiền. Đặt xong, màn hình thành công (và trang Đơn hàng của khách có tài khoản) hiện QR, **mã đơn để ghi nội dung chuyển khoản** (có nút Sao chép) và nút **Gửi ảnh đã chuyển khoản**.
- Ảnh lưu riêng tư (chỉ người trong cửa hàng xem được). Đơn mua nhanh gửi ảnh bằng mã bí mật nhận lúc đặt; đơn có tài khoản phải đúng chủ đơn.
- Quản trị: khung xanh "Có N đơn khách báo đã chuyển khoản" → **Xem ngay** lọc đúng các đơn đó; mỗi đơn có **Xem ảnh** và **Xác nhận đã nhận tiền** (quyền xử lý đơn). Người xử lý đơn nhận thông báo đẩy khi khách gửi ảnh.
- Ảnh QR: mặc định `frontend/public/bank-qr.png` (ảnh cửa hàng gửi, khoảng 100px nên hơi mờ). Đổi ảnh rõ hơn ở Quản trị → Sản phẩm → khung cài đặt trang chủ → "Mã QR chuyển khoản".

### Định vị Google Maps khi tạo đơn, thêm khách kèm gạo hay đặt và giá cố định (12/11/2026)

- Form **+ Tạo đơn** (Quản trị → Đơn hàng) có ô **Định vị (link Google Maps)** ngay dưới Địa chỉ giao. Dán link khách gửi qua Zalo (dán kèm chữ cũng được) hoặc toạ độ dạng `21.1861,106.0763`. Dán đúng sẽ hiện "Đã nhận định vị" và link **Mở thử trên bản đồ**.
- Chỉ nhận link Google Maps (`maps.app.goo.gl`, `goo.gl/maps`, `google.com/maps`, `maps.google.com`). Máy chủ kiểm tra lại (`backend/src/map-link.js`); link trang khác bị từ chối.
- Định vị lưu ở `orders.map_url`. Thẻ đơn trong quản trị có **Mở định vị khách gửi**; trang giao hàng nút **Chỉ đường** mở đúng vị trí này; thông báo đơn và file Excel cũng dùng link này.
- Chọn **Khách buôn** trong form tạo đơn: nút **+ Thêm khách mới** mở form thêm khách ngay tại chỗ (cần quyền quản lý khách buôn). Một lần lưu gồm: tên công ty, người liên hệ, số điện thoại, địa chỉ, định vị, ghi chú và **Gạo hay đặt và giá cố định**. Lưu xong quay lại đơn, khách được chọn sẵn, địa chỉ và định vị tự điền.
- **Gạo hay đặt** chính là bảng giá riêng của khách (`wholesale_prices`). Khi tạo đơn, các loại này hiện thành nút bấm, bấm là thêm vào đơn với đúng giá cố định. Nút **Sửa khách / giá** sửa ngay trong form đơn, không mất các dòng hàng đang nhập.
- Quản trị → Khách buôn dùng chung form này (`frontend/src/components/WholesaleCustomerForm.jsx`); danh sách có link **Mở định vị**. Bảng "Giá riêng" đầy đủ vẫn còn.
- **Dán link thẳng vào ô Địa chỉ giao cũng được** (form tạo đơn và form khách buôn): link tự chuyển sang ô Định vị, phần chữ còn lại ở lại làm địa chỉ. Máy chủ cũng tự tách nếu link còn nằm trong ô địa chỉ.
- Nhận cả link chép từ thanh địa chỉ Google Maps (dạng `google.com/maps/place/21°17'27.6"N+106°12'04.4"E/@…`) và toạ độ độ-phút-giây `21°17'27.6"N 106°12'04.4"E`. Link đầy đủ dài quá 1000 ký tự được rút về đúng điểm ghim nằm trong link.
- Đơn giao tận nơi **chỉ có định vị, không gõ địa chỉ** vẫn tạo được; địa chỉ trên đơn ghi "Giao theo định vị Google Maps". Không có cả địa chỉ lẫn định vị thì vẫn bị từ chối.
- Kiểm thử: `npm --prefix backend run test:map`.
