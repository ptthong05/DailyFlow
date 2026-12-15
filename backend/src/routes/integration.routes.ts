import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb, withTransaction } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { renderOverviewChart } from '../services/chartService.js';
import {
  buildTelegramCheckOnAppButton,
  editTelegramMessage,
  escapeHtml,
  sendMessengerMessage,
  sendTelegramMessage,
  sendZaloMessage,
  syncCompletedActionToTelegram,
} from '../services/notificationService.js';
import {
  syncChannelRemindersForUpcomingSchedules,
  updateOccurrenceStatus,
} from '../services/scheduleService.js';
import { bumpUserSync } from '../services/syncService.js';
import { generateLinkCode, hashToken, newId, timingSafeSecretEqual } from '../utils/crypto.js';

const router = Router();

function isDoneTextCommand(text: string): boolean {
  const norm = text.trim().toLowerCase();
  return [
    'xong',
    'hoàn thành',
    'hoan thanh',
    '/done',
    'done',
    '✅',
    '✅ đã hoàn thành',
    'đã hoàn thành',
    'da hoan thanh',
  ].includes(norm);
}

async function getActiveTelegramUser(chatId: string): Promise<{ user_id: string } | undefined> {
  const db = getDb();
  return db
    .prepare(
      `SELECT ui.user_id
       FROM user_integrations ui
       JOIN profiles p ON p.id = ui.user_id
       WHERE ui.provider = 'TELEGRAM'
         AND ui.external_chat_id = ?
         AND ui.status = 'CONNECTED'
         AND p.status = 'ACTIVE'
         AND p.deleted_at IS NULL`
    )
    .get<{ user_id: string }>(chatId);
}

async function resolveLatestPendingTargetForUser(userId: string): Promise<
  | { kind: 'OCCURRENCE'; id: string; title: string }
  | { kind: 'HABIT'; habitId: string; logDate: string; title: string }
  | null
> {
  const db = getDb();
  const latestNotif = await db
    .prepare(
      `SELECT n.occurrence_id, n.habit_id, n.action_log_date
       FROM notifications n
       WHERE n.user_id = ? AND n.action_resolved_at IS NULL
         AND (n.occurrence_id IS NOT NULL OR n.habit_id IS NOT NULL)
       ORDER BY n.created_at DESC
       LIMIT 1`
    )
    .get<{ occurrence_id: string | null; habit_id: string | null; action_log_date: string | null }>(userId);

  if (latestNotif?.habit_id) {
    const habit = await db
      .prepare('SELECT id, name FROM habits WHERE id = ? AND user_id = ?')
      .get<{ id: string; name: string }>(latestNotif.habit_id, userId);
    if (habit) {
      const logDate =
        latestNotif.action_log_date ||
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Ho_Chi_Minh',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
      const alreadyDone = await db
        .prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND log_date = ?')
        .get(habit.id, logDate);
      if (!alreadyDone) {
        return { kind: 'HABIT', habitId: habit.id, logDate, title: habit.name };
      }
    }
  }

  const occ = await resolveLatestPendingOccurrenceForUser(userId);
  return occ ? { kind: 'OCCURRENCE', id: occ.id, title: occ.title } : null;
}

async function skipPendingChannelJobs(userId: string, provider: 'TELEGRAM' | 'MESSENGER' | 'ZALO'): Promise<void> {
  const db = getDb();
  await db
    .prepare(
      `UPDATE notification_jobs
       SET status = 'SKIPPED', last_error = 'Kênh thông báo đã hủy liên kết'
       WHERE status IN ('PENDING', 'RETRY')
         AND reminder_id IN (
           SELECT r.id FROM reminders r
           JOIN schedules s ON s.id = r.schedule_id
           WHERE s.user_id = ? AND r.channel = ?
         )`
    )
    .run(userId, provider);
}

async function resolveLatestPendingOccurrenceForUser(userId: string): Promise<{ id: string; title: string } | null> {
  const db = getDb();
  const fromNotif = await db
    .prepare(
      `SELECT o.id, COALESCE(o.title_override, s.title) as title
       FROM notifications n
       JOIN schedule_occurrences o ON o.id = n.occurrence_id
       JOIN schedules s ON s.id = o.schedule_id
       WHERE n.user_id = ? AND s.user_id = ? AND s.deleted_at IS NULL
         AND o.status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE')
       ORDER BY n.created_at DESC
       LIMIT 1`
    )
    .get<{ id: string; title: string }>(userId, userId);
  if (fromNotif) return fromNotif;

  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const dayEnd = new Date(`${todayStr}T23:59:59.999+07:00`).toISOString();

  const fallback = await db
    .prepare(
      `SELECT o.id, COALESCE(o.title_override, s.title) as title
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE s.user_id = ? AND s.deleted_at IS NULL
         AND o.status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE')
         AND o.start_at <= ?
       ORDER BY o.start_at DESC
       LIMIT 1`
    )
    .get<{ id: string; title: string }>(userId, dayEnd);

  return fallback || null;
}

