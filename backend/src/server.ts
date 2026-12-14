import { env } from './config/env.js';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { startScheduler } from './services/schedulerService.js';
import { startTelegramPolling } from './services/telegramPollingService.js';
import { createApp } from './app.js';

if (env.nodeEnv === 'production') {
  if (
    env.jwtSecret.includes('change-in-production') ||
    env.jwtRefreshSecret.includes('change-in-production') ||
    env.jwtSecret.length < 24 ||
    env.jwtRefreshSecret.length < 24
  ) {
    throw new Error(
      '[SECURITY] Production startup aborted: JWT_SECRET and JWT_REFRESH_SECRET must be set to strong unique secrets (>= 24 chars).'
    );
  }
}

// Initialize SQLite database and seed initial data if empty
getDb();
seedDatabase();

const app = createApp();

app.listen(env.port, () => {
  console.log(`DailyFlow Backend running on http://localhost:${env.port}`);
  startScheduler();
  startTelegramPolling();
});
