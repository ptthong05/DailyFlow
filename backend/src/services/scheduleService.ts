import { getDb, withTransaction } from '../db/database.js';
import { newId } from '../utils/crypto.js';
import { generateRecurrenceDates, subtractMinutesIso } from '../utils/date.js';
import { AppError } from '../middleware/errorHandler.js';
import { bumpUserSync } from './syncService.js';
import type { NotificationChannel, OccurrenceStatus, Priority, RecurrenceFrequency } from '../types/index.js';

export interface CreateScheduleInput {
  userId: string;
  title: string;
  description?: string | null;
  location?: string | null;
  categoryId?: string | null;
  startAt: string;
  endAt?: string | null;
  timezone?: string;
  allDay?: boolean;
  priority?: Priority;
  confirmConflict?: boolean;
  recurrence?: {
    frequency: RecurrenceFrequency;
    intervalValue?: number;
    daysOfWeek?: number[];
    dayOfMonth?: number;
    untilDate?: string | null;
    occurrenceLimit?: number | null;
  } | null;
  reminders?: Array<{
    minutesBefore: number;
    channel: NotificationChannel;
    isEnabled?: boolean;
  }>;
}

export async function checkTimeConflicts(
  userId: string,
  startAt: string,
  endAt: string | null,
  excludeScheduleId?: string
): Promise<Array<{ id: string; title: string; start_at: string; end_at: string | null }>> {
  const db = getDb();
  const newStartMs = new Date(startAt).getTime();
  const newEndMs = endAt ? new Date(endAt).getTime() : newStartMs + 30 * 60_000;
  const effectiveEndIso = new Date(newEndMs).toISOString();

  const candidates = await db
    .prepare(
      `SELECT o.id, COALESCE(o.title_override, s.title) as title, o.start_at, o.end_at
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE s.user_id = ?
         AND s.deleted_at IS NULL
         AND s.all_day = 0
         AND o.status != 'CANCELLED'
         AND (? IS NULL OR s.id != ?)
         AND o.start_at <= ?
       ORDER BY o.start_at ASC`
    )
    .all<{
      id: string;
      title: string;
      start_at: string;
      end_at: string | null;
    }>(userId, excludeScheduleId || null, excludeScheduleId || null, effectiveEndIso);

  // Inclusive overlap check: if existing is 09:00 - 11:30, new task cannot start at 11:30 (must be >= 11:31)
  return candidates.filter((row) => {
    const exStartMs = new Date(row.start_at).getTime();
    const exEndMs = row.end_at ? new Date(row.end_at).getTime() : exStartMs + 30 * 60_000;
    return exStartMs <= newEndMs && exEndMs >= newStartMs;
  });
}

export async function findNextAvailableStartAt(
  userId: string,
  startAt: string,
  endAt: string | null,
  excludeScheduleId?: string
): Promise<string> {
  const db = getDb();
  const baseStartMs = new Date(startAt).getTime();
  const durationMs = endAt ? Math.max(60_000, new Date(endAt).getTime() - baseStartMs) : 30 * 60_000;
  const localDate = toVietnamDateStr(new Date(baseStartMs));
  const dayStartIso = new Date(`${localDate}T00:00:00+07:00`).toISOString();
  const dayEndIso = new Date(`${localDate}T23:59:59.999+07:00`).toISOString();

  const rows = await db
    .prepare(
      `SELECT o.start_at, o.end_at
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE s.user_id = ?
         AND s.deleted_at IS NULL
         AND s.all_day = 0
         AND o.status != 'CANCELLED'
         AND (? IS NULL OR s.id != ?)
         AND o.start_at >= ?
         AND o.start_at <= ?
       ORDER BY o.start_at ASC`
    )
    .all<{
      start_at: string;
      end_at: string | null;
    }>(userId, excludeScheduleId || null, excludeScheduleId || null, dayStartIso, dayEndIso);

  let candidateStartMs = baseStartMs;
  for (const row of rows) {
    const exStartMs = new Date(row.start_at).getTime();
    const exEndMs = row.end_at ? new Date(row.end_at).getTime() : exStartMs + 30 * 60_000;
    const candidateEndMs = candidateStartMs + durationMs;
    if (exStartMs <= candidateEndMs && exEndMs >= candidateStartMs) {
      candidateStartMs = exEndMs + 60_000;
    }
  }

  return new Date(candidateStartMs).toISOString();
}

