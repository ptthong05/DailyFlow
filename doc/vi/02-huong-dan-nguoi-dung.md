# Tài liệu Hướng dẫn Người dùng Cuối – DailyFlow

Chào mừng bạn đến với **DailyFlow** – ứng dụng quản lý lịch trình cá nhân, thói quen, mục tiêu và nhắc nhở thông minh. Tài liệu này hướng dẫn chi tiết cách sử dụng cho cả **Người dùng (User)** và **Quản trị viên (Admin)**.

---

## Phần A: Dành cho Người dùng (User)

### 1. Đăng ký, Đăng nhập & Bảo mật tài khoản

#### 1.1. Đăng ký tài khoản mới (`/register`)
1. Nhập **Họ và tên** (tối thiểu 2 ký tự).
2. Nhập **Email** đúng định dạng (ví dụ: `ten@gmail.com`).
3. Nhấn nút **Gửi mã** bên cạnh ô Email:
   - Hệ thống gửi mã xác nhận gồm **6 chữ số** về email của bạn (mã có hiệu lực **1 phút**).
   - Bạn có thể gửi tối đa **5 lần liên tiếp**; đến lần thứ 6 hệ thống yêu cầu chờ **30 giây**.
4. Nhập mã 6 số vào ô **Mã xác nhận email** (ô này chỉ nhận ký tự số).
5. Nhập **Mật khẩu** đáp ứng đủ 5 tiêu chí mật khẩu mạnh:
   - Tối thiểu 8 ký tự
   - Có chữ in hoa (`A-Z`)
   - Có chữ thường (`a-z`)
   - Có chữ số (`0-9`)
   - Có ký hiệu đặc biệt (`!@#$...`)
6. Nhập lại mật khẩu ở ô **Xác nhận mật khẩu** (bấm biểu tượng con mắt ở góc phải mỗi ô để xem/ẩn mật khẩu).
7. Nhấn **Đăng ký**. Khi thành công, hệ thống chuyển sang trang Đăng nhập.

#### 1.2. Đăng nhập (`/login`)
- **Đăng nhập bằng Email & Mật khẩu**: Nhập email và mật khẩu đã đăng ký.
- **Đăng nhập nhanh với Google**: Nhấn nút **Đăng nhập với Google** để chọn tài khoản Google và vào thẳng ứng dụng (không cần tạo mật khẩu trước; nếu muốn đặt mật khẩu đăng nhập riêng sau này, vào mục **Tài khoản & Bảo mật**).
- *Lưu ý*: Nếu tài khoản đã tự xóa hoặc bị khóa, hệ thống sẽ hiển thị thông báo kèm liên kết Zalo hỗ trợ (`0932525650`) để liên hệ mở khóa.

#### 1.3. Quên mật khẩu (`/forgot-password`)
1. Từ màn hình Đăng nhập, chọn **Quên mật khẩu?**.
2. Nhập email đã đăng ký và nhấn **Gửi yêu cầu** (tối đa 5 lần liên tiếp; lần thứ 6 cần chờ **1 phút**).
3. Mở hộp thư email, nhấn vào nút **ĐẶT LẠI MẬT KHẨU** (liên kết có hiệu lực **15 phút**, dùng một lần).
4. Nhập **Mật khẩu mới** (đáp ứng chuẩn mật khẩu mạnh) và **Xác nhận mật khẩu**, sau đó nhấn **Xác nhận đặt lại mật khẩu**.

---

### 2. Tổng quan & Quản lý Lịch trình

#### 2.1. Bảng điều khiển hôm nay (`/dashboard`)
- Hiển thị tổng số công việc, số việc đã hoàn thành, đang chờ, quá hạn và tỷ lệ hoàn thành trong ngày.
- Cho phép chuyển nhanh ngày, tích hoàn thành thói quen trong ngày và tích hoàn thành công việc.
- **Quy tắc hoàn thành**: Bạn không thể bấm hoàn thành công việc của ngày tương lai (chỉ được tích đúng ngày thực hiện trở đi).

#### 2.2. Lịch biểu (`/calendar`) & Danh sách lịch trình (`/schedules`)
- Hỗ trợ xem theo **Ngày**, **Tuần**, **Tháng**.
- Trên chế độ Ngày, các công việc hiển thị theo trục thời gian đến **23:00**.
- Khi bấm **+ Tạo lịch trình** (hoặc nút **+** trên thanh công cụ):
  - Chỉ được tạo lịch cho **hôm nay hoặc các ngày kế tiếp** (không tạo lịch trong quá khứ).
  - Nếu chọn khung giờ trùng với công việc đã có, hệ thống cảnh báo trùng lịch, hiển thị khung giờ gợi ý kế tiếp và **ẩn nút Xác nhận đặt lịch** để tránh chồng chéo.
  - Có thể chọn danh mục sẵn có hoặc nhập tên danh mục mới trực tiếp trong form.
  - Chọn **Nhắc nhở** trước `5 / 10 / 15 / 30` phút và kênh nhận (`Trong app`, `Telegram`).
  - Hỗ trợ đặt lịch lặp lại **Hàng ngày / Hàng tuần / Hàng tháng**.
