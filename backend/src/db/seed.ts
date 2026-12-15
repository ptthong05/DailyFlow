import bcrypt from 'bcryptjs';
import { getDb } from './database.js';
import { newId } from '../utils/crypto.js';

export const DEFAULT_CATEGORIES = [
  { name: 'Học tập', color: '#8B5CF6', icon: 'book-open' },
  { name: 'Công việc', color: '#3B82F6', icon: 'briefcase' },
  { name: 'Sức khỏe', color: '#22C55E', icon: 'heart-pulse' },
  { name: 'Cá nhân', color: '#F59E0B', icon: 'user' },
  { name: 'Giải trí', color: '#EC4899', icon: 'gamepad-2' },
  { name: 'Khác', color: '#64748B', icon: 'folder' },
];

export async function seedDefaultCategoriesForUser(userId: string): Promise<Record<string, string>> {
  const db = getDb();
  const insert = db.prepare(
    'INSERT INTO categories (id, user_id, name, color, icon, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  const map: Record<string, string> = {};
  for (const cat of DEFAULT_CATEGORIES) {
    const id = newId();
    await insert.run(id, userId, cat.name, cat.color, cat.icon, now);
    map[cat.name] = id;
  }
  return map;
}

export async function seedDatabase(): Promise<void> {
  const db = getDb();
  const nowIso = new Date().toISOString();

  // 1. Ensure default system_settings exist (idempotent, never stores credentials in source)
  const insertSys = db.prepare(`
    INSERT OR IGNORE INTO system_settings (id, setting_key, setting_value, description, updated_by, updated_at)
    VALUES (?, ?, ?, ?, NULL, ?)
  `);
  await Promise.all([
    insertSys.run(newId(), 'scheduler_interval_seconds', JSON.stringify(15), 'Chu kỳ chạy Scheduler (giây)', nowIso),
    insertSys.run(
      newId(),
      'max_notification_retries',
      JSON.stringify(3),
      'Số lần thử lại tối đa khi gửi thông báo thất bại',
      nowIso
    ),
    insertSys.run(
      newId(),
      'enabled_channels',
      JSON.stringify({ IN_APP: true, WEB_PUSH: true, TELEGRAM: true, MESSENGER: true, ZALO: true }),
      'Bật/tắt kênh thông báo toàn hệ thống',
      nowIso
    ),
    insertSys.run(
      newId(),
      'missed_job_grace_minutes',
      JSON.stringify(60),
      'Thời hạn hợp lệ xử lý tác vụ bị bỏ lỡ (phút)',
      nowIso
    ),
  ]);

  // 2. Optional first-time Admin bootstrap solely from environment variables (never hardcoded)
  const countRow = (await db.prepare('SELECT COUNT(*) as cnt FROM profiles').get<{ cnt: number }>()) || { cnt: 0 };
  const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  const initialAdminPass = process.env.INITIAL_ADMIN_PASSWORD || '';
  if (countRow.cnt === 0 && initialAdminEmail && initialAdminPass) {
    const adminId = newId();
    const adminHash = bcrypt.hashSync(initialAdminPass, 10);
    await db
      .prepare(
        `INSERT INTO profiles (id, email, password_hash, full_name, avatar_url, role, status, email_verified, needs_password_setup, auth_provider, has_password, created_at, updated_at)
         VALUES (?, ?, ?, 'Admin', NULL, 'ADMIN', 'ACTIVE', 1, 0, 'LOCAL', 1, ?, ?)`
      )
      .run(adminId, initialAdminEmail, adminHash, nowIso, nowIso);
    await db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(adminId);
  }
}
