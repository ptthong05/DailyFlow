import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'dailyflow-dev-secret-change-in-production',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dailyflow-dev-refresh-secret-change-in-production',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  dbPath: path.resolve(process.cwd(), process.env.DB_PATH || './data/dailyflow.sqlite'),

  // Telegram Bot API
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramBotUsername: (process.env.TELEGRAM_BOT_USERNAME || 'DailyFlowRemind_bot').replace(/^@+/, ''),
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
  telegramUsePolling: process.env.TELEGRAM_USE_POLLING !== 'false',

  // Facebook Messenger Platform API
  messengerPageAccessToken: process.env.MESSENGER_PAGE_ACCESS_TOKEN || '',
  messengerVerifyToken: process.env.MESSENGER_VERIFY_TOKEN || 'dailyflow-messenger-verify',

  // Zalo Official Account (OA) API v3
  zaloOaAccessToken: process.env.ZALO_OA_ACCESS_TOKEN || '',
  zaloOaSecret: process.env.ZALO_OA_SECRET || '',

  // Web Push & AI
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:support@dailyflow.local',
  geminiApiKey: process.env.GEMINI_API_KEY || '',

  // Email Verification & Google OAuth
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
};
