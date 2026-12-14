# Mô tả Dự án DailyFlow

## 1. Giới thiệu chung

**DailyFlow** là nền tảng web (hỗ trợ **PWA – Progressive Web App**) giúp quản lý lịch trình cá nhân thông minh, theo dõi thói quen hàng ngày, quản lý mục tiêu Tuần/Tháng/Năm, tập trung Pomodoro và gửi thông báo nhắc nhở tự động đa kênh (trong ứng dụng và Telegram hai chiều).

Hệ thống hỗ trợ đầy đủ cả giao diện **Desktop** lẫn **Mobile**, kèm **Trợ lý AI tạo lịch nhanh** (bằng ngôn ngữ tự nhiên tiếng Việt) và cổng quản trị **Admin Portal** tách biệt theo mô hình phân quyền RBAC (`USER`, `ADMIN`).

---

## 2. Kiến trúc hệ thống

DailyFlow được tổ chức theo mô hình **Client–Server độc lập** gồm 2 phân hệ chính:

```mermaid
flowchart LR
  User["Người dùng / Admin (Web & PWA)"] -->|HTTPS / REST JSON| FE["Frontend (React 19 + Vite + Tailwind + Zustand)"]
  FE -->|Proxy /api| BE["Backend (Node.js + Express 4 + TypeScript)"]
  BE -->|node:sqlite WAL| DB[("SQLite Database (dailyflow.sqlite)")]
  BE -->|Scheduler 15s + Polling| TG["Telegram Bot API + Biểu đồ PNG (@resvg/resvg-js)"]
  BE -->|Nodemailer SMTP| Mail["Gmail SMTP (OTP Đăng ký & Quên mật khẩu)"]
  FE -->|Google Identity Services| Google["Google OAuth 2.0"]
  BE -->|Tùy chọn Gemini| AI["Google Gemini / Bộ phân tích tiếng Việt"]
```

### Luồng đồng bộ thời gian thực (2 chiều)
- Mọi thao tác thay đổi dữ liệu (lịch trình, nhắc nhở, thói quen, mục tiêu, danh mục, cài đặt, thông báo broadcast từ Admin, xử lý quá hạn từ Scheduler, hoàn thành trên Telegram) đều tăng bộ đếm `bumpUserSync(userId)` ở backend (`syncService.ts`).
- Giao diện người dùng (`UserLayout.tsx`) kiểm tra `/api/schedules/sync-version` định kỳ mỗi **3 giây** và kích hoạt `refreshTick`, giúp Dashboard, Lịch, Thống kê, Thông báo, Thói quen, Mục tiêu và Cài đặt tự động đồng bộ không cần tải lại trang.
- Khi người dùng hoàn thành công việc trên web hoặc nhắn `"xong"` / `"hoàn thành"` trên Telegram, tin nhắn Telegram gốc sẽ tự động được cập nhật thành `✅ Đã hoàn thành` và ẩn nút bấm hoàn thành.

---

## 3. Công nghệ sử dụng

| Thành phần | Công nghệ & Thư viện chính |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 3, Zustand 5, React Router v7, Lucide Icons, Vite PWA (`vite-plugin-pwa`) |
| **Backend** | Node.js (>= 22, dùng `node:sqlite`), Express 4, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| **Cơ sở dữ liệu** | SQLite (`DatabaseSync`, chế độ `WAL` và bật `PRAGMA foreign_keys = ON`) |
| **Email & Xác thực** | Nodemailer (SMTP Gmail với App Password), Google OAuth (`userinfo` / ID token) |
| **Thông báo & Đồ họa** | Telegram Bot API (Long Polling & Webhook), `@resvg/resvg-js` (render SVG thành PNG biểu đồ thống kê gửi Telegram) |
| **Kiểm thử** | Vitest (`tests/api.test.ts` với 23 test case tích hợp API + SQLite) |

---

## 4. Cấu trúc thư mục dự án

```text
DailyFlow/
├── backend/
│   ├── data/                  # Chứa CSDL thật dailyflow.sqlite
│   ├── src/
│   │   ├── config/env.ts      # Biến môi trường & cấu hình mặc định
│   │   ├── db/
│   │   │   ├── database.ts    # Khởi tạo schema & migration SQLite
│   │   │   └── seed.ts        # Dữ liệu mẫu ban đầu khi DB trống
│   │   ├── middleware/        # auth.ts, errorHandler.ts, adminActivityNotifier.ts
│   │   ├── routes/            # auth, schedule, category, notification, integration, statsSettings, extensions, admin
│   │   ├── services/          # schedulerService, notificationService, chartService, mailService, scheduleService, syncService, telegramPollingService
│   │   ├── utils/             # crypto.ts, date.ts
│   │   ├── app.ts             # Khởi tạo Express app & rate limit
│   │   └── server.ts          # Entry point: DB, HTTP server, Scheduler, Telegram Polling
│   ├── tests/api.test.ts      # Bộ kiểm thử API tổng hợp
│   ├── .env.example           # Mẫu cấu hình môi trường
│   └── package.json
├── frontend/
│   ├── public/                # icon.svg, logo-512.png
│   ├── src/
│   │   ├── components/        # PasswordInput, ScheduleFormModal, QuickScheduleChatWidget, ToastContainer, UserAvatar
│   │   ├── layouts/           # AuthLayout, UserLayout, AdminLayout
│   │   ├── pages/
│   │   │   ├── public/        # Landing, Login, Register, ForgotPassword, ResetPassword, SetupPassword
│   │   │   ├── user/          # Dashboard, Calendar, Schedules, Categories, Habits, Goals, Focus, Assistant, Statistics, Notifications, Settings, Profile, Install
│   │   │   └── admin/         # AdminDashboard, AdminUsers, AdminEmailSettings, AdminNotifications, AdminProfile
│   │   ├── routes/            # ProtectedRoute, RoleRoute
│   │   ├── services/api.ts    # Fetch wrapper + auto refresh token + xử lý ACCOUNT_LOCKED
│   │   ├── stores/            # authStore (Zustand), uiStore
│   │   ├── utils/validation.ts# Kiểm tra mật khẩu mạnh & cú pháp email chuẩn
│   │   └── App.tsx
│   └── package.json
└── doc/
    ├── vi/                    # Bộ tài liệu tiếng Việt
    └── en/                    # Bộ tài liệu tiếng Anh
```

