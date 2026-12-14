import { env } from '../config/env.js';
import {
  processTelegramCallbackQuery,
  processTelegramIncomingMessage,
} from '../routes/integration.routes.js';

let pollingActive = false;
let lastUpdateOffset = 0;

async function pollLoop() {
  while (pollingActive) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${env.telegramBotToken}/getUpdates?offset=${lastUpdateOffset}&timeout=20`
      );
      if (res.ok) {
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
        await new Promise((r) => setTimeout(r, 5000));
      }
    } catch {
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export function startTelegramPolling(): void {
  if (!env.telegramBotToken || !env.telegramUsePolling || env.telegramWebhookSecret || pollingActive) {
    return;
  }
  pollingActive = true;
  console.log('[DailyFlow] Telegram Bot Long-Polling started');
  void pollLoop();
}

export function stopTelegramPolling(): void {
  pollingActive = false;
}
