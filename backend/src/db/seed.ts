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

export function seedDefaultCategoriesForUser(userId: string): Record<string, string> {
  const db = getDb();
  const insert = db.prepare(
    'INSERT INTO categories (id, user_id, name, color, icon, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  const map: Record<string, string> = {};
  for (const cat of DEFAULT_CATEGORIES) {
    const id = newId();
    insert.run(id, userId, cat.name, cat.color, cat.icon, now);
    map[cat.name] = id;
  }
  return map;
}

export function seedDatabase(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM profiles').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Seed Admin + Demo User + Sample Users
  const adminId = newId();
  const userId = newId();
  const adminHash = bcrypt.hashSync('Admin@123456', 10);
  const userHash = bcrypt.hashSync('User@123456', 10);

  const insertProfile = db.prepare(`
    INSERT INTO profiles (id, email, password_hash, full_name, avatar_url, role, status, locked_reason, locked_at, email_verified, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  insertProfile.run(adminId, 'admin@dailyflow.vn', adminHash, 'Admin', null, 'ADMIN', 'ACTIVE', null, null, nowIso, nowIso);
  insertProfile.run(userId, 'an.nguyen@example.com', userHash, 'Nguyễn An', null, 'USER', 'ACTIVE', null, null, nowIso, nowIso);

  const extraUsers = [
    { name: 'Trần Minh Khôi', email: 'khoi.tran@example.com', status: 'ACTIVE', reason: null, daysAgo: 6 },
    { name: 'Lê Thảo Vy', email: 'vy.le@example.com', status: 'ACTIVE', reason: null, daysAgo: 5 },
    { name: 'Phạm Hoàng Nam', email: 'nam.pham@example.com', status: 'ACTIVE', reason: null, daysAgo: 4 },
    { name: 'Đặng Bảo Ngọc', email: 'ngoc.dang@example.com', status: 'ACTIVE', reason: null, daysAgo: 2 },
    { name: 'Vũ Quốc Tuấn', email: 'tuan.vu@example.com', status: 'LOCKED', reason: 'Vi phạm chính sách spam thông báo', daysAgo: 3 },
  ];

  const extraUserIds: string[] = [];
  for (const u of extraUsers) {
    const uid = newId();
    extraUserIds.push(uid);
    const created = new Date(now.getTime() - u.daysAgo * 86400000).toISOString();
    insertProfile.run(
      uid,
      u.email,
      userHash,
      u.name,
      null,
      'USER',
      u.status,
      u.reason,
      u.status === 'LOCKED' ? nowIso : null,
      created,
      nowIso
    );
    db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(uid);
  }

  // 2. User Settings
  db.prepare('INSERT INTO user_settings (user_id, theme, timezone, language, time_format, default_reminder) VALUES (?, ?, ?, ?, ?, ?)').run(
    adminId,
    'LIGHT',
    'Asia/Ho_Chi_Minh',
    'vi',
    '24H',
    15
  );
  db.prepare('INSERT INTO user_settings (user_id, theme, timezone, language, time_format, default_reminder) VALUES (?, ?, ?, ?, ?, ?)').run(
    userId,
    'LIGHT',
    'Asia/Ho_Chi_Minh',
    'vi',
    '24H',
    10
  );

  // 3. Default Categories
  const catMap = seedDefaultCategoriesForUser(userId);

  // 4. Today's schedules matching the UI mockup
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayDateStr = `${yyyy}-${mm}-${dd}`;

  const toIsoAt = (dateStr: string, timeStr: string) => new Date(`${dateStr}T${timeStr}:00+07:00`).toISOString();

  const todayTasks = [
    {
      title: 'Tập thể dục 💪',
      start: '07:00',
      end: '07:30',
      category: 'Sức khỏe',
      priority: 'HIGH',
      status: 'COMPLETED',
      description: 'Chạy bộ buổi sáng và giãn cơ 30 phút',
      location: 'Công viên gần nhà',
      recurring: false,
    },
    {
      title: 'Ăn sáng 🥣',
      start: '08:00',
      end: '08:30',
      category: 'Cá nhân',
      priority: 'MEDIUM',
      status: 'COMPLETED',
      description: 'Yến mạch và trái cây tươi',
      location: 'Nhà riêng',
      recurring: true,
    },
    {
      title: 'Học bài 📚',
      start: '09:00',
      end: '11:00',
      category: 'Học tập',
      priority: 'MEDIUM',
      status: 'PENDING',
      description: 'Ôn tập cấu trúc dữ liệu và giải thuật',
      location: 'Phòng học',
      recurring: true,
    },
    {
      title: 'Làm bài tập nhóm',
      start: '13:00',
      end: '14:30',
      category: 'Công việc',
      priority: 'HIGH',
      status: 'PENDING',
      description: 'Họp nhóm hoàn thiện đặc tả DailyFlow',
      location: 'Google Meet',
      recurring: false,
    },
    {
      title: 'Đọc sách 📖',
      start: '20:00',
      end: '21:00',
      category: 'Học tập',
      priority: 'LOW',
      status: 'PENDING',
      description: 'Đọc 30 trang sách Deep Work',
      location: 'Phòng ngủ',
      recurring: false,
    },
  ];

  const insertSchedule = db.prepare(`
    INSERT INTO schedules (id, user_id, category_id, title, description, location, start_at, end_at, timezone, all_day, priority, is_recurring, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Ho_Chi_Minh', 0, ?, ?, ?, ?)
  `);
  const insertOccurrence = db.prepare(`
    INSERT INTO schedule_occurrences (id, schedule_id, original_start_at, start_at, end_at, status, completed_at, is_modified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const insertReminder = db.prepare(`
    INSERT INTO reminders (id, schedule_id, minutes_before, channel, is_enabled, created_at)
    VALUES (?, ?, ?, ?, 1, ?)
  `);
  const insertJob = db.prepare(`
    INSERT INTO notification_jobs (id, occurrence_id, reminder_id, scheduled_at, status, retry_count, idempotency_key, sent_at, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
  `);

  for (const t of todayTasks) {
    const sid = newId();
    const startIso = toIsoAt(todayDateStr, t.start);
    const endIso = toIsoAt(todayDateStr, t.end);
    insertSchedule.run(
      sid,
      userId,
      catMap[t.category] || null,
      t.title,
      t.description,
      t.location,
      startIso,
      endIso,
      t.priority,
      t.recurring ? 1 : 0,
      nowIso,
      nowIso
    );

    if (t.recurring) {
      db.prepare('INSERT INTO recurrence_rules (id, schedule_id, frequency, interval_value) VALUES (?, ?, ?, 1)').run(
        newId(),
        sid,
        'DAILY'
      );
    }

    const occId = newId();
    insertOccurrence.run(
      occId,
      sid,
      startIso,
      startIso,
      endIso,
      t.status,
      t.status === 'COMPLETED' ? nowIso : null,
      nowIso
    );

    const remId = newId();
    insertReminder.run(remId, sid, 10, 'IN_APP', nowIso);

    const remTime = new Date(new Date(startIso).getTime() - 10 * 60000).toISOString();
    const jobStatus = t.status === 'COMPLETED' ? 'SENT' : 'PENDING';
    insertJob.run(
      newId(),
      occId,
      remId,
      remTime,
      jobStatus,
      `${occId}:${remId}:${remTime}`,
      jobStatus === 'SENT' ? remTime : null,
      nowIso
    );
  }

  // Add past & upcoming days schedules for statistics & calendar
  for (let offset of [-2, -1, 1, 2]) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const sid = newId();
    const sIso = toIsoAt(dStr, '09:30');
    const eIso = toIsoAt(dStr, '11:00');
    const status = offset < 0 ? 'COMPLETED' : 'PENDING';
    insertSchedule.run(
      sid,
      userId,
      catMap['Công việc'],
      offset < 0 ? 'Review sprint & báo cáo tiến độ' : 'Thực hành tiếng Anh TOEIC',
      'Lịch trình mẫu theo tuần',
      'Online',
      sIso,
      eIso,
      'MEDIUM',
      0,
      nowIso,
      nowIso
    );
    insertOccurrence.run(sid + '_occ', sid, sIso, sIso, eIso, status, status === 'COMPLETED' ? sIso : null, nowIso);
    if (offset > 0) {
      const futRemId = newId();
      const futRemTime = new Date(new Date(sIso).getTime() - 10 * 60000).toISOString();
      insertReminder.run(futRemId, sid, 10, 'IN_APP', nowIso);
      insertJob.run(
        newId(),
        sid + '_occ',
        futRemId,
        futRemTime,
        'PENDING',
        `${sid}_occ:${futRemId}:${futRemTime}`,
        null,
        nowIso
      );
    }
  }

  // 5. Integrations for Demo User (Telegram connected)
  db.prepare(`
    INSERT INTO user_integrations (id, user_id, provider, external_user_id, external_chat_id, status, connected_at)
    VALUES (?, ?, 'TELEGRAM', '@an_nguyen_df', '1092837465', 'CONNECTED', ?)
  `).run(newId(), userId, nowIso);

  // 6. Notifications for Demo User
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, channel, status, is_read, sent_at, created_at)
    VALUES (?, ?, ?, ?, ?, 'SENT', ?, ?, ?)
  `);
  insertNotif.run(
    newId(),
    userId,
    'DailyFlow – Nhắc nhở lịch trình',
    'Công việc: Học bài 📚. Thời gian: 09:00 – 11:00. Còn 10 phút nữa công việc sẽ bắt đầu.',
    'IN_APP',
    0,
    nowIso,
    nowIso
  );
  insertNotif.run(
    newId(),
    userId,
    'DailyFlow – Chúc mừng hoàn thành',
    'Bạn đã hoàn thành "Tập thể dục 💪" đúng hạn!',
    'TELEGRAM',
    1,
    nowIso,
    nowIso
  );

  // 7. Habits & Goals

  const habitId = newId();
  db.prepare("INSERT INTO habits (id, user_id, name, frequency, habit_time, start_date, is_active, created_at) VALUES (?, ?, ?, 'DAILY', '08:00', ?, 1, ?)").run(
    habitId,
    userId,
    'Uống 2 lít nước mỗi ngày',
    todayDateStr,
    nowIso
  );

  // Sample Weekly, Monthly, Yearly Goals for Demo User (stored in minutes)
  const insertGoal = db.prepare(`
    INSERT INTO goals (id, user_id, title, description, period_type, target_value, current_value, unit, target_date, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'IN_PROGRESS', ?, ?)
  `);
  insertGoal.run(
    newId(),
    userId,
    'Đọc sách',
    'Duy trì thói quen đọc sách 180 phút (3 giờ) mỗi tuần',
    'WEEKLY',
    180,
    60,
    'phút',
    '2026-12-20',
    nowIso,
    nowIso
  );
  insertGoal.run(
    newId(),
    userId,
    'Tập thể dục',
    'Rèn luyện sức khỏe 10 giờ (600 phút) trong tháng',
    'MONTHLY',
    600,
    240,
    'giờ',
    `${yyyy}-${mm}-28`,
    nowIso,
    nowIso
  );
  insertGoal.run(
    newId(),
    userId,
    'Học tiếng Anh TOEIC',
    'Hoàn thành 200 giờ luyện thi trong năm',
    'YEARLY',
    12000,
    3600,
    'giờ',
    `${yyyy}-12-31`,
    nowIso,
    nowIso
  );

  // 8. System Settings
  const insertSys = db.prepare(`
    INSERT INTO system_settings (id, setting_key, setting_value, description, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertSys.run(newId(), 'scheduler_interval_seconds', JSON.stringify(60), 'Chu kỳ chạy Scheduler (giây)', adminId, nowIso);
  insertSys.run(newId(), 'max_notification_retries', JSON.stringify(3), 'Số lần thử lại tối đa khi gửi thông báo thất bại', adminId, nowIso);
  insertSys.run(
    newId(),
    'enabled_channels',
    JSON.stringify({ IN_APP: true, WEB_PUSH: true, TELEGRAM: true, MESSENGER: true, ZALO: true }),
    'Bật/tắt kênh thông báo toàn hệ thống',
    adminId,
    nowIso
  );
  insertSys.run(newId(), 'missed_job_grace_minutes', JSON.stringify(60), 'Thời hạn hợp lệ xử lý tác vụ bị bỏ lỡ (phút)', adminId, nowIso);

  // 9. Scheduler Logs
  const insertSchedLog = db.prepare(`
    INSERT INTO scheduler_logs (id, started_at, finished_at, processed_count, success_count, failed_count, status, error_message)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (let i = 3; i >= 1; i--) {
    const tStart = new Date(now.getTime() - i * 60000).toISOString();
    const tEnd = new Date(now.getTime() - i * 60000 + 850).toISOString();
    insertSchedLog.run(newId(), tStart, tEnd, 12, 12, 0, 'SUCCESS', null);
  }

  // 10. Audit Logs
  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, old_value, new_value, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run(
    newId(),
    adminId,
    'LOCK_USER',
    'USER',
    extraUserIds[4],
    JSON.stringify({ status: 'ACTIVE' }),
    JSON.stringify({ status: 'LOCKED' }),
    'Khóa tài khoản Vũ Quốc Tuấn (vi phạm quy định spam)',
    new Date(now.getTime() - 3600000).toISOString()
  );
  insertAudit.run(
    newId(),
    adminId,
    'UPDATE_SYSTEM_SETTING',
    'SYSTEM_SETTING',
    null,
    JSON.stringify({ max_notification_retries: 2 }),
    JSON.stringify({ max_notification_retries: 3 }),
    'Cập nhật giới hạn thử lại gửi thông báo lên 3 lần',
    new Date(now.getTime() - 7200000).toISOString()
  );
}