---

## 5. Các phân hệ tính năng chính

### Phân hệ Người dùng (`USER`)
1. **Xác thực & Tài khoản**: Đăng ký kèm mã OTP 6 số gửi qua email (hiệu lực 1 phút, giới hạn 5 lần gửi liên tiếp), Đăng nhập truyền thống hoặc Đăng nhập nhanh bằng Google, Quên mật khẩu (link đặt lại 15 phút, giới hạn 5 lần), kiểm tra mật khẩu mạnh (8+ ký tự, chữ hoa, thường, số, ký hiệu đặc biệt), đổi avatar, đổi mật khẩu và xóa tài khoản kèm lý do.
2. **Quản lý Lịch trình & Lịch biểu**: Tạo lịch 1 lần hoặc lặp lại (`DAILY`, `WEEKLY`, `MONTHLY`), chế độ Ngày/Tuần/Tháng, phát hiện xung đột thời gian và gợi ý khung giờ kế tiếp, chặn đánh dấu hoàn thành trước ngày thực hiện, khóa chỉnh sửa công việc đã hoàn thành/quá hạn.
3. **Trợ lý AI tạo lịch**: Nhập câu tự nhiên tiếng Việt (ví dụ: *"tạo lịch học tiếng anh lúc 5 am - 9 am ngày 14/12"*), phân tích tiêu đề/giờ/ngày bằng Gemini hoặc bộ parser nội bộ, kiểm tra trùng giờ và cho phép chỉnh sửa trước khi lưu. Có widget chat nổi góc phải trên cả Desktop và Mobile.
4. **Thói quen & Mục tiêu**:
   - **Thói quen hàng ngày**: Nhắc nhở trước giờ cố định, tích hoàn thành theo ngày, tính chuỗi ngày liên tiếp (`streak`).
   - **Mục tiêu Tuần/Tháng/Năm**: Tính theo phút hoặc giờ, bắt buộc ngày & giờ hạn hoàn thành, tự động gửi báo cáo tổng kết kèm biểu đồ đúng thời điểm hạn.
5. **Focus Mode (Pomodoro) & Danh mục**: Bộ đếm tập trung (15/25/45/60 phút) lưu lịch sử phiên; quản lý danh mục màu sắc riêng.
6. **Thống kê & Cài đặt**: Thống kê theo Ngày/Tuần/Tháng, xuất CSV; đổi giao diện Sáng/Tối, cỡ chữ Nhỏ/Vừa/Lớn, bật báo cáo tổng kết cuối ngày theo giờ cài đặt, liên kết Telegram bằng mã `DF-xxxxxx`.

### Phân hệ Quản trị (`ADMIN`)
1. **Tổng quan hệ thống (Admin Dashboard)**: Thống kê số lượng tài khoản, lịch trình, thông báo, tỷ lệ gửi job thành công, biểu đồ tăng trưởng 7/30 ngày, phân bố kênh gửi (`Telegram`, `Zalo`, `Messenger`) và nhật ký hoạt động phân trang.
2. **Quản lý Tài khoản**: Tìm kiếm, lọc trạng thái `ACTIVE`/`LOCKED`, xem lý do tài khoản tự xóa hoặc khóa/mở khóa người dùng kèm lý do bắt buộc.
3. **Thông báo Admin**: Gửi thông báo toàn hệ thống (trong app và tùy chọn qua kênh đã liên kết), xem bảng thông báo đã gửi (phân trang 20 dòng) và hộp thư thông báo tự động khi người dùng đăng ký, tạo/sửa lịch, xóa tài khoản...
4. **Cấu hình Email & Google**: Quản lý Email gửi OTP/Quên mật khẩu, Gmail App Password, Google Client ID và gửi email thử nghiệm trực tiếp từ giao diện Admin.

---

## 6. Trạng thái các kênh tích hợp

| Kênh | Trạng thái hiện tại | Ghi chú |
| :--- | :--- | :--- |
| **In-App** | Hoạt động đầy đủ | Lưu DB `notifications`, chuông & trang thông báo |
| **Email (Gmail SMTP)** | Hoạt động đầy đủ | Gửi mã OTP đăng ký & link đặt lại mật khẩu kèm logo & liên hệ hỗ trợ |
| **Telegram Bot** | Hoạt động đầy đủ | Kết nối 2 chiều (`DF-xxxxxx`), nhắc việc, biểu đồ PNG, nút `Đã hoàn thành` (hết hạn sau 15 phút), nút `Check trên app`, lệnh `/today`, `/tomorrow`, `"xong"` |
| **Facebook Messenger & Zalo OA** | Sắp ra mắt (UI) | Backend đã chuẩn bị route webhook/connect; UI hiển thị *"Tính năng sắp ra mắt"* |
| **Web Push** | Chưa kích hoạt | Chưa cấu hình khóa VAPID và đăng ký `pushManager` phía trình duyệt |
