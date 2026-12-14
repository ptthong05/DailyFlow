import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { PasswordInput } from '../../components/PasswordInput';
import { isStrongPassword, STRONG_PASSWORD_ERROR } from '../../utils/validation';
import type { User } from '../../types';

export function SetupPasswordPage() {
  const { user, updateUser } = useAuthStore();
  const { addToast } = useUiStore();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!user.needs_password_setup) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard'} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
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
      const res = await apiRequest<{ user: User; message: string }>('/auth/setup-password', {
        method: 'POST',
        body: JSON.stringify({ password, confirmPassword }),
      });
      updateUser(res.user);
      addToast('success', 'Đã tạo mật khẩu tài khoản thành công!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thiết lập mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">Tạo mật khẩu đăng nhập</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500 dark:text-slate-400">
        Vui lòng tạo mật khẩu cho tài khoản Google trước khi vào DailyFlow
      </p>

      {error && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Email Google đã liên kết
          </label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-100/90 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/60">
            <Mail className="h-4 w-4 text-slate-400" />
            <input
              type="email"
              value={user.email}
              disabled
              readOnly
              className="w-full cursor-not-allowed bg-transparent text-sm font-medium text-slate-500 outline-none dark:text-slate-400"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Mật khẩu mới</label>
          <PasswordInput
            showStrength
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự (hoa, thường, số, ký hiệu)"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Xác nhận mật khẩu
          </label>
          <PasswordInput
            hasError={Boolean(confirmPassword && password !== confirmPassword)}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu"
          />
          {confirmPassword && password !== confirmPassword && (
            <p className="mt-1 text-[11px] font-medium text-rose-600">Mật khẩu xác nhận chưa khớp.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
        >
          <CheckCircle2 className="h-4 w-4" />
          {loading ? 'Đang lưu mật khẩu...' : 'Xác nhận & Vào ứng dụng'}
        </button>
      </form>
    </div>
  );
}
