# DailyFlow Developer Setup & Operations Guide

This guide explains how to set up prerequisites, configure environment variables, run development servers, execute automated tests, and build **DailyFlow** for production.

---

## 1. Prerequisites

| Requirement | Version | Notes |
| :--- | :--- | :--- |
| **Node.js** | **>= 22.13.0** (Node 22 LTS or 24 recommended) | Required because the backend uses built-in `node:sqlite` (`DatabaseSync`) |
| **npm** | **>= 10.x** | Bundled with Node.js |
| **Git** | Latest | Source control |
| **OS** | Windows / macOS / Linux | Verified on Windows (PowerShell 5.1+) with ESM modules |

---

## 2. Installation & Configuration

### Step 1: Install Dependencies

```bash
git clone <repository-url> DailyFlow
cd DailyFlow

# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### Step 2: Configure Backend Environment (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`:

```bash
cd backend
cp .env.example .env
# PowerShell: Copy-Item .env.example .env
```

Reference of variables in `backend/.env`:

| Variable | Default | Description & How to Obtain |
| :--- | :--- | :--- |
| `PORT` | `4000` | Express API listening port |
| `NODE_ENV` | `development` | `development` / `production` / `test` |
| `JWT_SECRET` | `dailyflow-dev-secret...` | Signing secret for Access Tokens (`2h` TTL) |
| `JWT_REFRESH_SECRET` | `dailyflow-dev-refresh-secret...` | Signing secret for Refresh Tokens (`7d` TTL) |
| `FRONTEND_URL` | `http://localhost:5173` | Frontend origin for CORS, reset-password links, and Telegram `Check trên app` URL buttons |
| `DB_PATH` | `./data/dailyflow.sqlite` | Path to the SQLite database file |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Bot token from `@BotFather` on Telegram |
| `TELEGRAM_BOT_USERNAME` | `DailyFlowRemind_bot` | Telegram bot username (without `@`) |
| `TELEGRAM_WEBHOOK_SECRET` | *(empty)* | Optional secret header for Telegram webhook mode |
| `TELEGRAM_USE_POLLING` | `true` | Set `true` for local development without a public HTTPS webhook |
| `SMTP_USER` | *(empty)* | Gmail sender address (configure via `.env` or Admin Email Settings UI) |
| `SMTP_PASS` | *(empty)* | **16-character Gmail App Password** (overridable via Admin UI) |
| `GOOGLE_CLIENT_ID` | *(empty)* | **Google OAuth 2.0 Client ID** (overridable via Admin UI) |
| `GEMINI_API_KEY` | *(empty)* | Optional Google Gemini API key for AI schedule parsing (falls back to built-in Vietnamese parser) |
| `MESSENGER_PAGE_ACCESS_TOKEN` | *(empty)* | Optional Meta Page Access Token (channel gated in UI as Coming Soon) |
| `ZALO_OA_ACCESS_TOKEN` | *(empty)* | Optional Zalo OA v3 Access Token (channel gated in UI as Coming Soon) |

*(Frontend optional)*: `frontend/vite.config.ts` automatically proxies `/api` to `http://localhost:4000`, and `LoginPage` fetches Google Client ID dynamically via `GET /api/auth/google-config`.

---

## 3. Setting Up External Services

### 3.1. Gmail App Password (OTP & Password Reset Emails)
1. Open Google Account → **Security**.
2. Enable **2-Step Verification**.
3. Open **App Passwords**, create one named `DailyFlow`.
4. Copy the 16-character password into `SMTP_PASS` in `backend/.env` or save it in **Admin → Email & Google Config** (`/admin/email-google`).