async function markOccurrenceCompletedFromChannel(
  userId: string,
  occurrenceId: string
): Promise<{ success: boolean; title?: string; errorMessage?: string }> {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT o.id, o.status, COALESCE(o.title_override, s.title) as title
       FROM schedule_occurrences o
       JOIN schedules s ON s.id = o.schedule_id
       WHERE o.id = ? AND s.user_id = ? AND s.deleted_at IS NULL`
    )
    .get<{ id: string; status: string; title: string }>(occurrenceId, userId);

  if (!row) {
    return { success: false, errorMessage: 'Không tìm thấy công việc này.' };
  }
  if (row.status === 'COMPLETED') {
    return { success: true, title: row.title };
  }

  try {
    await updateOccurrenceStatus(userId, occurrenceId, 'COMPLETED');
    return { success: true, title: row.title };
  } catch (err) {
    return {
      success: false,
      errorMessage: err instanceof Error ? err.message : 'Không thể đánh dấu hoàn thành công việc.',
    };
  }
}

async function callTelegramApi(method: string, body: Record<string, unknown>) {
  if (!env.telegramBotToken) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    // Non-fatal UI polish call
  }
}

export async function processTelegramCallbackQuery(callbackQuery: {
  id: string;
  from?: { id?: number | string; username?: string };
  message?: {
    chat?: { id?: number | string };
    message_id?: number;
    text?: string;
    caption?: string;
    photo?: unknown[];
  };
  data?: string;
}) {
  const data = String(callbackQuery.data || '');
  const chatIdRaw = callbackQuery.message?.chat?.id ?? callbackQuery.from?.id;
  if (!chatIdRaw) return;
  const chatId = String(chatIdRaw);
  const msgIsPhoto = Boolean(callbackQuery.message?.photo || callbackQuery.message?.caption !== undefined);
  const msgBody = callbackQuery.message?.caption || callbackQuery.message?.text || '';
  const db = getDb();

  if (data.startsWith('open_app:')) {
    const pathPart = data.slice('open_app:'.length).trim() || '/dashboard';
    const cleanPath = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
    const targetUrl = `${env.frontendUrl.replace(/\/+$/, '')}${cleanPath}`;
    await callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: `Mở app tại: ${targetUrl}`,
    });
    await sendTelegramMessage(chatId, `🌐 Mở DailyFlow trên web:\n${targetUrl}`);
    return;
  }

  if (data.startsWith('complete_habit:')) {
    const [, habitId, logDate] = data.split(':');
    const integ = await getActiveTelegramUser(chatId);

    if (!integ) {
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Tài khoản chưa liên kết hoặc đã bị khóa.',
        show_alert: true,
      });
      return;
    }

    const habit = await db
      .prepare('SELECT id, name, habit_time FROM habits WHERE id = ? AND user_id = ?')
      .get<{ id: string; name: string; habit_time: string }>(habitId, integ.user_id);
    if (!habit) {
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Không tìm thấy thói quen.',
        show_alert: true,
      });
      return;
    }

    const targetLogDate =
      logDate ||
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
        new Date()
      );

    const nowIso = new Date().toISOString();
    const existingLog = await db
      .prepare('SELECT id FROM habit_logs WHERE habit_id = ? AND log_date = ?')
      .get(habit.id, targetLogDate);

    if (existingLog) {
      await db
        .prepare(
          'UPDATE notifications SET action_resolved_at = ? WHERE habit_id = ? AND action_log_date = ? AND action_resolved_at IS NULL'
        )
        .run(nowIso, habit.id, targetLogDate);
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Thói quen này đã được hoàn thành!',
      });
      if (callbackQuery.message?.message_id) {
        if (msgBody) {
          await editTelegramMessage(
            chatId,
            callbackQuery.message.message_id,
            `${escapeHtml(msgBody)}\n\n✅ <b>Đã hoàn thành</b>`,
            [[buildTelegramCheckOnAppButton('/habits')]],
            msgIsPhoto
          );
        } else {
          await callTelegramApi('editMessageReplyMarkup', {
            chat_id: chatId,
            message_id: callbackQuery.message.message_id,
            reply_markup: { inline_keyboard: [[buildTelegramCheckOnAppButton('/habits')]] },
          });
        }
      }
      return;
    }

    const habitStartMs = new Date(`${targetLogDate}T${habit.habit_time || '08:00'}:00+07:00`).getTime();
    if (Date.now() > habitStartMs + 15 * 60_000) {
      await db
        .prepare(
          `UPDATE notifications
           SET action_resolved_at = ?,
               message = CASE WHEN message LIKE '%Chưa hoàn thành%' THEN message ELSE message || char(10) || char(10) || '⏰ Chưa hoàn thành' END
           WHERE habit_id = ? AND action_log_date = ? AND action_resolved_at IS NULL`
        )
        .run(nowIso, habit.id, targetLogDate);
      bumpUserSync(integ.user_id);

      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Đã quá 15 phút kể từ giờ thực hiện — nút hoàn thành đã hết hạn.',
        show_alert: true,
      });
      if (callbackQuery.message?.message_id && msgBody) {
        await editTelegramMessage(
          chatId,
          callbackQuery.message.message_id,
          `${escapeHtml(msgBody)}\n\n⏰ <b>Chưa hoàn thành</b>`,
          [[buildTelegramCheckOnAppButton('/habits')]],
          msgIsPhoto
        );
      }
      return;
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO habit_logs (id, habit_id, log_date, completed_at, status)
         VALUES (?, ?, ?, ?, 'COMPLETED')`
      )
      .run(newId(), habit.id, targetLogDate, nowIso);
    await db
      .prepare(
        'UPDATE notifications SET action_resolved_at = ? WHERE habit_id = ? AND action_log_date = ? AND action_resolved_at IS NULL'
      )
      .run(nowIso, habit.id, targetLogDate);
    bumpUserSync(integ.user_id);

    await callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'Đã đánh dấu hoàn thành!',
    });

    if (callbackQuery.message?.message_id) {
      if (msgBody) {
        await editTelegramMessage(
          chatId,
          callbackQuery.message.message_id,
          `${escapeHtml(msgBody)}\n\n✅ <b>Đã hoàn thành</b>`,
          [[buildTelegramCheckOnAppButton('/habits')]],
          msgIsPhoto
        );
      } else {
        await callTelegramApi('editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: callbackQuery.message.message_id,
          reply_markup: { inline_keyboard: [[buildTelegramCheckOnAppButton('/habits')]] },
        });
      }
    }
    return;
  }

  if (data.startsWith('complete:')) {
    const occurrenceId = data.slice('complete:'.length).trim();
    const integ = await getActiveTelegramUser(chatId);

    if (!integ) {
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Tài khoản chưa liên kết hoặc đã bị khóa.',
        show_alert: true,
      });
      return;
    }

    const occRow = await db
      .prepare(
        `SELECT o.start_at, o.status
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         WHERE o.id = ? AND s.user_id = ? AND s.deleted_at IS NULL`
      )
      .get<{ start_at: string; status: string }>(occurrenceId, integ.user_id);

    if (occRow?.status === 'COMPLETED') {
      await db
        .prepare('UPDATE notifications SET action_resolved_at = ? WHERE occurrence_id = ? AND action_resolved_at IS NULL')
        .run(new Date().toISOString(), occurrenceId);
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Công việc này đã được hoàn thành!',
      });
      if (callbackQuery.message?.message_id) {
        if (msgBody) {
          await editTelegramMessage(
            chatId,
            callbackQuery.message.message_id,
            `${escapeHtml(msgBody)}\n\n✅ <b>Đã hoàn thành</b>`,
            [[buildTelegramCheckOnAppButton('/dashboard')]],
            msgIsPhoto
          );
        } else {
          await callTelegramApi('editMessageReplyMarkup', {
            chat_id: chatId,
            message_id: callbackQuery.message.message_id,
            reply_markup: { inline_keyboard: [[buildTelegramCheckOnAppButton('/dashboard')]] },
          });
        }
      }
      return;
    }

    if (occRow && Date.now() > new Date(occRow.start_at).getTime() + 15 * 60_000) {
      const nowIso = new Date().toISOString();
      await db
        .prepare(
          `UPDATE notifications
           SET action_resolved_at = ?,
               message = CASE WHEN message LIKE '%Chưa hoàn thành%' THEN message ELSE message || char(10) || char(10) || '⏰ Chưa hoàn thành' END
           WHERE occurrence_id = ? AND action_resolved_at IS NULL`
        )
        .run(nowIso, occurrenceId);
      bumpUserSync(integ.user_id);

      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Đã quá 15 phút kể từ giờ bắt đầu — nút hoàn thành đã hết hạn.',
        show_alert: true,
      });
      if (callbackQuery.message?.message_id && msgBody) {
        await editTelegramMessage(
          chatId,
          callbackQuery.message.message_id,
          `${escapeHtml(msgBody)}\n\n⏰ <b>Chưa hoàn thành</b>`,
          [[buildTelegramCheckOnAppButton('/dashboard')]],
          msgIsPhoto
        );
      }
      return;
    }

    const result = await markOccurrenceCompletedFromChannel(integ.user_id, occurrenceId);
    if (!result.success) {
      await callTelegramApi('answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: result.errorMessage || 'Không thể hoàn thành công việc.',
        show_alert: true,
      });
      return;
    }

    await db
      .prepare('UPDATE notifications SET action_resolved_at = ? WHERE occurrence_id = ? AND action_resolved_at IS NULL')
      .run(new Date().toISOString(), occurrenceId);

    await callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'Đã đánh dấu hoàn thành!',
    });

    if (callbackQuery.message?.message_id) {
      if (msgBody) {
        await editTelegramMessage(
          chatId,
          callbackQuery.message.message_id,
          `${escapeHtml(msgBody)}\n\n✅ <b>Đã hoàn thành</b>`,
          [[buildTelegramCheckOnAppButton('/dashboard')]],
          msgIsPhoto
        );
      } else {
        await callTelegramApi('editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: callbackQuery.message.message_id,
          reply_markup: { inline_keyboard: [[buildTelegramCheckOnAppButton('/dashboard')]] },
        });
      }
    }
  }
}

