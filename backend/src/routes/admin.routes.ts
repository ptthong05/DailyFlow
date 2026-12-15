import { Router } from 'express';
import { z } from 'zod';
import { getDb, withTransaction } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { runSchedulerTick } from '../services/schedulerService.js';
import { dispatchNotification, escapeHtml } from '../services/notificationService.js';
import { bumpUserSync } from '../services/syncService.js';
import { buildDailyFlowEmailHtml, getMailConfigPublic, sendMail, updateMailConfig } from '../services/mailService.js';
import { newId } from '../utils/crypto.js';
import type { NotificationChannel } from '../types/index.js';

const router = Router();
router.use('/admin', authenticate, requireRole('ADMIN'));

async function writeAuditLog(params: {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
}) {
  const db = getDb();
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, old_value, new_value, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId(),
      params.actorId,
      params.action,
      params.targetType,
      params.targetId || null,
      params.oldValue !== undefined ? JSON.stringify(params.oldValue) : null,
      params.newValue !== undefined ? JSON.stringify(params.newValue) : null,
      params.reason || null,
      new Date().toISOString()
    );
}

// FR-ADM-DASH-01..09 (aggregated counts only, never private user schedule contents)
router.get('/admin/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const activityPage = Math.max(1, Number(req.query.activityPage || 1));
    const activityLimit = Math.min(50, Math.max(1, Number(req.query.activityLimit || 10)));
    const activityOffset = (activityPage - 1) * activityLimit;
    const growthDays = Number(req.query.days) === 30 ? 30 : 7;

    const [userStats, schedCount, jobStats, notifTotal, channelStats, latestScheduler, totalAuditsRow, recentAudits] =
      await Promise.all([
        db
          .prepare(
            `SELECT
               COUNT(*) as totalUsers,
               SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as activeUsers,
               SUM(CASE WHEN status = 'LOCKED' THEN 1 ELSE 0 END) as lockedUsers
             FROM profiles`
          )
          .get<{ totalUsers: number; activeUsers: number; lockedUsers: number }>(),
        db
          .prepare('SELECT COUNT(*) as totalSchedules FROM schedules WHERE deleted_at IS NULL')
          .get<{ totalSchedules: number }>(),
        db
          .prepare(
            `SELECT
               COUNT(*) as totalJobs,
               SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) as sentCount,
               SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) as failedCount,
               SUM(CASE WHEN status IN ('PENDING', 'RETRY', 'PROCESSING') THEN 1 ELSE 0 END) as pendingCount
             FROM notification_jobs`
          )
          .get<{ totalJobs: number; sentCount: number; failedCount: number; pendingCount: number }>(),
        db.prepare('SELECT COUNT(*) as cnt FROM notifications').get<{ cnt: number }>(),
        db
          .prepare(
            `SELECT n.channel, COUNT(*) as count
             FROM notifications n
             JOIN profiles p ON p.id = n.user_id
             WHERE p.role = 'USER'
               AND n.status = 'SENT'
               AND n.channel IN ('TELEGRAM', 'ZALO', 'MESSENGER')
             GROUP BY n.channel`
          )
          .all<{ channel: string; count: number }>(),
        db.prepare('SELECT * FROM scheduler_logs ORDER BY started_at DESC LIMIT 1').get(),
        db.prepare('SELECT COUNT(*) as total FROM audit_logs').get<{ total: number }>(),
        db
          .prepare(
            `SELECT a.id, a.action, a.target_type, a.reason, a.created_at, p.full_name as actor_name
             FROM audit_logs a
             LEFT JOIN profiles p ON p.id = a.actor_id
             ORDER BY a.created_at DESC
             LIMIT ? OFFSET ?`
          )
          .all(activityLimit, activityOffset),
      ]);

    const totalAudits = totalAuditsRow?.total || 0;
    const totalActivityPages = Math.max(1, Math.ceil(totalAudits / activityLimit));
    const uStats = userStats || { totalUsers: 0, activeUsers: 0, lockedUsers: 0 };
    const sCount = schedCount || { totalSchedules: 0 };
    const jStats = jobStats || { totalJobs: 0, sentCount: 0, failedCount: 0, pendingCount: 0 };
    const nTotal = notifTotal || { cnt: 0 };

    const successRate =
      jStats.totalJobs > 0 ? Math.round(((jStats.sentCount || 0) / jStats.totalJobs) * 1000) / 10 : 100;

    // Build 7-day or 30-day growth series from profiles/schedules
    const growthPoints = Array.from({ length: growthDays }, (_, idx) => {
      const i = growthDays - 1 - idx;
      const d = new Date();
      d.setDate(d.getDate() - i);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const dayEnd = new Date(d);
      dayEnd.setHours(23, 59, 59, 999);
      return { label, endIso: dayEnd.toISOString() };
    });

    const growth = await Promise.all(
      growthPoints.map(async (pt) => {
        const [uRow, sRow] = await Promise.all([
          db.prepare('SELECT COUNT(*) as c FROM profiles WHERE created_at <= ?').get<{ c: number }>(pt.endIso),
          db
            .prepare('SELECT COUNT(*) as c FROM schedules WHERE deleted_at IS NULL AND created_at <= ?')
            .get<{ c: number }>(pt.endIso),
        ]);
        return { label: pt.label, users: uRow?.c || 0, schedules: sRow?.c || 0 };
      })
    );

    res.json({
      kpis: {
        totalUsers: uStats.totalUsers || 0,
        activeUsers: uStats.activeUsers || 0,
        lockedUsers: uStats.lockedUsers || 0,
        totalSchedules: sCount.totalSchedules || 0,
        totalNotifications: nTotal.cnt || 0,
        totalJobs: jStats.totalJobs || 0,
        sentJobs: jStats.sentCount || 0,
        failedJobs: jStats.failedCount || 0,
        pendingJobs: jStats.pendingCount || 0,
        successRate,
      },
      growth,
      channelStats,
      latestScheduler: latestScheduler || null,
      recentAudits,
      auditPagination: {
        page: activityPage,
        limit: activityLimit,
        total: totalAudits,
        totalPages: totalActivityPages,
      },
    });
  } catch (err) {
    next(err);
  }
});

