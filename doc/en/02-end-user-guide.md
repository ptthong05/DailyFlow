# DailyFlow End-User & Admin Guide

Welcome to **DailyFlow** – your smart personal schedule, habit, goal, and reminder platform. This guide covers all workflows for both **End Users (`USER`)** and **Administrators (`ADMIN`)**.

---

## Part A: End-User Guide (`USER`)

### 1. Registration, Login & Password Security

#### 1.1. Creating an Account (`/register`)
1. Enter your **Full Name** (minimum 2 characters).
2. Enter a valid **Email** address (e.g., `name@gmail.com`).
3. Click **Gửi mã** (Send Code) next to the Email field:
   - A **6-digit verification code** is emailed to you (valid for **1 minute**).
   - You can request up to **5 codes consecutively**; the 6th request requires a **30-second** wait.
4. Enter the 6 digits into **Mã xác nhận email** (digits only).
5. Enter a **Password** meeting all 5 strength requirements:
   - Minimum 8 characters
   - At least 1 uppercase letter (`A-Z`)
   - At least 1 lowercase letter (`a-z`)
   - At least 1 digit (`0-9`)
   - At least 1 special character (`!@#$...`)
6. Re-enter the password in **Xác nhận mật khẩu** (click the eye icon in any password field to show/hide text).
7. Click **Đăng ký**. Once created, you will be redirected to the Login page.

#### 1.2. Signing In (`/login`)
- **Email & Password**: Enter your credentials and sign in.
- **Sign in with Google**: Click the Google Sign-In button to select your Google account and enter the app immediately (you can optionally set a local password later under **Profile & Security**).
- *Note*: If an account has been deleted or locked, the login screen displays a notice with a direct Zalo support link (`0932525650`) to request reactivation.

#### 1.3. Forgot Password (`/forgot-password`)
1. Click **Quên mật khẩu?** on the Login page.
2. Enter your registered email and click **Gửi yêu cầu** (up to 5 consecutive requests; the 6th requires waiting **1 minute**).
3. Open the reset email and click **ĐẶT LẠI MẬT KHẨU** (link valid for **15 minutes**, single-use).
4. Enter a new strong password and confirm it, then submit.

---

### 2. Dashboard & Schedule Management

#### 2.1. Today's Dashboard (`/dashboard`)
- Displays total tasks, completed, pending, overdue counts, and daily completion rate.
- Switch dates quickly, check in daily habits, and toggle task completion.
- **Completion Guard**: You cannot mark future tasks as completed before their scheduled date.

#### 2.2. Calendar (`/calendar`) & Schedule List (`/schedules`)
- Switch between **Day**, **Week**, and **Month** views (Day view timeline extends to **23:00**).
- Click **+ Thêm lịch trình** (or the **+** quick button):
  - Only **today or future dates** are permitted.
  - Overlapping time slots trigger a conflict warning, suggest the next available start time, and **hide the Confirm button** until the conflict is resolved.
  - Select an existing category or type a new category name inline.
  - Pick reminder lead times (`5 / 10 / 15 / 30` minutes) and channels (`In-App`, `Telegram`).
  - Optionally enable recurrence (`Daily`, `Weekly`, `Monthly`).
- **Locked Items**: Completed or overdue tasks have their form fields dimmed/disabled to preserve history. Use **Duplicate** to copy a schedule to the next day.

---

### 3. AI Quick-Schedule Assistant

Use the **Trợ lý AI** page (`/assistant`) or open the **floating chat widget at the bottom-right corner** (available on Desktop and Mobile):
1. Type a natural prompt following the format `"Title" lúc "time" ngày "date"`, for example:
   - `Tạo lịch học tiếng Anh lúc 5 am - 9 am ngày 14/12`
   - `Chạy bộ lúc 6h30p am ngày mai`
2. The assistant extracts title, start/end times, and date, and checks conflicts automatically.
3. Review or edit fields inline inside the proposal card, then click **Xác nhận đặt lịch** or **Hủy lịch**.
4. Click **`+`** at the top-right of the chat widget to start a fresh conversation.

---

