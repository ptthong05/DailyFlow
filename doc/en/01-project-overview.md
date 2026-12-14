# DailyFlow Project Overview

## 1. Introduction

**DailyFlow** is a smart personal schedule management web application (with **PWA – Progressive Web App** support) designed to unify daily task scheduling, habit tracking, Weekly/Monthly/Yearly goal management, Pomodoro focus sessions, and two-way automated notifications (In-App & Telegram).

The platform supports both **Desktop** and **Mobile** viewports, includes an **AI Quick-Schedule Assistant** (Vietnamese natural language parsing), and provides a role-separated **Admin Portal** (`USER` and `ADMIN` RBAC).

---

## 2. System Architecture

DailyFlow follows a decoupled **Client–Server architecture** composed of two main modules:

```mermaid
flowchart LR
  User["User / Admin (Web & PWA)"] -->|HTTPS / REST JSON| FE["Frontend (React 19 + Vite + Tailwind + Zustand)"]
  FE -->|Proxy /api| BE["Backend (Node.js + Express 4 + TypeScript)"]
  BE -->|node:sqlite WAL| DB[("SQLite Database (dailyflow.sqlite)")]
  BE -->|15s Scheduler + Polling| TG["Telegram Bot API + PNG Charts (@resvg/resvg-js)"]
  BE -->|Nodemailer SMTP| Mail["Gmail SMTP (Registration OTP & Password Reset)"]
  FE -->|Google Identity Services| Google["Google OAuth 2.0"]
  BE -->|Optional Gemini| AI["Google Gemini / Built-in Vietnamese NL Parser"]
```

### Real-Time Two-Way Sync Flow
- Any state-mutating operation (schedules, reminders, habits, goals, categories, user settings, Admin broadcasts, scheduler overdue transitions, or Telegram completions) increments `bumpUserSync(userId)` on the backend (`syncService.ts`).
- `UserLayout.tsx` polls `/api/schedules/sync-version` every **3 seconds** and triggers `refreshTick`, keeping Dashboard, Calendar, Statistics, Notifications, Habits, Goals, and Settings synchronized without manual reloads.
- Completing an occurrence or habit on the web UI—or replying `"xong"` / `"hoàn thành"` in Telegram—automatically updates the original Telegram notification message to `✅ Đã hoàn thành` and removes the action button.

---

## 3. Technology Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 3, Zustand 5, React Router v7, Lucide Icons, `vite-plugin-pwa` |
| **Backend** | Node.js (>= 22, using built-in `node:sqlite`), Express 4, TypeScript, Zod, `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| **Database** | SQLite (`DatabaseSync`, `WAL` journal mode, `PRAGMA foreign_keys = ON`) |
| **Email & Auth** | Nodemailer (Gmail SMTP with App Password), Google OAuth (`userinfo` / ID token) |
| **Notifications & Charts** | Telegram Bot API (Long Polling & Webhook), `@resvg/resvg-js` (SVG-to-PNG chart rendering for Telegram) |
| **Testing** | Vitest (`tests/api.test.ts` – 23 integration tests against real SQLite + Express) |

---

## 4. Repository Structure

```text
DailyFlow/
├── backend/
│   ├── data/                  # Live SQLite database (dailyflow.sqlite)
│   ├── src/
│   │   ├── config/env.ts      # Environment configuration & defaults
│   │   ├── db/
│   │   │   ├── database.ts    # SQLite schema & migrations
│   │   │   └── seed.ts        # Initial seed data when profiles table is empty
│   │   ├── middleware/        # auth.ts, errorHandler.ts, adminActivityNotifier.ts
│   │   ├── routes/            # auth, schedule, category, notification, integration, statsSettings, extensions, admin
│   │   ├── services/          # schedulerService, notificationService, chartService, mailService, scheduleService, syncService, telegramPollingService
│   │   ├── utils/             # crypto.ts, date.ts
│   │   ├── app.ts             # Express app factory, security headers, rate limiter
│   │   └── server.ts          # Entry point: DB init, HTTP server, Scheduler, Telegram Polling
│   ├── tests/api.test.ts      # Automated integration test suite
│   ├── .env.example           # Environment template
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
│   │   ├── services/api.ts    # Fetch wrapper + silent token refresh + ACCOUNT_LOCKED handling
│   │   ├── stores/            # authStore (Zustand), uiStore
│   │   ├── utils/validation.ts# Strong password & strict email syntax validators
│   │   └── App.tsx
│   └── package.json
└── doc/
    ├── vi/                    # Vietnamese documentation
    └── en/                    # English documentation
