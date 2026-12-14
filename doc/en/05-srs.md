# Software Requirements Specification (SRS) – DailyFlow

| Metadata | Value |
| :--- | :--- |
| **System** | DailyFlow |
| **Version** | 1.1.0 |
| **Architecture** | React 19 SPA/PWA + Node.js/Express REST API + SQLite (`node:sqlite`) |

---

## 1. Introduction & Overall Description

This Software Requirements Specification defines the functional requirements, database schema, REST API surface (`/api/*`), and non-functional requirements of **DailyFlow**, aligned directly with the `backend/` and `frontend/` codebase.

---

## 2. Functional Requirements

### 2.1. Authentication & Profile (`FR-AUTH`)
| ID | Feature | Specification |
| :--- | :--- | :--- |
| **FR-AUTH-01** | Registration OTP | `POST /api/auth/send-register-code`: Validates strict email syntax (`STRICT_EMAIL_REGEX`), rejects existing/deleted accounts (`ACCOUNT_DELETED`), issues a 6-digit code (1-min TTL) via Gmail SMTP, and enforces a 30s `429 OTP_COOLDOWN` after 5 consecutive sends. |
| **FR-AUTH-02** | Registration | `POST /api/auth/register`: Validates 6-digit numeric OTP (`/^\d{6}$/`), strong password regex, matching `confirmPassword`, forbids `ADMIN` role (`403`), and seeds `user_settings`, 6 default categories, and an Admin notification. |
| **FR-AUTH-03** | Login & Google OAuth | `POST /api/auth/login` & `POST /api/auth/google`: Issues JWT Access (`2h`) + Refresh (`7d`) tokens. Google users sign in directly (`has_password = 0`) and may optionally create a local password via `POST /api/auth/setup-password`. |
| **FR-AUTH-04** | Password Reset | `POST /api/auth/forgot-password`: Allows 5 consecutive requests, returns `429 RESET_COOLDOWN` (60s) on the 6th, and emails a 15-minute single-use reset link. `POST /api/auth/reset-password` enforces strong password rules and invalidates the token. |
| **FR-AUTH-05** | Profile & Deletion | `GET/PUT /api/profile`: Immutable `email`, `role`, `status`; supports base64 image avatars (`png/jpeg/webp/gif` ≤ 500 KB) or removal. `DELETE /api/profile`: requires `reason` (3–500 chars), locks account with `deleted_at`, revokes `refresh_tokens`, skips pending jobs, and notifies Admin. |

### 2.2. Schedules & Reminders (`FR-SCHED`)
| ID | Feature | Specification |
| :--- | :--- | :--- |
| **FR-SCHED-01** | Create Schedule | `POST /api/schedules`: Creates `schedules`, optional `recurrence_rules` (`DAILY`, `WEEKLY`, `MONTHLY`), `schedule_occurrences`, `reminders`, and `notification_jobs`. Rejects past dates. |
| **FR-SCHED-02** | Conflict Detection | `POST /api/schedules/check-conflict`: Detects overlapping non-all-day schedules and returns `nextAvailableStartAt` (`max(end) + 1m`). |
| **FR-SCHED-03** | Update & Reschedule | `PUT /api/schedules/:id`: Keeps `schedules.start_at`/`end_at` synced with `schedule_occurrences` for single schedules; blocks bulk time changes on recurring series (`400`). `PATCH /api/occurrences/:id/reschedule` moves an individual occurrence. Blocks editing `COMPLETED`/`OVERDUE` items. |
| **FR-SCHED-04** | Status Transition | `PATCH /api/occurrences/:id/status`: Blocks completing future-date occurrences. Marking `COMPLETED` skips pending jobs, resolves open action notifications, and calls `syncCompletedActionToTelegram`. |
| **FR-SCHED-05** | Duplicate & Soft Delete | `POST /api/schedules/:id/duplicate` clones +1 day; `DELETE /api/schedules/:id` sets `deleted_at`, skips pending jobs, and bumps user sync. |
| **FR-SCHED-06** | Reminder CRUD | `POST/PUT/DELETE /api/reminders`: Synchronizes `notification_jobs` across active occurrences and bumps user sync. |

### 2.3. AI Schedule Assistant (`FR-AI`)
- `POST /api/ai/parse-schedule`: Parses Vietnamese time/date phrases (`5 am`, `6h30p am`, `14:00 - 16:30`, `ngày 14/12`, `hôm nay`, `ngày mai`) using Gemini (when configured) or the built-in parser, returning `{ proposal, conflicts, nextAvailableStartAt }` without auto-saving.
- `POST /api/ai/suggest-schedule`: Scans `07:00 – 22:00` and returns up to 5 available slots (`>= 30 min`).

