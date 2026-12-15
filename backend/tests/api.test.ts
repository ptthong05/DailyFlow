import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Server } from 'node:http';

const TEST_ADMIN_EMAIL = 'test-admin@example.test';
const TEST_ADMIN_PASS = `Adm!${crypto.randomBytes(5).toString('hex')}`;
const TEST_USER_EMAIL = 'test-user@example.test';
const TEST_USER_PASS = `Usr!${crypto.randomBytes(5).toString('hex')}`;
const TEST_SENDER_EMAIL = 'noreply@example.test';

const testDbPath = path.resolve(process.cwd(), './data/test-dailyflow.sqlite');
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.SMTP_USER = TEST_SENDER_EMAIL;
process.env.INITIAL_ADMIN_EMAIL = TEST_ADMIN_EMAIL;
process.env.INITIAL_ADMIN_PASSWORD = TEST_ADMIN_PASS;

const { getDb, initDatabase, closeDb } = await import('../src/db/database.js');
const { seedDatabase, seedDefaultCategoriesForUser } = await import('../src/db/seed.js');
const { createApp } = await import('../src/app.js');
const { processTelegramCallbackQuery } = await import('../src/routes/integration.routes.js');
const { dispatchNotification } = await import('../src/services/notificationService.js');
const {
  processDueDailySummaries,
  processDueHabitReminders,
  processDueGoalSummaries,
  processExpiredActionButtons,
} = await import('../src/services/schedulerService.js');

let server: Server;
let baseUrl = '';
let userToken = '';
let adminToken = '';