```

---

## 5. Core Feature Modules

### User Portal (`USER`)
1. **Authentication & Account Security**: Registration with 6-digit email OTP (1-minute TTL, burst limit of 5 requests before 30s cooldown), standard & Google OAuth login, Forgot Password (15-minute single-use reset link, 5-attempt burst limit), strong password policy (8+ chars with upper, lower, digit, special char), password visibility toggles, avatar management, and self-deletion with mandatory reason.
2. **Schedule & Calendar Management**: Single and recurring (`DAILY`, `WEEKLY`, `MONTHLY`) events, Day/Week/Month views, real-time overlap detection with next-available slot suggestion, strict creation (today or future only) and completion guards (cannot mark future occurrences completed; completed/overdue items are locked from editing).
3. **AI Schedule Assistant**: Natural language parsing (e.g., `"tạo lịch học tiếng anh lúc 5 am - 9 am ngày 14/12"`), powered by Gemini or the built-in Vietnamese NLP parser, conflict-checked before user confirmation. Includes a floating chat widget on Desktop and Mobile.
4. **Habits & Goals**:
   - **Daily Habits**: Fixed daily time slot, automated pre-reminder, one-click daily check-in, consecutive-day streak tracking.
   - **Weekly / Monthly / Yearly Goals**: Minute/hour unit conversion, mandatory future deadline date & time, automated deadline summary notification with PNG progress chart.
5. **Focus Mode (Pomodoro) & Categories**: 15/25/45/60-minute timer logging sessions to DB; custom color-coded categories.
6. **Statistics & Preferences**: Daily/Weekly/Monthly analytics with CSV export; Light/Dark theme, Small/Medium/Large font sizes synced to DB, daily end-of-day summary scheduling, and `DF-xxxxxx` Telegram linking.

### Admin Portal (`ADMIN`)
1. **Admin Dashboard**: KPI cards (active/locked users, schedules, notifications, job success rate), 7/30-day growth chart, channel distribution (`Telegram`, `Zalo`, `Messenger`), and paginated recent audit activity (10 rows/page).
2. **User Management**: Search & status filter (`ACTIVE` / `LOCKED`), view self-deletion reasons, and lock/unlock user accounts with mandatory audit reasons.
3. **Admin Notifications**: Broadcast announcements to all active users (In-App + optional connected channels), paginated Sent History (20 rows/page), and automatic Inbox alerts for user registrations, schedule/habit/goal activity, and account deletions.
4. **Email & Google Configuration**: Configure sender Gmail address, 16-character Gmail App Password, Google Client ID, and send test emails directly from the portal.

---

## 6. Integration Channel Status

| Channel | Status | Notes |
| :--- | :--- | :--- |
| **In-App** | Fully Operational | Stored in `notifications`, real-time badge & notification center |
| **Email (Gmail SMTP)** | Fully Operational | Branded HTML emails with DailyFlow logo & support links for OTP and password resets |
| **Telegram Bot** | Fully Operational | Two-way linking (`DF-xxxxxx`), reminders, PNG statistical charts, `Đã hoàn thành` button (15-min expiry), `Check trên app` link, `/today`, `/tomorrow`, `"xong"` commands |
| **Facebook Messenger & Zalo OA** | Coming Soon (UI) | Backend webhook/connect scaffolding exists; UI displays *"Tính năng sắp ra mắt"* |
| **Web Push** | Inactive | VAPID keys and browser `pushManager` subscription are not yet enabled |
