import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { checkTimeConflicts, findNextAvailableStartAt } from '../services/scheduleService.js';
import { syncCompletedActionToTelegram } from '../services/notificationService.js';
import { bumpUserSync } from '../services/syncService.js';
import { newId } from '../utils/crypto.js';

function computeConsecutiveHabitStreak(logDatesDesc: string[], todayStr: string): number {
  if (logDatesDesc.length === 0) return 0;
  const dateSet = new Set(logDatesDesc);
  const toUtcDayMs = (dStr: string) => {
    const [y, m, d] = dStr.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  let cursorMs = toUtcDayMs(todayStr);
  if (!dateSet.has(todayStr)) {
    cursorMs -= 86400_000;
  }
  let streak = 0;
  while (true) {
    const dt = new Date(cursorMs);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    if (!dateSet.has(key)) break;
    streak++;
    cursorMs -= 86400_000;
  }
  return streak;
}

function getVietnamTodayStr(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const router = Router();
router.use('/habits', authenticate, requireRole('USER'));
router.use('/goals', authenticate, requireRole('USER'));
router.use('/focus-sessions', authenticate, requireRole('USER'));
router.use('/ai', authenticate, requireRole('USER'));

router.get('/habits', async (req, res, next) => {
  try {
    const db = getDb();
    const habits = await db
      .prepare('SELECT * FROM habits WHERE user_id = ? ORDER BY habit_time ASC, created_at DESC')
      .all<{ id: string }>(req.user!.id);
    const todayStr = getVietnamTodayStr();
    const result = await Promise.all(
      habits.map(async (h) => {
        const logs = await db
          .prepare('SELECT log_date, completed_at, status FROM habit_logs WHERE habit_id = ? ORDER BY log_date DESC LIMIT 90')
          .all<{ log_date: string }>(h.id);
        return {
          ...h,
          logs: logs.slice(0, 30),
          streak: computeConsecutiveHabitStreak(
            logs.map((l) => l.log_date),
            todayStr
          ),
        };
      })
    );
    res.json({ habits: result });
  } catch (err) {
    next(err);
  }
});

router.post('/habits', async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().min(1, 'Tên thói quen không được để trống').max(150),
        habit_time: z.string().regex(/^\d{2}:\d{2}$/, 'Giờ không hợp lệ (HH:mm)').optional(),
      })
      .parse(req.body);
    const db = getDb();
    const id = newId();
    const now = new Date();
    const dateStr = getVietnamTodayStr(now);
    await db
      .prepare(
        "INSERT INTO habits (id, user_id, name, frequency, habit_time, start_date, is_active, created_at) VALUES (?, ?, ?, 'DAILY', ?, ?, 1, ?)"
      )
      .run(id, req.user!.id, body.name.trim(), body.habit_time || '08:00', dateStr, now.toISOString());
    bumpUserSync(req.user!.id);
    res.status(201).json({ habit: await db.prepare('SELECT * FROM habits WHERE id = ?').get(id) });
  } catch (err) {
    next(err);
  }
});

