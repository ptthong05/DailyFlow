# Tài liệu Hướng dẫn Cài đặt & Vận hành cho Developer

Tài liệu này hướng dẫn lập trình viên cài đặt môi trường, cấu hình biến môi trường, khởi chạy, kiểm thử và đóng gói dự án **DailyFlow** trên máy cá nhân hoặc máy chủ.

---

## 1. Yêu cầu môi trường

| Công cụ | Phiên bản yêu cầu | Ghi chú |
| :--- | :--- | :--- |
| **Node.js** | **>= 22.13.0** (khuyến nghị Node 22 LTS hoặc 24) | Bắt buộc vì Backend dùng module built-in `node:sqlite` (`DatabaseSync`) |
| **npm** | **>= 10.x** | Đi kèm Node.js |
| **Git** | Mới nhất | Quản lý mã nguồn |
| **Hệ điều hành** | Windows / macOS / Linux | Đã kiểm chứng trên Windows (PowerShell 5.1+) và chuẩn ESM |

---

## 2. Cài đặt dự án từ mã nguồn

### Bước 1: Tải mã nguồn và cài đặt thư viện

```bash
git clone <repository-url> DailyFlow
cd DailyFlow

# Cài đặt Backend
cd backend
npm install

# Cài đặt Frontend
cd ../frontend
npm install
```

### Bước 2: Cấu hình biến môi trường Backend (`backend/.env`)

Sao chép file mẫu `backend/.env.example` thành `backend/.env`:

```bash
cd backend
cp .env.example .env
```

*(Trên Windows PowerShell: `Copy-Item .env.example .env`)*

Chi tiết các biến trong `backend/.env`:

| Biến môi trường | Mặc định | Mô tả & Cách lấy |
| :--- | :--- | :--- |
| `PORT` | `4000` | Cổng lắng nghe của Express API |
| `NODE_ENV` | `development` | `development` / `production` / `test` |
| `JWT_SECRET` | `dailyflow-dev-secret...` | Chuỗi bí mật ký Access Token (hạn `2h`) |
| `JWT_REFRESH_SECRET` | `dailyflow-dev-refresh-secret...` | Chuỗi bí mật ký Refresh Token (hạn `7d`) |
| `FRONTEND_URL` | `http://localhost:5173` | URL frontend phục vụ CORS, link đặt lại mật khẩu và nút `Check trên app` trên Telegram |
| `DB_PATH` | `./data/dailyflow.sqlite` | Đường dẫn file CSDL SQLite thật |
| `TELEGRAM_BOT_TOKEN` | *(trống)* | Token từ `@BotFather` trên Telegram (`/newbot`) |
| `TELEGRAM_BOT_USERNAME` | `DailyFlowRemind_bot` | Username bot Telegram (không có `@`) |
| `TELEGRAM_WEBHOOK_SECRET` | *(trống)* | Chuỗi bí mật nếu dùng Telegram Webhook thay cho Polling |
| `TELEGRAM_USE_POLLING` | `true` | Đặt `true` khi chạy local/máy không có HTTPS public để nhận lệnh Telegram |
| `SMTP_USER` | *(trống)* | Email Gmail gửi OTP & Quên mật khẩu (cấu hình qua `.env` hoặc trang Admin) |
| `SMTP_PASS` | *(trống)* | **Google App Password 16 ký tự** (xem mục 3.1) |
| `GOOGLE_CLIENT_ID` | *(trống)* | **Google OAuth 2.0 Client ID** (có thể cấu hình trực tiếp từ trang Admin) |
| `GEMINI_API_KEY` | *(trống)* | Tùy chọn: API key Google Gemini để nâng cao nhận diện lịch tự nhiên (nếu trống sẽ dùng parser tiếng Việt nội bộ) |
| `MESSENGER_PAGE_ACCESS_TOKEN` | *(trống)* | Tùy chọn cho kênh Messenger (hiện UI đang đánh dấu Sắp ra mắt) |
| `ZALO_OA_ACCESS_TOKEN` | *(trống)* | Tùy chọn cho kênh Zalo OA (hiện UI đang đánh dấu Sắp ra mắt) |

*(Tùy chọn cho Frontend)*: Bạn có thể đặt `VITE_API_URL` hoặc `VITE_GOOGLE_CLIENT_ID` trong `frontend/.env`, nếu bỏ trống Frontend mặc định proxy `/api` sang `http://localhost:4000` qua `frontend/vite.config.ts` và lấy `clientId` động từ `/api/auth/google-config`.

---

## 3. Hướng dẫn cấu hình dịch vụ tích hợp ngoài

### 3.1. Lấy Gmail App Password (gửi mail OTP & Quên mật khẩu)
1. Truy cập quản lý tài khoản Google → **Bảo mật (Security)**.
2. Bật **Xác minh 2 bước (2-Step Verification)**.
3. Tìm mục **Mật khẩu ứng dụng (App Passwords)**, tạo tên ứng dụng `DailyFlow`.
4. Sao chép chuỗi 16 ký tự dán vào `SMTP_PASS` trong `backend/.env` hoặc nhập trực tiếp tại trang **Admin → Cấu hình Email & Google** (`/admin/email-google`).