- **Lưu ý khi sửa/xóa**: Công việc đã **Hoàn thành** hoặc **Quá hạn** sẽ bị làm mờ các ô nhập liệu và không cho chỉnh sửa thời gian. Bạn có thể nhân bản (`Sao chép`) một lịch sang ngày kế tiếp.

---

### 3. Trợ lý AI Tạo lịch nhanh

Bạn có thể sử dụng Trợ lý AI ở trang **Trợ lý AI** (`/assistant`) hoặc mở **hộp chat góc phải phía dưới** trên mọi màn hình (kể cả giao diện Mobile):
1. Nhập theo cấu trúc gợi ý: `"Tiêu đề" lúc "giờ" ngày "ngày"`, ví dụ:
   - `Tạo lịch học tiếng Anh lúc 5 am - 9 am ngày 14/12`
   - `Chạy bộ lúc 6h30p am ngày mai`
2. AI tự tách tiêu đề, giờ bắt đầu/kết thúc, ngày thực hiện và kiểm tra trùng giờ ngay lập tức.
3. Bạn có thể chỉnh sửa trực tiếp các trường trên thẻ đề xuất trước khi nhấn **Xác nhận đặt lịch** hoặc nhấn **Hủy lịch** để bỏ qua.
4. Nhấn dấu **`+`** ở góc phải trên của hộp chat để bắt đầu cuộc trò chuyện mới khi hội thoại cũ quá dài.

---

### 4. Thói quen, Mục tiêu, Danh mục & Focus Mode

- **Thói quen (`/habits`)**: Tạo thói quen thực hiện hàng ngày kèm khung giờ cố định. Hệ thống tự động gửi thông báo nhắc nhở trước giờ thực hiện; mỗi ngày mới thói quen sẽ sẵn sàng để bạn tích **Đã hoàn thành** và tự cộng chuỗi ngày liên tiếp (`streak`).
- **Mục tiêu (`/goals`)**: Tạo mục tiêu **Tuần**, **Tháng**, **Năm** theo đơn vị **Phút** hoặc **Giờ**. Bắt buộc nhập **Ngày** và **Giờ hạn hoàn thành** (phải ở tương lai). Đúng ngày giờ hạn, hệ thống gửi báo cáo tổng kết tiến độ mục tiêu (đạt/còn thiếu bao nhiêu).
- **Danh mục (`/categories`)**: Tạo, xem số lượng công việc và xóa danh mục (xóa danh mục vẫn giữ lại các lịch trình thuộc danh mục đó).
- **Focus Mode (`/focus`)**: Chọn thời lượng Pomodoro `15 / 25 / 45 / 60` phút, nhấn Bắt đầu; khi kết thúc phiên sẽ tự lưu vào lịch sử tập trung.
- **Thống kê (`/statistics`)**: Xem tỷ lệ hoàn thành, phân bổ thời gian theo danh mục và biểu đồ **Ngày / Tuần / Tháng**; hỗ trợ xuất file `.csv`.

---

### 5. Kết nối Telegram & Cài đặt (`/settings`)

#### 5.1. Liên kết Telegram nhận thông báo 2 chiều
1. Vào mục **Cài đặt** → **Kết nối kênh thông báo** → chọn **Telegram** → nhấn **Kết nối ngay**.
2. Hệ thống cấp một mã riêng dạng **`DF-xxxxxx`** (mỗi tài khoản có mã riêng, hiệu lực 10 phút).
3. Nhấn mở bot Telegram (`@DailyFlowRemind_bot` hoặc bot được cấu hình) và gửi `/start DF-xxxxxx` (hoặc gửi trực tiếp `DF-xxxxxx`).
4. Sau khi liên kết, bạn có thể nhấn **Gửi thử** để nhận tin nhắn kèm biểu đồ thống kê PNG.

