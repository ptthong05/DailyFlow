# DailyFlow – Hệ thống quản lý lịch trình cá nhân thông minh

Dự án được tổ chức thành 2 phân hệ độc lập theo kiến trúc **Frontend (React 19 + Vite + TypeScript + Tailwind CSS + PWA)** và **Backend (Node.js + Express + TypeScript + SQLite)**:

- `backend/`: Node.js (>= 22, dùng `node:sqlite` chế độ `WAL`) REST API, xác thực JWT + Email OTP + Google OAuth 2.0 + RBAC (`ADMIN`, `USER`), Schedule & Recurrence Engine, Scheduler định kỳ mỗi **15 giây**, Notification Service (In-App, Gmail SMTP, Telegram Bot 2 chiều kèm biểu đồ PNG từ `@resvg/resvg-js`, cùng khung mở rộng Messenger/Zalo), và bộ kiểm thử tích hợp Vitest (`23` test cases).
- `frontend/`: React 19 + TypeScript + Tailwind CSS + Zustand + PWA, giao diện **User** (Dashboard, Lịch Ngày/Tuần/Tháng, Quản lý lịch trình, Trợ lý AI & chat widget góc phải, Thói quen hàng ngày, Mục tiêu Tuần/Tháng/Năm, Focus Mode Pomodoro, Danh mục, Thống kê & xuất CSV, Thông báo, Cài đặt giao diện/cỡ chữ/Telegram & Hồ sơ) và giao diện **Admin** (Tổng quan 7/30 ngày, Quản lý khóa/mở khóa tài khoản, Thông báo gửi/nhận, Cấu hình Email & Google Client ID, Hồ sơ Admin).
- `doc/`: Bộ tài liệu đầy đủ song ngữ **Tiếng Việt (`doc/vi/`)** và **Tiếng Anh (`doc/en/`)** (Mô tả dự án, Hướng dẫn người dùng cuối, Hướng dẫn cài đặt cho Dev, BRD, SRS). Xem [doc/README.md](./doc/README.md).

## Chạy thử trên máy cá nhân (Yêu cầu Node.js >= 22)

### 1. Backend (Node.js)
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Backend mặc định chạy tại `http://localhost:4000` và tự động khởi tạo CSDL SQLite thật tại `backend/data/dailyflow.sqlite` cùng dữ liệu mẫu nếu bảng `profiles` còn trống.

### 2. Frontend (React)
```bash
cd frontend
npm install
npm run dev
```
Frontend chạy tại `http://localhost:5173` (tự động proxy `/api` sang `http://localhost:4000`).

### 3. Chạy bằng Docker Compose (Tải từ GitHub & Deploy Server)
1. Tải mã nguồn về máy và cấu hình `backend/.env`:
```bash
git clone https://github.com/ptthong05/DailyFlow.git
cd DailyFlow
cp backend/.env.example backend/.env
# Windows PowerShell: Copy-Item backend/.env.example backend/.env
```
2. Mở `backend/.env`, đặt `NODE_ENV=production`, đổi `JWT_SECRET` và `JWT_REFRESH_SECRET` thành chuỗi ngẫu nhiên mạnh (>= 24 ký tự), và điền `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` (nếu khởi tạo CSDL mới lần đầu).
3. Khởi chạy toàn bộ stack (Backend + Nginx Frontend + Volume SQLite `dailyflow_data`):
```bash
docker compose up -d --build
```
- Ứng dụng truy cập tại `http://localhost:8080` (Nginx tự proxy `/api/*` sang `backend:4000`).
- Kiểm tra trạng thái container: `docker compose ps` | Xem log: `docker compose logs -f`.

## Kiểm thử & Build

```bash
# Backend
cd backend && npm run typecheck && npm run build && npm test

# Frontend
cd frontend && npm run typecheck && npm run build
```