### 3.2. Lấy Google Client ID (Đăng nhập nhanh với Google)
1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **OAuth consent screen** (chọn External, hoàn tất thông tin Branding & thêm Test users nếu ở trạng thái Testing).
2. Vào **Clients / Credentials** → **Create OAuth client ID** → chọn **Web application**.
3. Tại **Authorized JavaScript origins**, thêm:
   - `http://localhost:5173`
   - *(và domain production của bạn nếu deploy)*
4. Sao chép **Client ID** (`*.apps.googleusercontent.com`) lưu vào **Admin → Cấu hình Email & Google** hoặc biến `GOOGLE_CLIENT_ID`.

### 3.3. Cấu hình Telegram Bot (nhắc lịch & đồng bộ 2 chiều)
1. Mở Telegram tìm **`@BotFather`**, chạy `/newbot` và đặt tên + username (kết thúc bằng `bot`).
2. Sao chép token dán vào `TELEGRAM_BOT_TOKEN` và username (bỏ `@`) dán vào `TELEGRAM_BOT_USERNAME` trong `backend/.env`.
3. Ở môi trường local, giữ `TELEGRAM_USE_POLLING=true`. Backend tự gọi `getUpdates` khi khởi động (`startTelegramPolling`).

---

## 4. Khởi chạy ở chế độ Development

Mở **2 terminal** riêng biệt:

**Terminal 1 – Backend (`http://localhost:4000`)**
```bash
cd d:\DailyFlow\backend
npm run dev
```
- Khi khởi động lần đầu (nếu bảng `profiles` rỗng), `database.ts` và `seed.ts` tự tạo file `./data/dailyflow.sqlite`, khởi tạo toàn bộ bảng, chỉ mục và tài khoản mẫu.
- Scheduler (`startScheduler`) tự động chạy mỗi **15 giây** để: cập nhật `OVERDUE`, xử lý `notification_jobs`, nhắc thói quen, tổng kết mục tiêu đến hạn, tổng kết cuối ngày và ẩn nút quá hạn sau 15 phút trên Telegram.

**Terminal 2 – Frontend (`http://localhost:5173`)**
```bash
cd d:\DailyFlow\frontend
npm run dev
```

---

## 5. Kiểm thử & Build Production

### 5.1. Kiểm tra kiểu dữ liệu & chạy test tự động (Backend)
```bash
cd d:\DailyFlow\backend
npm run typecheck
npm run build
npm test
```
- Lệnh `npm test` chạy Vitest (`tests/api.test.ts` gồm **23 test case**). Lưu ý bộ test dùng file DB riêng `data/test-dailyflow.sqlite` (được dọn sạch mỗi lần chạy test, không làm hỏng dữ liệu thật trong `dailyflow.sqlite`).

### 5.2. Kiểm tra kiểu dữ liệu & Build PWA (Frontend)
```bash
cd d:\DailyFlow\frontend
npm run typecheck
npm run build
npm run preview
```
- Kết quả build xuất ra thư mục `frontend/dist/` kèm service worker PWA (`sw.js`, `manifest.webmanifest`).

### 5.3. Chạy Production cho Backend
```bash
cd d:\DailyFlow\backend
npm run build
NODE_ENV=production npm start
```
> **Khuyến nghị khi deploy lên máy chủ:**
> 1. Thay đổi `JWT_SECRET` và `JWT_REFRESH_SECRET` thành chuỗi ngẫu nhiên mạnh.
> 2. Đặt `FRONTEND_URL` thành domain HTTPS thật (khi `FRONTEND_URL` không còn là `localhost`, nút **Check trên app** trên Telegram sẽ tự chuyển sang link URL trực tiếp tới web).
> 3. Thiết lập `TZ=Asia/Ho_Chi_Minh` trên server nếu cần đồng bộ múi giờ hệ điều hành với giờ Việt Nam.

---

## 6. Triển khai bằng Docker & Docker Compose

Dự án đi kèm sẵn [Dockerfile Backend](../../backend/Dockerfile), [Dockerfile Frontend (Nginx)](../../frontend/Dockerfile) và [docker-compose.yml](../../docker-compose.yml):

1. Tải mã nguồn về máy và tạo file `backend/.env` từ `backend/.env.example`, đặt `JWT_SECRET`, `JWT_REFRESH_SECRET` (>= 24 ký tự) và tùy chọn `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` để khởi tạo Admin lần đầu khi CSDL trống:
```bash
git clone https://github.com/ptthong05/DailyFlow.git
cd DailyFlow
cp backend/.env.example backend/.env
# (PowerShell: Copy-Item backend/.env.example backend/.env)
```
2. Chạy lệnh dựng image và khởi động container:
```bash
docker compose up -d --build
```
- **Frontend (Nginx)**: chạy tại cổng `8080` (tùy chỉnh qua `APP_PORT`), tự proxy `/api/*` sang container `backend:4000`.
- **Backend (Node 22 + SQLite)**: chạy tại cổng `4000`, dữ liệu CSDL thật lưu bền vững trong volume `dailyflow_data` (`/app/data/dailyflow.sqlite`).
- **Sao lưu DB từ Docker volume**:
```bash
docker cp dailyflow-backend:/app/data/dailyflow.sqlite ./backup-dailyflow.sqlite
```
