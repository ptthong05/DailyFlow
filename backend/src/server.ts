import { env } from './config/env.js';
import { initDatabase } from './db/database.js';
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

async function bootstrap() {
  // Initialize SQLite / Turso database and seed initial data if empty
  await initDatabase();
  await seedDatabase();
  console.log(
    env.tursoDatabaseUrl
      ? '[DailyFlow] Connected to Turso Cloud Database'
      : `[DailyFlow] Using local SQLite database at ${env.dbPath}`
  );

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`DailyFlow Backend running on http://localhost:${env.port}`);
    startScheduler();
    startTelegramPolling();
  });
}

bootstrap().catch((err) => {
  console.error('[DailyFlow] Fatal startup error:', err);
  process.exit(1);
});
