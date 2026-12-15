import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  Copy,
  Download,
  Flame,
  MessageCircle,
  MessageSquare,
  Moon,
  Phone,
  Send,
  Sparkles,
  Target,
  Timer,
  Type,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { UserAvatar } from '../../components/UserAvatar';
import { mapDbFontSize, mapUiFontSizeToDb, useAuthStore, type FontSizeMode } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import type { IntegrationItem, ThemeMode, UserSettings } from '../../types';

export function SettingsPage() {
  const { user, theme, setTheme, fontSize, setFontSize } = useAuthStore();
  const { addToast, refreshTick } = useUiStore();
  const navigate = useNavigate();

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [telegramModalOpen, setTelegramModalOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [fontSizeModalOpen, setFontSizeModalOpen] = useState(false);
  const [dailySummaryModalOpen, setDailySummaryModalOpen] = useState(false);
  const [dailySummaryEnabled, setDailySummaryEnabled] = useState(false);
  const [dailySummaryTime, setDailySummaryTime] = useState('22:00');
  const [savingSummary, setSavingSummary] = useState(false);

  const [linkCode, setLinkCode] = useState('');
  const [botUsername, setBotUsername] = useState('DailyFlowRemind_bot');
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [channelConfigured, setChannelConfigured] = useState<{
    TELEGRAM: boolean;
    MESSENGER: boolean;
    ZALO: boolean;
  }>({ TELEGRAM: false, MESSENGER: false, ZALO: false });

  const loadData = async () => {
    try {
      const [sRes, iRes] = await Promise.all([
        apiRequest<{ settings: UserSettings }>('/settings'),
        apiRequest<{
          integrations: IntegrationItem[];
          botUsername: string;
          channelConfigured?: { TELEGRAM: boolean; MESSENGER: boolean; ZALO: boolean };
        }>('/integrations'),
      ]);
      setSettings(sRes.settings);
      setIntegrations(iRes.integrations);
      if (iRes.botUsername) setBotUsername(iRes.botUsername.replace(/^@+/, ''));
      if (iRes.channelConfigured) setChannelConfigured(iRes.channelConfigured);
      if (sRes.settings?.theme) setTheme(sRes.settings.theme);
      if (sRes.settings?.font_size) setFontSize(mapDbFontSize(sRes.settings.font_size));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadData();
  }, [refreshTick]);

  useEffect(() => {
    if (!telegramModalOpen) return;
    const timer = setInterval(() => {
      apiRequest<{ integrations: IntegrationItem[] }>('/integrations')
        .then((res) => {
          const tg = res.integrations.find((i) => i.provider === 'TELEGRAM' && i.status === 'CONNECTED');
          if (tg) {
            setIntegrations(res.integrations);
            setTelegramModalOpen(false);
            addToast('success', 'Kết nối Telegram thành công!');
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [telegramModalOpen]);

  useEffect(() => {
    if (!telegramModalOpen) return;
    const id = setInterval(() => {
      apiRequest<{ integrations: IntegrationItem[] }>('/integrations')
        .then((res) => {
          const connected = res.integrations.find((i) => i.provider === 'TELEGRAM' && i.status === 'CONNECTED');
          if (connected) {
            setIntegrations(res.integrations);
            setTelegramModalOpen(false);
            addToast('success', 'Đã liên kết Telegram thành công!');
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(id);
  }, [telegramModalOpen]);

  const telegramInteg = integrations.find((i) => i.provider === 'TELEGRAM' && i.status === 'CONNECTED');
  const messengerInteg = integrations.find((i) => i.provider === 'MESSENGER' && i.status === 'CONNECTED');
  const zaloInteg = integrations.find((i) => i.provider === 'ZALO' && i.status === 'CONNECTED');

  const handleUnlinkSimpleChannel = async (provider: 'MESSENGER' | 'ZALO') => {
    const path = provider === 'MESSENGER' ? '/integrations/messenger' : '/integrations/zalo';
    try {
      await apiRequest(path, { method: 'DELETE' });
      addToast('info', `Đã hủy liên kết ${provider === 'MESSENGER' ? 'Messenger' : 'Zalo'}.`);
      await loadData();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể hủy liên kết.');
    }
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    const prevTheme = theme;
    setTheme(nextTheme);
    setThemeModalOpen(false);
    try {
      await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({ theme: nextTheme }),
      });
      addToast('success', 'Đã cập nhật giao diện.');
    } catch {
      setTheme(prevTheme);
      addToast('error', 'Không thể lưu cài đặt giao diện.');
    }
  };

  const handleStartTelegramLink = async () => {
    try {
      const res = await apiRequest<{ linkCode: string; botUsername: string }>('/integrations/telegram/connect', {
        method: 'POST',
      });
      setLinkCode(res.linkCode);
      setVerifyCodeInput(res.linkCode);
      if (res.botUsername) setBotUsername(res.botUsername.replace(/^@+/, ''));
      setTelegramModalOpen(true);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể tạo mã liên kết.');
    }
  };

  const handleConfirmTelegramCode = async () => {
    try {
      await apiRequest('/integrations/telegram/verify-code', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCodeInput }),
      });
      addToast('success', 'Kết nối Telegram thành công!');
      setTelegramModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Mã liên kết không hợp lệ.');
    }
  };

  const handleTestTelegram = async () => {
    try {
      const res = await apiRequest<{ message: string }>('/integrations/telegram/test', { method: 'POST' });
      addToast('success', res.message);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Gửi thử thất bại.');
    }
  };

  const handleUnlinkTelegram = async () => {
    try {
      await apiRequest('/integrations/telegram', { method: 'DELETE' });
      addToast('info', 'Đã hủy liên kết Telegram.');
      await loadData();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể hủy liên kết Telegram.');
    }
  };

  const handleSaveDailySummary = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSummary(true);
    try {
      const res = await apiRequest<{ settings: UserSettings }>('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          daily_summary_enabled: dailySummaryEnabled,
          daily_summary_time: dailySummaryTime || '22:00',
        }),
      });
      setSettings(res.settings);
      setDailySummaryModalOpen(false);
      addToast(
        'success',
        dailySummaryEnabled
          ? `Đã cài thông báo tổng kết ngày lúc ${dailySummaryTime}.`
          : 'Đã tắt thông báo tổng kết ngày.'
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể lưu cài đặt thông báo ngày.');
    } finally {
      setSavingSummary(false);
    }
  };

  const handleFontSizeChange = async (next: FontSizeMode) => {
    const prev = fontSize;
    setFontSize(next);
    setFontSizeModalOpen(false);
    const label = next === 'SMALL' ? 'Nhỏ' : next === 'LARGE' ? 'Lớn' : 'Vừa';
    try {
      await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({ font_size: mapUiFontSizeToDb(next) }),
      });
      addToast('success', `Đã đổi cỡ chữ sang "${label}".`);
    } catch {
      setFontSize(prev);
      addToast('error', 'Không thể lưu cài đặt cỡ chữ.');
    }
  };

  const themeLabel = theme === 'DARK' ? 'Tối' : 'Sáng';
  const fontSizeLabel = fontSize === 'SMALL' ? 'Nhỏ' : fontSize === 'LARGE' ? 'Lớn' : 'Vừa';

  return (
    <div className="space-y-5">
      {/* Profile Card navigating to /profile */}
      <button
        onClick={() => navigate('/profile')}
        className="df-glass-card flex w-full items-center justify-between rounded-3xl p-4 text-left transition hover:shadow-md"
      >
        <div className="flex items-center gap-3.5">
          <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} fallback="U" className="h-14 w-14 text-xl" />
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{user?.full_name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-slate-400" />
      </button>

      {/* Group 1: Preferences */}
      <div className="df-glass-card divide-y divide-slate-100 rounded-3xl dark:divide-slate-800">
        <button
          onClick={() => setThemeModalOpen(true)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Moon className="h-5 w-5 text-slate-500" /> Giao diện
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            {themeLabel} <ChevronRight className="h-4 w-4 text-slate-400" />
          </span>
        </button>

        <button
          onClick={() => setFontSizeModalOpen(true)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Type className="h-5 w-5 text-slate-500" /> Cỡ chữ
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            {fontSizeLabel} <ChevronRight className="h-4 w-4 text-slate-400" />
          </span>
        </button>

        <button
          onClick={() => {
            setDailySummaryEnabled(Boolean(settings?.daily_summary_enabled));
            setDailySummaryTime(settings?.daily_summary_time || '22:00');
            setDailySummaryModalOpen(true);
          }}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Clock className="h-5 w-5 text-slate-500" /> Thông báo tổng kết ngày
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            {settings?.daily_summary_enabled ? (
              <span className="font-semibold text-violet-600 dark:text-violet-400">
                Lúc {settings.daily_summary_time || '22:00'}
              </span>
            ) : (
              'Tắt'
            )}
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </span>
        </button>
      </div>

      {/* Group 2: Kết nối & tích hợp matching Screenshot 2 */}
      <div>
        <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
          Kết nối &amp; tích hợp
        </h3>
        <div className="df-glass-card divide-y divide-slate-100 rounded-3xl dark:divide-slate-800">
          <div className="flex items-center justify-between px-4 py-3.5">
            <button
              onClick={() => (telegramInteg ? void handleTestTelegram() : void handleStartTelegramLink())}
              className="flex flex-1 items-center justify-between text-left"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <Send className="h-5 w-5 text-sky-500" /> Telegram
              </span>
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                {telegramInteg ? (
                  <span className="text-emerald-600">Đã kết nối</span>
                ) : (
                  <span className="text-slate-400">Chưa kết nối</span>
                )}
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </span>
            </button>
            {telegramInteg && (
              <button
                onClick={() => void handleUnlinkTelegram()}
                className="ml-2 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-100"
              >
                Ngắt
              </button>
            )}
          </div>

          <div className="flex items-center justify-between px-4 py-3.5">
            <button
              onClick={() => addToast('info', 'Tính năng kết nối Messenger sắp ra mắt!')}
              className="flex flex-1 items-center justify-between text-left"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <MessageCircle className="h-5 w-5 text-blue-600" /> Messenger
              </span>
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                {messengerInteg ? (
                  <span className="text-emerald-600">Đã kết nối</span>
                ) : (
                  <span className="text-slate-400">Chưa kết nối</span>
                )}
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </span>
            </button>
            {messengerInteg && (
              <button
                onClick={() => void handleUnlinkSimpleChannel('MESSENGER')}
                className="ml-2 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-100"
              >
                Ngắt
              </button>
            )}
          </div>

          <div className="flex items-center justify-between px-4 py-3.5">
            <button
              onClick={() => addToast('info', 'Tính năng kết nối Zalo sắp ra mắt!')}
              className="flex flex-1 items-center justify-between text-left"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <MessageSquare className="h-5 w-5 text-sky-600" /> Zalo
              </span>
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                {zaloInteg ? (
                  <span className="text-emerald-600">Đã kết nối</span>
                ) : (
                  <span className="text-slate-400">Chưa kết nối</span>
                )}
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </span>
            </button>
            {zaloInteg && (
              <button
                onClick={() => void handleUnlinkSimpleChannel('ZALO')}
                className="ml-2 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-100"
              >
                Ngắt
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Group: Thói quen & Mục tiêu & Tiện ích */}
      <div>
        <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
          Thói quen &amp; Mục tiêu
        </h3>
        <div className="df-glass-card divide-y divide-slate-100 rounded-3xl dark:divide-slate-800">
          <button
            onClick={() => navigate('/habits')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Flame className="h-5 w-5 text-amber-500" /> Theo dõi thói quen
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            onClick={() => navigate('/goals')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Target className="h-5 w-5 text-violet-600" /> Mục tiêu (Tuần / Tháng / Năm)
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            onClick={() => navigate('/focus')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Timer className="h-5 w-5 text-emerald-500" /> Focus Mode – Pomodoro
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            onClick={() => navigate('/assistant')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Sparkles className="h-5 w-5 text-violet-500" /> Trợ lý AI tạo lịch
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Group 3: Ứng dụng matching Screenshot 2 */}
      <div>
        <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Ứng dụng</h3>
        <div className="df-glass-card divide-y divide-slate-100 rounded-3xl dark:divide-slate-800">
          <button
            onClick={() => navigate('/install')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Download className="h-5 w-5 text-slate-500" /> Cài đặt ứng dụng (PWA)
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Group 4: Hỗ trợ */}
      <div>
        <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Hỗ trợ</h3>
        <div className="df-glass-card flex items-center justify-between rounded-3xl px-4 py-3.5">
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Phone className="h-5 w-5 text-sky-600" /> Liên hệ hỗ trợ
          </span>
          <div className="flex items-center gap-2.5">
            <a
              href="https://www.facebook.com/share/1AHwX5E1ej/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              title="Facebook"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1877F2] text-white shadow-sm transition hover:scale-105"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
              </svg>
            </a>
            <a
              href="https://zalo.me/0932525650"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Zalo"
              title="Zalo"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0068FF] text-white shadow-sm transition hover:scale-105"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
                <path
                  d="M12 3.5C6.8 3.5 2.5 7 2.5 11.4c0 2.4 1.3 4.6 3.3 6L4.8 21l3.6-1.7c1.1.3 2.3.5 3.6.5 5.2 0 9.5-3.5 9.5-8.4S17.2 3.5 12 3.5z"
                  fill="#FFFFFF"
                />
                <path
                  d="M8 8.2h8L8.8 15h7.4"
                  stroke="#0068FF"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>
      </div>

      {/* Theme Modal (Light & Dark only) */}
      {themeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Chọn giao diện</h3>
              <button onClick={() => setThemeModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2">
              {(
                [
                  { id: 'LIGHT', label: 'Sáng (Light Mode)' },
                  { id: 'DARK', label: 'Tối (Dark Mode)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => void handleThemeChange(opt.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold ${
                    (theme === 'DARK' ? 'DARK' : 'LIGHT') === opt.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Font Size Modal */}
      {fontSizeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Chọn cỡ chữ</h3>
              <button onClick={() => setFontSizeModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2">
              {(
                [
                  { id: 'SMALL', label: 'Nhỏ (14px)' },
                  { id: 'MEDIUM', label: 'Vừa (16px)' },
                  { id: 'LARGE', label: 'Lớn (18px)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => handleFontSizeChange(opt.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold ${
                    fontSize === opt.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Daily Summary Time Modal */}
      {dailySummaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSaveDailySummary(e)}
            className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-5 shadow-xl dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Thông báo tổng kết ngày</h3>
              <button type="button" onClick={() => setDailySummaryModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Bật gửi tổng kết hằng ngày
              </span>
              <input
                type="checkbox"
                checked={dailySummaryEnabled}
                onChange={(e) => setDailySummaryEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
            </label>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Giờ gửi thông báo tổng kết mỗi ngày
              </label>
              <input
                type="time"
                required
                disabled={!dailySummaryEnabled}
                value={dailySummaryTime}
                onChange={(e) => setDailySummaryTime(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-violet-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingSummary}
              className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-md hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
            >
              {savingSummary ? 'Đang lưu...' : 'Lưu cài đặt'}
            </button>
          </form>
        </div>
      )}

      {/* Telegram Connect Modal */}
      {telegramModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Kết nối Telegram Bot</h3>
              <button onClick={() => setTelegramModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>
                1. Mở <strong>Telegram trên điện thoại</strong>, tìm bot{' '}
                <strong className="text-violet-700 dark:text-violet-300">@{botUsername}</strong> và bấm <strong>Start</strong>.
              </li>
              <li className="flex flex-wrap items-center gap-1.5">
                <span>2. Gửi mã liên kết này cho bot:</span>
                <code className="rounded bg-violet-100 px-2 py-0.5 font-extrabold text-violet-700">{linkCode}</code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(linkCode);
                    addToast('info', `Đã copy mã ${linkCode}`);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
              </li>
            </ol>

            <div className="mt-4 space-y-2">
              <a
                href={`https://t.me/${botUsername}?start=${linkCode}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700"
              >
                <Send className="h-4 w-4" /> Mở @{botUsername} trên Telegram
              </a>

              {!channelConfigured.TELEGRAM && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value)}
                    placeholder="Mã liên kết"
                    className="flex-1 rounded-2xl border border-slate-200 px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    onClick={() => void handleConfirmTelegramCode()}
                    className="rounded-2xl bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-300"
                  >
                    Liên kết thử
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