export async function processTelegramIncomingMessage(message: {
  chat?: { id?: number | string };
  from?: { id?: number | string; username?: string };
  text?: string;
}) {
  if (!message?.chat?.id) return;
  const chatId = String(message.chat.id);
  const telegramUser = message.from?.username ? `@${message.from.username}` : String(message.from?.id || chatId);
  const text = String(message.text || '').trim();
  const db = getDb();

  const bareCodeMatch = text.match(/^DF-\d{6}$/i);
  if (text.startsWith('/start') || text.startsWith('/link') || bareCodeMatch) {
    const code = bareCodeMatch ? bareCodeMatch[0].toUpperCase() : text.split(/\s+/)[1]?.toUpperCase();
    if (!code) {
      await sendTelegramMessage(
        chatId,
        'Chào mừng đến với DailyFlow Bot!\nĐể liên kết tài khoản, hãy gửi mã <b>DF-xxxxxx</b> (xem trên web tại mục Cài đặt → Kết nối Telegram).'
      );
      return;
    }

    const tokenRow = await db
      .prepare("SELECT * FROM integration_link_tokens WHERE provider = 'TELEGRAM' AND token_hash = ? AND used_at IS NULL")
      .get<{ id: string; user_id: string; expires_at: string }>(hashToken(code.trim()));

    if (!tokenRow || new Date(tokenRow.expires_at) < new Date()) {
      await sendTelegramMessage(chatId, 'Mã liên kết không hợp lệ hoặc đã hết hạn.');
      return;
    }

    const nowIso = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx.prepare('UPDATE integration_link_tokens SET used_at = ? WHERE id = ?').run(nowIso, tokenRow.id);
      await tx
        .prepare(
          `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
           VALUES (?, ?, 'TELEGRAM', ?, ?, 'CONNECTED', ?)
           ON CONFLICT(user_id, provider) DO UPDATE SET
             external_user_id = excluded.external_user_id,
             external_chat_id = excluded.external_chat_id,
             status = 'CONNECTED',
             connected_at = excluded.connected_at`
        )
        .run(newId(), tokenRow.user_id, telegramUser, chatId, nowIso);
    });

    await syncChannelRemindersForUpcomingSchedules(tokenRow.user_id, 'TELEGRAM');
    bumpUserSync(tokenRow.user_id);
    await sendTelegramMessage(chatId, 'Liên kết tài khoản DailyFlow thành công! Bạn sẽ nhận nhắc nhở qua Telegram tại đây.');
    return;
  }

  if (text === '/today' || text === '/tomorrow') {
    const integ = await getActiveTelegramUser(chatId);

    if (!integ) {
      await sendTelegramMessage(chatId, 'Tài khoản chưa được liên kết với DailyFlow hoặc đã bị khóa.');
      return;
    }

    const targetDate = new Date();
    if (text === '/tomorrow') targetDate.setDate(targetDate.getDate() + 1);
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(targetDate);
    const dayStart = new Date(`${dateStr}T00:00:00+07:00`).toISOString();
    const dayEnd = new Date(`${dateStr}T23:59:59.999+07:00`).toISOString();

    const tasks = await db
      .prepare(
        `SELECT COALESCE(o.title_override, s.title) as title, o.start_at, o.status
         FROM schedule_occurrences o
         JOIN schedules s ON s.id = o.schedule_id
         WHERE s.user_id = ? AND s.deleted_at IS NULL AND o.start_at >= ? AND o.start_at <= ?
         ORDER BY o.start_at ASC`
      )
      .all<{ title: string; start_at: string; status: string }>(integ.user_id, dayStart, dayEnd);

    if (tasks.length === 0) {
      await sendTelegramMessage(chatId, `Không có lịch trình nào cho ngày ${dateStr}.`);
    } else {
      const lines = tasks.map((t) => {
        const hm = new Date(t.start_at).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Asia/Ho_Chi_Minh',
        });
        const mark = t.status === 'COMPLETED' ? '✅' : '⏳';
        return `${mark} ${hm} - ${t.title}`;
      });
      await sendTelegramMessage(chatId, `Lịch trình ngày ${dateStr}:\n${lines.join('\n')}`);
    }
    return;
  }

  if (isDoneTextCommand(text)) {
    const integ = await getActiveTelegramUser(chatId);

    if (!integ) {
      await sendTelegramMessage(chatId, 'Tài khoản chưa được liên kết với DailyFlow hoặc đã bị khóa.');
      return;
    }

    const target = await resolveLatestPendingTargetForUser(integ.user_id);
    if (!target) {
      await sendTelegramMessage(chatId, 'Hiện không có công việc nào đang chờ hoàn thành.');
      return;
    }

    if (target.kind === 'HABIT') {
      const nowIso = new Date().toISOString();
      await db
        .prepare(
          `INSERT OR IGNORE INTO habit_logs (id, habit_id, log_date, completed_at, status)
           VALUES (?, ?, ?, ?, 'COMPLETED')`
        )
        .run(newId(), target.habitId, target.logDate, nowIso);
      await db
        .prepare(
          'UPDATE notifications SET action_resolved_at = ? WHERE habit_id = ? AND action_log_date = ? AND action_resolved_at IS NULL'
        )
        .run(nowIso, target.habitId, target.logDate);
      bumpUserSync(integ.user_id);
      await syncCompletedActionToTelegram({ habitId: target.habitId, logDate: target.logDate });
      await sendTelegramMessage(chatId, `✅ Đã đánh dấu hoàn thành thói quen: <b>${escapeHtml(target.title)}</b>`);
      return;
    }

    const result = await markOccurrenceCompletedFromChannel(integ.user_id, target.id);
    if (result.success) {
      await syncCompletedActionToTelegram({ occurrenceId: target.id });
      await sendTelegramMessage(chatId, `✅ Đã đánh dấu hoàn thành: <b>${escapeHtml(target.title)}</b>`);
    } else {
      await sendTelegramMessage(chatId, result.errorMessage || 'Không thể đánh dấu hoàn thành.');
    }
  }
}

