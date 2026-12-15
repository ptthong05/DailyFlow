import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { bumpUserSync } from '../services/syncService.js';

const router = Router();
router.use('/statistics', authenticate, requireRole('USER'));
router.use('/settings', authenticate, requireRole('USER'));

async function computeStats(userId: string, days: number) {
  const db = getDb();
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);

  const rows = await db
    .prepare(
      `SELECT o.status, o.start_at, o.end_at, c.name as category_name, c.color as category_color
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.user_id = ? AND s.deleted_at IS NULL
         AND o.start_at >= ? AND o.start_at <= ?`
    )
    .all<{
      status: string;
      start_at: string;
      end_at: string | null;
      category_name: string | null;
      category_color: string | null;
    }>(userId, start.toISOString(), end.toISOString());

  // BR-27: Exclude CANCELLED tasks from completion rate
  const valid = rows.filter((r) => r.status !== 'CANCELLED');
  const completed = valid.filter((r) => r.status === 'COMPLETED').length;
  const overdue = valid.filter((r) => r.status === 'OVERDUE').length;
  const pending = valid.length - completed - overdue;
  const completionRate = valid.length > 0 ? Math.round((completed / valid.length) * 1000) / 10 : 0;

  // By category minutes
  const categoryMap = new Map<string, { name: string; color: string; count: number; minutes: number }>();
  for (const r of valid) {
    const key = r.category_name || 'Chưa phân loại';
    const color = r.category_color || '#64748B';
    const durMin = r.end_at ? Math.max(15, Math.round((new Date(r.end_at).getTime() - new Date(r.start_at).getTime()) / 60000)) : 30;
    const prev = categoryMap.get(key) || { name: key, color, count: 0, minutes: 0 };
    prev.count += 1;
    prev.minutes += durMin;
    categoryMap.set(key, prev);
  }

  // Daily breakdown
  const dailyMap = new Map<string, { date: string; total: number; completed: number }>();
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dailyMap.set(key, { date: key, total: 0, completed: 0 });
  }
  for (const r of valid) {
    const d = new Date(r.start_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const entry = dailyMap.get(key);
    if (entry) {
      entry.total += 1;
      if (r.status === 'COMPLETED') entry.completed += 1;
    }
  }

  return {
    totalValid: valid.length,
    completed,
    pending,
    overdue,
    completionRate,
    byCategory: Array.from(categoryMap.values()),
    dailyBreakdown: Array.from(dailyMap.values()),
  };
}

router.get('/statistics/daily', async (req, res, next) => {
  try {
    res.json(await computeStats(req.user!.id, 1));
  } catch (err) {
    next(err);
  }
});

router.get('/statistics/weekly', async (req, res, next) => {
  try {
    res.json(await computeStats(req.user!.id, 7));
  } catch (err) {
    next(err);
  }
});

router.get('/statistics/monthly', async (req, res, next) => {
  try {
    res.json(await computeStats(req.user!.id, 30));
  } catch (err) {
    next(err);
  }
});

router.get('/settings', async (req, res, next) => {
  try {
    const db = getDb();
    let settings = await db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id);
    if (!settings) {
      await db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(req.user!.id);
      settings = await db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id);
    }
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', async (req, res, next) => {
  try {
    const body = z
      .object({
        theme: z.enum(['LIGHT', 'DARK', 'SYSTEM']).optional(),
        font_size: z.enum(['SMALL', 'NORMAL', 'LARGE']).optional(),
        timezone: z.string().max(50).optional(),
        language: z.enum(['vi', 'en']).optional(),
        time_format: z.enum(['12H', '24H']).optional(),
        default_reminder: z.number().int().min(0).max(1440).optional(),
        week_start: z.number().int().min(0).max(1).optional(),
        quiet_hours_enabled: z.boolean().optional(),
        quiet_hours_start: z.string().nullable().optional(),
        quiet_hours_end: z.string().nullable().optional(),
        daily_summary_enabled: z.boolean().optional(),
        daily_summary_time: z
          .string()
          .regex(/^\d{2}:\d{2}$/, 'Giờ gửi không hợp lệ (HH:mm)')
          .nullable()
          .optional(),
      })
      .parse(req.body);

    if (body.timezone) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: body.timezone }).format(new Date());
      } catch {
        throw new AppError('Múi giờ không hợp lệ.', 400);
      }
    }

    const db = getDb();
    let existingSettings = await db
      .prepare('SELECT daily_summary_time, daily_summary_enabled FROM user_settings WHERE user_id = ?')
      .get<{ daily_summary_time: string | null; daily_summary_enabled: number }>(req.user!.id);
    if (!existingSettings) {
      await db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(req.user!.id);
      existingSettings = { daily_summary_time: null, daily_summary_enabled: 0 };
    }

    const resetLastSent =
      (body.daily_summary_time !== undefined && body.daily_summary_time !== existingSettings.daily_summary_time) ||
      (body.daily_summary_enabled === true && existingSettings.daily_summary_enabled === 0);

    await db
      .prepare(
        `UPDATE user_settings
         SET theme = COALESCE(?, theme),
             font_size = COALESCE(?, font_size),
             timezone = COALESCE(?, timezone),
             language = COALESCE(?, language),
             time_format = COALESCE(?, time_format),
             default_reminder = COALESCE(?, default_reminder),
             week_start = COALESCE(?, week_start),
             quiet_hours_enabled = COALESCE(?, quiet_hours_enabled),
             quiet_hours_start = CASE WHEN ? = 1 THEN ? ELSE quiet_hours_start END,
             quiet_hours_end = CASE WHEN ? = 1 THEN ? ELSE quiet_hours_end END,
             daily_summary_enabled = COALESCE(?, daily_summary_enabled),
             daily_summary_time = CASE WHEN ? = 1 THEN ? ELSE daily_summary_time END,
             daily_summary_last_sent_date = CASE WHEN ? = 1 THEN NULL ELSE daily_summary_last_sent_date END
         WHERE user_id = ?`
      )
      .run(
        body.theme ?? null,
        body.font_size ?? null,
        body.timezone ?? null,
        body.language ?? null,
        body.time_format ?? null,
        body.default_reminder ?? null,
        body.week_start ?? null,
        body.quiet_hours_enabled === undefined ? null : body.quiet_hours_enabled ? 1 : 0,
        body.quiet_hours_start !== undefined ? 1 : 0,
        body.quiet_hours_start ?? null,
        body.quiet_hours_end !== undefined ? 1 : 0,
        body.quiet_hours_end ?? null,
        body.daily_summary_enabled === undefined ? null : body.daily_summary_enabled ? 1 : 0,
        body.daily_summary_time !== undefined ? 1 : 0,
        body.daily_summary_time ?? null,
        resetLastSent ? 1 : 0,
        req.user!.id
      );

    bumpUserSync(req.user!.id);
    const settings = await db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.get('/settings/export', async (req, res, next) => {
  try {
    const db = getDb();
    const [profile, categories, schedules, settings] = await Promise.all([
      db.prepare('SELECT id, email, full_name, role, created_at FROM profiles WHERE id = ?').get(req.user!.id),
      db.prepare('SELECT * FROM categories WHERE user_id = ?').all(req.user!.id),
      db.prepare('SELECT * FROM schedules WHERE user_id = ? AND deleted_at IS NULL').all(req.user!.id),
      db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      profile,
      settings,
      categories,
      schedules,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