// FR-ADM-USR-01..08 (Never return password_hash or private schedule contents)
router.get('/admin/users', async (req, res, next) => {
  try {
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';

    let where = '1=1';
    const params: string[] = [];

    if (search) {
      where += ' AND (p.full_name LIKE ? OR p.email LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status === 'ACTIVE' || status === 'LOCKED') {
      where += ' AND p.status = ?';
      params.push(status);
    }

    const users = await db
      .prepare(
        `SELECT p.id, p.email, p.full_name, p.avatar_url, p.role, p.status, p.locked_reason, p.locked_at, p.created_at, p.updated_at,
                (SELECT COUNT(*) FROM schedules s WHERE s.user_id = p.id AND s.deleted_at IS NULL) as schedule_count
         FROM profiles p
         WHERE ${where}
         ORDER BY p.created_at DESC`
      )
      .all(...params);

    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/users/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const user = await db
      .prepare(
        `SELECT id, email, full_name, avatar_url, role, status, locked_reason, locked_at, created_at, updated_at
         FROM profiles WHERE id = ?`
      )
      .get(req.params.id);

    if (!user) throw new AppError('Không tìm thấy tài khoản.', 404);

    // Aggregate count only (BR-06, TC-26)
    const [stats, audits] = await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) as schedule_count
           FROM schedules WHERE user_id = ? AND deleted_at IS NULL`
        )
        .get(req.params.id),
      db.prepare('SELECT * FROM audit_logs WHERE target_id = ? ORDER BY created_at DESC LIMIT 20').all(req.params.id),
    ]);

    res.json({ user, stats, audits });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/users/:id/lock', async (req, res, next) => {
  try {
    const { reason } = z
      .object({ reason: z.string().min(3, 'Vui lòng nhập lý do khóa tài khoản (tối thiểu 3 ký tự)') })
      .parse(req.body);

    if (req.params.id === req.user!.id) {
      throw new AppError('ADMIN không thể tự khóa tài khoản của chính mình.', 400);
    }

    const db = getDb();
    const target = await db
      .prepare('SELECT id, role, status FROM profiles WHERE id = ?')
      .get<{ id: string; role: string; status: string }>(req.params.id);

    if (!target) throw new AppError('Không tìm thấy tài khoản.', 404);
    if (target.role === 'ADMIN') {
      throw new AppError('Không thể khóa tài khoản quản trị viên.', 403);
    }

    const nowIso = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx
        .prepare("UPDATE profiles SET status = 'LOCKED', locked_reason = ?, locked_at = ?, updated_at = ? WHERE id = ?")
        .run(reason.trim(), nowIso, nowIso, target.id);

      await tx
        .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(nowIso, target.id);

      // BR-30: Stop pending notification jobs for locked user
      await tx
        .prepare(
          `UPDATE notification_jobs SET status = 'SKIPPED', last_error = 'Tài khoản bị khóa'
           WHERE status IN ('PENDING', 'RETRY')
             AND occurrence_id IN (
               SELECT o.id FROM schedule_occurrences o
               JOIN schedules s ON s.id = o.schedule_id
               WHERE s.user_id = ?
             )`
        )
        .run(target.id);

      await writeAuditLog({
        actorId: req.user!.id,
        action: 'LOCK_USER',
        targetType: 'USER',
        targetId: target.id,
        oldValue: { status: target.status },
        newValue: { status: 'LOCKED' },
        reason: reason.trim(),
      });
    });

    res.json({ message: 'Đã khóa tài khoản thành công.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/users/:id/unlock', async (req, res, next) => {
  try {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Mở khóa tài khoản';
    const db = getDb();
    const target = await db
      .prepare('SELECT id, status FROM profiles WHERE id = ?')
      .get<{ id: string; status: string }>(req.params.id);

    if (!target) throw new AppError('Không tìm thấy tài khoản.', 404);

    const nowIso = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx
        .prepare(
          "UPDATE profiles SET status = 'ACTIVE', locked_reason = NULL, locked_at = NULL, deleted_at = NULL, updated_at = ? WHERE id = ?"
        )
        .run(nowIso, target.id);

      // BR-38: Restore only still-valid future notification jobs
      await tx
        .prepare(
          `UPDATE notification_jobs SET status = 'PENDING', last_error = NULL
           WHERE status = 'SKIPPED'
             AND scheduled_at >= ?
             AND occurrence_id IN (
               SELECT o.id FROM schedule_occurrences o
               JOIN schedules s ON s.id = o.schedule_id
               WHERE s.user_id = ? AND s.deleted_at IS NULL AND o.status = 'PENDING'
             )`
        )
        .run(nowIso, target.id);

      await writeAuditLog({
        actorId: req.user!.id,
        action: 'UNLOCK_USER',
        targetType: 'USER',
        targetId: target.id,
        oldValue: { status: target.status },
        newValue: { status: 'ACTIVE' },
        reason,
      });
    });

    res.json({ message: 'Đã mở khóa tài khoản thành công.' });
  } catch (err) {
    next(err);
  }
});

// FR-ADM-NOT-01..07 (Technical metadata only, no private schedule title/message)
router.get('/admin/notification-jobs', async (req, res, next) => {
  try {
    const db = getDb();
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const channel = typeof req.query.channel === 'string' ? req.query.channel : '';

    let where = '1=1';
    const params: string[] = [];
    if (status) {
      where += ' AND j.status = ?';
      params.push(status);
    }
    if (channel) {
      where += ' AND r.channel = ?';
      params.push(channel);
    }

    const jobs = await db
      .prepare(
        `SELECT j.id, j.scheduled_at, j.status, j.retry_count, j.last_error, j.sent_at, j.created_at,
                r.channel, p.email as user_email
         FROM notification_jobs j
         JOIN reminders r ON r.id = j.reminder_id
         JOIN schedule_occurrences o ON o.id = j.occurrence_id
         JOIN schedules s ON s.id = o.schedule_id
         JOIN profiles p ON p.id = s.user_id
         WHERE ${where}
         ORDER BY j.created_at DESC
         LIMIT 100`
      )
      .all(...params);

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/notification-jobs/:id/retry', async (req, res, next) => {
  try {
    const db = getDb();
    const job = await db
      .prepare('SELECT id, status FROM notification_jobs WHERE id = ?')
      .get<{ id: string; status: string }>(req.params.id);
    if (!job) throw new AppError('Không tìm thấy tác vụ thông báo.', 404);
    if (job.status !== 'FAILED' && job.status !== 'RETRY') {
      throw new AppError('Chỉ có thể thử lại các tác vụ đang ở trạng thái thất bại.', 400);
    }

    await db
      .prepare(`UPDATE notification_jobs SET status = 'PENDING', next_retry_at = NULL, locked_until = NULL WHERE id = ?`)
      .run(job.id);

    await writeAuditLog({
      actorId: req.user!.id,
      action: 'RETRY_NOTIFICATION_JOB',
      targetType: 'NOTIFICATION_JOB',
      targetId: job.id,
      reason: 'Quản trị viên kích hoạt thử lại tác vụ gửi thông báo',
    });

    res.json({ message: 'Đã đưa tác vụ vào hàng đợi gửi lại.' });
  } catch (err) {
    next(err);
  }
});

// FR-ADM-SYS-01..09
router.get('/admin/scheduler/status', async (_req, res, next) => {
  try {
    const db = getDb();
    const [latest, counts] = await Promise.all([
      db.prepare('SELECT * FROM scheduler_logs ORDER BY started_at DESC LIMIT 1').get(),
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN status IN ('PENDING', 'RETRY') THEN 1 ELSE 0 END) as pendingCount,
             SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) as failedCount,
             SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) as sentCount
           FROM notification_jobs`
        )
        .get(),
    ]);

    res.json({ latest, counts });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/scheduler/logs', async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const [totalRow, logs] = await Promise.all([
      db.prepare('SELECT COUNT(*) as total FROM scheduler_logs').get<{ total: number }>(),
      db.prepare('SELECT * FROM scheduler_logs ORDER BY started_at DESC LIMIT ? OFFSET ?').all(limit, offset),
    ]);

    const total = totalRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.json({ logs, total, page, limit, totalPages });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/scheduler/run-now', async (req, res, next) => {
  try {
    const summary = await runSchedulerTick();
    await writeAuditLog({
      actorId: req.user!.id,
      action: 'TRIGGER_SCHEDULER',
      targetType: 'SCHEDULER',
      newValue: summary,
      reason: 'Kích hoạt kiểm tra Scheduler thủ công',
    });
    res.json({ message: 'Đã chạy kiểm tra Scheduler.', summary });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/system-settings', async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db
      .prepare('SELECT * FROM system_settings ORDER BY setting_key ASC')
      .all<{
        id: string;
        setting_key: string;
        setting_value: string;
        description: string | null;
        updated_at: string;
      }>();
    const settings = rows.map((r) => ({
      ...r,
      setting_value: JSON.parse(r.setting_value),
    }));
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put('/admin/system-settings', async (req, res, next) => {
  try {
    const body = z
      .object({
        setting_key: z.string().min(1),
        setting_value: z.unknown(),
      })
      .parse(req.body);

    const db = getDb();
    const existing = await db
      .prepare('SELECT setting_value FROM system_settings WHERE setting_key = ?')
      .get<{ setting_value: string }>(body.setting_key);

    const nowIso = new Date().toISOString();
    const valStr = JSON.stringify(body.setting_value);

    if (existing) {
      await db
        .prepare('UPDATE system_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?')
        .run(valStr, req.user!.id, nowIso, body.setting_key);
    } else {
      await db
        .prepare('INSERT INTO system_settings (id, setting_key, setting_value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(newId(), body.setting_key, valStr, req.user!.id, nowIso);
    }

    await writeAuditLog({
      actorId: req.user!.id,
      action: 'UPDATE_SYSTEM_SETTING',
      targetType: 'SYSTEM_SETTING',
      oldValue: existing ? JSON.parse(existing.setting_value) : null,
      newValue: body.setting_value,
      reason: `Cập nhật cấu hình ${body.setting_key}`,
    });

    res.json({ message: 'Đã cập nhật cấu hình hệ thống.' });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/audit-logs', async (_req, res, next) => {
  try {
    const db = getDb();
    const logs = await db
      .prepare(
        `SELECT a.*, p.full_name as actor_name, p.email as actor_email
         FROM audit_logs a
         LEFT JOIN profiles p ON p.id = a.actor_id
         ORDER BY a.created_at DESC
         LIMIT 100`
      )
      .all();
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

// Admin Notifications & Broadcast to all USERs
router.get('/admin/notifications', async (req, res, next) => {
  try {
    const db = getDb();
    const [notifications, unreadRow] = await Promise.all([
      db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(req.user!.id),
      db
        .prepare('SELECT COUNT(*) as unread FROM notifications WHERE user_id = ? AND is_read = 0')
        .get<{ unread: number }>(req.user!.id),
    ]);
    res.json({ notifications, unreadCount: unreadRow?.unread || 0 });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/notifications/sent', async (req, res, next) => {
  try {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const [totalRow, rows] = await Promise.all([
      db.prepare("SELECT COUNT(*) as total FROM audit_logs WHERE action = 'BROADCAST_NOTIFICATION'").get<{ total: number }>(),
      db
        .prepare(
          `SELECT a.id, a.new_value, a.reason, a.created_at, p.full_name as actor_name
           FROM audit_logs a
           LEFT JOIN profiles p ON p.id = a.actor_id
           WHERE a.action = 'BROADCAST_NOTIFICATION'
           ORDER BY a.created_at DESC
           LIMIT ? OFFSET ?`
        )
        .all<{
          id: string;
          new_value: string | null;
          reason: string | null;
          created_at: string;
          actor_name: string | null;
        }>(limit, offset),
    ]);
    const total = totalRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const items = rows.map((r) => {
      let parsed: {
        title?: string;
        message?: string;
        recipientCount?: number;
        include_connected_channels?: boolean;
      } = {};
      try {
        if (r.new_value) parsed = JSON.parse(r.new_value) as typeof parsed;
      } catch {
        // ignore malformed JSON
      }
      return {
        id: r.id,
        title: parsed.title || r.reason || 'Thông báo hệ thống',
        message: parsed.message || r.reason || '—',
        recipientCount: typeof parsed.recipientCount === 'number' ? parsed.recipientCount : 0,
        includeConnectedChannels: Boolean(parsed.include_connected_channels),
        actorName: r.actor_name || 'Admin',
        created_at: r.created_at,
      };
    });

    res.json({ items, total, page, limit, totalPages });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/notifications/read-all', async (req, res, next) => {
  try {
    const db = getDb();
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user!.id);
    res.json({ message: 'Đã đánh dấu tất cả thông báo là đã đọc.' });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/notifications/:id/read', async (req, res, next) => {
  try {
    const isRead = req.body?.is_read === false ? 0 : 1;
    const db = getDb();
    const result = await db
      .prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?')
      .run(isRead, req.params.id, req.user!.id);
    if (result.changes === 0) throw new AppError('Không tìm thấy thông báo.', 404);
    res.json({ message: 'Đã cập nhật trạng thái thông báo.' });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/notifications/broadcast', async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().min(1, 'Tiêu đề thông báo không được để trống').max(200),
        message: z.string().min(1, 'Nội dung thông báo không được để trống').max(2000),
        include_connected_channels: z.boolean().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const activeUsers = await db
      .prepare("SELECT id FROM profiles WHERE role = 'USER' AND status = 'ACTIVE'")
      .all<{ id: string }>();

    const nowIso = new Date().toISOString();

    await withTransaction(async (tx) => {
      const insertNotif = tx.prepare(
        `INSERT INTO notifications (id, user_id, title, message, channel, status, is_read, sent_at, created_at)
         VALUES (?, ?, ?, ?, 'IN_APP', 'SENT', 0, ?, ?)`
      );
      for (const u of activeUsers) {
        await insertNotif.run(newId(), u.id, body.title.trim(), body.message.trim(), nowIso, nowIso);
        bumpUserSync(u.id);
      }
      await writeAuditLog({
        actorId: req.user!.id,
        action: 'BROADCAST_NOTIFICATION',
        targetType: 'NOTIFICATION',
        newValue: {
          title: body.title.trim(),
          message: body.message.trim(),
          recipientCount: activeUsers.length,
          include_connected_channels: Boolean(body.include_connected_channels),
        },
        reason: `Gửi thông báo "${body.title.trim()}" tới ${activeUsers.length} người dùng`,
      });
    });

    if (body.include_connected_channels) {
      const connected = await db
        .prepare(
          `SELECT ui.user_id, ui.provider
           FROM user_integrations ui
           JOIN profiles p ON p.id = ui.user_id
           WHERE p.role = 'USER' AND p.status = 'ACTIVE' AND ui.status = 'CONNECTED'`
        )
        .all<{ user_id: string; provider: NotificationChannel }>();

      for (const c of connected) {
        await dispatchNotification({
          userId: c.user_id,
          channel: c.provider,
          title: body.title.trim(),
          message: body.message.trim(),
        }).catch(() => {});
      }
    }

    res.status(201).json({
      message: `Đã gửi thông báo đến ${activeUsers.length} người dùng.`,
      recipientCount: activeUsers.length,
    });
  } catch (err) {
    next(err);
  }
});

// Admin Email & Google OAuth Config (for Registration OTP & Forgot Password)
router.get('/admin/mail-settings', async (_req, res, next) => {
  try {
    res.json(await getMailConfigPublic());
  } catch (err) {
    next(err);
  }
});

router.put('/admin/mail-settings', async (req, res, next) => {
  try {
    const body = z
      .object({
        senderEmail: z.string().email('Email gửi tin không hợp lệ.'),
        appPassword: z.string().max(200).optional(),
        googleClientId: z.string().max(300).optional(),
      })
      .parse(req.body);

    await updateMailConfig({
      senderEmail: body.senderEmail,
      appPassword: body.appPassword,
      googleClientId: body.googleClientId,
      updatedBy: req.user!.id,
    });

    const pub = await getMailConfigPublic();
    await writeAuditLog({
      actorId: req.user!.id,
      action: 'UPDATE_MAIL_SETTINGS',
      targetType: 'SYSTEM_SETTING',
      newValue: {
        senderEmail: body.senderEmail.trim().toLowerCase(),
        hasAppPassword: Boolean(body.appPassword?.trim()) || pub.hasAppPassword,
      },
      reason: `Cập nhật email gửi mã xác nhận/quên mật khẩu: ${body.senderEmail.trim().toLowerCase()}`,
    });

    res.json({
      message: 'Đã lưu cấu hình email gửi mã & đăng nhập Google.',
      ...pub,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/mail-settings/test', async (req, res, next) => {
  try {
    const { targetEmail } = z
      .object({ targetEmail: z.string().email('Email nhận thử không hợp lệ.').optional() })
      .parse(req.body ?? {});
    const cfg = await getMailConfigPublic();
    const recipient = targetEmail?.trim().toLowerCase() || cfg.senderEmail;
    const result = await sendMail({
      to: recipient,
      subject: 'DailyFlow – Kiểm tra cấu hình gửi Email',
      text: `Email thử nghiệm gửi thành công từ ${cfg.senderEmail}.`,
      html: buildDailyFlowEmailHtml({
        headingHtml: `<h2 style="margin:14px 0 0;font-size:20px;font-weight:700;color:#0F172A;">Kiểm tra cấu hình Email</h2>`,
        bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">Email thử nghiệm từ <strong>DailyFlow</strong> đã được gửi thành công qua tài khoản <strong>${escapeHtml(cfg.senderEmail)}</strong>.</p>`,
      }),
    });
    if (!result.sent) {
      throw new AppError(result.error || 'Gửi email thử thất bại.', 400);
    }
    res.json({ message: `Đã gửi email thử nghiệm thành công từ ${result.senderEmail} tới ${recipient}.` });
  } catch (err) {
    next(err);
  }
});

export default router;
