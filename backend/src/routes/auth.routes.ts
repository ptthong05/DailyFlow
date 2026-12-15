import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb, withTransaction } from '../db/database.js';
import { seedDefaultCategoriesForUser } from '../db/seed.js';
import { authenticate } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { hashToken, newId } from '../utils/crypto.js';
import { getMailConfig, sendForgotPasswordEmail, sendRegisterVerificationEmail } from '../services/mailService.js';
import { notifyAllAdmins } from '../middleware/adminActivityNotifier.js';
import type { ProfileRow } from '../types/index.js';

const router = Router();

const STRICT_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const emailSchema = z
  .string()
  .trim()
  .regex(STRICT_EMAIL_REGEX, 'Email không đúng cú pháp (ví dụ: ten@gmail.com).');

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const STRONG_PASSWORD_MSG =
  'Mật khẩu phải có ít nhất 8 ký tự, gồm chữ hoa, chữ thường, chữ số và ký hiệu đặc biệt.';
const strongPasswordSchema = z.string().regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MSG);

const registerSchema = z.object({
  email: emailSchema,
  password: strongPasswordSchema,
  confirmPassword: z.string().optional(),
  verification_code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Mã xác nhận email chỉ gồm 6 chữ số.'),
  full_name: z.string().min(2, 'Họ tên tối thiểu 2 ký tự').max(100),
  role: z.string().optional(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

async function issueTokens(profile: Pick<ProfileRow, 'id' | 'role'>) {
  const accessToken = jwt.sign({ sub: profile.id, role: profile.role }, env.jwtSecret, {
    expiresIn: '2h',
  });
  const refreshToken = jwt.sign({ sub: profile.id, role: profile.role, jti: newId() }, env.jwtRefreshSecret, {
    expiresIn: '7d',
  });
  const db = getDb();
  const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
  await db
    .prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(newId(), profile.id, hashToken(refreshToken), expiresAt, new Date().toISOString());

  return { accessToken, refreshToken };
}

function throwDeletedAccountError(): never {
  throw new AppError(
    'Tài khoản của bạn đã xoá. Vui lòng liên hệ admin qua Zalo (0932525650) để mở khoá.',
    403,
    {
      code: 'ACCOUNT_DELETED',
      zaloPhone: '0932525650',
      zaloUrl: 'https://zalo.me/0932525650',
    }
  );
}

router.get('/auth/google-config', async (_req, res, next) => {
  try {
    const { googleClientId } = await getMailConfig();
    res.json({ clientId: googleClientId || null });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/send-register-code', async (req, res, next) => {
  try {
    const { email, full_name } = z
      .object({
        email: emailSchema,
        full_name: z.string().max(100).optional(),
      })
      .parse(req.body);
    const normalizedEmail = email.trim().toLowerCase();
    const db = getDb();

    const existing = await db
      .prepare('SELECT id, status, deleted_at FROM profiles WHERE email = ?')
      .get<{ id: string; status: string; deleted_at?: string | null }>(normalizedEmail);
    if (existing) {
      if (existing.status === 'LOCKED' && existing.deleted_at) {
        throwDeletedAccountError();
      }
      throw new AppError('Email đã được đăng ký.', 409);
    }

    // Burst rate-limit: allow 5 consecutive code sends; on the 6th send require waiting 30s
    const recentRows = await db
      .prepare(
        `SELECT created_at
         FROM email_verification_codes
         WHERE email = ? AND purpose = 'REGISTER'
         ORDER BY created_at DESC
         LIMIT 10`
      )
      .all<{ created_at: string }>(normalizedEmail);

    const nowMs = Date.now();
    if (recentRows.length > 0) {
      const newestMs = new Date(recentRows[0].created_at).getTime();
      const sinceNewestMs = nowMs - newestMs;
      if (sinceNewestMs < 30_000) {
        let streak = 1;
        for (let i = 1; i < recentRows.length; i++) {
          const prevMs = new Date(recentRows[i - 1].created_at).getTime();
          const currMs = new Date(recentRows[i].created_at).getTime();
          if (prevMs - currMs < 30_000) {
            streak++;
          } else {
            break;
          }
        }
        if (streak >= 5) {
          const retryAfterSeconds = Math.max(1, Math.ceil((30_000 - sinceNewestMs) / 1000));
          throw new AppError(
            `Bạn đã gửi mã 5 lần liên tiếp. Vui lòng chờ ${retryAfterSeconds} giây để gửi tiếp.`,
            429,
            { code: 'OTP_COOLDOWN', retryAfterSeconds }
          );
        }
      }
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1 * 60_000).toISOString();

    await db
      .prepare(
        `UPDATE email_verification_codes
         SET used_at = ?
         WHERE email = ? AND purpose = 'REGISTER' AND used_at IS NULL`
      )
      .run(nowIso, normalizedEmail);

    await db
      .prepare(
        `INSERT INTO email_verification_codes (id, email, purpose, code_hash, expires_at, created_at)
         VALUES (?, ?, 'REGISTER', ?, ?, ?)`
      )
      .run(newId(), normalizedEmail, hashToken(code), expiresAt, nowIso);

    const mailRes = await sendRegisterVerificationEmail({
      to: normalizedEmail,
      code,
      fullName: full_name,
    });
    if (!mailRes.sent && env.nodeEnv === 'production') {
      throw new AppError(
        mailRes.error || `Không thể gửi email từ ${mailRes.senderEmail}. Vui lòng liên hệ quản trị viên.`,
        503
      );
    }

    res.json({
      message: mailRes.sent
        ? `Đã gửi mã xác nhận từ ${mailRes.senderEmail} tới ${normalizedEmail}.`
        : `Đã tạo mã xác nhận (email gửi cấu hình: ${mailRes.senderEmail}).`,
      sentViaEmail: mailRes.sent,
      senderEmail: mailRes.senderEmail,
      ...(mailRes.sent ? {} : { warning: mailRes.error }),
      ...(env.nodeEnv !== 'production' && !mailRes.sent ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    if (body.role && body.role.toUpperCase() === 'ADMIN') {
      throw new AppError('Không được phép đăng ký tài khoản ADMIN từ giao diện công khai.', 403);
    }
    if (body.confirmPassword !== undefined && body.confirmPassword !== body.password) {
      throw new AppError('Mật khẩu xác nhận không khớp.', 400);
    }

    const normalizedEmail = body.email.trim().toLowerCase();
    const db = getDb();
    const existing = await db
      .prepare('SELECT id, status, deleted_at FROM profiles WHERE email = ?')
      .get<{ id: string; status: string; deleted_at?: string | null }>(normalizedEmail);
    if (existing) {
      if (existing.status === 'LOCKED' && existing.deleted_at) {
        throwDeletedAccountError();
      }
      throw new AppError('Email đã được đăng ký.', 409);
    }

    const codeRow = await db
      .prepare(
        `SELECT id, expires_at
         FROM email_verification_codes
         WHERE email = ? AND purpose = 'REGISTER' AND code_hash = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
      .get<{ id: string; expires_at: string }>(normalizedEmail, hashToken(body.verification_code.trim()));

    if (!codeRow || new Date(codeRow.expires_at) < new Date()) {
      throw new AppError('Mã xác nhận email không đúng hoặc đã hết hạn.', 400);
    }

    const userId = newId();
    const nowIso = new Date().toISOString();
    const hash = bcrypt.hashSync(body.password, 10);

    await withTransaction(async (tx) => {
      await tx.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(nowIso, codeRow.id);

      await tx
        .prepare(
          `INSERT INTO profiles (id, email, password_hash, full_name, role, status, email_verified, needs_password_setup, auth_provider, has_password, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'USER', 'ACTIVE', 1, 0, 'LOCAL', 1, ?, ?)`
        )
        .run(userId, normalizedEmail, hash, body.full_name.trim(), nowIso, nowIso);

      await tx.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(userId);
      await seedDefaultCategoriesForUser(userId);

      // Notify all active ADMIN accounts about the new registered user
      const admins = await tx
        .prepare("SELECT id FROM profiles WHERE role = 'ADMIN' AND status = 'ACTIVE'")
        .all<{ id: string }>();
      const insertAdminNotif = tx.prepare(
        `INSERT INTO notifications (id, user_id, title, message, channel, status, is_read, sent_at, created_at)
         VALUES (?, ?, ?, ?, 'IN_APP', 'SENT', 0, ?, ?)`
      );
      for (const admin of admins) {
        await insertAdminNotif.run(
          newId(),
          admin.id,
          'Người dùng mới đăng ký',
          `Tài khoản mới: ${body.full_name.trim()} (${normalizedEmail}) vừa đăng ký vào hệ thống.`,
          nowIso,
          nowIso
        );
      }
    });

    const tokens = await issueTokens({ id: userId, role: 'USER' });
    res.status(201).json({
      message: 'Đăng ký tài khoản thành công.',
      user: {
        id: userId,
        email: normalizedEmail,
        full_name: body.full_name.trim(),
        avatar_url: null,
        role: 'USER',
        status: 'ACTIVE',
        needs_password_setup: false,
        auth_provider: 'LOCAL',
        has_password: true,
      },
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/google', async (req, res, next) => {
  try {
    const body = z
      .object({
        accessToken: z.string().min(10).optional(),
        credential: z.string().min(10).optional(),
      })
      .parse(req.body);

    if (!body.accessToken && !body.credential) {
      throw new AppError('Thiếu mã xác thực Google.', 400);
    }

    const { googleClientId } = await getMailConfig();
    let email = '';
    let name = '';
    let picture: string | null = null;
    let emailVerified = false;

    if (body.credential) {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential)}`
      );
      if (!infoRes.ok) {
        throw new AppError('Xác thực Google Token thất bại.', 401);
      }
      const info = (await infoRes.json()) as {
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        picture?: string;
        aud?: string;
      };
      if (googleClientId && info.aud !== googleClientId) {
        throw new AppError('Google Client ID không khớp.', 401);
      }
      email = (info.email || '').trim().toLowerCase();
      name = (info.name || '').trim();
      picture = info.picture || null;
      emailVerified = info.email_verified === true || info.email_verified === 'true';
    } else if (body.accessToken) {
      if (googleClientId) {
        const tokenInfoRes = await fetch(
          `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(body.accessToken)}`
        );
        if (!tokenInfoRes.ok) {
          throw new AppError('Google Access Token không hợp lệ.', 401);
        }
        const tokenInfo = (await tokenInfoRes.json()) as { aud?: string; azp?: string };
        const matchedAud = tokenInfo.aud === googleClientId || tokenInfo.azp === googleClientId;
        if (!matchedAud) {
          throw new AppError('Google Client ID không khớp.', 401);
        }
      }
      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${body.accessToken}` },
      });
      if (!userRes.ok) {
        throw new AppError('Không thể lấy thông tin tài khoản Google.', 401);
      }
      const info = (await userRes.json()) as {
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      email = (info.email || '').trim().toLowerCase();
      name = (info.name || '').trim();
      picture = info.picture || null;
      emailVerified = Boolean(info.email_verified);
    }

    if (!email || !emailVerified) {
      throw new AppError('Tài khoản Google chưa xác minh email hợp lệ.', 401);
    }

    const db = getDb();
    let profile = await db.prepare('SELECT * FROM profiles WHERE email = ?').get<ProfileRow>(email);

    if (profile && profile.status === 'LOCKED') {
      if (profile.deleted_at) {
        throwDeletedAccountError();
      }
      throw new AppError(
        `Tài khoản đã bị khóa. Lý do: ${profile.locked_reason || 'Vi phạm quy định hệ thống'}`,
        403
      );
    }

    if (!profile) {
      const userId = newId();
      const nowIso = new Date().toISOString();
      const displayName = (name || email.split('@')[0] || 'Người dùng Google').slice(0, 100);
      const randomPassHash = bcrypt.hashSync(newId() + newId(), 10);

      await withTransaction(async (tx) => {
        await tx
          .prepare(
            `INSERT INTO profiles (id, email, password_hash, full_name, avatar_url, role, status, email_verified, needs_password_setup, auth_provider, has_password, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'USER', 'ACTIVE', 1, 0, 'GOOGLE', 0, ?, ?)`
          )
          .run(userId, email, randomPassHash, displayName, picture, nowIso, nowIso);

        await tx.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(userId);
        await seedDefaultCategoriesForUser(userId);

        const admins = await tx
          .prepare("SELECT id FROM profiles WHERE role = 'ADMIN' AND status = 'ACTIVE'")
          .all<{ id: string }>();
        const insertAdminNotif = tx.prepare(
          `INSERT INTO notifications (id, user_id, title, message, channel, status, is_read, sent_at, created_at)
           VALUES (?, ?, ?, ?, 'IN_APP', 'SENT', 0, ?, ?)`
        );
        for (const admin of admins) {
          await insertAdminNotif.run(
            newId(),
            admin.id,
            'Người dùng mới đăng ký',
            `Tài khoản mới qua Google: ${displayName} (${email}) vừa tham gia hệ thống.`,
            nowIso,
            nowIso
          );
        }
      });

      profile = (await db.prepare('SELECT * FROM profiles WHERE id = ?').get<ProfileRow>(userId))!;
    }

    if (profile.needs_password_setup) {
      await db.prepare('UPDATE profiles SET needs_password_setup = 0 WHERE id = ?').run(profile.id);
    }

    const tokens = await issueTokens(profile);
    res.json({
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        avatar_url: profile.avatar_url,
        role: profile.role,
        status: profile.status,
        needs_password_setup: false,
        auth_provider: profile.auth_provider || 'GOOGLE',
        has_password: Boolean(profile.has_password),
      },
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/setup-password', authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        password: strongPasswordSchema,
        confirmPassword: z.string().min(1, 'Vui lòng nhập xác nhận mật khẩu'),
      })
      .parse(req.body);

    if (body.password !== body.confirmPassword) {
      throw new AppError('Mật khẩu xác nhận không khớp.', 400);
    }

    const db = getDb();
    const existingProfile = await db
      .prepare('SELECT has_password FROM profiles WHERE id = ?')
      .get<{ has_password?: number }>(req.user!.id);
    if (existingProfile?.has_password === 1) {
      throw new AppError('Tài khoản đã có mật khẩu. Vui lòng dùng chức năng Đổi mật khẩu.', 400);
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare('UPDATE profiles SET password_hash = ?, has_password = 1, needs_password_setup = 0, updated_at = ? WHERE id = ?')
      .run(bcrypt.hashSync(body.password, 10), nowIso, req.user!.id);

    const updated = (await db
      .prepare(
        'SELECT id, email, full_name, avatar_url, role, status, needs_password_setup, auth_provider, has_password, created_at, updated_at FROM profiles WHERE id = ?'
      )
      .get<ProfileRow>(req.user!.id))!;

    res.json({
      message: 'Tạo mật khẩu thành công!',
      user: {
        id: updated.id,
        email: updated.email,
        full_name: updated.full_name,
        avatar_url: updated.avatar_url,
        role: updated.role,
        status: updated.status,
        needs_password_setup: false,
        auth_provider: updated.auth_provider || 'LOCAL',
        has_password: Boolean(updated.has_password),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const db = getDb();
    const profile = await db
      .prepare('SELECT * FROM profiles WHERE email = ?')
      .get<ProfileRow>(body.email.toLowerCase());

    if (profile && profile.status === 'LOCKED' && profile.deleted_at) {
      throwDeletedAccountError();
    }

    if (!profile || !bcrypt.compareSync(body.password, profile.password_hash)) {
      throw new AppError('Email hoặc mật khẩu không chính xác.', 401);
    }

    if (profile.status === 'LOCKED') {
      throw new AppError(
        `Tài khoản đã bị khóa. Lý do: ${profile.locked_reason || 'Vi phạm quy định hệ thống'}`,
        403
      );
    }

    if (profile.needs_password_setup) {
      await db.prepare('UPDATE profiles SET needs_password_setup = 0 WHERE id = ?').run(profile.id);
    }

    const tokens = await issueTokens(profile);
    res.json({
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        avatar_url: profile.avatar_url,
        role: profile.role,
        status: profile.status,
        needs_password_setup: false,
        auth_provider: profile.auth_provider || 'LOCAL',
        has_password: Boolean(profile.has_password ?? 1),
      },
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/refresh', async (req, res, next) => {
  try {
    const refreshToken = z.object({ refreshToken: z.string().min(1) }).parse(req.body).refreshToken;
    const decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as { sub: string; role: string };
    const db = getDb();
    const tokenHash = hashToken(refreshToken);

    const row = await db
      .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ? AND revoked_at IS NULL')
      .get<{ id: string; user_id: string; expires_at: string }>(tokenHash);

    if (!row || new Date(row.expires_at) < new Date()) {
      throw new AppError('Refresh token không hợp lệ hoặc đã hết hạn.', 401);
    }

    const profile = await db
      .prepare('SELECT id, role, status FROM profiles WHERE id = ?')
      .get<Pick<ProfileRow, 'id' | 'role' | 'status'>>(decoded.sub);
    if (!profile || profile.status === 'LOCKED') {
      throw new AppError('Tài khoản không khả dụng hoặc đã bị khóa.', 403);
    }

    await db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
    const tokens = await issueTokens(profile);
    res.json(tokens);
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout', authenticate, async (req, res, next) => {
  try {
    const db = getDb();
    await db
      .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(new Date().toISOString(), req.user!.id);
    res.json({ message: 'Đã đăng xuất thành công.' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/forgot-password', async (req, res, next) => {
  try {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    const normalizedEmail = email.trim().toLowerCase();
    const db = getDb();
    const profile = await db
      .prepare('SELECT id, full_name, status, deleted_at, locked_reason FROM profiles WHERE email = ?')
      .get<{ id: string; full_name: string; status: string; deleted_at?: string | null; locked_reason?: string | null }>(
        normalizedEmail
      );

    if (!profile) {
      throw new AppError('Email này chưa được đăng ký trong hệ thống.', 404);
    }

    if (profile.status === 'LOCKED') {
      if (profile.deleted_at) {
        throwDeletedAccountError();
      }
      throw new AppError(
        `Tài khoản đã bị khóa. Lý do: ${profile.locked_reason || 'Vi phạm chính sách hệ thống'}`,
        403
      );
    }

    // Burst rate-limit: allow 5 consecutive reset requests; on the 6th require waiting 60s
    const recentResetRows = await db
      .prepare(
        `SELECT created_at
         FROM password_reset_tokens
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 10`
      )
      .all<{ created_at: string }>(profile.id);

    const nowMs = Date.now();
    if (recentResetRows.length > 0) {
      const newestMs = new Date(recentResetRows[0].created_at).getTime();
      const sinceNewestMs = nowMs - newestMs;
      if (sinceNewestMs < 60_000) {
        let streak = 1;
        for (let i = 1; i < recentResetRows.length; i++) {
          const prevMs = new Date(recentResetRows[i - 1].created_at).getTime();
          const currMs = new Date(recentResetRows[i].created_at).getTime();
          if (prevMs - currMs < 60_000) {
            streak++;
          } else {
            break;
          }
        }
        if (streak >= 5) {
          const retryAfterSeconds = Math.max(1, Math.ceil((60_000 - sinceNewestMs) / 1000));
          throw new AppError(
            `Bạn đã gửi yêu cầu đặt lại mật khẩu 5 lần liên tiếp. Vui lòng chờ ${retryAfterSeconds} giây để gửi tiếp.`,
            429,
            { code: 'RESET_COOLDOWN', retryAfterSeconds }
          );
        }
      }
    }

    const resetToken = newId();
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    await db
      .prepare('INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(newId(), profile.id, hashToken(resetToken), expiresAt, new Date().toISOString());

    const primaryFrontendUrl = env.frontendUrl.split(',')[0].trim().replace(/\/+$/, '');
    const resetUrl = `${primaryFrontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
    const mailRes = await sendForgotPasswordEmail({
      to: normalizedEmail,
      fullName: profile.full_name,
      resetUrl,
    });

    if (!mailRes.sent && env.nodeEnv !== 'test') {
      const cfg = await getMailConfig();
      if (cfg.appPassword || env.nodeEnv === 'production') {
        throw new AppError(
          `Không thể gửi email đặt lại mật khẩu (${mailRes.error || 'Lỗi máy chủ SMTP'}). Vui lòng kiểm tra cấu hình Gmail.`,
          503
        );
      }
    }

    res.json({
      message: 'Hệ thống đã gửi đặt lại mật khẩu đến email của bạn. Vui lòng kiểm tra email.',
      sentViaEmail: mailRes.sent,
      ...(env.nodeEnv === 'development' && !mailRes.sent ? { devResetToken: resetToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/reset-password', async (req, res, next) => {
  try {
    const body = z
      .object({
        token: z.string().min(1, 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'),
        newPassword: strongPasswordSchema,
        confirmPassword: z.string().optional(),
      })
      .parse(req.body);

    if (body.confirmPassword !== undefined && body.confirmPassword !== body.newPassword) {
      throw new AppError('Mật khẩu xác nhận không khớp.', 400);
    }

    const db = getDb();
    const row = await db
      .prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL')
      .get<{ id: string; user_id: string; expires_at: string }>(hashToken(body.token));

    if (!row || new Date(row.expires_at) < new Date()) {
      throw new AppError('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.', 400);
    }

    const nowIso = new Date().toISOString();
    const hash = bcrypt.hashSync(body.newPassword, 10);
    await withTransaction(async (tx) => {
      await tx
        .prepare('UPDATE profiles SET password_hash = ?, has_password = 1, updated_at = ? WHERE id = ?')
        .run(hash, nowIso, row.user_id);
      await tx.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(nowIso, row.id);
    });

    res.json({ message: 'Đặt lại mật khẩu thành công.' });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/change-password', authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: strongPasswordSchema,
      })
      .parse(req.body);

    const db = getDb();
    const profile = (await db
      .prepare('SELECT password_hash FROM profiles WHERE id = ?')
      .get<{ password_hash: string }>(req.user!.id))!;

    if (!bcrypt.compareSync(body.currentPassword, profile.password_hash)) {
      throw new AppError('Mật khẩu hiện tại không đúng.', 400);
    }

    await db
      .prepare('UPDATE profiles SET password_hash = ?, has_password = 1, updated_at = ? WHERE id = ?')
      .run(bcrypt.hashSync(body.newPassword, 10), new Date().toISOString(), req.user!.id);
    res.json({ message: 'Đổi mật khẩu thành công.' });
  } catch (err) {
    next(err);
  }
});

router.get('/profile', authenticate, async (req, res, next) => {
  try {
    const db = getDb();
    const profile = await db
      .prepare(
        'SELECT id, email, full_name, avatar_url, role, status, needs_password_setup, auth_provider, has_password, created_at, updated_at FROM profiles WHERE id = ?'
      )
      .get<Record<string, unknown>>(req.user!.id);
    res.json({
      profile: profile
        ? {
            ...profile,
            needs_password_setup: Boolean(profile.needs_password_setup),
            has_password: Boolean(profile.has_password ?? 1),
          }
        : profile,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', authenticate, async (req, res, next) => {
  try {
    if ('role' in req.body || 'status' in req.body) {
      throw new AppError('Không được phép tự thay đổi vai trò hoặc trạng thái tài khoản.', 403);
    }
    if ('email' in req.body) {
      throw new AppError('Email không được phép thay đổi.', 403);
    }

    const body = z
      .object({
        full_name: z.string().min(2).max(100).optional(),
        avatar_url: z
          .string()
          .refine(
            (val) => {
              if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val)) {
                return val.length <= 500_000;
              }
              try {
                const parsed = new URL(val);
                return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && val.length <= 2048;
              } catch {
                return false;
              }
            },
            { message: 'Ảnh đại diện không hợp lệ hoặc vượt quá dung lượng cho phép.' }
          )
          .nullable()
          .optional(),
      })
      .parse(req.body);

    const db = getDb();
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `UPDATE profiles
         SET full_name = COALESCE(?, full_name),
             avatar_url = CASE WHEN ? IS NOT NULL THEN ? ELSE avatar_url END,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        body.full_name?.trim() || null,
        body.avatar_url === undefined ? null : 'SET',
        body.avatar_url ?? null,
        nowIso,
        req.user!.id
      );

    const updated = await db
      .prepare(
        'SELECT id, email, full_name, avatar_url, role, status, needs_password_setup, auth_provider, has_password, created_at, updated_at FROM profiles WHERE id = ?'
      )
      .get<Record<string, unknown>>(req.user!.id);
    res.json({
      profile: updated
        ? {
            ...updated,
            needs_password_setup: Boolean(updated.needs_password_setup),
            has_password: Boolean(updated.has_password ?? 1),
          }
        : updated,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/profile', authenticate, async (req, res, next) => {
  try {
    if (req.user!.role === 'ADMIN') {
      throw new AppError('Tài khoản ADMIN không thể tự xóa từ giao diện cá nhân.', 403);
    }

    const body = z
      .object({
        reason: z
          .string()
          .trim()
          .min(3, 'Vui lòng nhập lý do xóa tài khoản (tối thiểu 3 ký tự).')
          .max(500, 'Lý do xóa tài khoản tối đa 500 ký tự.'),
      })
      .parse(req.body ?? {});

    const nowIso = new Date().toISOString();

    await withTransaction(async (tx) => {
      // Mark user account LOCKED with deleted_at + user-provided reason so Admin sees LOCKED status & locked_reason
      await tx
        .prepare(
          `UPDATE profiles
           SET status = 'LOCKED',
               locked_reason = ?,
               locked_at = ?,
               deleted_at = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(body.reason, nowIso, nowIso, nowIso, req.user!.id);

      // Revoke all refresh tokens & stop pending reminder jobs for deleted account
      await tx
        .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(nowIso, req.user!.id);
      await tx
        .prepare(
          `UPDATE notification_jobs
           SET status = 'SKIPPED', locked_until = NULL
           WHERE status IN ('PENDING', 'RETRY')
             AND occurrence_id IN (
               SELECT o.id FROM schedule_occurrences o
               JOIN schedules s ON s.id = o.schedule_id
               WHERE s.user_id = ?
             )`
        )
        .run(req.user!.id);

      await tx
        .prepare(
          `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, old_value, new_value, reason, created_at)
           VALUES (?, ?, 'USER_DELETE_ACCOUNT', 'USER', ?, ?, ?, ?, ?)`
        )
        .run(
          newId(),
          req.user!.id,
          req.user!.id,
          JSON.stringify({ status: 'ACTIVE' }),
          JSON.stringify({ status: 'LOCKED', locked_reason: body.reason }),
          body.reason,
          nowIso
        );
    });

    res.locals.skipAdminActivityNotify = true;
    await notifyAllAdmins({
      title: 'Người dùng xóa tài khoản',
      message: `${req.user!.full_name} (${req.user!.email}) vừa xóa tài khoản. Lý do: ${body.reason}`,
    });

    res.json({ message: 'Tài khoản đã được xóa (khóa vĩnh viễn) theo yêu cầu của bạn.' });
  } catch (err) {
    next(err);
  }
});

export default router;
