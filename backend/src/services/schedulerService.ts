import { getDb } from '../db/database.js';
import { newId } from '../utils/crypto.js';
import {
  renderDailySummaryChart,
  renderGoalSummaryChart,
  renderHabitReminderChart,
  renderScheduleReminderChart,
} from './chartService.js';
import {
  buildTelegramCheckOnAppButton,
  dispatchNotification,
  editTelegramMessage,
  escapeHtml,
} from './notificationService.js';
import { bumpUserSync } from './syncService.js';
import type { NotificationChannel } from '../types/index.js';

let schedulerTimer: NodeJS.Timeout | null = null;
let isRunning = false;

async function getNumericSystemSetting(key: string, fallback: number): Promise<number> {
  const db = getDb();
  const row = await db
    .prepare('SELECT setting_value FROM system_settings WHERE setting_key = ?')
    .get<{ setting_value: string }>(key);
  if (!row) return fallback;
  const parsed = Number(JSON.parse(row.setting_value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function runSchedulerTick(): Promise<{
  processed: number;
  success: number;
  failed: number;
}> {
  if (isRunning) {
    return { processed: 0, success: 0, failed: 0 };
  }

  isRunning = true;
  const db = getDb();
  const logId = newId();
  const startedAt = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO scheduler_logs (id, started_at, processed_count, success_count, failed_count, status)
       VALUES (?, ?, 0, 0, 0, 'RUNNING')`
    )
    .run(logId, startedAt);

  let processed = 0;
  let success = 0;
  let failed = 0;

  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const [maxRetries, graceMinutes] = await Promise.all([
      getNumericSystemSetting('max_notification_retries', 3),
      getNumericSystemSetting('missed_job_grace_minutes', 60),
    ]);
    const lockUntilIso = new Date(now.getTime() + 120000).toISOString();

    // 1. Mark overdue occurrences (BR-35, BR-36) and bump sync for affected users
    const overdueUsers = await db
      .prepare(
        `SELECT DISTINCT s.user_id
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         WHERE o.status = 'PENDING'
           AND COALESCE(o.end_at, o.start_at) < ?
           AND s.deleted_at IS NULL`
      )
      .all<{ user_id: string }>(nowIso);

    if (overdueUsers.length > 0) {
      await db
        .prepare(
          `UPDATE schedule_occurrences
           SET status = 'OVERDUE'
           WHERE status = 'PENDING'
             AND COALESCE(end_at, start_at) < ?
             AND schedule_id IN (SELECT id FROM schedules WHERE deleted_at IS NULL)`
        )
        .run(nowIso);
      for (const u of overdueUsers) {
        bumpUserSync(u.user_id);
      }
    }

    // 2. Fetch due notification jobs that are not locked
    const dueJobs = await db
      .prepare(
        `SELECT j.*, o.start_at as occ_start_at, o.end_at as occ_end_at, o.status as occ_status,
                o.title_override, s.title as schedule_title, s.all_day, s.user_id,
                r.minutes_before, r.channel, r.is_enabled as reminder_enabled,
                p.status as user_status, p.full_name as user_full_name
         FROM notification_jobs j
         JOIN schedule_occurrences o ON o.id = j.occurrence_id
         JOIN schedules s ON s.id = o.schedule_id
         JOIN reminders r ON r.id = j.reminder_id
         JOIN profiles p ON p.id = s.user_id
         WHERE j.status IN ('PENDING', 'RETRY')
           AND j.scheduled_at <= ?
           AND (j.next_retry_at IS NULL OR j.next_retry_at <= ?)
           AND (j.locked_until IS NULL OR j.locked_until < ?)
           AND s.deleted_at IS NULL
         LIMIT 50`
      )
      .all<{
        id: string;
        occurrence_id: string;
        reminder_id: string;
        scheduled_at: string;
        retry_count: number;
        occ_start_at: string;
        occ_end_at: string | null;
        occ_status: string;
        title_override: string | null;
        schedule_title: string;
        all_day: number;
        user_id: string;
        minutes_before: number;
        channel: NotificationChannel;
        reminder_enabled: number;
        user_status: string;
        user_full_name: string | null;
      }>(nowIso, nowIso, nowIso);

    for (const job of dueJobs) {
      // Atomic optimistic lock per UC-13 step 4 & BR-18
      const lockRes = await db
        .prepare(
          `UPDATE notification_jobs
           SET status = 'PROCESSING', locked_until = ?
           WHERE id = ? AND status IN ('PENDING', 'RETRY')`
        )
        .run(lockUntilIso, job.id);

      if (lockRes.changes === 0) continue;
      processed++;

      // Check skip conditions: locked user (BR-30), completed/cancelled (BR-13, BR-14), disabled reminder
      if (job.user_status === 'LOCKED' || ['COMPLETED', 'CANCELLED'].includes(job.occ_status) || !job.reminder_enabled) {
        await db.prepare(`UPDATE notification_jobs SET status = 'SKIPPED', locked_until = NULL WHERE id = ?`).run(job.id);
        continue;
      }

      // BR-37: Missed jobs past grace window expire instead of spamming stale alerts
      const ageMinutes = (now.getTime() - new Date(job.scheduled_at).getTime()) / 60000;
      if (ageMinutes > graceMinutes) {
        await db
          .prepare(
            `UPDATE notification_jobs SET status = 'EXPIRED', locked_until = NULL, last_error = 'Quá thời hạn gửi hợp lệ' WHERE id = ?`
          )
          .run(job.id);
        continue;
      }

      const taskTitle = job.title_override || job.schedule_title;
      const displayName = (job.user_full_name || '').trim() || 'bạn';
      const dateFormatted = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(new Date(job.occ_start_at));

      const startTime = new Date(job.occ_start_at).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Ho_Chi_Minh',
      });
      const endTime = job.occ_end_at
        ? new Date(job.occ_end_at).toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Ho_Chi_Minh',
          })
        : null;

      const timeRange = job.all_day ? 'Cả ngày' : endTime ? `${startTime} – ${endTime}` : startTime;
      const leadText =
        job.minutes_before === 0
          ? '⏳ Đã đến giờ bắt đầu.'
          : `⏳ Còn ${job.minutes_before} phút nữa sẽ bắt đầu.`;

      const message = [
        `Chào ${displayName}! Bạn có lịch trình sắp diễn ra.`,
        '',
        `📚 Công việc: ${taskTitle}`,
        '',
        `📅 Ngày: ${dateFormatted}`,
        '',
        `⏰ Thời gian: ${timeRange}`,
        '',
        leadText,
        '',
        'Chúc bạn có một ngày làm việc hiệu quả! 💪',
      ].join('\n');

      const actionExpiresAt = new Date(new Date(job.occ_start_at).getTime() + 15 * 60_000).toISOString();
      const chartPng =
        job.channel === 'TELEGRAM'
          ? await renderScheduleReminderChart({
              userId: job.user_id,
              taskTitle,
              timeRange,
              leadText: job.minutes_before === 0 ? 'Đúng giờ bắt đầu' : `Còn ${job.minutes_before} phút`,
            })
          : undefined;
      const dispatchRes = await dispatchNotification({
        userId: job.user_id,
        occurrenceId: job.occurrence_id,
        actionExpiresAt,
        chartPng,
        appPath: '/dashboard',
        jobId: job.id,
        channel: job.channel,
        title: '🔔 NHẮC NHỞ LỊCH TRÌNH',
        message,
      });

      if (dispatchRes.success) {
        success++;
        await db
          .prepare(
            `UPDATE notification_jobs SET status = 'SENT', sent_at = ?, locked_until = NULL, last_error = NULL WHERE id = ?`
          )
          .run(new Date().toISOString(), job.id);
        bumpUserSync(job.user_id);
      } else {
        const nextRetryCount = job.retry_count + 1;
        if (dispatchRes.transientError && nextRetryCount <= maxRetries) {
          const nextRetryAt = new Date(Date.now() + nextRetryCount * 60000).toISOString();
          await db
            .prepare(
              `UPDATE notification_jobs SET status = 'RETRY', retry_count = ?, next_retry_at = ?, locked_until = NULL, last_error = ? WHERE id = ?`
            )
            .run(nextRetryCount, nextRetryAt, dispatchRes.error || 'Lỗi tạm thời', job.id);
        } else {
          failed++;
          await db
            .prepare(
              `UPDATE notification_jobs SET status = 'FAILED', retry_count = ?, locked_until = NULL, last_error = ? WHERE id = ?`
            )
            .run(nextRetryCount, dispatchRes.error || 'Gửi thông báo thất bại', job.id);
        }
      }
    }

    const habitRes = await processDueHabitReminders(now);
    processed += habitRes.processed;
    success += habitRes.success;
    failed += habitRes.failed;

    const goalRes = await processDueGoalSummaries(now);
    processed += goalRes.processed;
    success += goalRes.success;
    failed += goalRes.failed;

    const summaryRes = await processDueDailySummaries(now);
    processed += summaryRes.processed;
    success += summaryRes.success;
    failed += summaryRes.failed;

    await processExpiredActionButtons(now);

    await db
      .prepare(
        `UPDATE scheduler_logs
         SET finished_at = ?, processed_count = ?, success_count = ?, failed_count = ?, status = 'SUCCESS'
         WHERE id = ?`
      )
      .run(new Date().toISOString(), processed, success, failed, logId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Scheduler error';
    await db
      .prepare(`UPDATE scheduler_logs SET finished_at = ?, status = 'FAILED', error_message = ? WHERE id = ?`)
      .run(new Date().toISOString(), msg, logId);
  } finally {
    isRunning = false;
  }

  return { processed, success, failed };
}

async function getConnectedChannels(userId: string): Promise<NotificationChannel[]> {
  const db = getDb();
  const integrations = await db
    .prepare("SELECT provider FROM user_integrations WHERE user_id = ? AND status = 'CONNECTED'")
    .all<{ provider: NotificationChannel }>(userId);
  const targetChannels: NotificationChannel[] = ['IN_APP'];
  for (const integ of integrations) {
    if (!targetChannels.includes(integ.provider)) {
      targetChannels.push(integ.provider);
    }
  }
  return targetChannels;
}

export async function processDueHabitReminders(now = new Date()): Promise<{
  processed: number;
  success: number;
  failed: number;
}> {
  const db = getDb();
  let processed = 0;
  let success = 0;
  let failed = 0;

  const habits = await db
    .prepare(
      `SELECT h.id, h.user_id, h.name, h.habit_time, h.start_date, h.last_reminded_date,
              p.full_name, COALESCE(us.default_reminder, 5) as default_reminder, COALESCE(us.timezone, 'Asia/Ho_Chi_Minh') as timezone
       FROM habits h
       JOIN profiles p ON p.id = h.user_id
       LEFT JOIN user_settings us ON us.user_id = h.user_id
       WHERE h.is_active = 1
         AND p.status = 'ACTIVE'
         AND p.role = 'USER'`
    )
    .all<{
      id: string;
      user_id: string;
      name: string;
      habit_time: string;
      start_date: string;
      last_reminded_date: string | null;
      full_name: string | null;
      default_reminder: number;
      timezone: string;
    }>();

  for (const h of habits) {
    const tz = h.timezone || 'Asia/Ho_Chi_Minh';
    let todayStr = '';
    let dateFormatted = '';
    let curHHMM = '';
    try {
      todayStr = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(now);
      dateFormatted = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: tz }).format(now);
      curHHMM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
    } catch {
      continue;
    }

    if (todayStr < h.start_date || h.last_reminded_date === todayStr) continue;

    // Skip if already checked in today
    const doneToday = await db.prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND log_date = ?').get(h.id, todayStr);
    if (doneToday) continue;

    const [hH, hM] = (h.habit_time || '08:00').split(':').map(Number);
    const [cH, cM] = curHHMM.split(':').map(Number);
    if ([hH, hM, cH, cM].some((n) => Number.isNaN(n))) continue;

    const habitMin = hH * 60 + hM;
    const leadMin = Math.max(0, h.default_reminder ?? 5);
    const remindAtMin = Math.max(0, habitMin - leadMin);
    const curMin = cH * 60 + cM;

    if (curMin < remindAtMin || curMin > Math.min(23 * 60 + 59, habitMin + 5)) continue;

    const claim = await db
      .prepare('UPDATE habits SET last_reminded_date = ? WHERE id = ? AND (last_reminded_date IS NULL OR last_reminded_date != ?)')
      .run(todayStr, h.id, todayStr);
    if (claim.changes === 0) continue;

    const displayName = (h.full_name || '').trim() || 'bạn';
    const leadText = leadMin === 0 ? '⏳ Đã đến giờ thực hiện thói quen.' : `⏳ Còn ${leadMin} phút nữa sẽ đến giờ.`;
    const title = '🔔 NHẮC NHỞ THÓI QUEN';
    const message = [
      `Chào ${displayName}! Đến giờ thực hiện thói quen hằng ngày.`,
      '',
      `🔥 Thói quen: ${h.name}`,
      '',
      `📅 Ngày: ${dateFormatted}`,
      '',
      `⏰ Thời gian: ${h.habit_time}`,
      '',
      leadText,
      '',
      'Chúc bạn duy trì chuỗi thói quen thật tốt! 💪',
    ].join('\n');

    const habitStartIso = new Date(`${todayStr}T${h.habit_time || '08:00'}:00+07:00`).toISOString();
    const actionExpiresAt = new Date(new Date(habitStartIso).getTime() + 15 * 60_000).toISOString();
    const channels = await getConnectedChannels(h.user_id);
    for (const channel of channels) {
      processed++;
      const chartPng =
        channel === 'TELEGRAM'
          ? await renderHabitReminderChart({
              habitId: h.id,
              habitName: h.name,
              habitTime: h.habit_time,
              leadText: leadMin === 0 ? 'Đến giờ thực hiện' : `Còn ${leadMin} phút`,
              tz,
            })
          : undefined;
      const res = await dispatchNotification({
        userId: h.user_id,
        habitId: h.id,
        actionLogDate: todayStr,
        actionCallbackData: `complete_habit:${h.id}:${todayStr}`,
        actionExpiresAt,
        chartPng,
        appPath: '/habits',
        channel,
        title,
        message,
      });
      if (res.success) success++;
      else failed++;
    }
    bumpUserSync(h.user_id);
  }

  return { processed, success, failed };
}

function formatGoalDurationVi(value: number, unit?: string): string {
  const normalizedUnit = (unit || 'phút').trim();
  if (normalizedUnit !== 'phút' && normalizedUnit !== 'giờ') {
    return `${value} ${normalizedUnit}`;
  }
  if (value <= 0) return normalizedUnit === 'giờ' ? '0 giờ' : '0 phút';
  if (value % 60 === 0) return `${value / 60} giờ`;
  if (normalizedUnit === 'giờ' && value >= 60) {
    const h = Math.floor(value / 60);
    const m = value % 60;
    return `${h} giờ ${m} phút`;
  }
  return `${value} phút`;
}

function formatGoalPeriodRange(periodType: 'WEEKLY' | 'MONTHLY' | 'YEARLY', targetDateStr: string): string {
  const [y, m, d] = targetDateStr.split('-').map(Number);
  if ([y, m, d].some((n) => Number.isNaN(n))) return targetDateStr;
  const fmt = (dt: Date) =>
    `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;

  if (periodType === 'WEEKLY') {
    const endDt = new Date(y, m - 1, d);
    const dow = endDt.getDay();
    const monOffset = dow === 0 ? -6 : 1 - dow;
    const startDt = new Date(y, m - 1, d + monOffset);
    const sunDt = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + 6);
    return `${fmt(startDt)} – ${fmt(sunDt)}`;
  }
  if (periodType === 'MONTHLY') {
    const startDt = new Date(y, m - 1, 1);
    const endDt = new Date(y, m, 0);
    return `${fmt(startDt)} – ${fmt(endDt)}`;
  }
  return `01/01/${y} – 31/12/${y}`;
}

export async function processDueGoalSummaries(now = new Date()): Promise<{
  processed: number;
  success: number;
  failed: number;
}> {
  const db = getDb();
  let processed = 0;
  let success = 0;
  let failed = 0;

  const goals = await db
    .prepare(
      `SELECT g.*, p.full_name, COALESCE(us.timezone, 'Asia/Ho_Chi_Minh') as timezone
       FROM goals g
       JOIN profiles p ON p.id = g.user_id
       LEFT JOIN user_settings us ON us.user_id = g.user_id
       WHERE g.target_date IS NOT NULL
         AND g.summary_sent_at IS NULL
         AND p.status = 'ACTIVE'
         AND p.role = 'USER'`
    )
    .all<{
      id: string;
      user_id: string;
      title: string;
      period_type: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
      target_value: number;
      current_value: number;
      unit: string;
      target_date: string;
      target_time: string | null;
      timezone: string;
      full_name: string | null;
    }>();

  for (const g of goals) {
    const tz = g.timezone || 'Asia/Ho_Chi_Minh';
    let todayStr = '';
    let curHHMM = '';
    try {
      todayStr = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(now);
      curHHMM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
    } catch {
      continue;
    }

    const effectiveTime = g.target_time || '21:00';
    if (todayStr < g.target_date) continue;
    if (todayStr === g.target_date && curHHMM < effectiveTime) continue;
    if (todayStr > g.target_date) {
      // Only send within 24h past deadline so stale legacy rows aren't spammed
      const diffMs = new Date(`${todayStr}T${curHHMM}:00+07:00`).getTime() - new Date(`${g.target_date}T${effectiveTime}:00+07:00`).getTime();
      if (diffMs > 24 * 3600_000) continue;
    }

    const nowIso = now.toISOString();
    const claim = await db
      .prepare('UPDATE goals SET summary_sent_at = ? WHERE id = ? AND summary_sent_at IS NULL')
      .run(nowIso, g.id);
    if (claim.changes === 0) continue;

    const pct = Math.min(100, Math.round((g.current_value / Math.max(1, g.target_value)) * 100));
    const remaining = Math.max(0, g.target_value - g.current_value);
    const statusLabel = g.current_value >= g.target_value ? 'Đã đạt mục tiêu' : 'Chưa đạt mục tiêu';
    const rangeLabel = formatGoalPeriodRange(g.period_type, g.target_date);
    const targetStr = formatGoalDurationVi(g.target_value, g.unit);
    const actualStr = formatGoalDurationVi(g.current_value, g.unit);
    const remainingStr = formatGoalDurationVi(remaining, g.unit);

    const title =
      g.period_type === 'WEEKLY'
        ? '📊 BÁO CÁO MỤC TIÊU TUẦN'
        : g.period_type === 'MONTHLY'
          ? '📊 BÁO CÁO MỤC TIÊU THÁNG'
          : '📊 BÁO CÁO MỤC TIÊU NĂM';

    const message = [
      rangeLabel,
      `📚 Mục tiêu: ${g.title}`,
      `Tiến độ: ${pct}% (${statusLabel})`,
      `Mục tiêu: ${targetStr}`,
      `Thực hiện: ${actualStr}`,
      `Còn thiếu: ${remainingStr}`,
    ].join('\n');

    const channels = await getConnectedChannels(g.user_id);
    for (const channel of channels) {
      processed++;
      const chartPng =
        channel === 'TELEGRAM'
          ? renderGoalSummaryChart({
              periodTitle: title,
              rangeLabel,
              goalTitle: g.title,
              pct,
              statusLabel,
              targetStr,
              actualStr,
              remainingStr,
            })
          : undefined;
      const res = await dispatchNotification({
        userId: g.user_id,
        chartPng,
        appPath: '/goals',
        channel,
        title,
        message,
      });
      if (res.success) success++;
      else failed++;
    }
    bumpUserSync(g.user_id);
  }

  return { processed, success, failed };
}

export async function processExpiredActionButtons(now = new Date()): Promise<number> {
  const db = getDb();
  const nowIso = now.toISOString();
  const expiredRows = await db
    .prepare(
      `SELECT id, user_id, occurrence_id, habit_id, action_log_date, title, message, channel,
              external_chat_id, external_message_id, external_is_photo
       FROM notifications
       WHERE action_expires_at IS NOT NULL
         AND action_resolved_at IS NULL
         AND action_expires_at <= ?
       LIMIT 100`
    )
    .all<{
      id: string;
      user_id: string;
      occurrence_id: string | null;
      habit_id: string | null;
      action_log_date: string | null;
      title: string;
      message: string;
      channel: string;
      external_chat_id: string | null;
      external_message_id: number | null;
      external_is_photo: number;
    }>(nowIso);

  let expiredCount = 0;

  for (const n of expiredRows) {
    let alreadyCompleted = false;
    if (n.occurrence_id) {
      const occ = await db
        .prepare('SELECT status FROM schedule_occurrences WHERE id = ?')
        .get<{ status: string }>(n.occurrence_id);
      if (!occ || occ.status === 'COMPLETED' || occ.status === 'CANCELLED') {
        alreadyCompleted = true;
      }
    } else if (n.habit_id && n.action_log_date) {
      const log = await db
        .prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND log_date = ?')
        .get(n.habit_id, n.action_log_date);
      if (log) {
        alreadyCompleted = true;
      }
    }

    if (alreadyCompleted) {
      await db
        .prepare('UPDATE notifications SET action_resolved_at = ? WHERE id = ? AND action_resolved_at IS NULL')
        .run(nowIso, n.id);
      continue;
    }

    const updatedMessage = n.message.includes('Chưa hoàn thành')
      ? n.message
      : `${n.message}\n\n⏰ Chưa hoàn thành`;

    const claim = await db
      .prepare(
        `UPDATE notifications
         SET action_resolved_at = ?, message = ?
         WHERE id = ? AND action_resolved_at IS NULL`
      )
      .run(nowIso, updatedMessage, n.id);

    if (claim.changes === 0) continue;
    expiredCount++;
    bumpUserSync(n.user_id);

    if (n.channel === 'TELEGRAM' && n.external_chat_id && n.external_message_id) {
      const appPath = n.habit_id ? '/habits' : '/dashboard';
      const baseText = n.message.includes('Chưa hoàn thành')
        ? `<b>${escapeHtml(n.title)}</b>\n\n${escapeHtml(n.message)}`
        : `<b>${escapeHtml(n.title)}</b>\n\n${escapeHtml(n.message)}\n\n⏰ <b>Chưa hoàn thành</b>`;
      await editTelegramMessage(
        n.external_chat_id,
        n.external_message_id,
        baseText,
        [[buildTelegramCheckOnAppButton(appPath)]],
        Boolean(n.external_is_photo)
      );
    }
  }

  return expiredCount;
}

export async function processDueDailySummaries(now = new Date()): Promise<{
  processed: number;
  success: number;
  failed: number;
}> {
  const db = getDb();
  let processed = 0;
  let success = 0;
  let failed = 0;

  const users = await db
    .prepare(
      `SELECT us.user_id, us.daily_summary_time, us.daily_summary_last_sent_date, us.timezone,
              p.full_name
       FROM user_settings us
       JOIN profiles p ON p.id = us.user_id
       WHERE us.daily_summary_enabled = 1
         AND us.daily_summary_time IS NOT NULL
         AND p.status = 'ACTIVE'
         AND p.role = 'USER'`
    )
    .all<{
      user_id: string;
      daily_summary_time: string;
      daily_summary_last_sent_date: string | null;
      timezone: string | null;
      full_name: string | null;
    }>();

  for (const user of users) {
    const tz = user.timezone || 'Asia/Ho_Chi_Minh';
    let todayStr = '';
    let dateFormatted = '';
    let curHHMM = '';
    try {
      todayStr = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: tz,
      }).format(now);
      dateFormatted = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: tz,
      }).format(now);
      curHHMM = new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: tz,
      }).format(now);
    } catch {
      continue;
    }

    if (user.daily_summary_last_sent_date === todayStr) continue;

    const [tH, tM] = user.daily_summary_time.split(':').map(Number);
    const [cH, cM] = curHHMM.split(':').map(Number);
    if ([tH, tM, cH, cM].some((n) => Number.isNaN(n))) continue;

    const targetMin = tH * 60 + tM;
    const curMin = cH * 60 + cM;
    if (curMin < targetMin || curMin > targetMin + 5) continue;

    const claim = await db
      .prepare(
        `UPDATE user_settings
         SET daily_summary_last_sent_date = ?
         WHERE user_id = ?
           AND (daily_summary_last_sent_date IS NULL OR daily_summary_last_sent_date != ?)`
      )
      .run(todayStr, user.user_id, todayStr);
    if (claim.changes === 0) continue;

    const windowStartIso = new Date(now.getTime() - 36 * 3600_000).toISOString();
    const windowEndIso = new Date(now.getTime() + 36 * 3600_000).toISOString();
    const rawTasks = await db
      .prepare(
        `SELECT COALESCE(o.title_override, s.title) as title, o.start_at, o.status
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         WHERE s.user_id = ?
           AND s.deleted_at IS NULL
           AND o.status != 'CANCELLED'
           AND o.start_at >= ?
           AND o.start_at <= ?
         ORDER BY o.start_at ASC`
      )
      .all<{
        title: string;
        start_at: string;
        status: string;
      }>(user.user_id, windowStartIso, windowEndIso);

    const todayTasks = rawTasks.filter((t) => {
      const d = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: tz,
      }).format(new Date(t.start_at));
      return d === todayStr;
    });

    const total = todayTasks.length;
    const completedCount = todayTasks.filter((t) => t.status === 'COMPLETED').length;
    const incompleteTasks = todayTasks.filter((t) => t.status !== 'COMPLETED');
    const incompleteCount = incompleteTasks.length;
    const completionRate = total > 0 ? Math.round((completedCount / total) * 100) : 0;
    const incompleteRate = total > 0 ? 100 - completionRate : 0;

    const displayName = (user.full_name || '').trim() || 'bạn';
    const incompleteLines =
      incompleteTasks.length > 0
        ? incompleteTasks.map((t) => `• ${t.title}.`).join('\n')
        : '• Không có công việc nào chưa hoàn thành.';

    const footer =
      total > 0
        ? `🎉 Bạn đã hoàn thành ${completionRate}% mục tiêu hôm nay. Hãy tiếp tục duy trì và cố gắng hơn vào ngày mai nhé!`
        : 'Hãy lên lịch cho ngày mai để làm việc hiệu quả hơn nhé!';

    const title = `📊 TỔNG KẾT NGÀY ${dateFormatted}`;
    const message = [
      `Chào ${displayName}! Đây là kết quả làm việc hôm nay của bạn.`,
      '',
      `Tổng công việc: ${total}`,
      `Hoàn thành: ${completedCount} (${completionRate}%)`,
      `Chưa hoàn thành: ${incompleteCount} (${incompleteRate}%)`,
      '',
      '📌 Công việc chưa hoàn thành',
      incompleteLines,
      '',
      footer,
    ].join('\n');

    const targetChannels = await getConnectedChannels(user.user_id);

    for (const channel of targetChannels) {
      processed++;
      const chartPng =
        channel === 'TELEGRAM'
          ? renderDailySummaryChart({
              dateFormatted,
              displayName,
              total,
              completed: completedCount,
              incomplete: incompleteCount,
              completionRate,
            })
          : undefined;
      const res = await dispatchNotification({
        userId: user.user_id,
        chartPng,
        appPath: '/notifications',
        channel,
        title,
        message,
      });
      if (res.success) {
        success++;
      } else {
        failed++;
      }
    }
    bumpUserSync(user.user_id);
  }

  return { processed, success, failed };
}

export function startScheduler(): void {
  if (schedulerTimer) return;
  // Poll every 15 seconds so due reminders deliver promptly around their target minute
  schedulerTimer = setInterval(() => {
    void runSchedulerTick();
  }, 15_000);
  // Run initial check shortly after boot
  setTimeout(() => {
    void runSchedulerTick();
  }, 3_000);
}

export function stopScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
