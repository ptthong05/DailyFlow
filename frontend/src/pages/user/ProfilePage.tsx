import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, LogOut, Mail, Save, Trash2, User as UserIcon, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { EditableAvatarHeader } from '../../components/UserAvatar';
import { PasswordInput } from '../../components/PasswordInput';
import { isStrongPassword, STRONG_PASSWORD_ERROR } from '../../utils/validation';
import type { User } from '../../types';

export function ProfilePage() {
  const { user, updateUser, refreshProfile, logout } = useAuthStore();
  const { addToast } = useUiStore();
  const navigate = useNavigate();

  useEffect(() => {
    void refreshProfile();
  }, []);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (user?.full_name) {
      setFullName(user.full_name);
    }
  }, [user?.full_name]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const isGoogleWithoutPassword = user?.has_password === false;

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      addToast('error', 'Họ và tên tối thiểu 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ profile: User }>('/profile', {
        method: 'PUT',
        body: JSON.stringify({ full_name: fullName.trim() }),
      });
      updateUser(res.profile);
      addToast('success', 'Đã cập nhật thông tin tài khoản.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStrongPassword(newPassword)) {
      addToast('error', STRONG_PASSWORD_ERROR);
      return;
    }
    if (newPassword !== confirmPassword) {
      addToast('error', 'Mật khẩu xác nhận không khớp.');
      return;
    }

    setChangingPassword(true);
    try {
      if (isGoogleWithoutPassword) {
        const res = await apiRequest<{ message: string; user: User }>('/auth/setup-password', {
          method: 'POST',
          body: JSON.stringify({ password: newPassword, confirmPassword }),
        });
        updateUser(res.user);
        addToast('success', res.message || 'Tạo mật khẩu mới thành công.');
      } else {
        const res = await apiRequest<{ message: string }>('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        addToast('success', res.message || 'Đổi mật khẩu thành công.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật mật khẩu.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = deleteReason.trim();
    if (trimmed.length < 3) {
      addToast('error', 'Vui lòng nhập lý do xóa tài khoản (tối thiểu 3 ký tự).');
      return;
    }
    setDeletingAccount(true);
    try {
      await apiRequest('/profile', {
        method: 'DELETE',
        body: JSON.stringify({ reason: trimmed }),
      });
      await logout();
      setDeleteModalOpen(false);
      addToast('info', 'Tài khoản của bạn đã được xóa.');
      navigate('/login');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa tài khoản.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header with Back Button */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white text-slate-700 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-200"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Tài khoản &amp; Bảo mật</h1>
          <p className="text-xs text-slate-500">Quản lý thông tin cá nhân và mật khẩu đăng nhập</p>
        </div>
      </div>

      {/* User Info Card */}
      <form onSubmit={handleSaveProfile} className="df-glass-card space-y-4 rounded-3xl p-5">
        <EditableAvatarHeader fallback="U" sizeClass="h-14 w-14 text-xl" />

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
              className="w-full bg-transparent text-sm font-medium outline-none dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Email <span className="text-[11px] font-normal text-slate-400">(Không thể thay đổi)</span>
          </label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-100/90 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/60">
            <Mail className="h-4 w-4 text-slate-400" />
            <input
              type="email"
              value={user?.email || ''}
              disabled
              readOnly
              className="w-full cursor-not-allowed bg-transparent text-sm font-medium text-slate-500 outline-none dark:text-slate-400"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}
        </button>
      </form>

      {/* Password Card: Google users without password see 2 fields (Create New + Confirm); Registered users see all 3 fields */}
      <form onSubmit={handleChangePassword} className="df-glass-card space-y-4 rounded-3xl p-5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
          <KeyRound className="h-4 w-4 text-violet-600" />
          {isGoogleWithoutPassword ? 'Tạo mật khẩu mới' : 'Thay đổi mật khẩu'}
        </div>

        {!isGoogleWithoutPassword && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mật khẩu hiện tại
            </label>
            <PasswordInput
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Nhập mật khẩu hiện tại"
            />
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isGoogleWithoutPassword ? 'Tạo mật khẩu mới' : 'Mật khẩu mới'}
          </label>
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
            hasError={Boolean(confirmPassword && newPassword !== confirmPassword)}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu mới"
          />
        </div>

        <button
          type="submit"
          disabled={changingPassword}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" />{' '}
          {changingPassword
            ? 'Đang cập nhật...'
            : isGoogleWithoutPassword
              ? 'Xác nhận tạo mật khẩu'
              : 'Xác nhận đổi mật khẩu'}
        </button>
      </form>

      {/* Account Danger & Session Actions */}
      <div className="df-glass-card flex flex-wrap gap-3 rounded-3xl p-5">
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <LogOut className="h-4 w-4" /> Đăng xuất
        </button>
        <button
          type="button"
          onClick={() => {
            setDeleteReason('');
            setDeleteModalOpen(true);
          }}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <Trash2 className="h-4 w-4" /> Xóa tài khoản
        </button>
      </div>

      {/* Delete Account Confirmation Modal requiring reason */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleDeleteAccount}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Xác nhận xóa tài khoản</h3>
              <button type="button" onClick={() => setDeleteModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
              Tài khoản sau khi xóa sẽ bị khóa truy cập ngay lập tức và không thể đăng nhập lại. Vui lòng nhập lý do xóa tài khoản:
            </p>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Lý do xóa tài khoản *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Ví dụ: Không còn nhu cầu sử dụng, muốn chuyển tài khoản khác..."
              className="w-full rounded-2xl border border-slate-200 p-3 text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={deletingAccount || deleteReason.trim().length < 3}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingAccount ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