### 2.4. Categories, Habits, Goals & Focus (`FR-EXT`)
- **Categories (`FR-CAT`)**: `GET/POST/PUT/DELETE /api/categories` (FK `ON DELETE SET NULL` on schedules).
- **Habits (`FR-HABIT`)**: `GET/POST/DELETE /api/habits`, `POST /api/habits/:id/check-in` — daily `habit_time`, pre-reminders, and consecutive-day streak computation.
- **Goals (`FR-GOAL`)**: `GET/POST/PATCH/DELETE /api/goals` — `WEEKLY`, `MONTHLY`, `YEARLY` goals (`MINUTE`/`HOUR` conversion), mandatory future `target_date` + `target_time`, automated deadline report dispatch.
- **Focus (`FR-FOCUS`)**: `GET/POST /api/focus-sessions` — logs `60–7200`s Pomodoro sessions and verifies ownership of `occurrence_id` if provided.

### 2.5. Notifications, Telegram, Statistics & Settings (`FR-NOTIF`, `FR-TG`, `FR-STAT`, `FR-SET`)
- **Notifications**: `GET /api/notifications`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read`.
- **Telegram**: `POST /api/integrations/telegram/connect` (`DF-xxxxxx`), webhook & long-polling handlers for `/start DF-xxxxxx`, `/today`, `/tomorrow`, `"xong"`, `complete:<occId>`, `complete_habit:<habitId>:<date>`, 15-minute expiration (`processExpiredActionButtons`), and PNG charts via `chartService.ts`.
- **Statistics**: `GET /api/statistics/daily|weekly|monthly`.
- **Settings**: `GET/PUT /api/settings` supporting `theme`, `font_size` (`SMALL`/`NORMAL`/`LARGE`), IANA-validated `timezone`, `default_reminder`, `daily_summary_enabled`, and `daily_summary_time`.

### 2.6. Administration (`FR-ADM`)
- `GET /api/admin/dashboard`: Aggregated KPIs, 7/30-day growth series, `TELEGRAM`/`ZALO`/`MESSENGER` stats, paginated `audit_logs`.
- `GET /api/admin/users`, `PATCH /api/admin/users/:id/lock`, `PATCH /api/admin/users/:id/unlock`.
- `GET /api/admin/notifications`, `GET /api/admin/notifications/sent`, `POST /api/admin/notifications/broadcast`, `PATCH /api/admin/notifications/read-all`, `PATCH /api/admin/notifications/:id/read`.
- `GET/PUT /api/admin/mail-settings`, `POST /api/admin/mail-settings/test`.

---

## 3. Database Schema (SQLite – `database.ts`)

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

Complete list of **24 tables** in `dailyflow.sqlite`:
`profiles`, `email_verification_codes`, `refresh_tokens`, `password_reset_tokens`, `categories`, `schedules`, `recurrence_rules`, `schedule_occurrences`, `reminders`, `notification_jobs`, `notifications`, `user_integrations`, `integration_link_tokens`, `push_subscriptions`, `user_settings`, `schedule_templates`, `template_items`, `habits`, `habit_logs`, `goals`, `focus_sessions`, `system_settings`, `scheduler_logs`, `audit_logs`.

---

## 4. Non-Functional Requirements

1. **Security (`NFR-SEC`)**:
   - Passwords hashed with `bcryptjs` (`cost = 10`); OTPs, reset tokens, and integration link codes stored as SHA-256 hashes.
   - `helmet()` HTTP security headers, `300 req/min/IP` API rate limiter, RBAC enforcement via `authenticate` and `requireRole`.
   - IDOR prevention by scoping all user queries to `req.user.id`.
2. **Reliability & Synchronization (`NFR-REL`)**:
   - SQLite `WAL` mode + `PRAGMA foreign_keys = ON`.
   - `notification_jobs` locking (`locked_until`), unique `idempotency_key`, and retry handling.
   - Monotonic `initialBootVersion = Date.now()` in `syncService.ts` + 3s `/api/schedules/sync-version` polling.
3. **Compatibility (`NFR-COMP`)**:
   - Responsive Tailwind CSS UI for Desktop & Mobile browsers, installable as a PWA (`/install`).