export async function createJobsForOccurrence(
  occurrenceId: string,
  occStartAt: string,
  reminders: Array<{ id: string; minutes_before: number; is_enabled: number }>
): Promise<void> {
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const insertJob = db.prepare(`
    INSERT INTO notification_jobs
    (id, occurrence_id, reminder_id, scheduled_at, status, retry_count, idempotency_key, created_at)
    VALUES (?, ?, ?, ?, 'PENDING', 0, ?, ?)
    ON CONFLICT(idempotency_key) DO UPDATE SET
      status = 'PENDING',
      retry_count = 0,
      last_error = NULL,
      next_retry_at = NULL,
      locked_until = NULL
    WHERE notification_jobs.status IN ('SKIPPED', 'EXPIRED')
  `);

  for (const rem of reminders) {
    if (!rem.is_enabled) continue;
    const rawScheduledAt = subtractMinutesIso(occStartAt, rem.minutes_before);
    const rawMs = new Date(rawScheduledAt).getTime();
    const occMs = new Date(occStartAt).getTime();
    const withinGrace = rawMs >= now.getTime() - 15 * 60000;
    // Schedule if within grace window, or if the task itself hasn't started yet (clamp to now so immediate reminder still delivers)
    if (withinGrace || occMs >= now.getTime()) {
      const effectiveScheduledAt = rawMs < now.getTime() - 15 * 60000 ? nowIso : rawScheduledAt;
      const idempKey = `${occurrenceId}:${rem.id}:${effectiveScheduledAt}`;
      await insertJob.run(newId(), occurrenceId, rem.id, effectiveScheduledAt, idempKey, nowIso);
    }
  }
}

function toVietnamDateStr(date: Date): string {
  // Format YYYY-MM-DD in Asia/Ho_Chi_Minh (+07:00)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export async function createScheduleWithOccurrences(input: CreateScheduleInput) {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const startDateStr = toVietnamDateStr(new Date(input.startAt));
  const todayDateStr = toVietnamDateStr(new Date());
  if (startDateStr < todayDateStr) {
    throw new AppError('Không thể tạo lịch trình cho ngày trong quá khứ. Chỉ được tạo cho hôm nay hoặc các ngày kế tiếp.', 400);
  }

  if (input.endAt && new Date(input.endAt) <= new Date(input.startAt)) {
    throw new AppError('Giờ kết thúc phải sau giờ bắt đầu.', 400);
  }

  if (input.categoryId) {
    const cat = await db
      .prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?')
      .get(input.categoryId, input.userId);
    if (!cat) {
      throw new AppError('Danh mục không tồn tại hoặc không thuộc quyền sở hữu của bạn.', 400);
    }
  }

  const occDates = input.recurrence
    ? generateRecurrenceDates({
        startAtIso: input.startAt,
        endAtIso: input.endAt || null,
        frequency: input.recurrence.frequency,
        intervalValue: input.recurrence.intervalValue || 1,
        daysOfWeek: input.recurrence.daysOfWeek,
        dayOfMonth: input.recurrence.dayOfMonth,
        untilDate: input.recurrence.untilDate,
        occurrenceLimit: input.recurrence.occurrenceLimit,
      })
    : [{ startAt: input.startAt, endAt: input.endAt || null }];

  if (!input.allDay) {
    for (const od of occDates) {
      const conflicts = await checkTimeConflicts(input.userId, od.startAt, od.endAt || null);
      if (conflicts.length > 0) {
        throw new AppError('Phát hiện trùng thời gian với lịch trình khác.', 409, {
          code: 'SCHEDULE_CONFLICT',
          conflicts,
        });
      }
    }
  }

  const scheduleId = newId();
  const isRecurring = Boolean(input.recurrence);

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `INSERT INTO schedules
        (id, user_id, category_id, title, description, location, start_at, end_at, timezone, all_day, priority, is_recurring, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        scheduleId,
        input.userId,
        input.categoryId || null,
        input.title.trim(),
        input.description || null,
        input.location || null,
        input.startAt,
        input.endAt || null,
        input.timezone || 'Asia/Ho_Chi_Minh',
        input.allDay ? 1 : 0,
        input.priority || 'MEDIUM',
        isRecurring ? 1 : 0,
        nowIso,
        nowIso
      );

    if (input.recurrence) {
      await tx
        .prepare(
          `INSERT INTO recurrence_rules (id, schedule_id, frequency, interval_value, days_of_week, day_of_month, until_date, occurrence_limit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          newId(),
          scheduleId,
          input.recurrence.frequency,
          input.recurrence.intervalValue || 1,
          input.recurrence.daysOfWeek ? JSON.stringify(input.recurrence.daysOfWeek) : null,
          input.recurrence.dayOfMonth || null,
          input.recurrence.untilDate || null,
          input.recurrence.occurrenceLimit || 30
        );
    }

    const reminderRows: Array<{ id: string; minutes_before: number; is_enabled: number }> = [];
    const remindersInput =
      input.reminders && input.reminders.length > 0
        ? input.reminders
        : [{ minutesBefore: 10, channel: 'IN_APP' as NotificationChannel, isEnabled: true }];

    const insertRem = tx.prepare(
      'INSERT INTO reminders (id, schedule_id, minutes_before, channel, is_enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const r of remindersInput) {
      const remId = newId();
      const enabled = r.isEnabled === false ? 0 : 1;
      await insertRem.run(remId, scheduleId, Math.max(0, r.minutesBefore), r.channel, enabled, nowIso);
      reminderRows.push({ id: remId, minutes_before: r.minutesBefore, is_enabled: enabled });
    }

    const insertOcc = tx.prepare(
      `INSERT INTO schedule_occurrences
      (id, schedule_id, original_start_at, start_at, end_at, status, is_modified, created_at)
      VALUES (?, ?, ?, ?, ?, 'PENDING', 0, ?)`
    );

    for (const od of occDates) {
      const occId = newId();
      await insertOcc.run(occId, scheduleId, od.startAt, od.startAt, od.endAt, nowIso);
      await createJobsForOccurrence(occId, od.startAt, reminderRows);
    }
  });

  bumpUserSync(input.userId);
  return getScheduleById(input.userId, scheduleId);
}

