import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { apiRequest, ApiError } from '../../services/api';
import { isValidEmail } from '../../utils/validation';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deletedZalo, setDeletedZalo] = useState<{ phone: string; url: string } | null>(null);
  const [devToken, setDevToken] = useState('');
  const [attemptCount, setAttemptCount] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => {
      setCooldown((c) => {
        if (c <= 1) {
          setAttemptCount(0);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setDeletedZalo(null);
    setDevToken('');

    if (!isValidEmail(email)) {
      setError('Email không đúng cú pháp (ví dụ: ten@gmail.com).');
      return;
    }

    if (cooldown > 0 || attemptCount >= 5) {
      const wait = cooldown > 0 ? cooldown : 60;
      if (cooldown <= 0) setCooldown(60);
      setError(`Bạn đã gửi yêu cầu đặt lại mật khẩu 5 lần liên tiếp. Vui lòng chờ ${wait} giây để gửi tiếp.`);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setAttemptCount((prev) => prev + 1);
      setMessage(res.message);
      if (res.devResetToken) setDevToken(res.devResetToken);
    } catch (err) {
      if (err instanceof ApiError) {
        const det = err.details as {
          code?: string;
          zaloPhone?: string;
          zaloUrl?: string;
          retryAfterSeconds?: number;
        } | undefined;
        if (det?.code === 'ACCOUNT_DELETED') {
          setDeletedZalo({
            phone: det.zaloPhone || '0932525650',
            url: det.zaloUrl || 'https://zalo.me/0932525650',
          });
          return;
        }
        if (det?.code === 'RESET_COOLDOWN') {
          setCooldown(det.retryAfterSeconds || 60);
        }
      }
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt lại mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">Quên mật khẩu</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500">Nhập email để nhận liên kết đặt lại mật khẩu</p>

      {deletedZalo && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          Tài khoản của bạn đã xoá. Vui lòng liên hệ admin qua Zalo{' '}
          <a
            href={deletedZalo.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline hover:text-rose-900 dark:hover:text-rose-100"
          >
            {deletedZalo.phone}
          </a>{' '}
          để mở khoá.
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <Mail className="h-4 w-4 text-slate-400" />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@example.com"
            className="w-full bg-transparent text-sm outline-none dark:text-white"
          />
        </div>
        <button
          type="submit"
          disabled={loading || cooldown > 0}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white disabled:opacity-60"
        >
          {loading ? 'Đang gửi...' : cooldown > 0 ? `Vui lòng chờ ${cooldown}s...` : 'Gửi yêu cầu'}
        </button>
      </form>

      {message && (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-3 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          <p>{message}</p>
          {devToken && (
            <Link to={`/reset-password?token=${devToken}`} className="mt-2 inline-block font-bold underline">
              Đặt lại mật khẩu ngay (Dev Link)
            </Link>
          )}
        </div>
      )}

      <p className="mt-5 text-center text-xs text-slate-500">
        <Link to="/login" className="font-bold text-violet-600 hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}
