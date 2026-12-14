import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(env.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new DatabaseSync(env.dbPath);
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  initSchema(dbInstance);
  return dbInstance;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      avatar_url TEXT,
      role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('ADMIN', 'USER')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED')),
      locked_reason TEXT,
      locked_at TEXT,
      email_verified INTEGER NOT NULL DEFAULT 1,
      needs_password_setup INTEGER NOT NULL DEFAULT 0,
      auth_provider TEXT NOT NULL DEFAULT 'LOCAL',
      has_password INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_verification_codes (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('REGISTER', 'RESET_PASSWORD')),
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT,
      location TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT,
      timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
      all_day INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
      is_recurring INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS recurrence_rules (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL UNIQUE REFERENCES schedules(id) ON DELETE CASCADE,
      frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY')),
      interval_value INTEGER NOT NULL DEFAULT 1,
      days_of_week TEXT, -- JSON array of integers 0..6
      day_of_month INTEGER,
      until_date TEXT,
      occurrence_limit INTEGER
    );

    CREATE TABLE IF NOT EXISTS schedule_occurrences (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
      original_start_at TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED')),
      title_override TEXT,
      completed_at TEXT,
      is_modified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(schedule_id, original_start_at)
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
      minutes_before INTEGER NOT NULL DEFAULT 15 CHECK (minutes_before >= 0),
      channel TEXT NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'WEB_PUSH', 'TELEGRAM', 'MESSENGER', 'ZALO')),
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_jobs (
      id TEXT PRIMARY KEY,
      occurrence_id TEXT NOT NULL REFERENCES schedule_occurrences(id) ON DELETE CASCADE,
      reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
      scheduled_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'RETRY', 'FAILED', 'SKIPPED', 'EXPIRED')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      locked_until TEXT,
      idempotency_key TEXT NOT NULL UNIQUE,
      last_error TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      occurrence_id TEXT REFERENCES schedule_occurrences(id) ON DELETE SET NULL,
      habit_id TEXT,
      action_log_date TEXT,
      job_id TEXT REFERENCES notification_jobs(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      external_chat_id TEXT,
      external_message_id INTEGER,
      external_is_photo INTEGER NOT NULL DEFAULT 0,
      action_expires_at TEXT,
      action_resolved_at TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_integrations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('TELEGRAM', 'MESSENGER', 'ZALO')),
      external_user_id TEXT NOT NULL,
      external_chat_id TEXT,
      status TEXT NOT NULL DEFAULT 'CONNECTED' CHECK (status IN ('CONNECTED', 'DISCONNECTED')),
      connected_at TEXT NOT NULL,
      UNIQUE(user_id, provider)
    );

    CREATE TABLE IF NOT EXISTS integration_link_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth_key TEXT NOT NULL,
      device_name TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'LIGHT' CHECK (theme IN ('LIGHT', 'DARK', 'SYSTEM')),
      timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
      language TEXT NOT NULL DEFAULT 'vi',
      time_format TEXT NOT NULL DEFAULT '24H',
      default_reminder INTEGER NOT NULL DEFAULT 15,
      week_start INTEGER NOT NULL DEFAULT 1,
      quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
      quiet_hours_start TEXT,
      quiet_hours_end TEXT,
      daily_summary_enabled INTEGER NOT NULL DEFAULT 0,
      daily_summary_time TEXT,
      daily_summary_last_sent_date TEXT,
      font_size TEXT NOT NULL DEFAULT 'NORMAL' CHECK (font_size IN ('SMALL', 'NORMAL', 'LARGE'))
    );

    CREATE TABLE IF NOT EXISTS schedule_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS template_items (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL REFERENCES schedule_templates(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'MEDIUM'
    );

    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'DAILY',
      habit_time TEXT NOT NULL DEFAULT '08:00',
      start_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_reminded_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      period_type TEXT NOT NULL CHECK (period_type IN ('WEEKLY', 'MONTHLY', 'YEARLY')),
      target_value INTEGER NOT NULL DEFAULT 100 CHECK (target_value > 0),
      current_value INTEGER NOT NULL DEFAULT 0 CHECK (current_value >= 0),
      unit TEXT NOT NULL DEFAULT '%',
      target_date TEXT,
      target_time TEXT,
      summary_sent_at TEXT,
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS habit_logs (
      id TEXT PRIMARY KEY,
      habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETED',
      UNIQUE(habit_id, log_date)
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      occurrence_id TEXT REFERENCES schedule_occurrences(id) ON DELETE SET NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_seconds INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETED'
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id TEXT PRIMARY KEY,
      setting_key TEXT NOT NULL UNIQUE,
      setting_value TEXT NOT NULL, -- JSON
      description TEXT,
      updated_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheduler_logs (
      id TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      processed_count INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('RUNNING', 'SUCCESS', 'FAILED')),
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      old_value TEXT, -- JSON
      new_value TEXT, -- JSON
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_schedules_user_id ON schedules(user_id);
    CREATE INDEX IF NOT EXISTS idx_occurrences_schedule_id ON schedule_occurrences(schedule_id);
    CREATE INDEX IF NOT EXISTS idx_occurrences_start_at ON schedule_occurrences(start_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_status_scheduled ON notification_jobs(status, scheduled_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
  `);

  // Migrate legacy user_integrations CHECK constraint if needed to support MESSENGER & ZALO
  const uiTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_integrations'")
    .get() as { sql: string } | undefined;
  if (uiTable && !uiTable.sql.includes("'ZALO'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      CREATE TABLE user_integrations_new (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK (provider IN ('TELEGRAM', 'MESSENGER', 'ZALO')),
        external_user_id TEXT NOT NULL,
        external_chat_id TEXT,
        status TEXT NOT NULL DEFAULT 'CONNECTED' CHECK (status IN ('CONNECTED', 'DISCONNECTED')),
        connected_at TEXT NOT NULL,
        UNIQUE(user_id, provider)
      );
      INSERT INTO user_integrations_new
      SELECT id, user_id, provider, external_user_id, external_chat_id, status, connected_at
      FROM user_integrations WHERE provider IN ('TELEGRAM', 'MESSENGER', 'ZALO');
      DROP TABLE user_integrations;
      ALTER TABLE user_integrations_new RENAME TO user_integrations;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Add habit_time & last_reminded_date columns to existing habits table if missing
  const habitCols = db.prepare("PRAGMA table_info('habits')").all() as Array<{ name: string }>;
  if (!habitCols.some((c) => c.name === 'habit_time')) {
    db.exec("ALTER TABLE habits ADD COLUMN habit_time TEXT NOT NULL DEFAULT '08:00';");
  }
  if (!habitCols.some((c) => c.name === 'last_reminded_date')) {
    db.exec('ALTER TABLE habits ADD COLUMN last_reminded_date TEXT;');
  }

  // Add target_time & summary_sent_at columns to existing goals table if missing
  const goalCols = db.prepare("PRAGMA table_info('goals')").all() as Array<{ name: string }>;
  if (!goalCols.some((c) => c.name === 'target_time')) {
    db.exec('ALTER TABLE goals ADD COLUMN target_time TEXT;');
  }
  if (!goalCols.some((c) => c.name === 'summary_sent_at')) {
    db.exec('ALTER TABLE goals ADD COLUMN summary_sent_at TEXT;');
  }

  // Add daily_summary_last_sent_date and font_size to user_settings if missing
  const settingsCols = db.prepare("PRAGMA table_info('user_settings')").all() as Array<{ name: string }>;
  if (!settingsCols.some((c) => c.name === 'daily_summary_last_sent_date')) {
    db.exec('ALTER TABLE user_settings ADD COLUMN daily_summary_last_sent_date TEXT;');
  }
  if (!settingsCols.some((c) => c.name === 'font_size')) {
    db.exec("ALTER TABLE user_settings ADD COLUMN font_size TEXT NOT NULL DEFAULT 'NORMAL';");
  }

  // Add Telegram action expiry & message tracking columns to notifications if missing
  const notifCols = db.prepare("PRAGMA table_info('notifications')").all() as Array<{ name: string }>;
  const addNotifCol = (col: string, def: string) => {
    if (!notifCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE notifications ADD COLUMN ${col} ${def};`);
    }
  };
  addNotifCol('habit_id', 'TEXT');
  addNotifCol('action_log_date', 'TEXT');
  addNotifCol('external_chat_id', 'TEXT');
  addNotifCol('external_message_id', 'INTEGER');
  addNotifCol('external_is_photo', 'INTEGER NOT NULL DEFAULT 0');
  addNotifCol('action_expires_at', 'TEXT');
  addNotifCol('action_resolved_at', 'TEXT');

  const profileCols = db.prepare("PRAGMA table_info('profiles')").all() as Array<{ name: string }>;
  if (!profileCols.some((c) => c.name === 'needs_password_setup')) {
    db.exec('ALTER TABLE profiles ADD COLUMN needs_password_setup INTEGER NOT NULL DEFAULT 0;');
  }
  if (!profileCols.some((c) => c.name === 'auth_provider')) {
    db.exec("ALTER TABLE profiles ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'LOCAL';");
    db.exec('ALTER TABLE profiles ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1;');
    db.exec(
      "UPDATE profiles SET auth_provider = 'GOOGLE', has_password = 0 WHERE avatar_url LIKE 'https://lh3.googleusercontent.com/%';"
    );
  } else if (!profileCols.some((c) => c.name === 'has_password')) {
    db.exec('ALTER TABLE profiles ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1;');
  }
  if (!profileCols.some((c) => c.name === 'deleted_at')) {
    db.exec('ALTER TABLE profiles ADD COLUMN deleted_at TEXT;');
    db.exec(
      `UPDATE profiles
       SET deleted_at = COALESCE(locked_at, updated_at)
       WHERE status = 'LOCKED'
         AND id IN (SELECT target_id FROM audit_logs WHERE action = 'USER_DELETE_ACCOUNT')`
    );
  }
}
