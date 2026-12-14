# Business Requirements Document (BRD) – DailyFlow

| Field | Details |
| :--- | :--- |
| **Project Name** | DailyFlow – Smart Personal Schedule Management Platform |
| **Version** | 1.1.0 |
| **Target Users** | Individual Users (`USER`) & System Administrators (`ADMIN`) |

---

## 1. Business Context & Problem Statement

Individuals often track schedules, habits, and long-term goals across disconnected notes, phone alarms, and messaging apps, resulting in:
1. Missed deadlines or overlapping time commitments.
2. Lack of unified tracking across hourly schedules, daily habits, Weekly/Monthly/Yearly goals, and Pomodoro focus time.
3. Low engagement with browser-only reminders compared to actionable two-way notifications in **Telegram**.
4. Absence of a privacy-preserving administrative console for account moderation, system announcements, and email/OAuth configuration.

**DailyFlow** solves these pain points in one synchronized Web/PWA platform connected two-way with Telegram and Gmail SMTP.

---

## 2. Business Objectives

- **BO-01**: Provide an intuitive scheduling experience with Vietnamese natural-language AI drafting and automatic overlap prevention.
- **BO-02**: Improve completion rates via multi-stage reminders (pre-start alerts, 15-minute interactive Telegram action expiry, daily summaries, and goal deadline reports with PNG charts).
- **BO-03**: Enforce data integrity for personal productivity (blocking past-date creation, pre-date completion, and post-completion/overdue edits).
- **BO-04**: Provide secure, privacy-respecting administration (Admin views aggregated KPIs and audit summaries without accessing private user schedule titles).

---

## 3. Stakeholders & Roles

| Role | Responsibilities & Permissions |
| :--- | :--- |
| **Guest** | View Landing page (`/`), register with email OTP, sign in (Email or Google), reset forgotten password |
| **User (`USER`)** | Manage schedules, categories, daily habits, goals, Pomodoro sessions, AI assistant, statistics, notifications, Telegram linking, theme/font preferences, and profile |
| **Administrator (`ADMIN`)** | Monitor Admin Dashboard KPIs, lock/unlock user accounts, broadcast announcements, monitor system event inbox, and configure Gmail SMTP & Google Client ID |

---

## 4. Project Scope

### In-Scope (Implemented)
- Email + 6-digit OTP registration, Google OAuth 2.0 login, password reset via email, strong password validation.
- Single & recurring schedules (`DAILY`, `WEEKLY`, `MONTHLY`), time conflict checking & slot suggestions, duplication.
- AI Schedule Assistant (proposal-first: never auto-saves without explicit user confirmation).
- Daily habits (fixed reminder time & consecutive streak), Weekly/Monthly/Yearly goals (minute/hour units, mandatory deadline date + time), Focus Mode (Pomodoro), Categories, Statistics & CSV export.
- In-App notifications & two-way Telegram Bot (reminders, PNG charts, 15-minute `Đã hoàn thành` button, `Check trên app` button, `/today`, `/tomorrow`, `"xong"` commands).
- Admin Portal (7/30-day Dashboard, User lock/unlock management, Sent/Received notifications, Email & Google config).

### Out-of-Scope / Future Phase
- **Zalo OA & Facebook Messenger**: Backend webhook/connect scaffolding is present; UI intentionally displays *"Tính năng sắp ra mắt"*.
- **Browser Web Push**: Requires production VAPID key provisioning and browser `pushManager` subscription in a future deployment phase.

---

## 5. Core Business Rules

| Rule ID | Description |
| :--- | :--- |
| **BR-01 (RBAC & Privacy)** | Public registration always assigns `role = 'USER'` and rejects self-escalation (`403`). Admins cannot access private user schedule endpoints (`403`). |
| **BR-02 (Credential & OTP Security)** | New/updated passwords require ≥ 8 characters with uppercase, lowercase, digit, and special character. Registration OTP is 6 digits (1-minute TTL, 5 sends then 30s cooldown). Password reset allows 5 requests then enforces a 60s cooldown; reset tokens last 15 minutes (single-use). |
| **BR-03 (Conflict Prevention)** | Non-all-day schedules overlapping existing intervals return `409 SCHEDULE_CONFLICT` with conflicting items and suggested next available start time. |
| **BR-04 (Temporal Guards)** | Schedules cannot be created for past dates. Occurrences cannot be marked `COMPLETED` before their scheduled date. `COMPLETED` and `OVERDUE` occurrences cannot be edited. |
| **BR-05 (15-Minute Telegram Action Window)** | Telegram `Đã hoàn thành` buttons remain valid for **15 minutes** after task/habit start time. Once expired without completion, the button is removed and the message updates to `⏰ Chưa hoàn thành`. Already completed tasks retain `✅ Đã hoàn thành`. |
| **BR-06 (AI Assistant Safety)** | AI endpoints return editable proposals only and never write directly to the database without explicit user confirmation. |
| **BR-07 (Goal Deadline Summaries)** | Goals require a future target date and time. Once reached, the scheduler dispatches a single progress report (`summary_sent_at`). |
| **BR-08 (Account Lock / Self-Deletion)** | Self-deletion or Admin locking sets `status = 'LOCKED'` with a mandatory reason, revokes all `refresh_tokens`, skips pending `notification_jobs`, and blocks Telegram bot interaction. Deleted accounts attempting login/signup receive a Zalo contact prompt (`0932525650`). |
| **BR-09 (Cross-Channel Synchronization)** | Mutations across Web and Telegram stay synchronized via monotonic `sync-version` polling (`3s`) and `editTelegramMessage`. |

---

## 6. Acceptance Criteria & Quality KPIs

1. **Referential Integrity**: Zero foreign key violations (`PRAGMA foreign_key_check = []`) across all 24 SQLite tables.
2. **Sync Latency**: Web UI reflects Telegram or Admin updates automatically within ~3–5 seconds via `/api/schedules/sync-version`.
3. **Dispatch Reliability**: 15-second scheduler ensures idempotent notification delivery (`idempotency_key`) without duplicate daily or goal summaries.
4. **Automated Verification**: 100% passing TypeScript checks (`tsc --noEmit`), production builds, and Vitest API suite (`23/23` tests).