async function tryLinkProviderByCode(
  provider: 'MESSENGER' | 'ZALO',
  externalId: string,
  text: string
): Promise<boolean> {
  const match = text.match(/DF-\d{6}/i);
  if (!match) return false;
  const code = match[0].toUpperCase();

  const db = getDb();
  const tokenRow = await db
    .prepare('SELECT * FROM integration_link_tokens WHERE provider = ? AND token_hash = ? AND used_at IS NULL')
    .get<{ id: string; user_id: string; expires_at: string }>(provider, hashToken(code));

  if (!tokenRow || new Date(tokenRow.expires_at) < new Date()) {
    return false;
  }

  const nowIso = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.prepare('UPDATE integration_link_tokens SET used_at = ? WHERE id = ?').run(nowIso, tokenRow.id);
    await tx
      .prepare(
        `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
         VALUES (?, ?, ?, ?, ?, 'CONNECTED', ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET
           external_user_id = excluded.external_user_id,
           external_chat_id = excluded.external_chat_id,
           status = 'CONNECTED',
           connected_at = excluded.connected_at`
      )
      .run(newId(), tokenRow.user_id, provider, externalId, externalId, nowIso);
  });

  await syncChannelRemindersForUpcomingSchedules(tokenRow.user_id, provider);
  bumpUserSync(tokenRow.user_id);
  const okMsg = 'Liên kết DailyFlow thành công! Bạn sẽ nhận thông báo nhắc nhở tự động tại đây.';
  if (provider === 'MESSENGER') await sendMessengerMessage(externalId, okMsg);
  if (provider === 'ZALO') await sendZaloMessage(externalId, okMsg);
  return true;
}

