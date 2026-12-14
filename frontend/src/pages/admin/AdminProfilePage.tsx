import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Mail, Save, User as UserIcon } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import { EditableAvatarHeader } from '../../components/UserAvatar';
import { PasswordInput } from '../../components/PasswordInput';
import { isStrongPassword, STRONG_PASSWORD_ERROR } from '../../utils/validation';
import type { User } from '../../types';

export function AdminProfilePage() {
  const { user, updateUser, logout } = useAuthStore();
  const { addToast } = useUiStore();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || 'Admin');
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      addToast('error', 'Tên hiển thị tối thiểu 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ profile: User }>('/profile', {
        method: 'PUT',
        body: JSON.stringify({ full_name: fullName.trim() }),
      });
      updateUser(res.profile);
      addToast('success', 'Đã cập nhật hồ sơ quản trị viên.');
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
      const res = await apiRequest<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      addToast('success', res.message || 'Đổi mật khẩu thành công.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="max-w-lg space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Hồ sơ quản trị viên</h2>
        <p className="text-xs text-slate-500">Quản lý thông tin tài khoản và mật khẩu quản trị</p>
      </div>

      {/* Info Card */}
      <form onSubmit={handleSave} className="df-glass-card space-y-4 rounded-3xl p-5">
        <EditableAvatarHeader fallback="A" sizeClass="h-14 w-14 text-lg" />

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Email <span className="text-[11px] font-normal text-slate-400">(Không thể thay đổi)</span>
          </label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-100/90 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/60">
            <Mail className="h-4 w-4 text-slate-400" />
            <input
              type="email"
              disabled
              readOnly
              value={user?.email || ''}
              className="w-full cursor-not-allowed bg-transparent text-sm text-slate-500 outline-none dark:text-slate-400"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Tên hiển thị</label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
            <UserIcon className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full bg-transparent text-sm outline-none dark:text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}
        </button>
      </form>

      {/* Change Password Card */}
      <form onSubmit={handleChangePassword} className="df-glass-card space-y-4 rounded-3xl p-5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
          <KeyRound className="h-4 w-4 text-violet-600" /> Thay đổi mật khẩu
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Mật khẩu hiện tại
          </label>
          <PasswordInput
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Nhập mật khẩu hiện tại"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Mật khẩu mới</label>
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
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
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
          <KeyRound className="h-4 w-4" /> {changingPassword ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => void handleLogout()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <LogOut className="h-4 w-4" /> Đăng xuất
      </button>
    </div>
  );
}
