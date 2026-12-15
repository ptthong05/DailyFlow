import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  checkTimeConflicts,
  createScheduleWithOccurrences,
  findNextAvailableStartAt,
  getScheduleById,
  rescheduleOccurrence,
  softDeleteSchedule,
  updateOccurrenceStatus,
  updateScheduleReminders,
} from '../services/scheduleService.js';
import { syncCompletedActionToTelegram } from '../services/notificationService.js';
import { bumpUserSync, getUserSyncVersion } from '../services/syncService.js';

const router = Router();
router.use('/schedules', authenticate, requireRole('USER'));
router.use('/occurrences', authenticate, requireRole('USER'));

const createScheduleSchema = z.object({
  title: z.string().min(1, 'Tên công việc không được để trống').max(200, 'Tên công việc tối đa 200 ký tự'),
  description: z.string().max(2000).nullable().optional(),
  location: z.string().max(500).nullable().optional(),
  category_id: z.string().uuid().nullable().optional(),
  start_at: z.string().datetime({ message: 'Thời gian bắt đầu không hợp lệ' }),
  end_at: z.string().datetime({ message: 'Thời gian kết thúc không hợp lệ' }).nullable().optional(),
  timezone: z.string().max(50).optional(),
  all_day: z.boolean().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  confirm_conflict: z.boolean().optional(),
  recurrence: z
    .object({
      frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
      interval_value: z.number().int().min(1).max(30).optional(),
      days_of_week: z.array(z.number().int().min(0).max(7)).optional(),
      day_of_month: z.number().int().min(1).max(31).optional(),
      until_date: z.string().nullable().optional(),
      occurrence_limit: z.number().int().min(1).max(90).optional(),
    })
    .nullable()
    .optional(),
  reminders: z
    .array(
      z.object({
        minutes_before: z.number().int().min(0).max(10080),
        channel: z.enum(['IN_APP', 'WEB_PUSH', 'TELEGRAM', 'MESSENGER', 'ZALO']),
        is_enabled: z.boolean().optional(),
      })
    )
    .optional(),
});

