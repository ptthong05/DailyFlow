import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { apiRequest, ApiError } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { PasswordInput } from '../../components/PasswordInput';
import { isValidEmail } from '../../utils/validation';
import type { User } from '../../types';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleClientId, setGoogleClientId] = useState(
    ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '')
  );
  const [error, setError] = useState('');
  const [deletedZalo, setDeletedZalo] = useState<{ phone: string; url: string } | null>(null);
  const { setAuth } = useAuthStore();
  const { addToast } = useUiStore();
  const navigate = useNavigate();

  useEffect(() => {
    apiRequest<{ clientId: string | null }>('/auth/google-config')
      .then((res) => {
        if (res.clientId) {
          setGoogleClientId(res.clientId.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
        }
      })
      .catch(() => {});
  }, []);

  const handleAuthError = (err: unknown, fallbackMsg: string) => {
    if (err instanceof ApiError) {
      const det = err.details as { code?: string; zaloPhone?: string; zaloUrl?: string } | undefined;
      if (det?.code === 'ACCOUNT_DELETED') {
        setDeletedZalo({
          phone: det.zaloPhone || '0932525650',
          url: det.zaloUrl || 'https://zalo.me/0932525650',
        });
        setError('');
        return;
      }
    }
    setDeletedZalo(null);
    setError(err instanceof Error ? err.message : fallbackMsg);
  };

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    setLoading(true);
    setError('');
    setDeletedZalo(null);
    try {
      const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      setAuth(res.user, res.accessToken, res.refreshToken);
      addToast('success', `Chào mừng ${res.user.full_name} quay trở lại!`);
      navigate(res.user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard', { replace: true });
    } catch (err) {
      handleAuthError(err, 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setError('Email không đúng cú pháp (ví dụ: ten@gmail.com).');
      return;
    }
    void performLogin(email.trim(), password);
  };

  const handleGoogleLogin = () => {
    setError('');
    setDeletedZalo(null);
    if (!googleClientId) {
      setError(
        'Chưa cấu hình Google Client ID. Admin cần thêm Google Client ID tại mục Cấu hình Email & Google hoặc backend/.env (GOOGLE_CLIENT_ID).'
      );
      return;
    }
    const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
    if (!initTokenClient) {
      setError('Không thể tải thư viện Google Sign-In. Vui lòng kiểm tra kết nối mạng và thử lại.');
      return;
    }

    setGoogleLoading(true);
    try {
      const client = initTokenClient({
        client_id: googleClientId,
        scope: 'email profile openid',
        callback: async (tokenResp) => {
          if (tokenResp.error || !tokenResp.access_token) {
            setGoogleLoading(false);
            if (tokenResp.error && tokenResp.error !== 'popup_closed_by_user') {
              setError('Đăng nhập Google không thành công. Vui lòng thử lại.');
            }
            return;
          }
          try {
            const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>('/auth/google', {
              method: 'POST',
              body: JSON.stringify({ accessToken: tokenResp.access_token }),
            });
            setAuth(res.user, res.accessToken, res.refreshToken);
            addToast('success', `Chào mừng ${res.user.full_name} quay trở lại!`);
            navigate(res.user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard', { replace: true });
          } catch (err) {
            handleAuthError(err, 'Xác thực Google thất bại.');
          } finally {
            setGoogleLoading(false);
          }
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch {
      setGoogleLoading(false);
      setError('Không thể mở cửa sổ đăng nhập Google.');
    }
  };

  return (
    <div>
      <h1 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">Đăng nhập DailyFlow</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500 dark:text-slate-400">
        Quản lý lịch trình cá nhân và nhắc nhở thông minh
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
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Email</label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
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
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Mật khẩu</label>
            <Link to="/forgot-password" className="text-xs font-semibold text-violet-600 hover:underline">
              Quên mật khẩu?
            </Link>
          </div>
          <PasswordInput
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
        >
          {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>

      {/* Quick Google Sign-In */}
      <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
        <p className="mb-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Hoặc đăng nhập nhanh
        </p>
        <button
          type="button"
          disabled={loading || googleLoading}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.77 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.91 6.16-4.91z"
            />
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#34A853"
              d="M12 23c3.24 0 5.95-1.07 7.94-2.91l-3.71-2.88c-1.08.72-2.45 1.15-4.23 1.15-2.86 0-5.29-2.31-6.16-4.91H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
          </svg>
          {googleLoading ? 'Đang kết nối Google...' : 'Đăng nhập nhanh với Google'}
        </button>
      </div>

      <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
        Chưa có tài khoản?{' '}
        <Link to="/register" className="font-bold text-violet-600 hover:underline">
          Đăng ký ngay
        </Link>
      </p>
    </div>
  );
}