### 3.2. Google OAuth Client ID
1. Open [Google Cloud Console](https://console.cloud.google.com/) → **Google Auth Platform / OAuth consent screen** (External, complete Branding, add Test users if in Testing status).
2. Go to **Clients / Credentials** → **Create OAuth client ID** → **Web application**.
3. Add `http://localhost:5173` (and your production HTTPS origin) to **Authorized JavaScript origins**.
4. Save the generated Client ID (`*.apps.googleusercontent.com`) in **Admin → Email & Google Config** or `GOOGLE_CLIENT_ID`.

### 3.3. Telegram Bot (`@BotFather`)
1. Message `@BotFather` on Telegram and run `/newbot`.
2. Copy the bot token to `TELEGRAM_BOT_TOKEN` and username to `TELEGRAM_BOT_USERNAME`.
3. Keep `TELEGRAM_USE_POLLING=true` for local testing (`telegramPollingService.ts` polls `getUpdates`).

---

## 4. Running in Development Mode

Open **two terminals**:

**Terminal 1 – Backend (`http://localhost:4000`)**
```bash
cd d:\DailyFlow\backend
npm run dev
```
- On first startup when `profiles` is empty, `database.ts` & `seed.ts` initialize `./data/dailyflow.sqlite`, tables, indexes, and sample users.
- `startScheduler()` runs every **15 seconds** to mark overdue tasks, process `notification_jobs`, dispatch habit pre-reminders, send due goal/daily summaries, and expire 15-minute Telegram action buttons.

**Terminal 2 – Frontend (`http://localhost:5173`)**
```bash
cd d:\DailyFlow\frontend
npm run dev
```

---

## 5. Testing & Production Build

### 5.1. Backend Typecheck, Build & Automated Tests
```bash
cd d:\DailyFlow\backend
npm run typecheck
npm run build
npm test
```
- `npm test` runs Vitest (`tests/api.test.ts` – **23 integration tests**) against an isolated `./data/test-dailyflow.sqlite` file so your live `dailyflow.sqlite` remains untouched.

### 5.2. Frontend Typecheck & PWA Build
```bash
cd d:\DailyFlow\frontend
npm run typecheck
npm run build
npm run preview
```
- Outputs production assets and PWA service worker (`sw.js`, `manifest.webmanifest`) into `frontend/dist/`.

### 5.3. Running Backend in Production
```bash
cd d:\DailyFlow\backend
npm run build
NODE_ENV=production npm start
```
> **Production checklist:**
> 1. Replace `JWT_SECRET` and `JWT_REFRESH_SECRET` with strong random secrets.
> 2. Set `FRONTEND_URL` to your public HTTPS domain (Telegram `Check trên app` buttons automatically switch from `callback_data` fallback to direct URL buttons when `FRONTEND_URL` is non-localhost).
> 3. Configure `TZ=Asia/Ho_Chi_Minh` on Linux containers if OS local time should match Vietnam time.

---

## 6. Deployment with Docker & Docker Compose

The repository provides [backend/Dockerfile](../../backend/Dockerfile), [frontend/Dockerfile](../../frontend/Dockerfile), [frontend/nginx.conf](../../frontend/nginx.conf), and [docker-compose.yml](../../docker-compose.yml):

1. Clone the repository, copy `backend/.env.example` to `backend/.env`, set strong `JWT_SECRET` and `JWT_REFRESH_SECRET` (>= 24 chars), and optionally set `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` for first-time Admin creation:
```bash
git clone https://github.com/ptthong05/DailyFlow.git
cd DailyFlow
cp backend/.env.example backend/.env
# (PowerShell: Copy-Item backend/.env.example backend/.env)
```
2. Build and start the stack:
```bash
docker compose up -d --build
```
- **Frontend (Nginx)**: exposed on port `8080` (configurable via `APP_PORT`), automatically proxying `/api/*` to `backend:4000`.
- **Backend (Node 22 + SQLite)**: runs non-root on port `4000` with persistent SQLite storage in Docker volume `dailyflow_data` (`/app/data/dailyflow.sqlite`).
- **Backup SQLite from Docker volume**:
```bash
docker cp dailyflow-backend:/app/data/dailyflow.sqlite ./backup-dailyflow.sqlite
```