router.post('/habits/:id/check-in', async (req, res, next) => {
  try {
    const db = getDb();
    const habit = await db.prepare('SELECT id FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, req.user!.id);
    if (!habit) throw new AppError('Không tìm thấy thói quen.', 404);

    const now = new Date();
    const dateStr = typeof req.body?.date === 'string' ? req.body.date : getVietnamTodayStr(now);

    const completedIso = now.toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO habit_logs (id, habit_id, log_date, completed_at, status)
         VALUES (?, ?, ?, ?, 'COMPLETED')`
      )
      .run(newId(), req.params.id, dateStr, completedIso);
    await db
      .prepare(
        'UPDATE notifications SET action_resolved_at = ? WHERE habit_id = ? AND action_log_date = ? AND action_resolved_at IS NULL'
      )
      .run(completedIso, req.params.id, dateStr);
    bumpUserSync(req.user!.id);
    void syncCompletedActionToTelegram({ habitId: req.params.id, logDate: dateStr });

    res.json({ message: 'Đã ghi nhận thực hiện thói quen.' });
  } catch (err) {
    next(err);
  }
});

router.delete('/habits/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const del = await db.prepare('DELETE FROM habits WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    if (del.changes === 0) throw new AppError('Không tìm thấy thói quen.', 404);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã xóa thói quen.' });
  } catch (err) {
    next(err);
  }
});

// --- Goals (Weekly, Monthly, Yearly) ---
async function assertGoalDeadlineNotInPast(userId: string, targetDate: string, targetTime: string) {
  const db = getDb();
  const s = await db
    .prepare('SELECT timezone FROM user_settings WHERE user_id = ?')
    .get<{ timezone: string }>(userId);
  const tz = s?.timezone || 'Asia/Ho_Chi_Minh';
  const now = new Date();
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: tz,
  }).format(now);
  const nowHHMM = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  }).format(now);

  if (targetDate < todayStr) {
    throw new AppError('Không thể đặt hạn hoàn thành cho ngày trong quá khứ.', 400);
  }
  if (targetDate === todayStr && targetTime <= nowHHMM) {
    throw new AppError('Giờ hạn hoàn thành hôm nay phải sau thời gian hiện tại.', 400);
  }
}

router.get('/goals', async (req, res, next) => {
  try {
    const db = getDb();
    const periodType = typeof req.query.period_type === 'string' ? req.query.period_type : '';
    let where = 'user_id = ?';
    const params: string[] = [req.user!.id];
    if (periodType === 'WEEKLY' || periodType === 'MONTHLY' || periodType === 'YEARLY') {
      where += ' AND period_type = ?';
      params.push(periodType);
    }
    const goals = await db.prepare(`SELECT * FROM goals WHERE ${where} ORDER BY created_at DESC`).all(...params);
    res.json({ goals });
  } catch (err) {
    next(err);
  }
});

router.post('/goals', async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().min(1, 'Tên mục tiêu không được để trống').max(200),
        description: z.string().max(1000).nullable().optional(),
        period_type: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']),
        target_value: z.number().positive('Giá trị mục tiêu phải lớn hơn 0').max(1000000).optional(),
        current_value: z.number().min(0).optional(),
        unit: z.string().min(1).max(30).optional(),
        input_unit: z.enum(['MINUTE', 'HOUR']).optional(),
        target_date: z
          .string({ required_error: 'Vui lòng nhập hạn hoàn thành.' })
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'Vui lòng chọn ngày hạn hoàn thành hợp lệ (YYYY-MM-DD).'),
        target_time: z
          .string()
          .regex(/^\d{2}:\d{2}$/, 'Giờ không hợp lệ (HH:mm)')
          .optional(),
      })
      .parse(req.body);

    const db = getDb();
    const id = newId();
    const nowIso = new Date().toISOString();
    const multiplier = body.input_unit === 'HOUR' ? 60 : 1;
    const targetVal = Math.max(1, Math.round((body.target_value ?? 60) * multiplier));
    const currentVal = Math.max(0, Math.round((body.current_value ?? 0) * multiplier));
    const status = currentVal >= targetVal ? 'COMPLETED' : 'IN_PROGRESS';
    const displayUnit = body.unit?.trim() || (body.input_unit === 'HOUR' ? 'giờ' : 'phút');
    const resolvedTargetDate = body.target_date;
    const resolvedTargetTime = body.target_time || '21:00';
    await assertGoalDeadlineNotInPast(req.user!.id, resolvedTargetDate, resolvedTargetTime);

    await db
      .prepare(
        `INSERT INTO goals (id, user_id, title, description, period_type, target_value, current_value, unit, target_date, target_time, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        req.user!.id,
        body.title.trim(),
        body.description || null,
        body.period_type,
        targetVal,
        currentVal,
        displayUnit,
        resolvedTargetDate,
        resolvedTargetTime,
        status,
        nowIso,
        nowIso
      );

    bumpUserSync(req.user!.id);
    res.status(201).json({ goal: await db.prepare('SELECT * FROM goals WHERE id = ?').get(id) });
  } catch (err) {
    next(err);
  }
});

router.patch('/goals/:id', async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(1000).nullable().optional(),
        period_type: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
        target_value: z.number().int().min(1).max(1000000).optional(),
        current_value: z.number().int().min(0).optional(),
        add_minutes: z.number().int().min(-100000).max(100000).optional(),
        unit: z.string().min(1).max(30).optional(),
        target_date: z.string().nullable().optional(),
        target_time: z
          .string()
          .regex(/^\d{2}:\d{2}$/, 'Giờ không hợp lệ (HH:mm)')
          .nullable()
          .optional(),
        status: z.enum(['IN_PROGRESS', 'COMPLETED']).optional(),
      })
      .parse(req.body);

    const db = getDb();
    const existing = await db
      .prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?')
      .get<{
        target_value: number;
        current_value: number;
        status: string;
        target_date: string | null;
        target_time: string | null;
      }>(req.params.id, req.user!.id);
    if (!existing) throw new AppError('Không tìm thấy mục tiêu.', 404);

    const nextTarget = body.target_value ?? existing.target_value;
    let nextCurrent = existing.current_value;
    if (body.add_minutes !== undefined) {
      nextCurrent = Math.max(0, existing.current_value + body.add_minutes);
    } else if (body.current_value !== undefined) {
      nextCurrent = Math.max(0, body.current_value);
    } else if (body.status === 'COMPLETED') {
      nextCurrent = nextTarget;
    }

    const nextStatus =
      body.status ?? (nextCurrent >= nextTarget ? 'COMPLETED' : 'IN_PROGRESS');
    const resetSummary =
      (body.target_date !== undefined && body.target_date !== existing.target_date) ||
      (body.target_time !== undefined && body.target_time !== existing.target_time);
    if (resetSummary) {
      const nextDate = body.target_date !== undefined ? body.target_date : existing.target_date;
      const nextTime = body.target_time !== undefined ? body.target_time : existing.target_time;
      if (nextDate) {
        await assertGoalDeadlineNotInPast(req.user!.id, nextDate, nextTime || '21:00');
      }
    }

    await db
      .prepare(
        `UPDATE goals
         SET title = COALESCE(?, title),
             description = CASE WHEN ? IS NOT NULL THEN ? ELSE description END,
             period_type = COALESCE(?, period_type),
             target_value = ?,
             current_value = ?,
             unit = COALESCE(?, unit),
             target_date = CASE WHEN ? IS NOT NULL THEN ? ELSE target_date END,
             target_time = CASE WHEN ? IS NOT NULL THEN ? ELSE target_time END,
             summary_sent_at = CASE WHEN ? = 1 THEN NULL ELSE summary_sent_at END,
             status = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        body.title?.trim() || null,
        body.description === undefined ? null : 'SET',
        body.description ?? null,
        body.period_type || null,
        nextTarget,
        nextCurrent,
        body.unit?.trim() || null,
        body.target_date === undefined ? null : 'SET',
        body.target_date ?? null,
        body.target_time === undefined ? null : 'SET',
        body.target_time ?? null,
        resetSummary ? 1 : 0,
        nextStatus,
        new Date().toISOString(),
        req.params.id,
        req.user!.id
      );

    bumpUserSync(req.user!.id);
    res.json({ goal: await db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/goals/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const del = await db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    if (del.changes === 0) throw new AppError('Không tìm thấy mục tiêu.', 404);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã xóa mục tiêu.' });
  } catch (err) {
    next(err);
  }
});

// --- Focus Mode (Pomodoro) ---
router.get('/focus-sessions', async (req, res, next) => {
  try {
    const db = getDb();
    const sessions = await db
      .prepare('SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 30')
      .all(req.user!.id);
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.post('/focus-sessions', async (req, res, next) => {
  try {
    const body = z
      .object({
        occurrence_id: z.string().uuid().nullable().optional(),
        duration_seconds: z.number().int().min(60).max(7200),
        started_at: z.string().datetime().optional(),
        ended_at: z.string().datetime().optional(),
      })
      .parse(req.body);

    const db = getDb();
    if (body.occurrence_id) {
      const occOwned = await db
        .prepare(
          `SELECT o.id FROM schedule_occurrences o
           JOIN schedules s ON s.id = o.schedule_id
           WHERE o.id = ? AND s.user_id = ? AND s.deleted_at IS NULL`
        )
        .get(body.occurrence_id, req.user!.id);
      if (!occOwned) {
        throw new AppError('Không tìm thấy công việc được liên kết.', 404);
      }
    }

    const id = newId();
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO focus_sessions (id, user_id, occurrence_id, started_at, ended_at, duration_seconds, status)
         VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED')`
      )
      .run(id, req.user!.id, body.occurrence_id || null, body.started_at || nowIso, body.ended_at || nowIso, body.duration_seconds);

    bumpUserSync(req.user!.id);
    res.status(201).json({ session: await db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id) });
  } catch (err) {
    next(err);
  }
});