router.get('/schedules', async (req, res, next) => {
  try {
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    let where = 's.user_id = ? AND s.deleted_at IS NULL';
    const params: (string | number)[] = [req.user!.id];

    if (search) {
      where += ' AND (s.title LIKE ? OR COALESCE(s.description, \'\') LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (categoryId) {
      where += ' AND s.category_id = ?';
      params.push(categoryId);
    }

    const [rows, countRow] = await Promise.all([
      db
        .prepare(
          `SELECT s.*, c.name as category_name, c.color as category_color, c.icon as category_icon
           FROM schedules s
           LEFT JOIN categories c ON c.id = s.category_id
           WHERE ${where}
           ORDER BY s.start_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset),
      db
        .prepare(`SELECT COUNT(*) as total FROM schedules s WHERE ${where}`)
        .get<{ total: number }>(...params),
    ]);

    res.json({ schedules: rows, total: countRow?.total || 0, page, limit });
  } catch (err) {
    next(err);
  }
});

router.get('/schedules/today', async (req, res, next) => {
  try {
    const db = getDb();
    // Accept optional ?date=YYYY-MM-DD in user's local timezone (+07:00 default)
    const dateParam = typeof req.query.date === 'string' ? req.query.date : null;
    const now = new Date();
    const localDate =
      dateParam ||
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const dayStart = new Date(`${localDate}T00:00:00+07:00`).toISOString();
    const dayEnd = new Date(`${localDate}T23:59:59.999+07:00`).toISOString();

    const occurrences = await db
      .prepare(
        `SELECT o.*, COALESCE(o.title_override, s.title) as title,
                s.description, s.location, s.category_id, s.all_day, s.priority, s.is_recurring,
                c.name as category_name, c.color as category_color, c.icon as category_icon
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE s.user_id = ? AND s.deleted_at IS NULL
           AND o.start_at >= ? AND o.start_at <= ?
         ORDER BY o.start_at ASC`
      )
      .all<{ status: string }>(req.user!.id, dayStart, dayEnd);

    const valid = occurrences.filter((o) => o.status !== 'CANCELLED');
    const completed = valid.filter((o) => o.status === 'COMPLETED').length;
    const overdue = valid.filter((o) => o.status === 'OVERDUE').length;
    const pending = Math.max(0, valid.length - completed - overdue);
    const completionRate = valid.length > 0 ? Math.round((completed / valid.length) * 100) : 0;

    res.json({
      date: localDate,
      summary: {
        total: valid.length,
        completed,
        pending,
        overdue,
        completionRate,
      },
      occurrences,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/schedules/sync-version', (req, res) => {
  res.json({ version: getUserSyncVersion(req.user!.id) });
});

router.get('/schedules/:id', async (req, res, next) => {
  try {
    const schedule = await getScheduleById(req.user!.id, req.params.id);
    res.json({ schedule });
  } catch (err) {
    next(err);
  }
});

router.post('/schedules/check-conflict', async (req, res, next) => {
  try {
    const body = z
      .object({
        start_at: z.string().datetime(),
        end_at: z.string().datetime().nullable().optional(),
        exclude_schedule_id: z.string().uuid().optional(),
      })
      .parse(req.body);
    const conflicts = await checkTimeConflicts(
      req.user!.id,
      body.start_at,
      body.end_at ?? null,
      body.exclude_schedule_id
    );
    const nextAvailableStartAt =
      conflicts.length > 0
        ? await findNextAvailableStartAt(req.user!.id, body.start_at, body.end_at ?? null, body.exclude_schedule_id)
        : null;
    res.json({ conflicts, nextAvailableStartAt });
  } catch (err) {
    next(err);
  }
});

router.post('/schedules', async (req, res, next) => {
  try {
    const body = createScheduleSchema.parse(req.body);
    const schedule = await createScheduleWithOccurrences({
      userId: req.user!.id,
      title: body.title,
      description: body.description,
      location: body.location,
      categoryId: body.category_id,
      startAt: body.start_at,
      endAt: body.end_at,
      timezone: body.timezone,
      allDay: body.all_day,
      priority: body.priority,
      confirmConflict: body.confirm_conflict,
      recurrence: body.recurrence
        ? {
            frequency: body.recurrence.frequency,
            intervalValue: body.recurrence.interval_value,
            daysOfWeek: body.recurrence.days_of_week,
            dayOfMonth: body.recurrence.day_of_month,
            untilDate: body.recurrence.until_date,
            occurrenceLimit: body.recurrence.occurrence_limit,
          }
        : null,
      reminders: body.reminders?.map((r) => ({
        minutesBefore: r.minutes_before,
        channel: r.channel,
        isEnabled: r.is_enabled,
      })),
    });
    res.status(201).json({ schedule });
  } catch (err) {
    next(err);
  }
});

router.put('/schedules/:id', async (req, res, next) => {
  try {
    const body = createScheduleSchema.partial().parse(req.body);
    const db = getDb();
    const existing = await db
      .prepare('SELECT * FROM schedules WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
      .get<Record<string, unknown>>(req.params.id, req.user!.id);

    if (!existing) {
      throw new AppError('Không tìm thấy lịch trình.', 404);
    }

    if (!existing.is_recurring) {
      const firstOccStatus = await db
        .prepare('SELECT status FROM schedule_occurrences WHERE schedule_id = ? LIMIT 1')
        .get<{ status: string }>(req.params.id);
      if (firstOccStatus && (firstOccStatus.status === 'COMPLETED' || firstOccStatus.status === 'OVERDUE')) {
        throw new AppError('Không thể chỉnh sửa công việc đã hoàn thành hoặc đã quá hạn.', 400);
      }
    }

    const startAt = body.start_at || String(existing.start_at);
    const endAt = body.end_at !== undefined ? body.end_at : (existing.end_at as string | null);
    const timeChanged =
      (body.start_at !== undefined && body.start_at !== String(existing.start_at)) ||
      (body.end_at !== undefined && body.end_at !== (existing.end_at as string | null));

    if (existing.is_recurring && timeChanged) {
      throw new AppError(
        'Không thể đổi ngày/giờ hàng loạt cho lịch lặp lại. Vui lòng chỉnh sửa từng buổi hoặc tạo lịch mới.',
        400
      );
    }

    if (endAt && new Date(endAt) <= new Date(startAt)) {
      throw new AppError('Giờ kết thúc phải sau giờ bắt đầu.', 400);
    }

    const isAllDay = body.all_day !== undefined ? body.all_day : Boolean(existing.all_day);
    if (!isAllDay && (body.start_at || body.end_at !== undefined)) {
      const conflicts = await checkTimeConflicts(req.user!.id, startAt, endAt || null, req.params.id);
      if (conflicts.length > 0) {
        throw new AppError('Phát hiện trùng thời gian với lịch trình khác.', 409, {
          code: 'SCHEDULE_CONFLICT',
          conflicts,
        });
      }
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `UPDATE schedules
         SET title = COALESCE(?, title),
             description = CASE WHEN ? IS NOT NULL THEN ? ELSE description END,
             location = CASE WHEN ? IS NOT NULL THEN ? ELSE location END,
             category_id = CASE WHEN ? IS NOT NULL THEN ? ELSE category_id END,
             priority = COALESCE(?, priority),
             all_day = COALESCE(?, all_day),
             start_at = CASE WHEN ? = 1 THEN ? ELSE start_at END,
             end_at = CASE WHEN ? = 1 THEN ? ELSE end_at END,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        body.title?.trim() || null,
        body.description === undefined ? null : 'SET',
        body.description ?? null,
        body.location === undefined ? null : 'SET',
        body.location ?? null,
        body.category_id === undefined ? null : 'SET',
        body.category_id ?? null,
        body.priority || null,
        body.all_day === undefined ? null : body.all_day ? 1 : 0,
        !existing.is_recurring && timeChanged ? 1 : 0,
        startAt,
        !existing.is_recurring && timeChanged ? 1 : 0,
        endAt || null,
        nowIso,
        req.params.id,
        req.user!.id
      );

    if (!existing.is_recurring && timeChanged) {
      const firstOcc = await db
        .prepare('SELECT id FROM schedule_occurrences WHERE schedule_id = ? LIMIT 1')
        .get<{ id: string }>(req.params.id);
      if (firstOcc) {
        await rescheduleOccurrence(req.user!.id, firstOcc.id, startAt, endAt || null);
      }
    }

    if (body.reminders !== undefined) {
      await updateScheduleReminders(
        req.user!.id,
        req.params.id,
        body.reminders.map((r) => ({
          minutesBefore: r.minutes_before,
          channel: r.channel,
          isEnabled: r.is_enabled,
        }))
      );
    }

    bumpUserSync(req.user!.id);
    res.json({ schedule: await getScheduleById(req.user!.id, req.params.id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/schedules/:id', async (req, res, next) => {
  try {
    await softDeleteSchedule(req.user!.id, req.params.id);
    res.json({ message: 'Đã xóa lịch trình.' });
  } catch (err) {
    next(err);
  }
});

router.post('/schedules/:id/duplicate', async (req, res, next) => {
  try {
    const orig = (await getScheduleById(req.user!.id, req.params.id)) as Record<string, unknown>;
    const startMs = new Date(String(orig.start_at)).getTime() + 86400_000;
    const endMs = orig.end_at ? new Date(String(orig.end_at)).getTime() + 86400_000 : null;

    const duplicated = await createScheduleWithOccurrences({
      userId: req.user!.id,
      title: `${orig.title} (Bản sao)`,
      description: (orig.description as string | null) || null,
      location: (orig.location as string | null) || null,
      categoryId: (orig.category_id as string | null) || null,
      startAt: new Date(startMs).toISOString(),
      endAt: endMs ? new Date(endMs).toISOString() : null,
      timezone: String(orig.timezone || 'Asia/Ho_Chi_Minh'),
      allDay: Boolean(orig.all_day),
      priority: (orig.priority as 'LOW' | 'MEDIUM' | 'HIGH') || 'MEDIUM',
    });

    res.status(201).json({ schedule: duplicated });
  } catch (err) {
    next(err);
  }
});

router.get('/occurrences', async (req, res, next) => {
  try {
    const db = getDb();
    const from = typeof req.query.from === 'string' ? req.query.from : null;
    const to = typeof req.query.to === 'string' ? req.query.to : null;
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    let where = 's.user_id = ? AND s.deleted_at IS NULL';
    const params: string[] = [req.user!.id];

    if (from) {
      where += ' AND o.start_at >= ?';
      params.push(from);
    }
    if (to) {
      where += ' AND o.start_at <= ?';
      params.push(to);
    }
    if (status) {
      where += ' AND o.status = ?';
      params.push(status);
    }
    if (categoryId) {
      where += ' AND s.category_id = ?';
      params.push(categoryId);
    }
    if (search) {
      where += ' AND COALESCE(o.title_override, s.title) LIKE ?';
      params.push(`%${search}%`);
    }

    const occurrences = await db
      .prepare(
        `SELECT o.*, COALESCE(o.title_override, s.title) as title,
                s.description, s.location, s.category_id, s.all_day, s.priority, s.is_recurring,
                c.name as category_name, c.color as category_color, c.icon as category_icon
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         LEFT JOIN categories c ON c.id = s.category_id
         WHERE ${where}
         ORDER BY o.start_at ASC`
      )
      .all(...params);

    res.json({ occurrences });
  } catch (err) {
    next(err);
  }
});

router.patch('/occurrences/:id/status', async (req, res, next) => {
  try {
    const { status } = z
      .object({ status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED']) })
      .parse(req.body);
    const occurrence = await updateOccurrenceStatus(req.user!.id, req.params.id, status);
    if (status === 'COMPLETED') {
      void syncCompletedActionToTelegram({ occurrenceId: req.params.id });
    }
    res.json({ occurrence });
  } catch (err) {
    next(err);
  }
});

router.patch('/occurrences/:id/reschedule', async (req, res, next) => {
  try {
    const body = z
      .object({
        start_at: z.string().datetime(),
        end_at: z.string().datetime().nullable().optional(),
        title_override: z.string().max(200).optional(),
      })
      .parse(req.body);
    const occurrence = await rescheduleOccurrence(
      req.user!.id,
      req.params.id,
      body.start_at,
      body.end_at ?? null,
      body.title_override
    );
    res.json({ occurrence });
  } catch (err) {
    next(err);
  }
});

export default router;