export async function getScheduleById(userId: string, scheduleId: string) {
  const db = getDb();
  const schedule = await db
    .prepare(
      `SELECT s.*, c.name as category_name, c.color as category_color, c.icon as category_icon
       FROM schedules s
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.id = ? AND s.user_id = ? AND s.deleted_at IS NULL`
    )
    .get<Record<string, unknown>>(scheduleId, userId);

  if (!schedule) {
    throw new AppError('Không tìm thấy lịch trình.', 404);
  }

  const [recurrence, reminders, occurrences] = await Promise.all([
    db.prepare('SELECT * FROM recurrence_rules WHERE schedule_id = ?').get(scheduleId),
    db.prepare('SELECT * FROM reminders WHERE schedule_id = ? ORDER BY minutes_before ASC').all(scheduleId),
    db.prepare('SELECT * FROM schedule_occurrences WHERE schedule_id = ? ORDER BY start_at ASC').all(scheduleId),
  ]);

  return {
    ...schedule,
    all_day: Boolean(schedule.all_day),
    is_recurring: Boolean(schedule.is_recurring),
    recurrence: recurrence || null,
    reminders,
    occurrences,
  };
}

export async function updateOccurrenceStatus(
  userId: string,
  occurrenceId: string,
  status: OccurrenceStatus
) {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT o.*, s.user_id
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE o.id = ? AND s.deleted_at IS NULL`
    )
    .get<{ id: string; user_id: string; start_at: string; status: OccurrenceStatus }>(occurrenceId);

  if (!row || row.user_id !== userId) {
    throw new AppError('Không tìm thấy lịch trình hoặc không có quyền truy cập.', 404);
  }

  if (status === 'COMPLETED') {
    const occDateStr = toVietnamDateStr(new Date(row.start_at));
    const todayDateStr = toVietnamDateStr(new Date());
    if (occDateStr > todayDateStr) {
      throw new AppError('Chưa đến ngày thực hiện! Không thể đánh dấu hoàn thành trước ngày của lịch trình.', 400);
    }
  }

  const nowIso = new Date().toISOString();
  const completedAt = status === 'COMPLETED' ? nowIso : null;

  await withTransaction(async (tx) => {
    await tx
      .prepare('UPDATE schedule_occurrences SET status = ?, completed_at = ? WHERE id = ?')
      .run(status, completedAt, occurrenceId);

    if (status === 'COMPLETED' || status === 'CANCELLED') {
      // BR-13, BR-14: Cancel pending reminder jobs & resolve open action buttons
      await tx
        .prepare(
          `UPDATE notification_jobs SET status = 'SKIPPED' WHERE occurrence_id = ? AND status IN ('PENDING', 'RETRY')`
        )
        .run(occurrenceId);
      await tx
        .prepare('UPDATE notifications SET action_resolved_at = ? WHERE occurrence_id = ? AND action_resolved_at IS NULL')
        .run(nowIso, occurrenceId);
    } else if (status === 'PENDING') {
      // Re-enable valid future skipped jobs if restored
      await tx
        .prepare(
          `UPDATE notification_jobs SET status = 'PENDING'
           WHERE occurrence_id = ? AND status = 'SKIPPED' AND scheduled_at >= ?`
        )
        .run(occurrenceId, nowIso);
    }
  });
  bumpUserSync(userId);

  return db.prepare('SELECT * FROM schedule_occurrences WHERE id = ?').get(occurrenceId);
}

export async function rescheduleOccurrence(
  userId: string,
  occurrenceId: string,
  startAt: string,
  endAt: string | null,
  titleOverride?: string,
  _confirmConflict = false
) {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT o.*, s.user_id, s.id as sched_id, s.all_day
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE o.id = ? AND s.deleted_at IS NULL`
    )
    .get<{ id: string; user_id: string; sched_id: string; all_day: number; status: OccurrenceStatus }>(occurrenceId);

  if (!row || row.user_id !== userId) {
    throw new AppError('Không tìm thấy lần thực hiện lịch trình.', 404);
  }

  if (row.status === 'COMPLETED' || row.status === 'OVERDUE') {
    throw new AppError('Không thể chỉnh sửa công việc đã hoàn thành hoặc đã quá hạn.', 400);
  }

  if (endAt && new Date(endAt) <= new Date(startAt)) {
    throw new AppError('Giờ kết thúc phải sau giờ bắt đầu.', 400);
  }

  if (!row.all_day) {
    const conflicts = await checkTimeConflicts(userId, startAt, endAt, row.sched_id);
    if (conflicts.length > 0) {
      throw new AppError('Phát hiện trùng thời gian với lịch trình khác.', 409, {
        code: 'SCHEDULE_CONFLICT',
        conflicts,
      });
    }
  }

  const nextStatus = row.status;

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE schedule_occurrences
         SET start_at = ?, end_at = ?, status = ?, is_modified = 1,
             title_override = COALESCE(?, title_override)
         WHERE id = ?`
      )
      .run(startAt, endAt, nextStatus, titleOverride || null, occurrenceId);

    // BR-15: Cancel old pending jobs and recreate updated ones
    await tx
      .prepare(
        `UPDATE notification_jobs SET status = 'SKIPPED' WHERE occurrence_id = ? AND status IN ('PENDING', 'RETRY')`
      )
      .run(occurrenceId);

    const reminders = await tx
      .prepare('SELECT id, minutes_before, is_enabled FROM reminders WHERE schedule_id = ?')
      .all<{ id: string; minutes_before: number; is_enabled: number }>(row.sched_id);

    await createJobsForOccurrence(occurrenceId, startAt, reminders);
  });
  bumpUserSync(userId);

  return db.prepare('SELECT * FROM schedule_occurrences WHERE id = ?').get(occurrenceId);
}

export async function softDeleteSchedule(userId: string, scheduleId: string): Promise<void> {
  const db = getDb();
  const existing = await db
    .prepare('SELECT id FROM schedules WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
    .get(scheduleId, userId);
  if (!existing) {
    throw new AppError('Không tìm thấy lịch trình.', 404);
  }

  const nowIso = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.prepare('UPDATE schedules SET deleted_at = ?, updated_at = ? WHERE id = ?').run(nowIso, nowIso, scheduleId);
    // BR-16: Cancel unsent jobs
    await tx
      .prepare(
        `UPDATE notification_jobs SET status = 'SKIPPED'
         WHERE occurrence_id IN (SELECT id FROM schedule_occurrences WHERE schedule_id = ?)
           AND status IN ('PENDING', 'RETRY')`
      )
      .run(scheduleId);
  });
  bumpUserSync(userId);
}

export async function updateScheduleReminders(
  userId: string,
  scheduleId: string,
  remindersInput: Array<{ minutesBefore: number; channel: NotificationChannel; isEnabled?: boolean }>
): Promise<void> {
  const db = getDb();
  const schedule = await db
    .prepare('SELECT id FROM schedules WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
    .get(scheduleId, userId);
  if (!schedule) {
    throw new AppError('Không tìm thấy lịch trình.', 404);
  }

  const nowIso = new Date().toISOString();
  const list =
    remindersInput.length > 0
      ? remindersInput
      : [{ minutesBefore: 10, channel: 'IN_APP' as NotificationChannel, isEnabled: true }];

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE notification_jobs SET status = 'SKIPPED'
         WHERE occurrence_id IN (SELECT id FROM schedule_occurrences WHERE schedule_id = ?)
           AND status IN ('PENDING', 'RETRY')`
      )
      .run(scheduleId);

    await tx.prepare('DELETE FROM reminders WHERE schedule_id = ?').run(scheduleId);

    const insertRem = tx.prepare(
      'INSERT INTO reminders (id, schedule_id, minutes_before, channel, is_enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const reminderRows: Array<{ id: string; minutes_before: number; is_enabled: number }> = [];
    for (const r of list) {
      const remId = newId();
      const enabled = r.isEnabled === false ? 0 : 1;
      await insertRem.run(remId, scheduleId, Math.max(0, r.minutesBefore), r.channel, enabled, nowIso);
      reminderRows.push({ id: remId, minutes_before: Math.max(0, r.minutesBefore), is_enabled: enabled });
    }

    const activeOccs = await tx
      .prepare(
        `SELECT id, start_at FROM schedule_occurrences
         WHERE schedule_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED')`
      )
      .all<{ id: string; start_at: string }>(scheduleId);

    for (const occ of activeOccs) {
      await createJobsForOccurrence(occ.id, occ.start_at, reminderRows);
    }
  });
  bumpUserSync(userId);
}