// --- AI Assistant (FR-AI-01..08, BR-21: Always returns proposal only, never auto-saves) ---
function to24Hour(hourRaw: number, meridiem?: string): number {
  let h = Math.min(23, Math.max(0, hourRaw));
  if (!meridiem) return h;
  const m = meridiem.toLowerCase();
  if (m === 'am' || m === 'sáng') {
    if (h === 12) h = 0;
  } else if (m === 'pm' || m === 'chiều' || m === 'tối') {
    if (h < 12) h += 12;
  } else if (m === 'trưa') {
    if (h < 11) h += 12;
  }
  return h;
}

function formatHm(h: number, min: number): string {
  return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, min))).padStart(2, '0')}`;
}

export function parseNaturalLanguageVietnam(prompt: string) {
  const now = new Date();
  const targetDate = new Date(now);
  let matchedDatePhrase = '';

  // 1. Parse explicit date: DD/MM/YYYY or DD/MM (with optional quotes around date)
  const fullDateMatch = prompt.match(/(?:vào\s+|ngày\s+)?["'“”]?(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})["'“”]?/i);
  const shortDateMatch = !fullDateMatch
    ? prompt.match(/(?:vào\s+|ngày\s+)?["'“”]?(\d{1,2})[\/\-](\d{1,2})["'“”]?(?![\/\-\d])/i)
    : null;

  if (fullDateMatch) {
    const day = Number(fullDateMatch[1]);
    const month = Number(fullDateMatch[2]);
    const year = Number(fullDateMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      targetDate.setFullYear(year, month - 1, day);
      matchedDatePhrase = fullDateMatch[0];
    }
  } else if (shortDateMatch) {
    const day = Number(shortDateMatch[1]);
    const month = Number(shortDateMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      targetDate.setFullYear(now.getFullYear(), month - 1, day);
      matchedDatePhrase = shortDateMatch[0];
    }
  } else {
    const relMatch = prompt.match(/(?:vào\s+)?(ngày mai|mai|ngày kia|mốt|hôm nay)/i);
    if (relMatch) {
      matchedDatePhrase = relMatch[0];
      const token = relMatch[1].toLowerCase();
      if (token === 'ngày mai' || token === 'mai') {
        targetDate.setDate(targetDate.getDate() + 1);
      } else if (token === 'ngày kia' || token === 'mốt') {
        targetDate.setDate(targetDate.getDate() + 2);
      }
    }
  }

  // 2. Parse time range or single time (e.g. "5 am - 9 am", "19h30 - 21h", "từ 5h đến 9h sáng")
  let startTime = '09:00';
  let endTime = '10:00';
  let matchedTimePhrase = '';

  const rangeRegex =
    /(?:(?:vào\s+)?lúc\s+|từ\s+)?["'“”]?(\d{1,2})\s*(?:(?::|h|giờ)\s*(\d{1,2})?\s*(?:p(?!m)|phút|ph)?)?\s*(am|pm|sáng|trưa|chiều|tối)?\s*(?:-|–|—|đến|tới)\s*(\d{1,2})\s*(?:(?::|h|giờ)\s*(\d{1,2})?\s*(?:p(?!m)|phút|ph)?)?\s*(am|pm|sáng|trưa|chiều|tối)?["'“”]?/i;
  const rangeMatch = prompt.match(rangeRegex);

  const hasTimeIndicator = (m: RegExpMatchArray) =>
    Boolean(m[2] || m[3] || m[5] || m[6] || /[:h]|giờ|phút|am|pm|sáng|trưa|chiều|tối/i.test(m[0]));

  if (rangeMatch && hasTimeIndicator(rangeMatch)) {
    matchedTimePhrase = rangeMatch[0];
    let sHour = Number(rangeMatch[1]);
    const sMin = rangeMatch[2] ? Number(rangeMatch[2]) : 0;
    const sMer = rangeMatch[3];
    let eHour = Number(rangeMatch[4]);
    const eMin = rangeMatch[5] ? Number(rangeMatch[5]) : 0;
    const eMer = rangeMatch[6];

    eHour = to24Hour(eHour, eMer);
    if (!sMer && eMer && /pm|chiều|tối/i.test(eMer) && sHour < 12 && sHour <= Number(rangeMatch[4])) {
      sHour = to24Hour(sHour, eMer);
    } else {
      sHour = to24Hour(sHour, sMer);
    }

    startTime = formatHm(sHour, sMin);
    endTime = formatHm(eHour, eMin);
  } else {
    const singleRegex =
      /(?:(?:vào\s+)?lúc\s+)?["'“”]?(?:(\d{1,2})\s*(?:(?:h|:|giờ)\s*(\d{1,2})?\s*(?:p(?!m)|phút|ph)?)?\s*(am|pm|sáng|trưa|chiều|tối)|(\d{1,2})\s*(?:h|:|giờ)\s*(\d{1,2})?\s*(?:p(?!m)|phút|ph)?)["'“”]?/i;
    const singleMatch = prompt.match(singleRegex);
    if (singleMatch) {
      matchedTimePhrase = singleMatch[0];
      const rawH = Number(singleMatch[1] ?? singleMatch[4]);
      const rawM = Number(singleMatch[2] ?? singleMatch[5] ?? 0);
      const mer = singleMatch[3];
      const h24 = to24Hour(rawH, mer);
      if (h24 >= 23) {
        if (rawM >= 59) {
          startTime = '23:50';
          endTime = '23:59';
        } else {
          startTime = formatHm(23, rawM);
          endTime = '23:59';
        }
      } else {
        startTime = formatHm(h24, rawM);
        endTime = formatHm(h24 + 1, rawM);
      }
    }
  }

  const dateStr = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;

  // 3. Clean title cleanly: strip command prefix + matched time/date phrases + surrounding quotes
  let cleanTitle = prompt.trim();
  cleanTitle = cleanTitle.replace(
    /^(?:hãy\s+|giúp\s+tôi\s+|vui\s+lòng\s+)?(?:tạo\s+lịch(?:\s+trình)?|đặt\s+lịch(?:\s+trình)?|lên\s+lịch(?:\s+trình)?|nhắc\s+(?:tôi|nhở)|thêm\s+lịch(?:\s+trình)?)\s*/i,
    ''
  );
  if (matchedTimePhrase) cleanTitle = cleanTitle.replace(matchedTimePhrase, ' ');
  if (matchedDatePhrase) cleanTitle = cleanTitle.replace(matchedDatePhrase, ' ');
  cleanTitle = cleanTitle
    .replace(/["'“”]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,\-:]+|[\s,\-:]+$/g, '')
    .trim();

  const title = (cleanTitle || prompt).slice(0, 200);
  const startAt = new Date(`${dateStr}T${startTime}:00+07:00`).toISOString();
  const endAt = new Date(`${dateStr}T${endTime}:00+07:00`).toISOString();

  const priority = /gấp|quan trọng|khẩn|cao/i.test(prompt) ? 'HIGH' : 'MEDIUM';

  return {
    title,
    date: dateStr,
    startTime,
    endTime,
    startAt,
    endAt,
    priority,
    reminderMinutes: 15,
  };
}

router.post('/ai/parse-schedule', async (req, res, next) => {
  try {
    const { prompt, consent } = z
      .object({
        prompt: z.string().min(2, 'Vui lòng nhập nội dung lịch trình'),
        consent: z.boolean().optional(),
      })
      .parse(req.body);

    // NFR-SEC-14: Require user consent before sending to external AI
    let proposal = parseNaturalLanguageVietnam(prompt);

    if (env.geminiApiKey && consent) {
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${env.geminiApiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Trích xuất lịch trình tiếng Việt thành JSON thuần (không markdown): {"title": string, "date": "YYYY-MM-DD", "startTime": "HH:mm", "endTime": "HH:mm", "priority": "LOW"|"MEDIUM"|"HIGH"}. Hôm nay là ${new Date().toISOString().slice(0, 10)}. Yêu cầu: "${prompt}"`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (geminiRes.ok) {
          const data = (await geminiRes.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            if (parsed.title && parsed.date && parsed.startTime) {
              const sAt = new Date(`${parsed.date}T${parsed.startTime}:00+07:00`).toISOString();
              const eAt = parsed.endTime ? new Date(`${parsed.date}T${parsed.endTime}:00+07:00`).toISOString() : proposal.endAt;
              proposal = {
                ...proposal,
                title: String(parsed.title).slice(0, 200),
                date: parsed.date,
                startTime: parsed.startTime,
                endTime: parsed.endTime || proposal.endTime,
                startAt: sAt,
                endAt: eAt,
                priority: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.priority) ? parsed.priority : 'MEDIUM',
              };
            }
          }
        }
      } catch {
        // Fallback to local deterministic parser
      }
    }

    const conflicts = await checkTimeConflicts(req.user!.id, proposal.startAt, proposal.endAt);
    const nextAvailableStartAt =
      conflicts.length > 0 ? await findNextAvailableStartAt(req.user!.id, proposal.startAt, proposal.endAt) : null;
    res.json({
      requiresConfirmation: true,
      proposal,
      conflicts,
      nextAvailableStartAt,
      note: 'Đây là bản đề xuất. Vui lòng kiểm tra và bấm Lưu để xác nhận.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/ai/suggest-schedule', async (req, res, next) => {
  try {
    const db = getDb();
    const now = new Date();
    const dateStr =
      typeof req.body?.date === 'string'
        ? req.body.date
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const dayStart = new Date(`${dateStr}T00:00:00+07:00`).toISOString();
    const dayEnd = new Date(`${dateStr}T23:59:59.999+07:00`).toISOString();

    const existing = await db
      .prepare(
        `SELECT o.start_at, o.end_at
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         WHERE s.user_id = ? AND s.deleted_at IS NULL AND o.status != 'CANCELLED'
           AND o.start_at >= ? AND o.start_at <= ?
         ORDER BY o.start_at ASC`
      )
      .all<{ start_at: string; end_at: string | null }>(req.user!.id, dayStart, dayEnd);

    // Find available 1-hour slots between 07:00 and 21:00
    const freeSlots: Array<{ startTime: string; endTime: string }> = [];
    for (let h = 7; h <= 20; h++) {
      const slotStart = new Date(`${dateStr}T${String(h).padStart(2, '0')}:00:00+07:00`).getTime();
      const slotEnd = slotStart + 3600_000;
      const busy = existing.some((e) => {
        const es = new Date(e.start_at).getTime();
        const ee = e.end_at ? new Date(e.end_at).getTime() : es + 30 * 60000;
        return es < slotEnd && ee > slotStart;
      });
      if (!busy) {
        freeSlots.push({
          startTime: `${String(h).padStart(2, '0')}:00`,
          endTime: `${String(h + 1).padStart(2, '0')}:00`,
        });
      }
    }

    res.json({ date: dateStr, freeSlots: freeSlots.slice(0, 6) });
  } catch (err) {
    next(err);
  }
});

export default router;
