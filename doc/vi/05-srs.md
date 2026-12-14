# Tài liệu Đặc tả Yêu cầu Phần mềm (SRS – Software Requirements Specification)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Hệ thống** | DailyFlow |
| **Phiên bản** | 1.1.0 |
| **Kiến trúc** | React 19 SPA/PWA + Node.js/Express REST API + SQLite (`node:sqlite`) |

---

## 1. Giới thiệu & Mô tả tổng thể

Tài liệu SRS này đặc tả chi tiết các yêu cầu chức năng, lược đồ cơ sở dữ liệu, giao diện API (`/api/*`) và yêu cầu phi chức năng của hệ thống **DailyFlow** khớp với mã nguồn hiện hành tại `backend/` và `frontend/`.

---

## 2. Yêu cầu Chức năng (Functional Requirements)

### 2.1. Xác thực & Hồ sơ (`FR-AUTH`)
| Mã | Yêu cầu | Mô tả chi tiết |
| :--- | :--- | :--- |
| **FR-AUTH-01** | Gửi mã OTP đăng ký | `POST /api/auth/send-register-code`: Kiểm tra cú pháp email (`STRICT_EMAIL_REGEX`), kiểm tra email chưa tồn tại (nếu đã xóa trả `ACCOUNT_DELETED`), tạo mã 6 số hiệu lực 1 phút, gửi qua Gmail SMTP; giới hạn 5 lần liên tiếp, lần 6 trả `429 OTP_COOLDOWN` chờ 30s. |
| **FR-AUTH-02** | Đăng ký tài khoản | `POST /api/auth/register`: Bắt buộc mã OTP 6 chữ số (`/^\d{6}$/`), kiểm tra mật khẩu mạnh (`>= 8` ký tự, hoa, thường, số, ký hiệu đặc biệt), khớp `confirmPassword`, chặn `role = 'ADMIN'` (`403`), khởi tạo `user_settings`, 6 danh mục mặc định và thông báo Admin. |
| **FR-AUTH-03** | Đăng nhập & Google OAuth | `POST /api/auth/login` & `POST /api/auth/google`: Cấp JWT Access Token (`2h`) + Refresh Token (`7d`). Cho phép Google user vào app trực tiếp (`has_password = 0`), có thể thiết lập mật khẩu sau qua `POST /api/auth/setup-password`. |
| **FR-AUTH-04** | Quên & Đặt lại mật khẩu | `POST /api/auth/forgot-password`: Giới hạn 5 lần liên tiếp, lần 6 trả `429 RESET_COOLDOWN` chờ 60s; gửi email link token hiệu lực 15 phút. `POST /api/auth/reset-password`: kiểm tra mật khẩu mạnh, khớp xác nhận, đánh dấu token đã dùng (`used_at`). |
| **FR-AUTH-05** | Hồ sơ, Avatar & Xóa tài khoản | `GET/PUT /api/profile`: Không cho sửa `email`, `role`, `status`. Cho phép tải ảnh base64 (`png/jpeg/webp/gif` ≤ 500 KB) hoặc xóa ảnh. `DELETE /api/profile`: Bắt buộc nhập `reason` (3–500 ký tự), đặt `status = 'LOCKED'`, `deleted_at`, thu hồi `refresh_tokens`, hủy job đang chờ và báo Admin. |

