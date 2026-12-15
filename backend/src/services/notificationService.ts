import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { newId } from '../utils/crypto.js';
import { renderOverviewChart } from './chartService.js';
import type { NotificationChannel } from '../types/index.js';

export interface DispatchPayload {
  userId: string;
  occurrenceId?: string | null;
  habitId?: string | null;
  actionLogDate?: string | null;
  actionCallbackData?: string | null;
  actionExpiresAt?: string | null;
  chartPng?: Buffer | null;
  appPath?: string | null;
  jobId?: string | null;
  channel: NotificationChannel;
  title: string;
  message: string;
}

export interface DispatchResult {
  success: boolean;
  transientError?: boolean;
  error?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  isPhoto?: boolean;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildTelegramCheckOnAppButton(appPath = '/dashboard'): Record<string, string> {
  const base = env.frontendUrl.split(',')[0].trim().replace(/\/+$/, '');
  const cleanPath = appPath.startsWith('/') ? appPath : `/${appPath}`;
  const fullUrl = `${base}${cleanPath}`;
  try {
    const parsed = new URL(fullUrl);
    const isLocalHost = ['localhost', '127.0.0.1', '0.0.0.0'].includes(parsed.hostname.toLowerCase());
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isLocalHost) {
      return { text: 'Check trên app', url: fullUrl };
    }
  } catch {
    // Fallback to callback_data when URL is invalid or local
  }
  return { text: 'Check trên app', callback_data: `open_app:${cleanPath}` };
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  options?: {
    occurrenceId?: string | null;
    actionCallbackData?: string | null;
    appPath?: string | null;
    includeAppButton?: boolean;
    chartPng?: Buffer | null;
  }
): Promise<DispatchResult> {
  if (!env.telegramBotToken) {
    return {
      success: false,
      transientError: false,
      error: 'Chưa cấu hình TELEGRAM_BOT_TOKEN trong backend/.env để gửi tin nhắn thật.',
    };
  }

  try {
    const callbackData = options?.actionCallbackData || (options?.occurrenceId ? `complete:${options.occurrenceId}` : null);
    const inlineRows: Array<Array<Record<string, string>>> = [];
    if (callbackData) {
      inlineRows.push([
        {
          text: 'Đã hoàn thành',
          callback_data: callbackData,
        },
      ]);
    }
    if (options?.includeAppButton) {
      inlineRows.push([buildTelegramCheckOnAppButton(options.appPath || '/dashboard')]);
    }

    // Try sending with PNG chart photo when chart buffer is provided and caption fits Telegram 1024-char limit
    if (options?.chartPng && text.length <= 1024) {
      try {
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('photo', new Blob([new Uint8Array(options.chartPng)], { type: 'image/png' }), 'chart.png');
        form.append('caption', text);
        form.append('parse_mode', 'HTML');
        if (inlineRows.length > 0) {
          form.append('reply_markup', JSON.stringify({ inline_keyboard: inlineRows }));
        }

        const photoRes = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/sendPhoto`, {
          method: 'POST',
          body: form,
        });
        if (photoRes.ok) {
          const tgJson = (await photoRes.json().catch(() => ({}))) as { result?: { message_id?: number } };
          return {
            success: true,
            telegramChatId: chatId,
            telegramMessageId: tgJson.result?.message_id,
            isPhoto: true,
          };
        }
        // On transient server/rate errors, propagate retry signal; on client 400 fall through to sendMessage
        if (photoRes.status >= 500 || photoRes.status === 429) {
          const body = await photoRes.text();
          return { success: false, transientError: true, error: `Telegram HTTP ${photoRes.status}: ${body}` };
        }
      } catch {
        // Fall through to text sendMessage
      }
    }

    const bodyPayload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (inlineRows.length > 0) {
      bodyPayload.reply_markup = {
        inline_keyboard: inlineRows,
      };
    }

    const res = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });

    if (res.ok) {
      const tgJson = (await res.json().catch(() => ({}))) as { result?: { message_id?: number } };
      return {
        success: true,
        telegramChatId: chatId,
        telegramMessageId: tgJson.result?.message_id,
        isPhoto: false,
      };
    }
    const body = await res.text();
    const transient = res.status >= 500 || res.status === 429;
    return { success: false, transientError: transient, error: `Telegram HTTP ${res.status}: ${body}` };
  } catch (err) {
    return {
      success: false,
      transientError: true,
      error: err instanceof Error ? err.message : 'Lỗi kết nối Telegram API',
    };
  }
}

function truncateTelegramCaptionHtml(html: string, limit = 1024): string {
  if (html.length <= limit) return html;
  const suffixMatch = html.match(/(\n\n(?:✅|⏰)\s*<b>[^<]+<\/b>)$/);
  const suffix = suffixMatch ? suffixMatch[1] : '';
  const body = suffix ? html.slice(0, html.length - suffix.length) : html;
  const plainBody = body.replace(/<[^>]+>/g, '');
  const maxBodyLen = Math.max(0, limit - suffix.length - 3);
  const safeBody =
    plainBody.length > maxBodyLen ? `${escapeHtml(plainBody.slice(0, maxBodyLen))}...` : escapeHtml(plainBody);
  return `${safeBody}${suffix}`.slice(0, limit);
}

export async function editTelegramMessage(
  chatId: string,
  messageId: number,
  text: string,
  inlineKeyboard: Array<Array<Record<string, string>>>,
  isPhoto = false
): Promise<boolean> {
  if (!env.telegramBotToken) return false;
  try {
    const method = isPhoto ? 'editMessageCaption' : 'editMessageText';
    const safeText = isPhoto ? truncateTelegramCaptionHtml(text, 1024) : text;
    const payload = isPhoto
      ? {
          chat_id: chatId,
          message_id: messageId,
          caption: safeText,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: inlineKeyboard },
        }
      : {
          chat_id: chatId,
          message_id: messageId,
          text: safeText,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: inlineKeyboard },
        };

    const res = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncCompletedActionToTelegram(params: {
  occurrenceId?: string;
  habitId?: string;
  logDate?: string;
}): Promise<void> {
  if (!env.telegramBotToken) return;
  const db = getDb();
  let rows: Array<{
    title: string;
    message: string;
    external_chat_id: string;
    external_message_id: number;
    external_is_photo: number;
    habit_id: string | null;
  }> = [];

  if (params.occurrenceId) {
    rows = await db
      .prepare(
        `SELECT title, message, external_chat_id, external_message_id, external_is_photo, habit_id
         FROM notifications
         WHERE occurrence_id = ? AND channel = 'TELEGRAM'
           AND external_chat_id IS NOT NULL AND external_message_id IS NOT NULL`
      )
      .all<typeof rows[number]>(params.occurrenceId);
  } else if (params.habitId && params.logDate) {
    rows = await db
      .prepare(
        `SELECT title, message, external_chat_id, external_message_id, external_is_photo, habit_id
         FROM notifications
         WHERE habit_id = ? AND action_log_date = ? AND channel = 'TELEGRAM'
           AND external_chat_id IS NOT NULL AND external_message_id IS NOT NULL`
      )
      .all<typeof rows[number]>(params.habitId, params.logDate);
  }

  for (const r of rows) {
    const appPath = r.habit_id ? '/habits' : '/dashboard';
    const cleanBody = r.message.replace(/\n\n(?:✅ Đã hoàn thành|⏰ Chưa hoàn thành)$/, '');
    const html = `<b>${escapeHtml(r.title)}</b>\n\n${escapeHtml(cleanBody)}\n\n✅ <b>Đã hoàn thành</b>`;
    await editTelegramMessage(
      r.external_chat_id,
      r.external_message_id,
      html,
      [[buildTelegramCheckOnAppButton(appPath)]],
      Boolean(r.external_is_photo)
    );
  }
}

export async function sendMessengerMessage(
  psid: string,
  text: string,
  options?: { occurrenceId?: string | null; actionCallbackData?: string | null }
): Promise<DispatchResult> {
  if (!env.messengerPageAccessToken) {
    return {
      success: false,
      transientError: false,
      error: 'Chưa cấu hình MESSENGER_PAGE_ACCESS_TOKEN trong backend/.env để gửi tin nhắn thật.',
    };
  }

  try {
    const endpoint = `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(env.messengerPageAccessToken)}`;
    const messagePayload: Record<string, unknown> = { text };
    const callbackData = options?.actionCallbackData || (options?.occurrenceId ? `complete:${options.occurrenceId}` : null);
    if (callbackData) {
      messagePayload.quick_replies = [
        {
          content_type: 'text',
          title: 'Đã hoàn thành',
          payload: callbackData,
        },
      ];
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: psid },
        messaging_type: 'MESSAGE_TAG',
        tag: 'CONFIRMED_EVENT_UPDATE',
        message: messagePayload,
      }),
    });

    if (res.ok) {
      return { success: true };
    }

    const bodyText = await res.text();
    const transient = res.status >= 500 || res.status === 429;
    return {
      success: false,
      transientError: transient,
      error: `Messenger HTTP ${res.status}: ${bodyText}`,
    };
  } catch (err) {
    return {
      success: false,
      transientError: true,
      error: err instanceof Error ? err.message : 'Lỗi kết nối Facebook Messenger API',
    };
  }
}

export async function sendZaloMessage(zaloUserId: string, text: string): Promise<DispatchResult> {
  if (!env.zaloOaAccessToken) {
    return {
      success: false,
      transientError: false,
      error: 'Chưa cấu hình ZALO_OA_ACCESS_TOKEN trong backend/.env để gửi tin nhắn thật.',
    };
  }

  try {
    const res = await fetch('https://openapi.zalo.me/v3.0/oa/message/cs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        access_token: env.zaloOaAccessToken,
      },
      body: JSON.stringify({
        recipient: { user_id: zaloUserId },
        message: { text },
      }),
    });

    const data = (await res.json().catch(() => ({}))) as { error?: number; message?: string };
    if (res.ok && data.error === 0) {
      return { success: true };
    }

    const transient = res.status >= 500 || res.status === 429 || data.error === -213 || data.error === -201;
    return {
      success: false,
      transientError: transient,
      error: `Zalo OA Error (${data.error ?? res.status}): ${data.message || 'Gửi thất bại'}`,
    };
  } catch (err) {
    return {
      success: false,
      transientError: true,
      error: err instanceof Error ? err.message : 'Lỗi kết nối Zalo OA API',
    };
  }
}

async function recordSentChannelNotification(
  payload: DispatchPayload,
  extra?: { telegramChatId?: string; telegramMessageId?: number; isPhoto?: boolean }
) {
  const db = getDb();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO notifications (
         id, user_id, occurrence_id, habit_id, action_log_date, job_id,
         title, message, channel, status, is_read,
         external_chat_id, external_message_id, external_is_photo, action_expires_at, sent_at, created_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', 0, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId(),
      payload.userId,
      payload.occurrenceId || null,
      payload.habitId || null,
      payload.actionLogDate || null,
      payload.jobId || null,
      payload.title,
      payload.message,
      payload.channel,
      extra?.telegramChatId || null,
      extra?.telegramMessageId ?? null,
      extra?.isPhoto ? 1 : 0,
      payload.actionExpiresAt || null,
      nowIso,
      nowIso
    );
}

export async function dispatchNotification(payload: DispatchPayload): Promise<DispatchResult> {
  const db = getDb();

  // Check global channel setting
  const sysRow = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'enabled_channels'")
    .get<{ setting_value: string }>();
  if (sysRow) {
    const enabledMap = JSON.parse(sysRow.setting_value) as Record<string, boolean>;
    if (enabledMap[payload.channel] === false) {
      return { success: false, transientError: false, error: `Kênh ${payload.channel} đã bị quản trị viên tắt.` };
    }
  }

  if (payload.channel === 'IN_APP') {
    await recordSentChannelNotification(payload);
    return { success: true };
  }

  if (payload.channel === 'TELEGRAM') {
    const integ = await db
      .prepare("SELECT external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'TELEGRAM'")
      .get<{ external_chat_id: string | null; status: string }>(payload.userId);

    if (!integ || integ.status !== 'CONNECTED' || !integ.external_chat_id) {
      return { success: false, transientError: false, error: 'Người dùng chưa liên kết Telegram.' };
    }

    let chartBuffer = payload.chartPng;
    if (chartBuffer === undefined) {
      try {
        chartBuffer = await renderOverviewChart({
          userId: payload.userId,
          headline: payload.title,
          subtitle: payload.message,
        });
      } catch {
        chartBuffer = null;
      }
    }

    const res = await sendTelegramMessage(
      integ.external_chat_id,
      `<b>${escapeHtml(payload.title)}</b>\n\n${escapeHtml(payload.message)}`,
      {
        occurrenceId: payload.occurrenceId,
        actionCallbackData: payload.actionCallbackData,
        appPath: payload.appPath || '/dashboard',
        includeAppButton: true,
        chartPng: chartBuffer,
      }
    );
    if (res.success) {
      await recordSentChannelNotification(payload, {
        telegramChatId: res.telegramChatId,
        telegramMessageId: res.telegramMessageId,
        isPhoto: res.isPhoto,
      });
    }
    return res;
  }

  if (payload.channel === 'MESSENGER') {
    const integ = await db
      .prepare("SELECT external_user_id, external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'MESSENGER'")
      .get<{ external_user_id: string; external_chat_id: string | null; status: string }>(payload.userId);

    if (!integ || integ.status !== 'CONNECTED') {
      return { success: false, transientError: false, error: 'Người dùng chưa liên kết Messenger.' };
    }

    const psid = integ.external_chat_id || integ.external_user_id;
    const res = await sendMessengerMessage(
      psid,
      `${payload.title}\n\n${payload.message}`,
      { occurrenceId: payload.occurrenceId, actionCallbackData: payload.actionCallbackData }
    );
    if (res.success) {
      await recordSentChannelNotification(payload, {
        telegramChatId: res.telegramChatId,
        telegramMessageId: res.telegramMessageId,
      });
    }
    return res;
  }

  if (payload.channel === 'ZALO') {
    const integ = await db
      .prepare("SELECT external_user_id, external_chat_id, status FROM user_integrations WHERE user_id = ? AND provider = 'ZALO'")
      .get<{ external_user_id: string; external_chat_id: string | null; status: string }>(payload.userId);

    if (!integ || integ.status !== 'CONNECTED') {
      return { success: false, transientError: false, error: 'Người dùng chưa liên kết Zalo.' };
    }

    const zaloUid = integ.external_chat_id || integ.external_user_id;
    const zaloText =
      payload.occurrenceId || payload.actionCallbackData
        ? `${payload.title}\n\n${payload.message}\n\n👉 Nhắn "Đã hoàn thành" hoặc "Xong" khi hoàn tất công việc.`
        : `${payload.title}\n\n${payload.message}`;
    const res = await sendZaloMessage(zaloUid, zaloText);
    if (res.success) {
      await recordSentChannelNotification(payload, {
        telegramChatId: res.telegramChatId,
        telegramMessageId: res.telegramMessageId,
      });
    }
    return res;
  }

  if (payload.channel === 'WEB_PUSH') {
    const subs = await db
      .prepare('SELECT id, endpoint FROM push_subscriptions WHERE user_id = ? AND is_active = 1')
      .all<{ id: string; endpoint: string }>(payload.userId);

    if (subs.length === 0) {
      return { success: false, transientError: false, error: 'Chưa đăng ký thiết bị nhận Web Push.' };
    }

    await recordSentChannelNotification(payload);
    return { success: true };
  }

  return { success: false, transientError: false, error: 'Kênh thông báo không được hỗ trợ.' };
}