beforeAll(async () => {
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  const db = await initDatabase();
  await seedDatabase();

  // Seed ephemeral test-only user inside isolated test DB
  const uid = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO profiles (id, email, password_hash, full_name, avatar_url, role, status, email_verified, needs_password_setup, auth_provider, has_password, created_at, updated_at)
       VALUES (?, ?, ?, 'Test User', NULL, 'USER', 'ACTIVE', 1, 0, 'LOCAL', 1, ?, ?)`
    )
    .run(uid, TEST_USER_EMAIL, bcrypt.hashSync(TEST_USER_PASS, 10), nowIso, nowIso);
  await db.prepare('INSERT INTO user_settings (user_id, default_reminder) VALUES (?, 10)').run(uid);
  await seedDefaultCategoriesForUser(uid);

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
});

describe('DailyFlow Backend SRS Verification', () => {
  it('TC-02: blocks registering ADMIN role publicly', async () => {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hacker@example.com',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        verification_code: '000000',
        full_name: 'Hacker',
        role: 'ADMIN',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('TC-01 & TC-03: verifies email code, checks confirmPassword, registers USER and logs in', async () => {
    const codeRes = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.com' }),
    });
    expect(codeRes.status).toBe(200);
    const codeData = (await codeRes.json()) as { devCode?: string; senderEmail?: string };
    expect(codeData.senderEmail).toBe(TEST_SENDER_EMAIL);
    expect(codeData.devCode).toMatch(/^\d{6}$/);

    // Mismatched confirmPassword must fail (400)
    const mismatchRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'Password@123',
        confirmPassword: 'OtherPassword',
        verification_code: codeData.devCode,
        full_name: 'Người Dùng Mới',
      }),
    });
    expect(mismatchRes.status).toBe(400);

    // Wrong verification code must fail (400)
    const wrongCodeRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        verification_code: '999999',
        full_name: 'Người Dùng Mới',
      }),
    });
    expect(wrongCodeRes.status).toBe(400);

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'newuser@example.com',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        verification_code: codeData.devCode,
        full_name: 'Người Dùng Mới',
      }),
    });
    expect(regRes.status).toBe(201);
    const regData = (await regRes.json()) as { user: { role: string }; accessToken: string };
    expect(regData.user.role).toBe('USER');

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASS,
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginData = (await loginRes.json()) as { accessToken: string; user: { role: string } };
    expect(loginData.user.role).toBe('USER');
    userToken = loginData.accessToken;
  });

  it('TC-04: logs in seeded ADMIN', async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: TEST_ADMIN_EMAIL,
        password: TEST_ADMIN_PASS,
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { accessToken: string; user: { role: string } };
    expect(data.user.role).toBe('ADMIN');
    adminToken = data.accessToken;
  });

  it('TC-05 & TC-06: rejects USER accessing ADMIN API and self-role escalation', async () => {
    const adminRes = await fetch(`${baseUrl}/admin/dashboard`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(adminRes.status).toBe(403);

    const roleRes = await fetch(`${baseUrl}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ role: 'ADMIN' }),
    });
    expect(roleRes.status).toBe(403);
  });

  it('TC-26: rejects ADMIN reading private USER schedules', async () => {
    const res = await fetch(`${baseUrl}/schedules`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(403);
  });

  it('TC-07, TC-08, TC-09, TC-11: validates and creates recurring schedule', async () => {
    const emptyRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ title: '', start_at: new Date().toISOString() }),
    });
    expect(emptyRes.status).toBe(400);

    const badTimeRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Sai giờ',
        start_at: '2026-12-20T10:00:00.000Z',
        end_at: '2026-12-20T09:00:00.000Z',
      }),
    });
    expect(badTimeRes.status).toBe(400);

    const okRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Luyện TOEIC mỗi sáng',
        start_at: '2026-12-25T06:00:00.000Z',
        end_at: '2026-12-25T06:45:00.000Z',
        priority: 'HIGH',
        confirm_conflict: true,
        recurrence: { frequency: 'DAILY', interval_value: 1, occurrence_limit: 5 },
      }),
    });
    expect(okRes.status).toBe(201);
    const data = (await okRes.json()) as { schedule: { occurrences: Array<{ id: string }> } };
    expect(data.schedule.occurrences.length).toBe(5);

    // Reject creating schedule in the past
    const pastRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Lịch quá khứ',
        start_at: '2026-12-10T09:00:00+07:00',
      }),
    });
    expect(pastRes.status).toBe(400);

    // Reject marking a future occurrence (2026-12-25) COMPLETED before its date
    const futureOccId = data.schedule.occurrences[0].id;
    const earlyCompleteRes = await fetch(`${baseUrl}/occurrences/${futureOccId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    expect(earlyCompleteRes.status).toBe(400);
  });

  it('TC-27..TC-31: ADMIN locks and unlocks USER and records audit log', async () => {
    const usersRes = await fetch(`${baseUrl}/admin/users?search=newuser@example.com`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const usersData = (await usersRes.json()) as { users: Array<{ id: string }> };
    const targetId = usersData.users[0].id;

    const lockRes = await fetch(`${baseUrl}/admin/users/${targetId}/lock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Kiểm thử khóa tài khoản' }),
    });
    expect(lockRes.status).toBe(200);

    const lockedLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.com', password: 'Password@123' }),
    });
    expect(lockedLogin.status).toBe(403);

    const unlockRes = await fetch(`${baseUrl}/admin/users/${targetId}/unlock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Hoàn tất kiểm thử' }),
    });
    expect(unlockRes.status).toBe(200);

    const auditRes = await fetch(`${baseUrl}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const auditData = (await auditRes.json()) as { logs: Array<{ action: string }> };
    expect(auditData.logs.some((l) => l.action === 'LOCK_USER')).toBe(true);
    expect(auditData.logs.some((l) => l.action === 'UNLOCK_USER')).toBe(true);

    const dashRes = await fetch(`${baseUrl}/admin/dashboard`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.status).toBe(200);
    const dashData = (await dashRes.json()) as { kpis: { totalUsers: number } };
    expect(dashData.kpis.totalUsers).toBeGreaterThanOrEqual(3);
  });

  it('FR-AI-01..03: parses "tạo lịch học tiếng anh lúc 5 am - 9 am ngày 14/12" accurately', async () => {
    const res = await fetch(`${baseUrl}/ai/parse-schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        prompt: 'tạo lịch học tiếng anh lúc 5 am - 9 am ngày 14/12',
        consent: true,
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      requiresConfirmation: boolean;
      proposal: { title: string; startTime: string; endTime: string; date: string };
    };
    expect(data.requiresConfirmation).toBe(true);
    expect(data.proposal.title).toBe('học tiếng anh');
    expect(data.proposal.startTime).toBe('05:00');
    expect(data.proposal.endTime).toBe('09:00');
    expect(data.proposal.date.endsWith('-12-14')).toBe(true);

    const quotedRes = await fetch(`${baseUrl}/ai/parse-schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        prompt: '"Học tiếng anh" lúc "5 am - 9 am" ngày "14/12"',
        consent: true,
      }),
    });
    expect(quotedRes.status).toBe(200);
    const quotedData = (await quotedRes.json()) as {
      proposal: { title: string; startTime: string; endTime: string; date: string };
    };
    expect(quotedData.proposal.title).toBe('Học tiếng anh');
    expect(quotedData.proposal.startTime).toBe('05:00');
    expect(quotedData.proposal.endTime).toBe('09:00');
    expect(quotedData.proposal.date.endsWith('-12-14')).toBe(true);

    const minuteUnitRes = await fetch(`${baseUrl}/ai/parse-schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        prompt: 'tạo lịch học tiếng anh lúc 6h30p am ngày 14/12',
        consent: true,
      }),
    });
    expect(minuteUnitRes.status).toBe(200);
    const minuteData = (await minuteUnitRes.json()) as {
      proposal: { title: string; startTime: string; endTime: string; date: string };
    };
    expect(minuteData.proposal.title).toBe('học tiếng anh');
    expect(minuteData.proposal.startTime).toBe('06:30');
    expect(minuteData.proposal.endTime).toBe('07:30');
    expect(minuteData.proposal.date.endsWith('-12-14')).toBe(true);

    const pmCompactRes = await fetch(`${baseUrl}/ai/parse-schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        prompt: 'tạo lịch chạy bộ lúc 6:30pm',
        consent: true,
      }),
    });
    expect(pmCompactRes.status).toBe(200);
    const pmData = (await pmCompactRes.json()) as {
      proposal: { title: string; startTime: string };
    };
    expect(pmData.proposal.title).toBe('chạy bộ');
    expect(pmData.proposal.startTime).toBe('18:30');
  });

  it('Goals API: creates, updates progress in minutes/hours, and lists weekly/monthly/yearly goals', async () => {
    const missingDeadlineRes = await fetch(`${baseUrl}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Thiếu hạn hoàn thành',
        period_type: 'WEEKLY',
        target_value: 2,
        input_unit: 'HOUR',
      }),
    });
    expect(missingDeadlineRes.status).toBe(400);

    const createRes = await fetch(`${baseUrl}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Đọc sách cuối tuần',
        period_type: 'WEEKLY',
        target_value: 3,
        input_unit: 'HOUR',
        target_date: '2026-12-20',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      goal: { id: string; status: string; target_value: number; target_date: string };
    };
    expect(created.goal.status).toBe('IN_PROGRESS');
    expect(created.goal.target_value).toBe(180);
    expect(created.goal.target_date).toBe('2026-12-20');

    const patchRes = await fetch(`${baseUrl}/goals/${created.goal.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ add_minutes: 180 }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { goal: { status: string; current_value: number } };
    expect(patched.goal.status).toBe('COMPLETED');
    expect(patched.goal.current_value).toBe(180);

    const createRes2 = await fetch(`${baseUrl}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Luyện thuật toán',
        period_type: 'WEEKLY',
        target_value: 90,
        input_unit: 'MINUTE',
        target_date: '2026-12-20',
      }),
    });
    expect(createRes2.status).toBe(201);

    const listRes = await fetch(`${baseUrl}/goals?period_type=WEEKLY`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { goals: Array<{ period_type: string }> };
    expect(listData.goals.length).toBeGreaterThanOrEqual(2);
    expect(listData.goals.every((g) => g.period_type === 'WEEKLY')).toBe(true);
  });

  it('Integrations API: connects and tests Messenger and Zalo alongside Telegram', async () => {
    const tgConnectRes = await fetch(`${baseUrl}/integrations/telegram/connect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(tgConnectRes.status).toBe(200);
    const { linkCode } = (await tgConnectRes.json()) as { linkCode: string };
    const tgVerifyRes = await fetch(`${baseUrl}/integrations/telegram/verify-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ code: linkCode, chat_id: '123456789' }),
    });
    expect(tgVerifyRes.status).toBe(200);

    const mesRes = await fetch(`${baseUrl}/integrations/messenger/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ external_user_id: 'test.user.fb' }),
    });
    expect(mesRes.status).toBe(200);

    const zaloRes = await fetch(`${baseUrl}/integrations/zalo/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ external_user_id: '0912345678' }),
    });
    expect(zaloRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/integrations`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const listData = (await listRes.json()) as {
      integrations: Array<{ provider: string }>;
      channelConfigured: { TELEGRAM: boolean; MESSENGER: boolean; ZALO: boolean };
    };
    const providers = listData.integrations.map((i) => i.provider);
    expect(providers).toContain('TELEGRAM');
    expect(providers).toContain('MESSENGER');
    expect(providers).toContain('ZALO');
    expect(typeof listData.channelConfigured.TELEGRAM).toBe('boolean');
    expect(typeof listData.channelConfigured.MESSENGER).toBe('boolean');
    expect(typeof listData.channelConfigured.ZALO).toBe('boolean');

    // Without .env tokens configured, test endpoints report clear configuration error instead of silent fake success
    const mesTestRes = await fetch(`${baseUrl}/integrations/messenger/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(mesTestRes.status).toBe(503);
    const zaloTestRes = await fetch(`${baseUrl}/integrations/zalo/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(zaloTestRes.status).toBe(503);
  });

  it('Admin Notifications: notifies admin on new user registration and broadcasts to all users', async () => {
    const adminNotifRes = await fetch(`${baseUrl}/admin/notifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminNotifRes.status).toBe(200);
    const adminNotifs = (await adminNotifRes.json()) as {
      unreadCount: number;
      notifications: Array<{ title: string; message: string }>;
    };
    expect(adminNotifs.unreadCount).toBeGreaterThanOrEqual(1);
    expect(adminNotifs.notifications.some((n) => n.message.includes('newuser@example.com'))).toBe(true);

    const broadcastRes = await fetch(`${baseUrl}/admin/notifications/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: 'Thông báo bảo trì',
        message: 'Hệ thống cập nhật lúc 23:00 hôm nay.',
      }),
    });
    expect(broadcastRes.status).toBe(201);
    const bData = (await broadcastRes.json()) as { recipientCount: number };
    expect(bData.recipientCount).toBeGreaterThanOrEqual(2);

    const userNotifRes = await fetch(`${baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const userNotifs = (await userNotifRes.json()) as {
      notifications: Array<{ title: string }>;
    };
    expect(userNotifs.notifications.some((n) => n.title === 'Thông báo bảo trì')).toBe(true);
  });

  it('Sync & Channel Completion: increments sync-version and marks occurrence COMPLETED via Telegram callback_query', async () => {
    const v0Res = await fetch(`${baseUrl}/schedules/sync-version`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(v0Res.status).toBe(200);
    const { version: v0 } = (await v0Res.json()) as { version: number };

    const now = new Date();
    const soonStart =
      now.getHours() === 23 && now.getMinutes() >= 40
        ? new Date(now.getTime() - 5 * 60_000)
        : new Date(now.getTime() + 5 * 60_000);
    const soonEnd = new Date(soonStart.getTime() + 60 * 60_000);
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(soonStart);

    const startAt = soonStart.toISOString();
    const endAt = soonEnd.toISOString();

    const createRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Họp DailyFlow 17h',
        start_at: startAt,
        end_at: endAt,
        reminders: [{ minutes_before: 5, channel: 'TELEGRAM', is_enabled: true }],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      schedule: { id: string; occurrences: Array<{ id: string; status: string }> };
    };
    const occId = created.schedule.occurrences[0].id;
    expect(created.schedule.occurrences[0].status).toBe('PENDING');

    const v1Res = await fetch(`${baseUrl}/schedules/sync-version`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const { version: v1 } = (await v1Res.json()) as { version: number };
    expect(v1).toBeGreaterThan(v0);

    // Ensure user has CONNECTED Telegram chat ID matching callback chat
    const db = getDb();
    const meRes = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const { profile } = (await meRes.json()) as { profile: { id: string } };
    await db
      .prepare(
        `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
         VALUES ('test-tg-sync', ?, 'TELEGRAM', '@syncuser', '99887766', 'CONNECTED', ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET
           external_chat_id = excluded.external_chat_id,
           status = 'CONNECTED'`
      )
      .run(profile.id, new Date().toISOString());

    await processTelegramCallbackQuery({
      id: 'cb-test-complete',
      from: { id: '99887766', username: 'syncuser' },
      message: { chat: { id: '99887766' }, message_id: 101, text: 'DailyFlow – Nhắc nhở lịch trình' },
      data: `complete:${occId}`,
    });

    const todayRes = await fetch(`${baseUrl}/schedules/today?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(todayRes.status).toBe(200);
    const todayData = (await todayRes.json()) as {
      occurrences: Array<{ id: string; status: string }>;
    };
    const updatedOcc = todayData.occurrences.find((o) => o.id === occId);
    expect(updatedOcc?.status).toBe('COMPLETED');

    const v2Res = await fetch(`${baseUrl}/schedules/sync-version`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const { version: v2 } = (await v2Res.json()) as { version: number };
    expect(v2).toBeGreaterThan(v1);

    // Editing a COMPLETED schedule must be blocked with 400
    const editCompletedRes = await fetch(`${baseUrl}/schedules/${created.schedule.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ title: 'Không được phép sửa' }),
    });
    expect(editCompletedRes.status).toBe(400);
  });

  it('Strict Time Conflict: 09:00-11:30 blocks 09:00 and 11:30, suggests 11:31, allows 11:31+', async () => {
    const baseDate = '2026-12-28';
    const iso = (hhmm: string) => new Date(`${baseDate}T${hhmm}:00+07:00`).toISOString();

    const r1 = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Học bài sáng',
        start_at: iso('09:00'),
        end_at: iso('11:30'),
      }),
    });
    expect(r1.status).toBe(201);

    // Same start 09:00 must be rejected (409)
    const rOverlapStart = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Đi học',
        start_at: iso('09:00'),
        end_at: iso('10:00'),
      }),
    });
    expect(rOverlapStart.status).toBe(409);

    // Starting exactly at 11:30 must also be rejected (409); must start at 11:31+
    const rExactEnd = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Ăn trưa sớm',
        start_at: iso('11:30'),
        end_at: iso('12:00'),
      }),
    });
    expect(rExactEnd.status).toBe(409);

    // check-conflict should return nextAvailableStartAt = 11:31 (+07:00)
    const checkRes = await fetch(`${baseUrl}/schedules/check-conflict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        start_at: iso('09:00'),
        end_at: iso('10:00'),
      }),
    });
    expect(checkRes.status).toBe(200);
    const checkData = (await checkRes.json()) as {
      conflicts: Array<{ title: string }>;
      nextAvailableStartAt: string | null;
    };
    expect(checkData.conflicts.length).toBe(1);
    expect(checkData.nextAvailableStartAt).toBe(iso('11:31'));

    // Starting at 11:31 succeeds
    const rValidNext = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Ăn trưa',
        start_at: iso('11:31'),
        end_at: iso('12:30'),
      }),
    });
    expect(rValidNext.status).toBe(201);
    const validData = (await rValidNext.json()) as { schedule: { id: string } };

    // Updating reminders on an active schedule replaces reminders cleanly
    const rEditReminders = await fetch(`${baseUrl}/schedules/${validData.schedule.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        reminders: [{ minutes_before: 15, channel: 'TELEGRAM', is_enabled: true }],
      }),
    });
    expect(rEditReminders.status).toBe(200);
    const updatedSched = (await rEditReminders.json()) as {
      schedule: { reminders: Array<{ minutes_before: number; channel: string }> };
    };
    expect(updatedSched.schedule.reminders.length).toBe(1);
    expect(updatedSched.schedule.reminders[0].minutes_before).toBe(15);
    expect(updatedSched.schedule.reminders[0].channel).toBe('TELEGRAM');

    // Updating the 11:31 schedule to overlap 10:00-11:00 must be blocked with 409
    const rEditConflict = await fetch(`${baseUrl}/schedules/${validData.schedule.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        start_at: iso('10:00'),
        end_at: iso('11:00'),
      }),
    });
    expect(rEditConflict.status).toBe(409);
  });

  it('Daily Summary: saves 22:29 setting and dispatches daily summary notification once at 22:29', async () => {
    const putRes = await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        daily_summary_enabled: true,
        daily_summary_time: '22:29',
      }),
    });
    expect(putRes.status).toBe(200);
    const putData = (await putRes.json()) as {
      settings: { daily_summary_enabled: number; daily_summary_time: string };
    };
    expect(putData.settings.daily_summary_enabled).toBe(1);
    expect(putData.settings.daily_summary_time).toBe('22:29');

    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    // Earlier at 22:28 must NOT trigger
    await processDueDailySummaries(new Date(`${todayStr}T22:28:50+07:00`));
    const beforeNotifs = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string }> };
    expect(beforeNotifs.notifications.some((n) => n.title.startsWith('📊 TỔNG KẾT NGÀY'))).toBe(false);

    // At 22:29 triggers summary notification
    await processDueDailySummaries(new Date(`${todayStr}T22:29:10+07:00`));
    const afterNotifs = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string; message: string }> };
    const summaryNotif = afterNotifs.notifications.find((n) => n.title.startsWith('📊 TỔNG KẾT NGÀY'));
    expect(summaryNotif).toBeDefined();
    expect(summaryNotif?.message).toContain('Tổng công việc:');
    expect(summaryNotif?.message).toContain('Hoàn thành:');
    expect(summaryNotif?.message).toContain('Chưa hoàn thành:');

    // Calling again at 22:30 same day must NOT duplicate
    const countBefore = afterNotifs.notifications.filter((n) => n.title.startsWith('📊 TỔNG KẾT NGÀY')).length;
    await processDueDailySummaries(new Date(`${todayStr}T22:30:00+07:00`));
    const afterSecond = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string }> };
    expect(afterSecond.notifications.filter((n) => n.title.startsWith('📊 TỔNG KẾT NGÀY')).length).toBe(countBefore);
  });

  it('Habit Reminders & Goal Deadline Reports: sends habit alert 5m prior and weekly goal summary at target date+time', async () => {
    await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ default_reminder: 5 }),
    });

    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    // 1. Habit reminder 5 minutes before 08:00 -> fires at 07:55, not at 07:54
    const habitRes = await fetch(`${baseUrl}/habits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ name: 'Uống nước buổi sáng', habit_time: '08:00' }),
    });
    expect(habitRes.status).toBe(201);

    await processDueHabitReminders(new Date(`${todayStr}T07:54:00+07:00`));
    let notifList = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string; message: string }> };
    expect(notifList.notifications.some((n) => n.title === '🔔 NHẮC NHỞ THÓI QUEN' && n.message.includes('Uống nước buổi sáng'))).toBe(false);

    await processDueHabitReminders(new Date(`${todayStr}T07:55:10+07:00`));
    notifList = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string; message: string }> };
    expect(notifList.notifications.some((n) => n.title === '🔔 NHẮC NHỞ THÓI QUEN' && n.message.includes('Uống nước buổi sáng'))).toBe(true);

    // 2. Reject goal deadline in the past (yesterday or past hour today)
    const pastDayGoalRes = await fetch(`${baseUrl}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Mục tiêu quá khứ',
        period_type: 'WEEKLY',
        target_value: 2,
        input_unit: 'HOUR',
        target_date: '2026-12-12',
        target_time: '21:00',
      }),
    });
    expect(pastDayGoalRes.status).toBe(400);

    // Compute a guaranteed future target date+time (+1 day at 22:30 so never in past at any hour)
    const tomorrow = new Date(Date.now() + 86400_000);
    const tomorrowStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(tomorrow);

    const pastTimeToday = new Date(Date.now() - 10 * 60_000);
    const pastTodayDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(pastTimeToday);
    if (pastTodayDateStr === todayStr) {
      const pastHHMM = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(pastTimeToday);
      const pastTimeRes = await fetch(`${baseUrl}/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          title: 'Mục tiêu quá giờ hôm nay',
          period_type: 'WEEKLY',
          target_value: 2,
          input_unit: 'HOUR',
          target_date: todayStr,
          target_time: pastHHMM,
        }),
      });
      expect(pastTimeRes.status).toBe(400);
    }

    // 3. Weekly goal 5h target, 4h completed -> fires report at exact deadline date+time (22:30 tomorrow)
    const goalCreateRes = await fetch(`${baseUrl}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Đọc sách tuần này',
        period_type: 'WEEKLY',
        target_value: 5,
        input_unit: 'HOUR',
        target_date: tomorrowStr,
        target_time: '22:30',
      }),
    });
    expect(goalCreateRes.status).toBe(201);
    const { goal } = (await goalCreateRes.json()) as { goal: { id: string } };

    await fetch(`${baseUrl}/goals/${goal.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ add_minutes: 240 }), // 4 hours
    });

    await processDueGoalSummaries(new Date(`${tomorrowStr}T22:29:30+07:00`));
    notifList = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string; message: string }> };
    expect(notifList.notifications.some((n) => n.title === '📊 BÁO CÁO MỤC TIÊU TUẦN' && n.message.includes('Đọc sách tuần này'))).toBe(false);

    await processDueGoalSummaries(new Date(`${tomorrowStr}T22:30:05+07:00`));
    notifList = (await (
      await fetch(`${baseUrl}/notifications`, { headers: { Authorization: `Bearer ${userToken}` } })
    ).json()) as { notifications: Array<{ title: string; message: string }> };
    const report = notifList.notifications.find(
      (n) => n.title === '📊 BÁO CÁO MỤC TIÊU TUẦN' && n.message.includes('Đọc sách tuần này')
    );
    expect(report).toBeDefined();
    expect(report?.message).toContain('Tiến độ: 80% (Chưa đạt mục tiêu)');
    expect(report?.message).toContain('Mục tiêu: 5 giờ');
    expect(report?.message).toContain('Thực hiện: 4 giờ');
    expect(report?.message).toContain('Còn thiếu: 1 giờ');
  });

  it('Action Expiry (15m): marks notification Chưa hoàn thành and blocks Telegram completion after start_at + 15m', async () => {
    const db = getDb();
    const meRes = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const { profile } = (await meRes.json()) as { profile: { id: string } };

    // Use a date safely past start_at + 15m: e.g. today 00:10 (+07:00) -> expires 00:25 (+07:00)
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const startIso = new Date(`${todayStr}T00:10:00+07:00`).toISOString();
    const endIso = new Date(`${todayStr}T00:30:00+07:00`).toISOString();
    const createRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: 'Ăn sáng kiểm thử 15p',
        start_at: startIso,
        end_at: endIso,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      schedule: { occurrences: Array<{ id: string }> };
    };
    const occId = created.schedule.occurrences[0].id;
    const expiresIso = new Date(new Date(startIso).getTime() + 15 * 60_000).toISOString();

    await dispatchNotification({
      userId: profile.id,
      occurrenceId: occId,
      actionExpiresAt: expiresIso,
      channel: 'IN_APP',
      title: '🔔 NHẮC NHỞ LỊCH TRÌNH',
      message: 'Công việc: Ăn sáng kiểm thử 15p',
    });

    // At 00:24 (before 15m deadline) -> must NOT mark Chưa hoàn thành
    await processExpiredActionButtons(new Date(`${todayStr}T00:24:59+07:00`));
    let row = (await db
      .prepare('SELECT message, action_resolved_at FROM notifications WHERE occurrence_id = ?')
      .get<{ message: string; action_resolved_at: string | null }>(occId))!;
    expect(row.action_resolved_at).toBeNull();
    expect(row.message).not.toContain('Chưa hoàn thành');

    // At 00:25:01 (after 15m deadline) -> marks Chưa hoàn thành
    await processExpiredActionButtons(new Date(`${todayStr}T00:25:01+07:00`));
    row = (await db
      .prepare('SELECT message, action_resolved_at FROM notifications WHERE occurrence_id = ?')
      .get<{ message: string; action_resolved_at: string | null }>(occId))!;
    expect(row.action_resolved_at).not.toBeNull();
    expect(row.message).toContain('Chưa hoàn thành');

    // Tapping Telegram button after 15m deadline must be rejected if real wall-clock > 00:25
    if (Date.now() > new Date(expiresIso).getTime()) {
      await processTelegramCallbackQuery({
        id: 'cb-expired-test',
        from: { id: '99887766', username: 'syncuser' },
        message: { chat: { id: '99887766' }, message_id: 202, text: 'Nhắc nhở' },
        data: `complete:${occId}`,
      });
      const occ = (await db
        .prepare('SELECT status FROM schedule_occurrences WHERE id = ?')
        .get<{ status: string }>(occId))!;
      expect(occ.status).not.toBe('COMPLETED');
    }
  });

  it('Chart Service: renders valid PNG buffers for all 5 Telegram chart types', async () => {
    const {
      renderScheduleReminderChart,
      renderHabitReminderChart,
      renderDailySummaryChart,
      renderGoalSummaryChart,
      renderOverviewChart,
    } = await import('../src/services/chartService.js');

    const { getDb } = await import('../src/db/database.js');
    const db = getDb();
    const userRow = await db.prepare(`SELECT id FROM profiles WHERE role = 'USER' LIMIT 1`).get<{ id: string }>();
    const userId = userRow?.id ?? 'non-existent-user';
    const habitRow = await db.prepare(`SELECT id FROM habits LIMIT 1`).get<{ id: string }>();
    const habitId = habitRow?.id ?? 'non-existent-habit';

    const buffers = [
      await renderScheduleReminderChart({
        userId,
        taskTitle: 'Học tiếng Anh TOEIC',
        timeRange: '09:00 – 10:30',
        leadText: 'Còn 5 phút nữa bắt đầu',
      }),
      await renderHabitReminderChart({
        habitId,
        habitName: 'Uống 2L nước',
        habitTime: '09:40',
        leadText: 'Đến giờ thực hiện thói quen',
      }),
      renderDailySummaryChart({
        dateFormatted: '14/12/2026',
        displayName: 'Thông',
        total: 6,
        completed: 4,
        incomplete: 2,
        completionRate: 67,
      }),
      renderGoalSummaryChart({
        periodTitle: 'Mục tiêu tuần',
        rangeLabel: '14/12 – 20/12',
        goalTitle: 'Đọc sách phát triển bản thân',
        pct: 80,
        statusLabel: 'Còn 1 giờ để hoàn thành',
        targetStr: '5 giờ',
        actualStr: '4 giờ',
        remainingStr: '1 giờ',
      }),
      await renderOverviewChart({
        userId,
        headline: 'Kiểm tra kết nối Telegram',
        subtitle: 'Thông báo thử nghiệm từ DailyFlow',
      }),
    ];

    for (const buf of buffers) {
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
      expect(buf.length).toBeGreaterThan(5000);
    }
  });

  it('Profile Avatar: USER and ADMIN can upload data-URL avatar and clear it, rejecting unsafe SVG', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';

    const uRes = await fetch(`${baseUrl}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ avatar_url: sampleDataUrl }),
    });
    expect(uRes.status).toBe(200);
    const uJson = (await uRes.json()) as { profile: { avatar_url: string | null } };
    expect(uJson.profile.avatar_url).toBe(sampleDataUrl);

    const aRes = await fetch(`${baseUrl}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ avatar_url: sampleDataUrl }),
    });
    expect(aRes.status).toBe(200);
    const aJson = (await aRes.json()) as { profile: { avatar_url: string | null } };
    expect(aJson.profile.avatar_url).toBe(sampleDataUrl);

    // Reject SVG data URL (XSS defense)
    const badRes = await fetch(`${baseUrl}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ avatar_url: 'data:image/svg+xml;base64,PHN2Zz4=' }),
    });
    expect(badRes.status).toBe(400);

    // Clear avatar cleanly back to null
    const clearRes = await fetch(`${baseUrl}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ avatar_url: null }),
    });
    expect(clearRes.status).toBe(200);
    const clearJson = (await clearRes.json()) as { profile: { avatar_url: string | null } };
    expect(clearJson.profile.avatar_url).toBeNull();
  });

  it('Admin Dashboard Channels & Pagination + User Delete Account Reason -> LOCKED in Admin Users', async () => {
    // 1. Register temporary USER and delete account with reason
    const delEmail = `delete.me.${Date.now()}@example.com`;
    const delCodeRes = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: delEmail }),
    });
    const { devCode: delCode } = (await delCodeRes.json()) as { devCode?: string };
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: delEmail,
        password: 'Password@123',
        confirmPassword: 'Password@123',
        verification_code: delCode,
        full_name: 'Người Dùng Xóa',
      }),
    });
    expect(regRes.status).toBe(201);
    const { accessToken: tempToken } = (await regRes.json()) as { accessToken: string };

    // Missing reason must be rejected (400)
    const missingReasonRes = await fetch(`${baseUrl}/profile`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tempToken}` },
      body: JSON.stringify({}),
    });
    expect(missingReasonRes.status).toBe(400);

    // Valid reason locks account and records locked_reason
    const reasonText = 'Không còn nhu cầu sử dụng ứng dụng';
    const delRes = await fetch(`${baseUrl}/profile`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tempToken}` },
      body: JSON.stringify({ reason: reasonText }),
    });
    expect(delRes.status).toBe(200);

    // Existing token is immediately rejected with 403
    const afterRes = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${tempToken}` },
    });
    expect(afterRes.status).toBe(403);

    // Admin Users table shows LOCKED status & user-provided reason
    const usersRes = await fetch(`${baseUrl}/admin/users?search=${encodeURIComponent(delEmail)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(usersRes.status).toBe(200);
    const { users } = (await usersRes.json()) as {
      users: Array<{ email: string; status: string; locked_reason: string | null }>;
    };
    const found = users.find((u) => u.email === delEmail);
    expect(found?.status).toBe('LOCKED');
    expect(found?.locked_reason).toBe(reasonText);

    // Deleted account trying to log in or re-register gets ACCOUNT_DELETED + Zalo link 0932525650
    const reLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: delEmail, password: 'Password@123' }),
    });
    expect(reLoginRes.status).toBe(403);
    const reLoginJson = (await reLoginRes.json()) as {
      error: string;
      details?: { code?: string; zaloUrl?: string; zaloPhone?: string };
    };
    expect(reLoginJson.error).toContain('Tài khoản của bạn đã xoá');
    expect(reLoginJson.details?.code).toBe('ACCOUNT_DELETED');
    expect(reLoginJson.details?.zaloUrl).toBe('https://zalo.me/0932525650');

    const reRegOtpRes = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: delEmail }),
    });
    expect(reRegOtpRes.status).toBe(403);
    const reRegOtpJson = (await reRegOtpRes.json()) as {
      error: string;
      details?: { code?: string; zaloUrl?: string };
    };
    expect(reRegOtpJson.details?.code).toBe('ACCOUNT_DELETED');
    expect(reRegOtpJson.details?.zaloUrl).toBe('https://zalo.me/0932525650');

    const reRegRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: delEmail,
        password: 'Password@123',
        confirmPassword: 'Password@123',
        verification_code: '000000',
        full_name: 'Thử lại',
      }),
    });
    expect(reRegRes.status).toBe(403);

    // 2. Admin dashboard only returns TELEGRAM/ZALO/MESSENGER in channelStats + 10-row activity pagination
    const dashRes = await fetch(`${baseUrl}/admin/dashboard?activityPage=1&activityLimit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.status).toBe(200);
    const dashData = (await dashRes.json()) as {
      channelStats: Array<{ channel: string; count: number }>;
      auditPagination: { page: number; limit: number; total: number; totalPages: number };
      recentAudits: unknown[];
    };
    for (const c of dashData.channelStats) {
      expect(['TELEGRAM', 'ZALO', 'MESSENGER']).toContain(c.channel);
    }
    expect(dashData.auditPagination.limit).toBe(10);
    expect(dashData.recentAudits.length).toBeLessThanOrEqual(10);

    // 3. Admin sent notifications endpoint returns broadcast history paginated by 20
    const sentRes = await fetch(`${baseUrl}/admin/notifications/sent?page=1&limit=20`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(sentRes.status).toBe(200);
    const sentData = (await sentRes.json()) as {
      items: Array<{ title: string; message: string; recipientCount: number }>;
      limit: number;
      total: number;
    };
    expect(sentData.limit).toBe(20);
    expect(sentData.total).toBeGreaterThanOrEqual(1);
    expect(sentData.items.some((i) => i.title.includes('Bảo trì') || i.title.length > 0)).toBe(true);
  });

  it('Mail Settings & Google Setup Password: Admin updates sender email and Google user sets password', async () => {
    const putCfg = await fetch(`${baseUrl}/admin/mail-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        senderEmail: 'custom.sender@gmail.com',
        googleClientId: '123456-test.apps.googleusercontent.com',
      }),
    });
    expect(putCfg.status).toBe(200);
    const cfgJson = (await putCfg.json()) as { senderEmail: string; googleClientId: string };
    expect(cfgJson.senderEmail).toBe('custom.sender@gmail.com');
    expect(cfgJson.googleClientId).toBe('123456-test.apps.googleusercontent.com');

    // Public google-config reflects Admin setting
    const gCfgRes = await fetch(`${baseUrl}/auth/google-config`);
    expect(gCfgRes.status).toBe(200);
    const gCfgJson = (await gCfgRes.json()) as { clientId: string | null };
    expect(gCfgJson.clientId).toBe('123456-test.apps.googleusercontent.com');

    // Sending register code uses updated senderEmail
    const otpRes = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `check.sender.${Date.now()}@example.com` }),
    });
    expect(otpRes.status).toBe(200);
    const otpJson = (await otpRes.json()) as { senderEmail: string };
    expect(otpJson.senderEmail).toBe('custom.sender@gmail.com');

    // Restore default sender email
    await fetch(`${baseUrl}/admin/mail-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ senderEmail: TEST_SENDER_EMAIL, googleClientId: '' }),
    });

    // Registered user already has_password = true -> setup-password is blocked with 400
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.com', password: 'Password@123' }),
    });
    const loginJson = (await loginRes.json()) as {
      accessToken: string;
      user: { needs_password_setup?: boolean; has_password?: boolean };
    };
    expect(loginJson.user.needs_password_setup).toBe(false);
    expect(loginJson.user.has_password).toBe(true);

    const blockedSetup = await fetch(`${baseUrl}/auth/setup-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginJson.accessToken}` },
      body: JSON.stringify({ password: 'NewPass@123', confirmPassword: 'NewPass@123' }),
    });
    expect(blockedSetup.status).toBe(400);

    // Google user with has_password = 0 can create password via setup-password
    const { getDb } = await import('../src/db/database.js');
    const db = getDb();
    await db.prepare("UPDATE profiles SET auth_provider = 'GOOGLE', has_password = 0 WHERE email = ?").run('newuser@example.com');

    const mismatchSetup = await fetch(`${baseUrl}/auth/setup-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginJson.accessToken}` },
      body: JSON.stringify({ password: 'NewPass@123', confirmPassword: 'Different' }),
    });
    expect(mismatchSetup.status).toBe(400);

    const okSetup = await fetch(`${baseUrl}/auth/setup-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginJson.accessToken}` },
      body: JSON.stringify({ password: 'NewPass@123', confirmPassword: 'NewPass@123' }),
    });
    expect(okSetup.status).toBe(200);
    const okSetupJson = (await okSetup.json()) as { user: { has_password: boolean } };
    expect(okSetupJson.user.has_password).toBe(true);

    // Admin receives activity notifications for user schedule actions & account deletion (without private titles)
    const adminNotifsRes = await fetch(`${baseUrl}/admin/notifications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminNotifsRes.status).toBe(200);
    const adminNotifsJson = (await adminNotifsRes.json()) as {
      notifications: Array<{ title: string; message: string }>;
    };
    expect(adminNotifsJson.notifications.some((n) => n.title === 'Hoạt động lịch trình')).toBe(true);
    expect(adminNotifsJson.notifications.some((n) => n.title === 'Người dùng xóa tài khoản')).toBe(true);
  });

  it('OTP Burst Limit (5 free, 6th waits 30s), Email Templates, and Forgot Password Validation', async () => {
    const burstEmail = `burst.${Date.now()}@example.com`;
    for (let i = 1; i <= 5; i++) {
      const r = await fetch(`${baseUrl}/auth/send-register-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: burstEmail, full_name: 'Test User' }),
      });
      expect(r.status).toBe(200);
    }

    // 6th consecutive send within 30s must return 429 OTP_COOLDOWN
    const sixth = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: burstEmail }),
    });
    expect(sixth.status).toBe(429);
    const sixthJson = (await sixth.json()) as {
      details?: { code?: string; retryAfterSeconds?: number };
    };
    expect(sixthJson.details?.code).toBe('OTP_COOLDOWN');
    expect(sixthJson.details?.retryAfterSeconds).toBeGreaterThan(0);
    expect(sixthJson.details?.retryAfterSeconds).toBeLessThanOrEqual(30);

    // Forgot password rejects unregistered email (404) cleanly, accepts registered email (200)
    const missingFp = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'notfound.xyz@example.com' }),
    });
    expect(missingFp.status).toBe(404);

    const okFp = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.com' }),
    });
    expect(okFp.status).toBe(200);

    // Requests 2..5 succeed, 6th request within 60s returns 429 RESET_COOLDOWN
    for (let i = 2; i <= 5; i++) {
      const r = await fetch(`${baseUrl}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'newuser@example.com' }),
      });
      expect(r.status).toBe(200);
    }
    const sixthFp = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newuser@example.com' }),
    });
    expect(sixthFp.status).toBe(429);
    const sixthFpJson = (await sixthFp.json()) as {
      details?: { code?: string; retryAfterSeconds?: number };
    };
    expect(sixthFpJson.details?.code).toBe('RESET_COOLDOWN');
    expect(sixthFpJson.details?.retryAfterSeconds).toBeGreaterThan(0);
    expect(sixthFpJson.details?.retryAfterSeconds).toBeLessThanOrEqual(60);

    // Email HTML builder includes CID web logo, Facebook & Zalo links
    const { buildDailyFlowEmailHtml } = await import('../src/services/mailService.js');
    const html = buildDailyFlowEmailHtml({ bodyHtml: '<p>Test</p>' });
    expect(html).toContain('cid:dailyflow-logo');
    expect(html).toContain('https://www.facebook.com/share/1AHwX5E1ej/');
    expect(html).toContain('https://zalo.me/0932525650');
    expect(html).toContain('0932525650');
  });

  it('Enforces strong password rules, strict email syntax, and numeric-only registration OTP', async () => {
    // Strict email syntax rejection on send-register-code & forgot-password
    const badEmailRes = await fetch(`${baseUrl}/auth/send-register-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bad.email@incomplete' }),
    });
    expect(badEmailRes.status).toBe(400);

    const badFpEmailRes = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid-email' }),
    });
    expect(badFpEmailRes.status).toBe(400);

    // Non-numeric verification code rejected
    const nonDigitCodeRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'strongcheck@example.com',
        password: 'Strong@123',
        confirmPassword: 'Strong@123',
        verification_code: 'abc123',
        full_name: 'Strong User',
      }),
    });
    expect(nonDigitCodeRes.status).toBe(400);

    // Weak password (missing special char / uppercase / digit / < 8 chars) rejected on register
    const weakPwRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'strongcheck@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        verification_code: '123456',
        full_name: 'Strong User',
      }),
    });
    expect(weakPwRes.status).toBe(400);

    // Weak password rejected on change-password
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_USER_EMAIL, password: TEST_USER_PASS }),
    });
    const { accessToken } = (await loginRes.json()) as { accessToken: string };
    const weakChangeRes = await fetch(`${baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ currentPassword: TEST_USER_PASS, newPassword: 'weakpass1' }),
    });
    expect(weakChangeRes.status).toBe(400);
  });

  it('Sync integrity: PUT /schedules/:id syncs timestamps, Reminders sync jobs, font_size & null clears work, refresh_tokens revoke on lock, and expired Telegram callbacks respect completed tasks', async () => {
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_USER_EMAIL, password: TEST_USER_PASS }),
    });
    const { accessToken, user } = (await loginRes.json()) as { accessToken: string; user: { id: string } };

    // 1. Settings: font_size persisted, null daily_summary_time clears, invalid timezone rejected
    const badTzRes = await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ timezone: 'Mars/Phobos' }),
    });
    expect(badTzRes.status).toBe(400);

    const setRes = await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ font_size: 'LARGE', daily_summary_enabled: true, daily_summary_time: '21:15' }),
    });
    expect(setRes.status).toBe(200);
    const setJson = (await setRes.json()) as { settings: { font_size: string; daily_summary_time: string | null } };
    expect(setJson.settings.font_size).toBe('LARGE');
    expect(setJson.settings.daily_summary_time).toBe('21:15');

    const clearSetRes = await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ daily_summary_time: null }),
    });
    expect(clearSetRes.status).toBe(200);
    const clearSetJson = (await clearSetRes.json()) as { settings: { daily_summary_time: string | null } };
    expect(clearSetJson.settings.daily_summary_time).toBeNull();

    // 2. PUT /schedules/:id keeps schedules.start_at in sync with schedule_occurrences.start_at & reminders CRUD syncs jobs
    const tomorrow = new Date(Date.now() + 2 * 86400_000);
    const ymd = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;
    const start1 = `${ymd}T09:00:00.000Z`;
    const end1 = `${ymd}T10:00:00.000Z`;
    const start2 = `${ymd}T11:00:00.000Z`;
    const end2 = `${ymd}T12:00:00.000Z`;

    const createRes = await fetch(`${baseUrl}/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        title: 'Sync Test Task',
        start_at: start1,
        end_at: end1,
        reminders: [{ minutes_before: 10, channel: 'IN_APP', is_enabled: true }],
      }),
    });
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as { schedule: { id: string } };
    const schedId = createdJson.schedule.id;

    const updRes = await fetch(`${baseUrl}/schedules/${schedId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ start_at: start2, end_at: end2 }),
    });
    expect(updRes.status).toBe(200);
    const updJson = (await updRes.json()) as {
      schedule: { start_at: string; occurrences: Array<{ id: string; start_at: string }> };
    };
    expect(updJson.schedule.start_at).toBe(start2);
    expect(updJson.schedule.occurrences[0].start_at).toBe(start2);

    // POST /reminders creates notification_job; DELETE /reminders/:id skips it
    const addRemRes = await fetch(`${baseUrl}/reminders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ schedule_id: schedId, minutes_before: 30, channel: 'IN_APP', is_enabled: true }),
    });
    expect(addRemRes.status).toBe(201);
    const { reminder } = (await addRemRes.json()) as { reminder: { id: string } };

    const { getDb } = await import('../src/db/database.js');
    const db = getDb();
    const jobAfterPost = await db
      .prepare("SELECT status FROM notification_jobs WHERE reminder_id = ? AND status = 'PENDING'")
      .get<{ status: string }>(reminder.id);
    expect(jobAfterPost?.status).toBe('PENDING');

    // Disabling reminder via PUT /reminders/:id skips job; re-enabling sets it back to PENDING
    const disableRemRes = await fetch(`${baseUrl}/reminders/${reminder.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ is_enabled: false }),
    });
    expect(disableRemRes.status).toBe(200);
    const jobAfterDisable = await db
      .prepare('SELECT status FROM notification_jobs WHERE reminder_id = ?')
      .get<{ status: string }>(reminder.id);
    expect(jobAfterDisable?.status).toBe('SKIPPED');

    const enableRemRes = await fetch(`${baseUrl}/reminders/${reminder.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ is_enabled: true }),
    });
    expect(enableRemRes.status).toBe(200);
    const jobAfterEnable = await db
      .prepare('SELECT status FROM notification_jobs WHERE reminder_id = ?')
      .get<{ status: string }>(reminder.id);
    expect(jobAfterEnable?.status).toBe('PENDING');

    // Deleting reminder cascades and cleans up notification_jobs
    const delRemRes = await fetch(`${baseUrl}/reminders/${reminder.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(delRemRes.status).toBe(200);
    const jobAfterDel = await db
      .prepare('SELECT status FROM notification_jobs WHERE reminder_id = ?')
      .get<{ status: string }>(reminder.id);
    expect(jobAfterDel).toBeUndefined();

    // 3. Focus session rejects foreign/non-existent occurrence_id with 404
    const badFocus = await fetch(`${baseUrl}/focus-sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ duration_seconds: 1500, occurrence_id: '00000000-0000-4000-8000-000000000000' }),
    });
    expect(badFocus.status).toBe(404);

    // 4. Sync-version bumps on Habit check-in & Admin broadcast
    const v1Res = await fetch(`${baseUrl}/schedules/sync-version`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const { version: v1 } = (await v1Res.json()) as { version: number };

    const adminLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASS }),
    });
    const { accessToken: adminToken } = (await adminLoginRes.json()) as { accessToken: string };
    await fetch(`${baseUrl}/admin/notifications/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ title: 'Sync Ping', message: 'Check version bump' }),
    });

    const v2Res = await fetch(`${baseUrl}/schedules/sync-version`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const { version: v2 } = (await v2Res.json()) as { version: number };
    expect(v2).toBeGreaterThan(v1);

    // 5. Expired Telegram button does NOT overwrite an already COMPLETED occurrence
    const { processTelegramCallbackQuery } = await import('../src/routes/integration.routes.js');
    const oldStartIso = new Date(Date.now() - 3600_000).toISOString();
    const compOccId = 'occ-already-done-' + Date.now();
    const compSchedId = 'sched-already-done-' + Date.now();
    const nowIso = new Date().toISOString();
    await db
      .prepare('INSERT INTO schedules (id, user_id, title, start_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(compSchedId, user.id, 'Already Completed', oldStartIso, nowIso, nowIso);
    await db
      .prepare(
        `INSERT INTO schedule_occurrences (id, schedule_id, original_start_at, start_at, status, completed_at, created_at)
         VALUES (?, ?, ?, ?, 'COMPLETED', ?, ?)`
      )
      .run(compOccId, compSchedId, oldStartIso, oldStartIso, nowIso, nowIso);
    await db
      .prepare(
        `INSERT OR REPLACE INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
         VALUES (?, ?, 'TELEGRAM', 'tg-sync-test', '99887766', 'CONNECTED', ?)`
      )
      .run('integ-sync-test', user.id, nowIso);
    await db
      .prepare(
        `INSERT INTO notifications (id, user_id, occurrence_id, title, message, channel, status, is_read, created_at)
         VALUES (?, ?, ?, 'Nhắc việc', 'Nội dung gốc', 'TELEGRAM', 'SENT', 0, ?)`
      )
      .run('notif-already-done', user.id, compOccId, nowIso);

    await processTelegramCallbackQuery({
      id: 'cb-already-done',
      data: `complete:${compOccId}`,
      message: { chat: { id: '99887766' }, message_id: 1, text: 'Nội dung gốc' },
    });

    const notifRow = (await db
      .prepare('SELECT message, action_resolved_at FROM notifications WHERE id = ?')
      .get<{ message: string; action_resolved_at: string | null }>('notif-already-done'))!;
    expect(notifRow.message).not.toContain('Chưa hoàn thành');
    expect(notifRow.action_resolved_at).not.toBeNull();
  });

  it('Security hardening: encrypts Gmail App Password at rest (AES-256-GCM) and rejects invalid webhook secret', async () => {
    const adminLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASS }),
    });
    const { accessToken: adminToken } = (await adminLoginRes.json()) as { accessToken: string };

    const samplePass = 'abcd efgh ijkl mnop';
    const saveRes = await fetch(`${baseUrl}/admin/mail-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        senderEmail: TEST_SENDER_EMAIL,
        appPassword: samplePass,
      }),
    });
    expect(saveRes.status).toBe(200);

    const { getDb } = await import('../src/db/database.js');
    const db = getDb();
    const row = (await db
      .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'mail_sender_app_password'")
      .get<{ setting_value: string }>())!;
    const storedVal = JSON.parse(row.setting_value) as string;
    expect(storedVal.startsWith('enc:v1:')).toBe(true);
    expect(storedVal).not.toContain('abcdefghijklmnop');

    const { getMailConfig } = await import('../src/services/mailService.js');
    expect((await getMailConfig()).appPassword).toBe('abcdefghijklmnop');

    // Webhook secret validation rejects invalid token with 403
    const { env } = await import('../src/config/env.js');
    const prevSecret = env.telegramWebhookSecret;
    env.telegramWebhookSecret = 'test-webhook-secret-123';
    try {
      const badHook = await fetch(`${baseUrl}/integrations/telegram/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong' },
        body: JSON.stringify({}),
      });
      expect(badHook.status).toBe(403);
    } finally {
      env.telegramWebhookSecret = prevSecret;
    }
  });
});
