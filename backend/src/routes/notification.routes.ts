import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { createJobsForOccurrence } from '../services/scheduleService.js';
import { bumpUserSync } from '../services/syncService.js';
import { newId } from '../utils/crypto.js';

const router = Router();
router.use('/notifications', authenticate, requireRole('USER'));
router.use('/reminders', authenticate, requireRole('USER'));
router.use('/push', authenticate, requireRole('USER'));

router.get('/notifications', (req, res) => {
  const db = getDb();
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(req.user!.id);
  const unreadRow = db
    .prepare('SELECT COUNT(*) as unread FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user!.id) as { unread: number };

  res.json({ notifications, unreadCount: unreadRow.unread });
});

router.patch('/notifications/read-all', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user!.id);
  res.json({ message: 'Đã đánh dấu tất cả thông báo là đã đọc.' });
});

router.patch('/notifications/:id/read', (req, res, next) => {
  try {
    const isRead = req.body?.is_read === false ? 0 : 1;
    const db = getDb();
    const resUpdate = db
      .prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?')
      .run(isRead, req.params.id, req.user!.id);
    if (resUpdate.changes === 0) {
      throw new AppError('Không tìm thấy thông báo.', 404);
    }
    res.json({ message: 'Đã cập nhật trạng thái thông báo.' });
  } catch (err) {
    next(err);
  }
});

router.post('/reminders', (req, res, next) => {
  try {
    const body = z
      .object({
        schedule_id: z.string().uuid(),
        minutes_before: z.number().int().min(0).max(10080),
        channel: z.enum(['IN_APP', 'WEB_PUSH', 'TELEGRAM', 'MESSENGER', 'ZALO']),
        is_enabled: z.boolean().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const sched = db
      .prepare('SELECT id FROM schedules WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
      .get(body.schedule_id, req.user!.id);
    if (!sched) {
      throw new AppError('Không tìm thấy lịch trình.', 404);
    }

    const id = newId();
    const nowIso = new Date().toISOString();
    const isEnabled = body.is_enabled === false ? 0 : 1;
    db.prepare(
      'INSERT INTO reminders (id, schedule_id, minutes_before, channel, is_enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, body.schedule_id, body.minutes_before, body.channel, isEnabled, nowIso);

    if (isEnabled) {
      const activeOccs = db
        .prepare(
          `SELECT id, start_at FROM schedule_occurrences
           WHERE schedule_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED')`
        )
        .all(body.schedule_id) as Array<{ id: string; start_at: string }>;
      for (const occ of activeOccs) {
        createJobsForOccurrence(occ.id, occ.start_at, [
          { id, minutes_before: body.minutes_before, is_enabled: isEnabled },
        ]);
      }
    }

    bumpUserSync(req.user!.id);
    const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
    res.status(201).json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.put('/reminders/:id', (req, res, next) => {
  try {
    const body = z
      .object({
        minutes_before: z.number().int().min(0).max(10080).optional(),
        channel: z.enum(['IN_APP', 'WEB_PUSH', 'TELEGRAM', 'MESSENGER', 'ZALO']).optional(),
        is_enabled: z.boolean().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const row = db
      .prepare(
        `SELECT r.id, r.schedule_id, r.minutes_before, r.is_enabled FROM reminders r
         JOIN schedules s ON s.id = r.schedule_id
         WHERE r.id = ? AND s.user_id = ?`
      )
      .get(req.params.id, req.user!.id) as
      | { id: string; schedule_id: string; minutes_before: number; is_enabled: number }
      | undefined;
    if (!row) throw new AppError('Không tìm thấy cấu hình nhắc nhở.', 404);

    db.prepare(
      `UPDATE reminders
       SET minutes_before = COALESCE(?, minutes_before),
           channel = COALESCE(?, channel),
           is_enabled = COALESCE(?, is_enabled)
       WHERE id = ?`
    ).run(
      body.minutes_before ?? null,
      body.channel ?? null,
      body.is_enabled === undefined ? null : body.is_enabled ? 1 : 0,
      req.params.id
    );

    db.prepare(
      `UPDATE notification_jobs SET status = 'SKIPPED'
       WHERE reminder_id = ? AND status IN ('PENDING', 'RETRY')`
    ).run(req.params.id);

    const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(req.params.id) as {
      id: string;
      minutes_before: number;
      is_enabled: number;
    };
    if (reminder.is_enabled) {
      const activeOccs = db
        .prepare(
          `SELECT id, start_at FROM schedule_occurrences
           WHERE schedule_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED')`
        )
        .all(row.schedule_id) as Array<{ id: string; start_at: string }>;
      for (const occ of activeOccs) {
        createJobsForOccurrence(occ.id, occ.start_at, [reminder]);
      }
    }

    bumpUserSync(req.user!.id);
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.delete('/reminders/:id', (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT r.id FROM reminders r
         JOIN schedules s ON s.id = r.schedule_id
         WHERE r.id = ? AND s.user_id = ?`
      )
      .get(req.params.id, req.user!.id);
    if (!row) throw new AppError('Không tìm thấy cấu hình nhắc nhở.', 404);

    db.prepare(
      `UPDATE notification_jobs SET status = 'SKIPPED'
       WHERE reminder_id = ? AND status IN ('PENDING', 'RETRY')`
    ).run(req.params.id);
    db.prepare('DELETE FROM reminders WHERE id = ?').run(req.params.id);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã xóa nhắc nhở.' });
  } catch (err) {
    next(err);
  }
});

router.get('/push/subscriptions', (req, res) => {
  const db = getDb();
  const subscriptions = db
    .prepare('SELECT id, endpoint, device_name, is_active, created_at FROM push_subscriptions WHERE user_id = ?')
    .all(req.user!.id);
  res.json({ subscriptions });
});

router.post('/push/subscribe', (req, res, next) => {
  try {
    const body = z
      .object({
        endpoint: z.string().url(),
        keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
        device_name: z.string().max(100).optional(),
      })
      .parse(req.body);

    const db = getDb();
    const nowIso = new Date().toISOString();
    const existing = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').get(body.endpoint) as
      | { id: string }
      | undefined;

    if (existing) {
      db.prepare('UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth_key = ?, is_active = 1 WHERE id = ?').run(
        req.user!.id,
        body.keys.p256dh,
        body.keys.auth,
        existing.id
      );
      res.json({ subscription: db.prepare('SELECT * FROM push_subscriptions WHERE id = ?').get(existing.id) });
      return;
    }

    const id = newId();
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth_key, device_name, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, req.user!.id, body.endpoint, body.keys.p256dh, body.keys.auth, body.device_name || 'Web Browser', nowIso);

    res.status(201).json({ subscription: db.prepare('SELECT * FROM push_subscriptions WHERE id = ?').get(id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/push/subscribe/:id', (req, res, next) => {
  try {
    const db = getDb();
    const result = db
      .prepare('DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user!.id);
    if (result.changes === 0) throw new AppError('Không tìm thấy thiết bị đăng ký.', 404);
    res.json({ message: 'Đã hủy đăng ký thông báo đẩy.' });
  } catch (err) {
    next(err);
  }
});

export default router;
