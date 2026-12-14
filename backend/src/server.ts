import { env } from './config/env.js';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { startScheduler } from './services/schedulerService.js';
import { startTelegramPolling } from './services/telegramPollingService.js';
import { createApp } from './app.js';

// Initialize SQLite database and seed initial data if empty
getDb();
seedDatabase();

const app = createApp();

app.listen(env.port, () => {
  console.log(`DailyFlow Backend running on http://localhost:${env.port}`);
  startScheduler();
  startTelegramPolling();
});