### 2.2. Quản lý Lịch trình & Nhắc nhở (`FR-SCHED`)
| Mã | Yêu cầu | Mô tả chi tiết |
| :--- | :--- | :--- |
| **FR-SCHED-01** | Tạo lịch & Lịch lặp | `POST /api/schedules`: Tạo `schedules`, `recurrence_rules` (`DAILY`, `WEEKLY`, `MONTHLY`), sinh `schedule_occurrences`, lưu `reminders` và tạo `notification_jobs`. Chặn ngày quá khứ (`< today`). |
| **FR-SCHED-02** | Kiểm tra trùng lịch | `POST /api/schedules/check-conflict`: Phát hiện các lịch khác không phải `all_day` có giao thời gian, trả danh sách trùng và tính `nextAvailableStartAt` (`end + 1 phút`). |
| **FR-SCHED-03** | Cập nhật & Dời lịch | `PUT /api/schedules/:id`: Đồng bộ cập nhật bảng `schedules` và `schedule_occurrences` cho lịch đơn; chặn đổi giờ hàng loạt trên lịch lặp (`400`). `PATCH /api/occurrences/:id/reschedule`: Đổi giờ riêng cho 1 buổi của lịch lặp lại. Chặn sửa lịch `COMPLETED`/`OVERDUE`. |
| **FR-SCHED-04** | Đánh dấu trạng thái | `PATCH /api/occurrences/:id/status`: Chặn hoàn thành trước ngày thực hiện (`occDate > today`). Khi `COMPLETED`: chuyển pending jobs sang `SKIPPED`, resolve action notifications và cập nhật tin nhắn Telegram. |
| **FR-SCHED-05** | Nhân bản & Xóa mềm | `POST /api/schedules/:id/duplicate`: Nhân bản sang ngày +1. `DELETE /api/schedules/:id`: Đặt `deleted_at`, bỏ qua pending jobs, gọi `bumpUserSync`. |
| **FR-SCHED-06** | CRUD Nhắc nhở | `POST/PUT/DELETE /api/reminders`: Đồng bộ tạo/cập nhật/hủy `notification_jobs` tương ứng cho các occurrence đang hoạt động. |

### 2.3. Trợ lý AI (`FR-AI`)
| Mã | Yêu cầu | Mô tả chi tiết |
| :--- | :--- | :--- |
| **FR-AI-01** | Phân tích câu tự nhiên | `POST /api/ai/parse-schedule`: Nhận câu tiếng Việt (hỗ trợ giờ `5 am`, `6h30p am`, `14:00 - 16:30`, `ngày 14/12`, `hôm nay`, `ngày mai`), gọi Gemini (nếu có key) hoặc parser nội bộ, trả về `proposal`, `conflicts` và `nextAvailableStartAt` (không tự lưu). |
| **FR-AI-02** | Gợi ý khung giờ trống | `POST /api/ai/suggest-schedule`: Quét khoảng `07:00 – 22:00` trong ngày, trả tối đa 5 khung giờ trống (`>= 30 phút`). |

### 2.4. Danh mục, Thói quen, Mục tiêu & Focus (`FR-EXT`)
- **Danh mục (`FR-CAT`)**: `GET/POST/PUT/DELETE /api/categories` — xóa danh mục đặt `schedules.category_id = NULL`.
- **Thói quen (`FR-HABIT`)**: `GET/POST/DELETE /api/habits`, `POST /api/habits/:id/check-in` — thói quen hàng ngày theo `habit_time`, tính `streak` theo chuỗi ngày liên tiếp, nhắc nhở trước giờ qua Scheduler.
- **Mục tiêu (`FR-GOAL`)**: `GET/POST/PATCH/DELETE /api/goals` — mục tiêu `WEEKLY`, `MONTHLY`, `YEARLY` (hỗ trợ đơn vị `MINUTE`/`HOUR` quy đổi ra phút), bắt buộc `target_date` & `target_time` ở tương lai, tự gửi báo cáo khi đến hạn.
- **Focus Mode (`FR-FOCUS`)**: `GET/POST /api/focus-sessions` — lưu phiên Pomodoro (`60–7200` giây), kiểm tra quyền sở hữu `occurrence_id` nếu đính kèm.