export async function syncChannelRemindersForUpcomingSchedules(
  userId: string,
  channel: NotificationChannel
): Promise<void> {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const userSettings = await db
    .prepare('SELECT default_reminder FROM user_settings WHERE user_id = ?')
    .get<{ default_reminder?: number }>(userId);
  const fallbackMinutes = typeof userSettings?.default_reminder === 'number' ? userSettings.default_reminder : 10;

  const upcomingSchedules = await db
    .prepare(
      `SELECT DISTINCT s.id as schedule_id
       FROM schedules s
       JOIN schedule_occurrences o ON o.schedule_id = s.id
       WHERE s.user_id = ?
         AND s.deleted_at IS NULL
         AND o.status NOT IN ('COMPLETED', 'CANCELLED')
         AND o.start_at >= ?`
    )
    .all<{ schedule_id: string }>(userId, nowIso);

  for (const { schedule_id } of upcomingSchedules) {
    const existingForChannel = await db
      .prepare('SELECT id FROM reminders WHERE schedule_id = ? AND channel = ?')
      .get(schedule_id, channel);
    if (existingForChannel) continue;

    const firstRem = await db
      .prepare('SELECT minutes_before FROM reminders WHERE schedule_id = ? ORDER BY minutes_before ASC LIMIT 1')
      .get<{ minutes_before: number }>(schedule_id);
    const minutesBefore = firstRem ? firstRem.minutes_before : fallbackMinutes;

    const remId = newId();
    await db
      .prepare(
        'INSERT INTO reminders (id, schedule_id, minutes_before, channel, is_enabled, created_at) VALUES (?, ?, ?, ?, 1, ?)'
      )
      .run(remId, schedule_id, Math.max(0, minutesBefore), channel, nowIso);

    const activeOccs = await db
      .prepare(
        `SELECT id, start_at FROM schedule_occurrences
         WHERE schedule_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED') AND start_at >= ?`
      )
      .all<{ id: string; start_at: string }>(schedule_id, nowIso);

    for (const occ of activeOccs) {
      await createJobsForOccurrence(occ.id, occ.start_at, [
        { id: remId, minutes_before: Math.max(0, minutesBefore), is_enabled: 1 },
      ]);
    }
  }
}
