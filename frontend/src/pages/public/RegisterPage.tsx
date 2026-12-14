import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Mail, Send, User as UserIcon } from 'lucide-react';
import { apiRequest, ApiError } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import { PasswordInput } from '../../components/PasswordInput';
import { isStrongPassword, isValidEmail, STRONG_PASSWORD_ERROR } from '../../utils/validation';

export function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [sendCount, setSendCount] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deletedZalo, setDeletedZalo] = useState<{ phone: string; url: string } | null>(null);

  const { addToast } = useUiStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => {
      setCooldown((c) => {
        if (c <= 1) {
          setSendCount(0);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleAuthError = (err: unknown, fallbackMsg: string) => {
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
        setError('');
        return;
      }
      if (det?.code === 'OTP_COOLDOWN') {
        setCooldown(det.retryAfterSeconds || 30);
      }
    }
    setDeletedZalo(null);
    setError(err instanceof Error ? err.message : fallbackMsg);
  };

  const handleSendCode = async () => {
    setError('');
    setDeletedZalo(null);
    if (!isValidEmail(email)) {
      setError('Email không đúng cú pháp (ví dụ: ten@gmail.com).');
      return;
    }

    if (sendCount >= 5) {
      setCooldown(30);
      setError('Bạn đã gửi mã 5 lần liên tiếp. Vui lòng chờ 30 giây để gửi tiếp.');
      return;
    }

    setSendingCode(true);
    try {
      const res = await apiRequest<{
        message: string;
        sentViaEmail?: boolean;
        devCode?: string;
      }>('/auth/send-register-code', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          full_name: fullName.trim() || undefined,
        }),
      });

      setSendCount((prev) => prev + 1);
      if (res.devCode) {
        addToast('info', `Mã xác nhận (dev): ${res.devCode}`);
      } else {
        addToast('success', 'Đã gửi mã xác nhận về email của bạn!');
      }
    } catch (err) {
      handleAuthError(err, 'Không thể gửi mã xác nhận.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setDeletedZalo(null);

    if (!isValidEmail(email)) {
      setError('Email không đúng cú pháp (ví dụ: ten@gmail.com).');
      return;
    }
    if (!/^\d{6}$/.test(verificationCode)) {
      setError('Mã xác nhận email chỉ gồm 6 chữ số.');
      return;
    }
    if (!isStrongPassword(password)) {
      setError(STRONG_PASSWORD_ERROR);
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email: email.trim(),
          verification_code: verificationCode.trim(),
          password,
          confirmPassword,
        }),
      });
      addToast('success', 'Đăng ký tài khoản thành công! Vui lòng đăng nhập.');
      navigate('/login', { replace: true });
    } catch (err) {
      handleAuthError(err, 'Đăng ký thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const passwordsMismatch = Boolean(confirmPassword && password !== confirmPassword);

  return (
    <div>
      <h1 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">Tạo tài khoản</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500 dark:text-slate-400">
        Bắt đầu quản lý lịch trình cá nhân miễn phí
      </p>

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
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Họ và tên</label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
            <UserIcon className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn An"
              className="w-full bg-transparent text-sm outline-none dark:text-white"
            />
          </div>
        </div>

        {/* Email with Send Code button beside it */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Email</label>
          <div className="flex items-stretch gap-2">
            <div className="flex flex-1 items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
              <Mail className="h-4 w-4 shrink-0 text-slate-400" />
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
              type="button"
              disabled={sendingCode || cooldown > 0}
              onClick={() => void handleSendCode()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-violet-100 px-3.5 text-xs font-bold text-violet-700 transition hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-violet-950/60 dark:text-violet-300"
            >
              <Send className="h-3.5 w-3.5" />
              {sendingCode ? 'Đang gửi...' : cooldown > 0 ? `${cooldown}s` : 'Gửi mã'}
            </button>
          </div>
        </div>

        {/* Email verification code input directly below Email */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Mã xác nhận email
          </label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
            <KeyRound className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              required
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập mã 6 số từ email"
              className="w-full bg-transparent text-sm font-semibold tracking-wider outline-none dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Mật khẩu</label>
          <PasswordInput
            showStrength
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự (hoa, thường, số, ký hiệu)"
          />
        </div>

        {/* Confirm Password */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Xác nhận mật khẩu
          </label>
          <PasswordInput
            hasError={passwordsMismatch}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu"
          />
          {passwordsMismatch && (
            <p className="mt-1 text-[11px] font-medium text-rose-600">Mật khẩu xác nhận không khớp.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading || passwordsMismatch}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
        >
          {loading ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
        Đã có tài khoản?{' '}
        <Link to="/login" className="font-bold text-violet-600 hover:underline">
          Đăng nhập
        </Link>
      </p>
    </div>
  );
}