### 2.5. Thông báo, Telegram & Thống kê (`FR-NOTIF`, `FR-TG`, `FR-STAT`, `FR-SET`)
- **Thông báo (`FR-NOTIF`)**: `GET /api/notifications`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read`.
- **Telegram (`FR-TG`)**: Tạo mã `DF-xxxxxx` (`POST /api/integrations/telegram/connect`), xử lý `/start DF-xxxxxx`, `/today`, `/tomorrow`, `"xong"`, callback `complete:<occId>`, `complete_habit:<habitId>:<date>`, tự động hết hạn nút sau 15 phút (`processExpiredActionButtons`), đính kèm biểu đồ PNG từ `chartService.ts`.
- **Thống kê (`FR-STAT`)**: `GET /api/statistics/daily|weekly|monthly` trả tổng hợp `totalValid`, `completed`, `pending`, `overdue`, `completionRate`, `byCategory`, `dailyBreakdown`.
- **Cài đặt (`FR-SET`)**: `GET/PUT /api/settings` quản lý `theme`, `font_size` (`SMALL`/`NORMAL`/`LARGE`), `timezone` (kiểm tra hợp lệ IANA), `daily_summary_enabled`, `daily_summary_time`, `default_reminder`.

### 2.6. Quản trị Admin (`FR-ADM`)
- `GET /api/admin/dashboard`: KPI tổng hợp, series tăng trưởng 7/30 ngày, thống kê kênh `TELEGRAM`/`ZALO`/`MESSENGER`, `audit_logs` phân trang.
- `GET /api/admin/users`, `PATCH /api/admin/users/:id/lock`, `PATCH /api/admin/users/:id/unlock`.
- `GET /api/admin/notifications`, `GET /api/admin/notifications/sent`, `POST /api/admin/notifications/broadcast`, `PATCH /api/admin/notifications/read-all`, `PATCH /api/admin/notifications/:id/read`.
- `GET/PUT /api/admin/mail-settings`, `POST /api/admin/mail-settings/test`.

---

## 3. Lược đồ Cơ sở dữ liệu (SQLite – `database.ts`)

```mermaid
erDiagram
  profiles ||--o{ categories : owns
  profiles ||--o{ schedules : owns
  profiles ||--o{ habits : tracks
  profiles ||--o{ goals : sets
  profiles ||--o{ notifications : receives
  profiles ||--o| user_settings : configures
  profiles ||--o{ user_integrations : links
  schedules ||--o| recurrence_rules : repeats
  schedules ||--o{ schedule_occurrences : generates
  schedules ||--o{ reminders : has
  schedule_occurrences ||--o{ notification_jobs : queues
  reminders ||--o{ notification_jobs : triggers
  habits ||--o{ habit_logs : logs
```

Danh sách đầy đủ **24 bảng** trong `dailyflow.sqlite`:
`profiles`, `email_verification_codes`, `refresh_tokens`, `password_reset_tokens`, `categories`, `schedules`, `recurrence_rules`, `schedule_occurrences`, `reminders`, `notification_jobs`, `notifications`, `user_integrations`, `integration_link_tokens`, `push_subscriptions`, `user_settings`, `schedule_templates`, `template_items`, `habits`, `habit_logs`, `goals`, `focus_sessions`, `system_settings`, `scheduler_logs`, `audit_logs`.

---

## 4. Yêu cầu Phi chức năng (Non-Functional Requirements)

1. **Bảo mật (`NFR-SEC`)**:
   - Mật khẩu băm bằng `bcryptjs` (`cost = 10`); OTP, reset token và link token băm SHA-256 trước khi lưu DB.
   - HTTP headers bảo vệ bằng `helmet()`, rate limit API chung `300 req/phút/IP`, phân quyền RBAC chặt chẽ tại middleware `authenticate` và `requireRole`.
   - Ngăn chặn IDOR bằng cách luôn lọc theo `user_id = req.user.id` ở mọi truy vấn nghiệp vụ User.
2. **Độ tin cậy & Đồng bộ (`NFR-REL`)**:
   - SQLite bật `WAL` và `PRAGMA foreign_keys = ON`.
   - `notification_jobs` khóa xử lý theo `locked_until`, cơ chế `idempotency_key` duy nhất và thử lại theo `max_notification_retries`.
   - Polling `/api/schedules/sync-version` kết hợp `initialBootVersion = Date.now()` đảm bảo Web không bị mất đồng bộ sau khi restart backend.
3. **Khả năng mở rộng & Tương thích (`NFR-COMP`)**:
   - Giao diện responsive Tailwind CSS cho Desktop và Mobile, đóng gói PWA cài đặt trực tiếp trên trình duyệt (`/install`).