// Public Telegram Webhook
router.post('/integrations/telegram/webhook', async (req, res, next) => {
  try {
    if (env.nodeEnv === 'production' && !env.telegramWebhookSecret) {
      res.status(403).json({ error: 'Telegram webhook chưa được cấu hình TELEGRAM_WEBHOOK_SECRET.' });
      return;
    }
    if (env.telegramWebhookSecret) {
      const secretHeader = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (!timingSafeSecretEqual(env.telegramWebhookSecret, secretHeader)) {
        res.status(403).json({ error: 'Invalid webhook secret' });
        return;
      }
    }

    if (req.body?.message) {
      await processTelegramIncomingMessage(req.body.message);
    }
    if (req.body?.callback_query) {
      await processTelegramCallbackQuery(req.body.callback_query);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Public Facebook Messenger Webhook Verification & Receiver
router.get('/integrations/messenger/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === env.messengerVerifyToken) {
    res.status(200).send(challenge);
    return;
  }
  res.sendStatus(403);
});

router.post('/integrations/messenger/webhook', async (req, res, next) => {
  try {
    if (env.nodeEnv === 'production' && !process.env.MESSENGER_APP_SECRET) {
      res.status(403).json({ error: 'Messenger webhook chưa được cấu hình MESSENGER_APP_SECRET.' });
      return;
    }
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      const messaging = Array.isArray(entry.messaging) ? entry.messaging : [];
      for (const event of messaging) {
        const senderPsid = event.sender?.id ? String(event.sender.id) : null;
        const text = event.message?.text ? String(event.message.text) : '';
        const payload =
          (event.message?.quick_reply?.payload ? String(event.message.quick_reply.payload) : '') ||
          (event.postback?.payload ? String(event.postback.payload) : '');

        if (!senderPsid) continue;

        if (payload.startsWith('complete_habit:')) {
          const [, habitId, logDate] = payload.split(':');
          const db = getDb();
          const integ = await db
            .prepare(
              "SELECT user_id FROM user_integrations WHERE provider = 'MESSENGER' AND (external_chat_id = ? OR external_user_id = ?) AND status = 'CONNECTED'"
            )
            .get<{ user_id: string }>(senderPsid, senderPsid);
          if (integ) {
            const habit = await db
              .prepare('SELECT id, name FROM habits WHERE id = ? AND user_id = ?')
              .get<{ id: string; name: string }>(habitId, integ.user_id);
            if (habit) {
              const targetLogDate =
                logDate ||
                new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
                  new Date()
                );
              await db
                .prepare(
                  `INSERT OR IGNORE INTO habit_logs (id, habit_id, log_date, completed_at, status)
                   VALUES (?, ?, ?, ?, 'COMPLETED')`
                )
                .run(newId(), habit.id, targetLogDate, new Date().toISOString());
              bumpUserSync(integ.user_id);
              await sendMessengerMessage(senderPsid, `✅ Đã đánh dấu hoàn thành thói quen: ${habit.name}.`);
            }
          }
          continue;
        }

        if (payload.startsWith('complete:')) {
          const occurrenceId = payload.slice('complete:'.length).trim();
          const db = getDb();
          const integ = await db
            .prepare(
              "SELECT user_id FROM user_integrations WHERE provider = 'MESSENGER' AND (external_chat_id = ? OR external_user_id = ?) AND status = 'CONNECTED'"
            )
            .get<{ user_id: string }>(senderPsid, senderPsid);
          if (integ) {
            const result = await markOccurrenceCompletedFromChannel(integ.user_id, occurrenceId);
            await sendMessengerMessage(
              senderPsid,
              result.success
                ? `✅ Đã đánh dấu hoàn thành: ${result.title || 'Công việc'}.`
                : result.errorMessage || 'Không thể hoàn thành công việc.'
            );
          }
          continue;
        }

        if (text) {
          const linked = await tryLinkProviderByCode('MESSENGER', senderPsid, text);
          if (!linked && isDoneTextCommand(text)) {
            const db = getDb();
            const integ = await db
              .prepare(
                "SELECT user_id FROM user_integrations WHERE provider = 'MESSENGER' AND (external_chat_id = ? OR external_user_id = ?) AND status = 'CONNECTED'"
              )
              .get<{ user_id: string }>(senderPsid, senderPsid);
            if (integ) {
              const occ = await resolveLatestPendingOccurrenceForUser(integ.user_id);
              if (!occ) {
                await sendMessengerMessage(senderPsid, 'Hiện không có công việc nào đang chờ hoàn thành.');
              } else {
                const result = await markOccurrenceCompletedFromChannel(integ.user_id, occ.id);
                await sendMessengerMessage(
                  senderPsid,
                  result.success
                    ? `✅ Đã đánh dấu hoàn thành: ${occ.title}.`
                    : result.errorMessage || 'Không thể hoàn thành công việc.'
                );
              }
            }
          }
        }
      }
    }
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Public Zalo OA Webhook Receiver
router.post('/integrations/zalo/webhook', async (req, res, next) => {
  try {
    if (env.nodeEnv === 'production' && !env.zaloOaSecret) {
      res.status(403).json({ error: 'Zalo webhook chưa được cấu hình ZALO_OA_SECRET.' });
      return;
    }
    const eventName = req.body?.event_name;
    if (eventName === 'user_send_text') {
      const senderId = req.body?.sender?.id ? String(req.body.sender.id) : null;
      const text = req.body?.message?.text ? String(req.body.message.text) : '';
      if (senderId && text) {
        const linked = await tryLinkProviderByCode('ZALO', senderId, text);
        if (!linked && isDoneTextCommand(text)) {
          const db = getDb();
          const integ = await db
            .prepare(
              "SELECT user_id FROM user_integrations WHERE provider = 'ZALO' AND (external_chat_id = ? OR external_user_id = ?) AND status = 'CONNECTED'"
            )
            .get<{ user_id: string }>(senderId, senderId);
          if (integ) {
            const occ = await resolveLatestPendingOccurrenceForUser(integ.user_id);
            if (!occ) {
              await sendZaloMessage(senderId, 'Hiện không có công việc nào đang chờ hoàn thành.');
            } else {
              const result = await markOccurrenceCompletedFromChannel(integ.user_id, occ.id);
              await sendZaloMessage(
                senderId,
                result.success
                  ? `✅ Đã đánh dấu hoàn thành: ${occ.title}.`
                  : result.errorMessage || 'Không thể hoàn thành công việc.'
              );
            }
          }
        }
      }
    }
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Authenticated USER routes
router.use('/integrations', authenticate, requireRole('USER'));

router.get('/integrations', async (req, res, next) => {
  try {
    const db = getDb();
    const integrations = await db
      .prepare('SELECT id, provider, external_user_id, external_chat_id, status, connected_at FROM user_integrations WHERE user_id = ?')
      .all(req.user!.id);
    res.json({
      integrations,
      botUsername: env.telegramBotUsername,
      channelConfigured: {
        TELEGRAM: Boolean(env.telegramBotToken),
        MESSENGER: Boolean(env.messengerPageAccessToken),
        ZALO: Boolean(env.zaloOaAccessToken),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/telegram/connect', async (req, res, next) => {
  try {
    const db = getDb();
    const code = generateLinkCode();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    await db
      .prepare(
        `INSERT INTO integration_link_tokens (id, user_id, provider, token_hash, expires_at)
         VALUES (?, ?, 'TELEGRAM', ?, ?)`
      )
      .run(newId(), req.user!.id, hashToken(code), expiresAt);

    res.json({
      linkCode: code,
      botUsername: env.telegramBotUsername,
      deepLink: `https://t.me/${env.telegramBotUsername}?start=${code}`,
      expiresAt,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/telegram/verify-code', async (req, res, next) => {
  try {
    const body = z
      .object({
        code: z.string().min(4),
        chat_id: z.string().optional(),
        username: z.string().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const tokenRow = await db
      .prepare("SELECT * FROM integration_link_tokens WHERE provider = 'TELEGRAM' AND token_hash = ? AND used_at IS NULL")
      .get<{ id: string; user_id: string; expires_at: string }>(hashToken(body.code.trim()));

    if (!tokenRow || tokenRow.user_id !== req.user!.id || new Date(tokenRow.expires_at) < new Date()) {
      throw new AppError('Mã liên kết không hợp lệ hoặc đã hết hạn.', 400);
    }

    const nowIso = new Date().toISOString();
    const extUser = body.username || req.user!.email;
    const extChat = body.chat_id || String(Math.floor(100000000 + Math.random() * 900000000));

    await withTransaction(async (tx) => {
      await tx.prepare('UPDATE integration_link_tokens SET used_at = ? WHERE id = ?').run(nowIso, tokenRow.id);
      await tx
        .prepare(
          `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
           VALUES (?, ?, 'TELEGRAM', ?, ?, 'CONNECTED', ?)
           ON CONFLICT(user_id, provider) DO UPDATE SET
             external_user_id = excluded.external_user_id,
             external_chat_id = excluded.external_chat_id,
             status = 'CONNECTED',
             connected_at = excluded.connected_at`
        )
        .run(newId(), req.user!.id, extUser, extChat, nowIso);
    });

    await syncChannelRemindersForUpcomingSchedules(req.user!.id, 'TELEGRAM');
    bumpUserSync(req.user!.id);
    const integration = await db
      .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = 'TELEGRAM'")
      .get(req.user!.id);
    res.json({ message: 'Liên kết Telegram thành công.', integration });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/telegram/test', async (req, res, next) => {
  try {
    const db = getDb();
    const integ = await db
      .prepare("SELECT external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'TELEGRAM'")
      .get<{ external_chat_id: string | null; status: string }>(req.user!.id);

    if (!integ || integ.status !== 'CONNECTED' || !integ.external_chat_id) {
      throw new AppError('Bạn chưa kết nối tài khoản Telegram.', 400);
    }

    const testChart = await renderOverviewChart({
      userId: req.user!.id,
      headline: 'DailyFlow – Thử nghiệm',
      subtitle: 'Kết nối Telegram thành công',
    });
    const result = await sendTelegramMessage(
      integ.external_chat_id,
      `<b>DailyFlow – Thử nghiệm thông báo</b>\nXin chào ${escapeHtml(req.user!.full_name)}, kết nối Telegram của bạn đang hoạt động tốt!`,
      { includeAppButton: true, appPath: '/dashboard', chartPng: testChart }
    );
    if (!result.success) {
      throw new AppError(result.error || 'Không thể gửi tin nhắn thử nghiệm.', 503);
    }

    res.json({ message: 'Đã gửi thông báo thật đến Telegram!' });
  } catch (err) {
    next(err);
  }
});

router.delete('/integrations/telegram', async (req, res, next) => {
  try {
    const db = getDb();
    await skipPendingChannelJobs(req.user!.id, 'TELEGRAM');
    await db.prepare("DELETE FROM user_integrations WHERE user_id = ? AND provider = 'TELEGRAM'").run(req.user!.id);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã hủy liên kết Telegram.' });
  } catch (err) {
    next(err);
  }
});

// Messenger Integration
router.post('/integrations/messenger/link-code', async (req, res, next) => {
  try {
    const db = getDb();
    const code = generateLinkCode();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    await db
      .prepare(
        `INSERT INTO integration_link_tokens (id, user_id, provider, token_hash, expires_at)
         VALUES (?, ?, 'MESSENGER', ?, ?)`
      )
      .run(newId(), req.user!.id, hashToken(code), expiresAt);
    res.json({ linkCode: code, expiresAt });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/messenger/connect', async (req, res, next) => {
  try {
    const body = z.object({ external_user_id: z.string().min(2, 'Vui lòng nhập Messenger PSID') }).parse(req.body);
    const db = getDb();
    const nowIso = new Date().toISOString();
    const val = body.external_user_id.trim();
    await db
      .prepare(
        `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
         VALUES (?, ?, 'MESSENGER', ?, ?, 'CONNECTED', ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET
           external_user_id = excluded.external_user_id,
           external_chat_id = excluded.external_chat_id,
           status = 'CONNECTED',
           connected_at = excluded.connected_at`
      )
      .run(newId(), req.user!.id, val, val, nowIso);

    await syncChannelRemindersForUpcomingSchedules(req.user!.id, 'MESSENGER');
    bumpUserSync(req.user!.id);
    res.json({
      message: 'Đã lưu kết nối Facebook Messenger.',
      integration: await db
        .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = 'MESSENGER'")
        .get(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/messenger/test', async (req, res, next) => {
  try {
    const db = getDb();
    const integ = await db
      .prepare("SELECT external_user_id, external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'MESSENGER'")
      .get<{ external_user_id: string; external_chat_id: string | null; status: string }>(req.user!.id);
    if (!integ || integ.status !== 'CONNECTED') {
      throw new AppError('Bạn chưa kết nối tài khoản Messenger.', 400);
    }

    const psid = integ.external_chat_id || integ.external_user_id;
    const result = await sendMessengerMessage(
      psid,
      `DailyFlow – Thử nghiệm thông báo\nXin chào ${req.user!.full_name}, kết nối Messenger của bạn đang hoạt động tốt!`
    );
    if (!result.success) {
      throw new AppError(result.error || 'Không thể gửi tin nhắn Messenger.', 503);
    }
    res.json({ message: `Đã gửi thông báo thật tới Messenger (${psid})!` });
  } catch (err) {
    next(err);
  }
});

router.delete('/integrations/messenger', async (req, res, next) => {
  try {
    const db = getDb();
    await skipPendingChannelJobs(req.user!.id, 'MESSENGER');
    await db.prepare("DELETE FROM user_integrations WHERE user_id = ? AND provider = 'MESSENGER'").run(req.user!.id);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã hủy liên kết Messenger.' });
  } catch (err) {
    next(err);
  }
});

// Zalo OA Integration
router.post('/integrations/zalo/link-code', async (req, res, next) => {
  try {
    const db = getDb();
    const code = generateLinkCode();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    await db
      .prepare(
        `INSERT INTO integration_link_tokens (id, user_id, provider, token_hash, expires_at)
         VALUES (?, ?, 'ZALO', ?, ?)`
      )
      .run(newId(), req.user!.id, hashToken(code), expiresAt);
    res.json({ linkCode: code, expiresAt });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/zalo/connect', async (req, res, next) => {
  try {
    const body = z.object({ external_user_id: z.string().min(2, 'Vui lòng nhập Zalo User ID') }).parse(req.body);
    const db = getDb();
    const nowIso = new Date().toISOString();
    const val = body.external_user_id.trim();
    await db
      .prepare(
        `INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
         VALUES (?, ?, 'ZALO', ?, ?, 'CONNECTED', ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET
           external_user_id = excluded.external_user_id,
           external_chat_id = excluded.external_chat_id,
           status = 'CONNECTED',
           connected_at = excluded.connected_at`
      )
      .run(newId(), req.user!.id, val, val, nowIso);

    await syncChannelRemindersForUpcomingSchedules(req.user!.id, 'ZALO');
    bumpUserSync(req.user!.id);
    res.json({
      message: 'Đã lưu kết nối Zalo OA.',
      integration: await db
        .prepare("SELECT * FROM user_integrations WHERE user_id = ? AND provider = 'ZALO'")
        .get(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/integrations/zalo/test', async (req, res, next) => {
  try {
    const db = getDb();
    const integ = await db
      .prepare("SELECT external_user_id, external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'ZALO'")
      .get<{ external_user_id: string; external_chat_id: string | null; status: string }>(req.user!.id);
    if (!integ || integ.status !== 'CONNECTED') {
      throw new AppError('Bạn chưa kết nối tài khoản Zalo.', 400);
    }

    const zaloUid = integ.external_chat_id || integ.external_user_id;
    const result = await sendZaloMessage(
      zaloUid,
      `DailyFlow – Thử nghiệm thông báo\nXin chào ${req.user!.full_name}, kết nối Zalo OA của bạn đang hoạt động tốt!`
    );
    if (!result.success) {
      throw new AppError(result.error || 'Không thể gửi tin nhắn Zalo.', 503);
    }
    res.json({ message: `Đã gửi thông báo thật tới Zalo (${zaloUid})!` });
  } catch (err) {
    next(err);
  }
});

router.delete('/integrations/zalo', async (req, res, next) => {
  try {
    const db = getDb();
    await skipPendingChannelJobs(req.user!.id, 'ZALO');
    await db.prepare("DELETE FROM user_integrations WHERE user_id = ? AND provider = 'ZALO'").run(req.user!.id);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã hủy liên kết Zalo.' });
  } catch (err) {
    next(err);
  }
});

export default router;