### 4. Habits, Goals, Categories & Focus Mode

- **Habits (`/habits`)**: Create daily habits with a fixed time. DailyFlow dispatches pre-reminders before the habit time and resets daily check-ins each new day while tracking consecutive streaks.
- **Goals (`/goals`)**: Create **Weekly**, **Monthly**, or **Yearly** goals measured in **Minutes** or **Hours** with a mandatory future deadline **date + time**. When the deadline arrives, a progress summary is sent automatically.
- **Categories (`/categories`)**: Create or delete categories (deleting a category keeps existing schedules intact).
- **Focus Mode (`/focus`)**: Run `15 / 25 / 45 / 60`-minute Pomodoro timers; completed sessions are saved automatically to your history.
- **Statistics (`/statistics`)**: Inspect Daily/Weekly/Monthly completion metrics, category breakdown, and export `.csv` reports.

---

### 5. Telegram Integration & Settings (`/settings`)

#### 5.1. Linking Telegram
1. Go to **Cài đặt** → **Telegram** → click **Kết nối ngay**.
2. Copy your unique **`DF-xxxxxx`** link code (valid for 10 minutes).
3. Open the Telegram bot and send `/start DF-xxxxxx` (or `DF-xxxxxx`).
4. Click **Gửi thử** to receive a real test message with an embedded PNG chart.

#### 5.2. Interactive Telegram Features
- **Reminders**: Before each scheduled task or habit, Telegram sends a reminder card with **Đã hoàn thành** and **Check trên app** buttons.
- **15-Minute Expiry Rule**: If **15 minutes** pass after the start time without completion, the *Đã hoàn thành* button is automatically removed and the message updates to **`⏰ Chưa hoàn thành`** (keeping only *Check trên app*).
- **Bot Commands**:
  - `/today`: List today's tasks.
  - `/tomorrow`: List tomorrow's tasks.
  - `xong` or `hoàn thành`: Mark your latest pending task or habit completed and sync to the web app.

#### 5.3. Theme, Font Size & Daily Summary
- Toggle **Light / Dark** theme and **Small / Medium / Large** font size (persisted per account).
- Enable **Daily Summary** and pick a target time (e.g., `22:00`) to receive an end-of-day completion summary and chart.
- **Zalo** and **Messenger** currently display *"Tính năng sắp ra mắt"*. Support links (**Facebook** & **Zalo `0932525650`**) are available at the bottom of Settings.

---

### 6. Profile & Account Deletion (`/profile`)

1. Tap your profile card at the top of Settings to open **Tài khoản & Bảo mật**.
2. Click your avatar to upload a new image (PNG/JPG/WEBP/GIF ≤ 500 KB) or remove it; edit your **Full Name** (email cannot be changed).
3. Change your password (or create a password for Google-only accounts).
4. **Delete Account**: Requires entering a **deletion reason**; once confirmed, the account transitions to `LOCKED` and requires contacting Admin via Zalo to unlock.

---

## Part B: Administrator Guide (`ADMIN`)

1. **Admin Dashboard (`/admin/dashboard`)**: View active/locked user counts, total schedules, notifications, job success rate, switch **7-day / 30-day** growth chart range, inspect channel stats (`Telegram`, `Zalo`, `Messenger`), and browse paginated audit activity (10 rows/page, horizontally scrollable on mobile).
2. **User Management (`/admin/users`)**: Search by name/email, filter by `ACTIVE` / `LOCKED`, inspect lock/self-delete reasons, and lock (reason required) or unlock user accounts.
3. **Admin Notifications (`/admin/notifications`)**:
   - Broadcast announcements to all active users (In-App + optional connected channels).
   - View **Sent Notifications** (20 rows/page pagination) and **Received Notifications** (automatic alerts for new registrations, user schedule/habit/goal actions, and account deletions).
4. **Email & Google Config (`/admin/email-google`)**: Update Gmail sender address, 16-character Gmail App Password, and Google Client ID, view setup instructions, and send test emails.
5. **Admin Profile (`/admin/profile`)**: Update avatar, display name, and Admin password (email is locked).
