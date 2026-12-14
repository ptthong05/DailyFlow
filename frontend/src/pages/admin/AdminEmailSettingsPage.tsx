import React, { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Eye, EyeOff, KeyRound, Mail, Save, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

export function AdminEmailSettingsPage() {
  const [senderEmail, setSenderEmail] = useState('ptthong.www@gmail.com');
  const [appPassword, setAppPassword] = useState('');
  const [showAppPassword, setShowAppPassword] = useState(false);
  const [hasAppPassword, setHasAppPassword] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [savingMailCfg, setSavingMailCfg] = useState(false);
  const [testingMail, setTestingMail] = useState(false);
  const { addToast } = useUiStore();

  useEffect(() => {
    apiRequest<{ senderEmail: string; hasAppPassword: boolean; googleClientId: string }>('/admin/mail-settings')
      .then((res) => {
        setSenderEmail(res.senderEmail || 'ptthong.www@gmail.com');
        setHasAppPassword(Boolean(res.hasAppPassword));
        setGoogleClientId(res.googleClientId || '');
      })
      .catch(() => {});
  }, []);

  const handleSaveMailSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderEmail.trim()) return;
    setSavingMailCfg(true);
    try {
      const res = await apiRequest<{
        message: string;
        senderEmail: string;
        hasAppPassword: boolean;
        googleClientId: string;
      }>('/admin/mail-settings', {
        method: 'PUT',
        body: JSON.stringify({
          senderEmail: senderEmail.trim(),
          appPassword: appPassword.trim() || undefined,
          googleClientId: googleClientId.trim(),
        }),
      });
      setSenderEmail(res.senderEmail);
      setHasAppPassword(res.hasAppPassword);
      setGoogleClientId(res.googleClientId || '');
      setAppPassword('');
      addToast('success', res.message);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể lưu cấu hình email.');
    } finally {
      setSavingMailCfg(false);
    }
  };

  const handleTestMailSettings = async () => {
    setTestingMail(true);
    try {
      const res = await apiRequest<{ message: string }>('/admin/mail-settings/test', {
        method: 'POST',
        body: JSON.stringify({ targetEmail: senderEmail.trim() }),
      });
      addToast('success', res.message);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Gửi email thử thất bại.');
    } finally {
      setTestingMail(false);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Cấu hình Email &amp; Google</h2>
        <p className="text-xs text-slate-500">
          Thiết lập tài khoản Gmail gửi mã OTP đăng ký / quên mật khẩu và Google Client ID cho đăng nhập nhanh
        </p>
      </div>

      {/* Config Card */}
      <form onSubmit={handleSaveMailSettings} className="df-glass-card space-y-4 rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <Mail className="h-4 w-4 text-violet-600" /> Cấu hình Email gửi mã xác nhận &amp; Quên mật khẩu
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              hasAppPassword ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {hasAppPassword ? 'Đã cấu hình App Password' : 'Chưa có App Password'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Email gửi mã (Gmail) *
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
              <Mail className="h-4 w-4 text-slate-400" />
              <input
                type="email"
                required
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="ptthong.www@gmail.com"
                className="w-full bg-transparent text-xs font-medium outline-none dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Mật khẩu ứng dụng Gmail {hasAppPassword ? '(để trống nếu giữ nguyên)' : '(16 ký tự)'}
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:border-slate-700 dark:bg-slate-800">
              <KeyRound className="h-4 w-4 text-slate-400" />
              <input
                type={showAppPassword ? 'text' : 'password'}
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder={hasAppPassword ? '••••••••••••••••' : 'Nhập App Password 16 ký tự'}
                className="w-full bg-transparent text-xs outline-none dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowAppPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showAppPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="shrink-0 rounded p-0.5 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showAppPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Google Client ID (cho nút Đăng nhập nhanh với Google)
          </label>
          <input
            type="text"
            value={googleClientId}
            onChange={(e) => setGoogleClientId(e.target.value)}
            placeholder="xxxx-xxxx.apps.googleusercontent.com"
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">
            Hệ thống dùng email này để gửi OTP đăng ký và email đặt lại mật khẩu cho người dùng.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingMail}
              onClick={() => void handleTestMailSettings()}
              className="rounded-2xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-60 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300"
            >
              {testingMail ? 'Đang gửi thử...' : 'Gửi mail thử'}
            </button>
            <button
              type="submit"
              disabled={savingMailCfg}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" /> {savingMailCfg ? 'Đang lưu...' : 'Lưu cấu hình'}
            </button>
          </div>
        </div>
      </form>

      {/* Guides Card with Direct Links */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Guide 1: Gmail App Password */}
        <div className="df-glass-card space-y-3 rounded-3xl p-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <BookOpen className="h-4 w-4 text-violet-600" /> Hướng dẫn lấy Mật khẩu ứng dụng Gmail
          </div>
          <ol className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Truy cập{' '}
              <a
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-violet-600 underline hover:text-violet-700"
              >
                Bảo mật tài khoản Google <ExternalLink className="h-3 w-3" />
              </a>{' '}
              và bật <strong>Xác minh 2 bước (2-Step Verification)</strong> cho Gmail gửi tin.
            </li>
            <li>
              2. Mở trang{' '}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-violet-600 underline hover:text-violet-700"
              >
                Mật khẩu ứng dụng (App Passwords) <ExternalLink className="h-3 w-3" />
              </a>
              .
            </li>
            <li>
              3. Nhập tên ứng dụng là <code className="rounded bg-violet-100 px-1.5 py-0.5 font-bold text-violet-700">DailyFlow</code> → bấm <strong>Tạo (Create)</strong>.
            </li>
            <li>
              4. Copy dãy <strong>16 ký tự</strong> hiện ra, dán vào ô <strong>Mật khẩu ứng dụng Gmail</strong> ở trên và bấm <strong>Lưu cấu hình</strong> (sau đó có thể bấm <strong>Gửi mail thử</strong> để kiểm tra).
            </li>
          </ol>
        </div>

        {/* Guide 2: Google Client ID */}
        <div className="df-glass-card space-y-3 rounded-3xl p-5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-indigo-600" /> Hướng dẫn lấy Google Client ID
          </div>
          <ol className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Truy cập{' '}
              <a
                href="https://console.cloud.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-violet-600 underline hover:text-violet-700"
              >
                Google Cloud Console <ExternalLink className="h-3 w-3" />
              </a>{' '}
              → chọn hoặc tạo Project mới (ví dụ <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold dark:bg-slate-800">DailyFlow</code>).
            </li>
            <li>
              2. Vào{' '}
              <a
                href="https://console.cloud.google.com/auth/overview"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-violet-600 underline hover:text-violet-700"
              >
                Google Auth Platform (OAuth) <ExternalLink className="h-3 w-3" />
              </a>{' '}
              → mục <strong>Audience</strong> chọn <strong>External</strong> và thêm Gmail test (hoặc bấm <strong>Publish app</strong>).
            </li>
            <li>
              3. Vào mục{' '}
              <a
                href="https://console.cloud.google.com/auth/clients"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-violet-600 underline hover:text-violet-700"
              >
                Clients / Credentials <ExternalLink className="h-3 w-3" />
              </a>{' '}
              → <strong>Create client</strong> → chọn loại <strong>Web application</strong>.
            </li>
            <li>
              4. Tại <strong>Authorized JavaScript origins</strong> thêm <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold dark:bg-slate-800">http://localhost:5173</code> (và link Vercel nếu đã deploy) → bấm <strong>Create</strong>, copy <strong>Client ID</strong> dán vào ô trên rồi bấm <strong>Lưu cấu hình</strong>.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
