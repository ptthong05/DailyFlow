import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import { PasswordInput } from '../../components/PasswordInput';
import { isStrongPassword, STRONG_PASSWORD_ERROR } from '../../utils/validation';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { addToast } = useUiStore();
  const navigate = useNavigate();

  const passwordsMismatch = Boolean(confirmPassword && newPassword !== confirmPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
      return;
    }
    if (!isStrongPassword(newPassword)) {
      setError(STRONG_PASSWORD_ERROR);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword, confirmPassword }),
      });
      addToast('success', 'Đặt lại mật khẩu thành công!');
      navigate('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">Đặt lại mật khẩu</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500 dark:text-slate-400">
        Nhập mật khẩu mới cho tài khoản của bạn
      </p>

      {!token && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu gửi lại email.
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Mật khẩu mới</label>
          <PasswordInput
            showStrength
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự (hoa, thường, số, ký hiệu)"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Xác nhận mật khẩu
          </label>
          <PasswordInput
            hasError={passwordsMismatch}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu mới"
          />
          {passwordsMismatch && (
            <p className="mt-1 text-[11px] font-medium text-rose-600">Mật khẩu xác nhận không khớp.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading || !token || passwordsMismatch}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
        >
          {loading ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
        </button>
      </form>
      <p className="mt-5 text-center text-xs text-slate-500">
        <Link to="/login" className="font-bold text-violet-600 hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}