#### 5.2. Tương tác ngay trên Telegram
- **Nhắc nhở lịch trình & thói quen**: Trước giờ bắt đầu theo phút bạn đã cài, bot gửi tin nhắn nhắc nhở kèm nút **Đã hoàn thành** và nút **Check trên app**.
- **Giới hạn 15 phút**: Sau thời điểm bắt đầu công việc **15 phút**, nếu bạn chưa hoàn thành, nút *Đã hoàn thành* sẽ tự động ẩn đi và tin nhắn chuyển thành **`⏰ Chưa hoàn thành`** (chỉ giữ nút *Check trên app*).
- **Lệnh nhanh trong chat Telegram**:
  - `/today`: Xem danh sách lịch trình hôm nay.
  - `/tomorrow`: Xem danh sách lịch trình ngày mai.
  - Nhắn `xong` hoặc `hoàn thành`: Đánh dấu hoàn thành công việc hoặc thói quen gần nhất và tự đồng bộ lên web.

#### 5.3. Giao diện, Cỡ chữ & Tổng kết cuối ngày
- **Giao diện**: Chuyển đổi giữa chế độ **Sáng** và **Tối**.
- **Cỡ chữ**: Chọn **Nhỏ**, **Vừa**, hoặc **Lớn** (đồng bộ theo tài khoản).
- **Thông báo tổng kết ngày**: Bật công tắc và chọn giờ (ví dụ `22:00`); đúng giờ đó mỗi ngày hệ thống gửi tổng kết các công việc đã làm/chưa xong kèm biểu đồ tròn/cột lên Telegram và trong app.
- *Lưu ý*: Kênh **Zalo** và **Messenger** hiện đang ở trạng thái *Tính năng sắp ra mắt*.
- Ở cuối trang Cài đặt có các biểu tượng **Facebook** và **Zalo (`0932525650`)** để liên hệ hỗ trợ nhanh.

---

### 6. Hồ sơ cá nhân & Xóa tài khoản (`/profile`)

1. Nhấn vào thẻ tài khoản ở đầu trang Cài đặt để vào **Tài khoản & Bảo mật**.
2. **Ảnh đại diện & Tên**: Bấm vào avatar để tải ảnh mới (PNG/JPG/WEBP/GIF ≤ 500 KB) hoặc xóa ảnh; chỉnh sửa **Họ và tên** (Email được cố định, không thể thay đổi).
3. **Mật khẩu**: Đổi mật khẩu (nhập mật khẩu hiện tại, mật khẩu mới mạnh và xác nhận), hoặc tạo mật khẩu mới lần đầu nếu bạn đăng nhập bằng Google.
4. **Đăng xuất / Xóa tài khoản**: Khi chọn **Xóa tài khoản**, bạn bắt buộc phải nhập **Lý do xóa tài khoản**; sau khi xác nhận, tài khoản chuyển sang trạng thái khóa (`LOCKED`) và cần liên hệ Admin qua Zalo nếu muốn mở lại.

---

## Phần B: Dành cho Quản trị viên (Admin)

1. **Tổng quan (`/admin/dashboard`)**: Xem số liệu tài khoản hoạt động/bị khóa, tổng lịch trình, thông báo, tỷ lệ job gửi thành công, bộ lọc biểu đồ **7 ngày / 30 ngày gần đây**, thống kê kênh **Telegram / Zalo / Messenger**, và bảng **Hoạt động gần đây** (kéo ngang trên màn hình nhỏ, phân trang 10 dòng/trang).
2. **Quản lý Tài khoản (`/admin/users`)**: Tìm kiếm theo tên/email, lọc `ACTIVE` / `LOCKED`, xem lý do khóa (bao gồm lý do người dùng tự xóa tài khoản), thực hiện **Khóa** (bắt buộc nhập lý do) hoặc **Mở khóa** tài khoản.
3. **Thông báo (`/admin/notifications`)**:
   - **Gửi thông báo tới toàn bộ User**: Nhập tiêu đề, nội dung và chọn gửi kèm qua kênh đã kết nối (Telegram/...) hay chỉ trong app.
   - **Thông báo đã gửi**: Bảng lịch sử gửi phân trang **20 dòng/trang**, hỗ trợ cuộn ngang trên mobile.
   - **Thông báo đã nhận**: Nhận cảnh báo tự động khi có user mới đăng ký, thao tác lịch trình, thói quen, mục tiêu hoặc xóa tài khoản.
4. **Cấu hình Email & Google (`/admin/email-google`)**: Cập nhật Email gửi OTP/Quên mật khẩu, Mật khẩu ứng dụng Gmail (16 ký tự), Google Client ID, kèm mục hướng dẫn lấy khóa và nút **Gửi mail thử**.
5. **Hồ sơ Admin (`/admin/profile`)**: Cập nhật ảnh đại diện, tên hiển thị và đổi mật khẩu quản trị (email cố định).
