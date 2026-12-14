# Tài liệu Yêu cầu Nghiệp vụ (BRD – Business Requirements Document)

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Tên dự án** | DailyFlow – Nền tảng Quản lý Lịch trình Cá nhân Thông minh |
| **Phiên bản** | 1.1.0 |
| **Đối tượng sử dụng** | Người dùng cá nhân (`USER`) & Quản trị viên hệ thống (`ADMIN`) |

---

## 1. Bối cảnh & Bài toán nghiệp vụ

Người dùng cá nhân (sinh viên, nhân viên văn phòng, freelancer) thường quản lý công việc rời rạc giữa ghi chú tay, lịch điện thoại và tin nhắn tự nhắc. Điều này dẫn đến:
1. Quên giờ thực hiện hoặc trùng lịch giữa các công việc trong ngày.
2. Không có công cụ liên kết thống nhất giữa **lịch trình theo giờ**, **thói quen hàng ngày**, **mục tiêu dài hạn (Tuần/Tháng/Năm)** và **thời gian tập trung (Pomodoro)**.
3. Bỏ qua thông báo nếu chỉ hiển thị trong trình duyệt mà không đẩy sang kênh nhắn tin quen thuộc như **Telegram** kèm thao tác xác nhận nhanh.
4. Thiếu kênh quản trị tập trung để kiểm soát tài khoản vi phạm, cấu hình dịch vụ email/OAuth và gửi thông báo toàn hệ thống.

**DailyFlow** giải quyết các vấn đề trên bằng một hệ thống thống nhất, đồng bộ thời gian thực giữa Web/PWA và Telegram.

---

## 2. Mục tiêu kinh doanh (Business Objectives)

- **BO-01**: Cung cấp không gian lập lịch thông minh với nhập liệu nhanh bằng tiếng Việt tự nhiên (AI/NLP) và tự động chống trùng lịch.
- **BO-02**: Nâng cao tỷ lệ hoàn thành công việc thông qua nhắc nhở đa tầng (trước giờ bắt đầu, đếm ngược giới hạn 15 phút, tổng kết cuối ngày và tổng kết mục tiêu đến hạn kèm biểu đồ trực quan).
- **BO-03**: Đảm bảo tính trung thực dữ liệu cá nhân (không cho tạo lịch quá khứ, không cho tích hoàn thành trước ngày thực hiện, khóa sửa công việc đã xong/quá hạn).
- **BO-04**: Cung cấp cổng quản trị an toàn, tôn trọng quyền riêng tư (Admin chỉ xem số liệu tổng hợp và nhật ký hoạt động, không xem nội dung lịch trình cá nhân của User).

---

## 3. Các bên liên quan & Phân quyền (Stakeholders & Roles)

| Vai trò | Quyền hạn & Trách nhiệm chính |
| :--- | :--- |
| **Khách (Guest)** | Xem trang giới thiệu (`/`), Đăng ký tài khoản (xác thực OTP email), Đăng nhập (Email/Google), Khôi phục mật khẩu |
| **Người dùng (`USER`)** | Quản lý lịch trình, danh mục, thói quen, mục tiêu, Pomodoro, Trợ lý AI, thống kê, thông báo, liên kết Telegram, cài đặt giao diện & hồ sơ cá nhân |
| **Quản trị viên (`ADMIN`)** | Xem Admin Dashboard tổng hợp, quản lý khóa/mở khóa tài khoản User, gửi thông báo toàn hệ thống, xem thông báo sự kiện hệ thống, cấu hình Gmail SMTP & Google Client ID |

---

## 4. Phạm vi dự án (Scope)

### Trong phạm vi (In-Scope – Đã triển khai hoàn chỉnh)
- Xác thực Email + OTP 6 số, Google OAuth 2.0, Quên mật khẩu qua email, kiểm soát mật khẩu mạnh.
- Quản lý lịch trình 1 lần & lặp lại (`DAILY`, `WEEKLY`, `MONTHLY`), chống xung đột lịch, nhân bản lịch.
- Trợ lý AI tiếng Việt (cố định quy tắc chỉ đề xuất, chỉ lưu khi User xác nhận).
- Thói quen hàng ngày (kèm giờ nhắc & streak), Mục tiêu Tuần/Tháng/Năm (đơn vị phút/giờ, deadline ngày + giờ), Focus Mode (Pomodoro), Danh mục, Thống kê & Xuất CSV.
- Thông báo In-App + Telegram Bot 2 chiều (nhắc việc, biểu đồ PNG, nút `Đã hoàn thành` hết hạn sau 15 phút, nút `Check trên app`, lệnh text `/today`, `/tomorrow`, `"xong"`).
- Cổng Admin (Dashboard 7/30 ngày, Quản lý tài khoản, Gửi & nhận thông báo, Cấu hình Email & Google).

