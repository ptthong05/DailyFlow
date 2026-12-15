import { env } from '../config/env.js';
import {
  processTelegramCallbackQuery,
  processTelegramIncomingMessage,
} from '../routes/integration.routes.js';

let pollingActive = false;
let lastUpdateOffset = 0;
let loggedConflict = false;

async function pollLoop() {
  while (pollingActive) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${env.telegramBotToken}/getUpdates?offset=${lastUpdateOffset}&timeout=20`
      );
      if (res.ok) {
        loggedConflict = false;
        const data = (await res.json()) as {
          ok: boolean;
          result?: Array<{
            update_id: number;
            message?: {
              chat?: { id?: number | string };
              from?: { id?: number | string; username?: string };
              text?: string;
            };
            callback_query?: {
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
            };
          }>;
        };
        if (data.ok && Array.isArray(data.result)) {
          for (const upd of data.result) {
            lastUpdateOffset = Math.max(lastUpdateOffset, upd.update_id + 1);
            if (upd.message) {
              await processTelegramIncomingMessage(upd.message);
            }
            if (upd.callback_query) {
              await processTelegramCallbackQuery(upd.callback_query);
            }
          }
        }
      } else {
        if (res.status === 409 && !loggedConflict) {
          loggedConflict = true;
          console.warn(
            '[DailyFlow] Telegram getUpdates 409 Conflict: another poller or webhook is active for this bot token.'
          );
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
    } catch {
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function registerTelegramWebhook(webhookUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: env.telegramWebhookSecret,
        allowed_updates: ['message', 'callback_query'],
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (res.ok && data.ok) {
      console.log(`[DailyFlow] Telegram Webhook registered: ${webhookUrl}`);
      return true;
    }
    console.error('[DailyFlow] Failed to register Telegram Webhook:', data.description || res.statusText);
    return false;
  } catch (err) {
    console.error('[DailyFlow] Failed to register Telegram Webhook:', err);
    return false;
  }
}

function beginPollingLoop(): void {
  if (pollingActive) return;
  pollingActive = true;
  console.log('[DailyFlow] Telegram Bot Long-Polling started');
  void pollLoop();
}

export function startTelegramPolling(): void {
  if (!env.telegramBotToken) {
    return;
  }

  const publicBaseUrl = (process.env.TELEGRAM_WEBHOOK_URL || process.env.RENDER_EXTERNAL_URL || '')
    .trim()
    .replace(/\/+$/, '');

  // When hosted on a public HTTPS URL (e.g. Render) with a webhook secret,
  // register Telegram's webhook so bot commands wake and reach the backend reliably.
  if (publicBaseUrl && env.telegramWebhookSecret) {
    const webhookUrl = `${publicBaseUrl}/api/integrations/telegram/webhook`;
    void registerTelegramWebhook(webhookUrl).then((ok) => {
      if (!ok && env.telegramUsePolling) {
        beginPollingLoop();
      }
    });
    return;
  }

  if (!env.telegramUsePolling) {
    return;
  }
  beginPollingLoop();
}

export function stopTelegramPolling(): void {
  pollingActive = false;
}
