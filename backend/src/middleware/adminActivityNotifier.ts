import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/database.js';
import { newId } from '../utils/crypto.js';

export async function notifyAllAdmins(params: { title: string; message: string }): Promise<void> {
  try {
    const db = getDb();
    const admins = await db
      .prepare("SELECT id FROM profiles WHERE role = 'ADMIN' AND status = 'ACTIVE'")
      .all<{ id: string }>();
    if (admins.length === 0) return;

    const nowIso = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, channel, status, is_read, sent_at, created_at)
       VALUES (?, ?, ?, ?, 'IN_APP', 'SENT', 0, ?, ?)`
    );
    await Promise.all(admins.map((admin) => stmt.run(newId(), admin.id, params.title, params.message, nowIso, nowIso)));
  } catch {
    // Never fail user requests if admin notification write hits a transient issue
  }
}

interface ActionDescriptor {
  title: string;
  verb: string;
}

function describeUserMutation(method: string, routePath: string): ActionDescriptor | null {
  const clean = routePath.split('?')[0];

  // Skip read-only helper POST endpoints & auth refresh/logout
  if (
    clean === '/schedules/check-conflict' ||
    clean === '/auth/refresh' ||
    clean === '/auth/logout' ||
    clean === '/ai/parse-schedule' ||
    clean === '/ai/suggest-schedule'
  ) {
    return null;
  }

  if (clean === '/schedules' && method === 'POST') {
    return { title: 'Hoạt động lịch trình', verb: 'vừa tạo lịch trình mới' };
  }
  if (/^\/schedules\/[^/]+\/duplicate$/.test(clean)) {
    return { title: 'Hoạt động lịch trình', verb: 'vừa sao chép lịch trình' };
  }
  if (/^\/schedules\/[^/]+$/.test(clean)) {
    if (method === 'PUT' || method === 'PATCH') {
      return { title: 'Hoạt động lịch trình', verb: 'vừa chỉnh sửa lịch trình' };
    }
    if (method === 'DELETE') {
      return { title: 'Hoạt động lịch trình', verb: 'vừa xóa một lịch trình' };
    }
  }
  if (/^\/occurrences\/[^/]+\/status$/.test(clean)) {
    return { title: 'Cập nhật công việc', verb: 'vừa cập nhật trạng thái hoàn thành công việc' };
  }
  if (/^\/occurrences\/[^/]+\/reschedule$/.test(clean)) {
    return { title: 'Hoạt động lịch trình', verb: 'vừa dời lịch công việc' };
  }

  if (clean.startsWith('/categories')) {
    if (method === 'POST') return { title: 'Hoạt động danh mục', verb: 'vừa tạo danh mục mới' };
    if (method === 'PUT' || method === 'PATCH') return { title: 'Hoạt động danh mục', verb: 'vừa cập nhật danh mục' };
    if (method === 'DELETE') return { title: 'Hoạt động danh mục', verb: 'vừa xóa danh mục' };
  }

  if (clean.startsWith('/habits')) {
    if (clean.endsWith('/check-in') || clean.endsWith('/log')) {
      return { title: 'Hoạt động thói quen', verb: 'vừa đánh dấu hoàn thành thói quen' };
    }
    if (method === 'POST') return { title: 'Hoạt động thói quen', verb: 'vừa tạo thói quen mới' };
    if (method === 'DELETE') return { title: 'Hoạt động thói quen', verb: 'vừa xóa thói quen' };
  }

  if (clean.startsWith('/goals')) {
    if (method === 'POST') return { title: 'Hoạt động mục tiêu', verb: 'vừa tạo mục tiêu mới' };
    if (method === 'PATCH' || method === 'PUT') return { title: 'Hoạt động mục tiêu', verb: 'vừa cập nhật tiến độ mục tiêu' };
    if (method === 'DELETE') return { title: 'Hoạt động mục tiêu', verb: 'vừa xóa mục tiêu' };
  }

  if (clean.startsWith('/focus-sessions')) {
    return { title: 'Hoạt động Focus Mode', verb: 'vừa ghi nhận phiên tập trung Pomodoro' };
  }

  if (clean.startsWith('/integrations')) {
    if (method === 'DELETE') return { title: 'Liên kết kênh thông báo', verb: 'vừa hủy liên kết kênh thông báo' };
    return { title: 'Liên kết kênh thông báo', verb: 'vừa thao tác kết nối kênh thông báo' };
  }

  if (clean === '/profile' && (method === 'PUT' || method === 'PATCH')) {
    return { title: 'Cập nhật hồ sơ', verb: 'vừa cập nhật thông tin hồ sơ / avatar' };
  }
  if (clean === '/auth/change-password' || clean === '/auth/setup-password') {
    return { title: 'Bảo mật tài khoản', verb: 'vừa cập nhật mật khẩu tài khoản' };
  }
  if (clean.startsWith('/settings')) {
    return { title: 'Cài đặt cá nhân', verb: 'vừa thay đổi cài đặt cá nhân' };
  }
  if (clean.startsWith('/reminders') || clean.startsWith('/push')) {
    return { title: 'Cấu hình nhắc nhở', verb: 'vừa cập nhật nhắc nhở / thiết bị nhận thông báo' };
  }
  if (clean.startsWith('/notifications')) {
    return { title: 'Tương tác thông báo', verb: 'vừa cập nhật trạng thái thông báo trong ứng dụng' };
  }

  return { title: 'Hoạt động người dùng', verb: `vừa thực hiện thao tác (${method} ${clean})` };
}

/**
 * Automatically notifies active ADMIN accounts whenever a USER performs
 * a successful state-changing action, without exposing private schedule titles/notes (BR-06).
 */
export function adminActivityNotifier(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    next();
    return;
  }

  res.on('finish', () => {
    if (res.locals.skipAdminActivityNotify) return;
    if (res.statusCode < 200 || res.statusCode >= 300) return;
    if (!req.user || req.user.role !== 'USER') return;

    const desc = describeUserMutation(method, req.path);
    if (!desc) return;

    void notifyAllAdmins({
      title: desc.title,
      message: `${req.user.full_name} (${req.user.email}) ${desc.verb}.`,
    });
  });

  next();
}