### Ngoài phạm vi / Đang mở rộng (Phase tiếp theo)
- **Zalo OA & Facebook Messenger**: Đã có endpoint khung phía backend; giao diện người dùng chủ động gắn nhãn *"Tính năng sắp ra mắt"*.
- **Web Push Browser**: Cần bổ sung cặp khóa VAPID và Service Worker push subscription ở giai đoạn triển khai hạ tầng domain HTTPS.

---

## 5. Quy tắc nghiệp vụ cốt lõi (Business Rules)

| Mã quy tắc | Mô tả quy tắc nghiệp vụ |
| :--- | :--- |
| **BR-01 (Phân tách vai trò & Quyền riêng tư)** | Đăng ký công khai luôn gán `role = 'USER'`, từ chối mọi yêu cầu tự nâng quyền `ADMIN` (`403`). Admin bị chặn truy cập các API lịch trình riêng tư của User (`403`). |
| **BR-02 (An toàn mật khẩu & Xác thực)** | Mật khẩu tạo/đổi mới phải tối thiểu 8 ký tự gồm chữ hoa, chữ thường, chữ số và ký hiệu đặc biệt. OTP đăng ký chỉ gồm 6 chữ số, hiệu lực 1 phút, giới hạn 5 lần liên tiếp (lần 6 chờ 30s). Quên mật khẩu giới hạn 5 lần liên tiếp (lần 6 chờ 60s), token đặt lại hiệu lực 15 phút dùng 1 lần. |
| **BR-03 (Chống trùng lịch trình)** | Lịch trình không phải `all_day` không được phép lưu nếu trùng khoảng `[start_at, end_at]` với công việc đang có; hệ thống trả về danh sách trùng (`409`) và gợi ý mốc giờ trống kế tiếp. |
| **BR-04 (Ràng buộc thời gian tạo & hoàn thành)** | Không tạo lịch trình cho ngày quá khứ (chỉ hôm nay trở đi). Không cho đánh dấu `COMPLETED` trước ngày thực hiện (`occDate > today`). Công việc `COMPLETED` hoặc `OVERDUE` không cho sửa nội dung/giờ. |
| **BR-05 (Hạn nút bấm Telegram 15 phút)** | Nút `Đã hoàn thành` trên Telegram chỉ hợp lệ trong vòng **15 phút** kể từ giờ bắt đầu công việc/thói quen. Quá 15 phút nếu chưa làm, hệ thống tự ẩn nút hoàn thành và ghi `⏰ Chưa hoàn thành`. Nếu đã hoàn thành trên Web trước đó, giữ nguyên `✅ Đã hoàn thành`. |
| **BR-06 (Quy tắc trợ lý AI)** | Trợ lý AI không bao giờ tự động ghi vào CSDL; luôn trả về bản nháp (`proposal`) kèm kết quả kiểm tra trùng lịch để người dùng xác nhận. |
| **BR-07 (Mục tiêu & Báo cáo đến hạn)** | Mục tiêu Tuần/Tháng/Năm bắt buộc có ngày và giờ hạn hoàn thành ở tương lai. Đúng hạn, Scheduler tự động gửi báo cáo tổng kết tiến độ một lần duy nhất (`summary_sent_at`). |
| **BR-08 (Khóa / Xóa tài khoản & Phiên)** | Khi User tự xóa (bắt buộc nhập lý do) hoặc bị Admin khóa (bắt buộc nhập lý do), trạng thái chuyển thành `LOCKED`, thu hồi toàn bộ `refresh_tokens`, hủy các `notification_jobs` đang chờ và chặn tương tác từ Telegram. Tài khoản đã xóa đăng nhập/đăng ký lại sẽ nhận thông báo liên hệ Admin qua Zalo `0932525650`. |
| **BR-09 (Đồng bộ tức thời)** | Mọi thay đổi trạng thái ở bất kỳ màn hình hoặc kênh Telegram nào phải cập nhật đồng bộ hai chiều giữa Web và Telegram thông qua `sync-version` và `editTelegramMessage`. |

---

## 6. Tiêu chí nghiệm thu & KPI chất lượng

1. **Tính toàn vẹn dữ liệu**: 100% thao tác CRUD và đồng bộ lưu vào SQLite với ràng buộc khóa ngoại (`PRAGMA foreign_key_check` = 0 lỗi).
2. **Độ trễ đồng bộ Web ↔ Telegram**: Người dùng thấy trạng thái công việc/thông báo cập nhật trên Web trong vòng ≤ 3–5 giây sau khi thao tác trên Telegram.
3. **Độ tin cậy gửi nhắc việc**: Scheduler quét mỗi 15 giây, đảm bảo idempotency (`idempotency_key`), không gửi trùng thông báo tổng kết ngày hoặc báo cáo mục tiêu.
4. **Kiểm thử tự động**: Toàn bộ bộ test tích hợp backend (`vitest`) và kiểm tra kiểu TypeScript (`tsc --noEmit`) cả hai phía phải đạt 100%.
