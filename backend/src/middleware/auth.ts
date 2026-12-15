import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import type { AuthUser, ProfileRow, UserRole } from '../types/index.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  role: UserRole;
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Chưa xác thực. Vui lòng đăng nhập.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    const db = getDb();
    const profile = await db
      .prepare('SELECT id, email, full_name, avatar_url, role, status, locked_reason FROM profiles WHERE id = ?')
      .get<Pick<ProfileRow, 'id' | 'email' | 'full_name' | 'avatar_url' | 'role' | 'status' | 'locked_reason'>>(
        decoded.sub
      );

    if (!profile) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc tài khoản không tồn tại.' });
      return;
    }

    if (profile.status === 'LOCKED') {
      res.status(403).json({
        error: 'Tài khoản của bạn đã bị khóa.',
        reason: profile.locked_reason || 'Vi phạm chính sách hệ thống',
        code: 'ACCOUNT_LOCKED',
      });
      return;
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      avatar_url: profile.avatar_url,
      role: profile.role,
      status: profile.status,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Token hết hạn hoặc không hợp lệ.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Chưa xác thực.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Bạn không có quyền truy cập chức năng này.' });
      return;
    }
    next();
  };
}
