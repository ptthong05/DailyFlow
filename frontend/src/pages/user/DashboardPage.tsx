import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Check, ChevronRight, Flame, Plus, AlertTriangle, Target } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { UserAvatar } from '../../components/UserAvatar';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import type { ScheduleOccurrence } from '../../types';

interface TodayResponse {
  date: string;
  summary: {
    total: number;
    completed: number;
    pending: number;
    overdue: number;
    completionRate: number;
  };
  occurrences: ScheduleOccurrence[];
}

const WEEK_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Chào buổi sáng! 👋';
  if (h < 18) return 'Chào buổi chiều! ☀️';
  return 'Chào buổi tối! 🌙';
}

export function DashboardPage() {
  const { user } = useAuthStore();
  const { selectedDate, setSelectedDate, openCreateModal, refreshTick, triggerRefresh, addToast } = useUiStore();
  const navigate = useNavigate();
  const [data, setData] = useState<TodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const lastLoadedDateRef = useRef<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [habits, setHabits] = useState<Array<{ id: string; name: string; habit_time?: string; streak: number; logs: Array<{ log_date: string }> }>>([]);
  const [goals, setGoals] = useState<Array<{ id: string; title: string; period_type: string; current_value: number; target_value: number; unit: string; status: string }>>([]);

  const weekDays = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    const dayOfWeek = base.getDay(); // 0=Sun..6=Sat
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(base);
    monday.setDate(base.getDate() + mondayOffset);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        iso,
        label: WEEK_LABELS[d.getDay()],
        dayNum: d.getDate(),
      };
    });
  }, [selectedDate]);

  useEffect(() => {
    if (lastLoadedDateRef.current !== selectedDate) {
      setLoading(true);
    }
    Promise.all([
      apiRequest<TodayResponse>(`/schedules/today?date=${selectedDate}`),
      apiRequest<{ unreadCount: number }>('/notifications'),
      apiRequest<{ habits: Array<{ id: string; name: string; habit_time?: string; streak: number; logs: Array<{ log_date: string }> }> }>('/habits'),
      apiRequest<{ goals: Array<{ id: string; title: string; period_type: string; current_value: number; target_value: number; unit: string; status: string }> }>('/goals'),
    ])
      .then(([todayRes, notifRes, habitRes, goalRes]) => {
        lastLoadedDateRef.current = selectedDate;
        setData(todayRes);
        setUnreadCount(notifRes.unreadCount);
        setHabits(habitRes.habits || []);
        setGoals(goalRes.goals || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedDate, refreshTick]);

  const nowLocal = new Date();
  const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  const toLocalDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const quickCheckInHabit = async (habitId: string) => {
    try {
      await apiRequest(`/habits/${habitId}/check-in`, { method: 'POST', body: JSON.stringify({ date: todayStr }) });
      triggerRefresh();
      addToast('success', 'Đã hoàn thành thói quen hôm nay!');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể ghi nhận thói quen.');
    }
  };

  const toggleComplete = async (occ: ScheduleOccurrence) => {
    const nextStatus = occ.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    const occDateStr = toLocalDateStr(new Date(occ.start_at));
    if (nextStatus === 'COMPLETED' && occDateStr > todayStr) {
      addToast('error', 'Chưa đến ngày thực hiện — không thể đánh dấu hoàn thành trước ngày!');
      return;
    }
    try {
      await apiRequest(`/occurrences/${occ.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      triggerRefresh();
      addToast(
        'success',
        nextStatus === 'COMPLETED' ? `Đã hoàn thành "${occ.title}"!` : `Đã khôi phục "${occ.title}"`
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    }
  };

  const summary = data?.summary || { total: 0, completed: 0, pending: 0, overdue: 0, completionRate: 0 };
  const occurrences = data?.occurrences || [];
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (summary.completionRate / 100) * circumference;

  return (
    <div className="space-y-5">
      {/* Mobile Header matching Screenshot 2 */}
      <div className="flex items-center justify-between lg:hidden">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="DailyFlow" className="h-9 w-9 rounded-xl shadow-sm" />
          <div>
            <p className="text-base font-extrabold leading-tight text-slate-900 dark:text-white">DailyFlow</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Lịch trình mỗi ngày</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/notifications"
            className="relative rounded-full bg-white p-2 text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-200"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-600" />}
          </Link>
          <Link
            to="/settings"
            className="rounded-full focus:outline-none"
          >
            <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} fallback="U" className="h-9 w-9 text-sm" />
          </Link>
        </div>
      </div>

      {/* Greeting Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-violet-100/80 via-purple-50 to-indigo-50 p-5 dark:from-violet-950/50 dark:via-slate-900 dark:to-indigo-950/40">
        <div className="relative z-10 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">{getGreeting()}</h1>
            <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
              Hôm nay bạn có <span className="font-bold text-violet-700 dark:text-violet-300">{summary.total}</span> công việc
            </p>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <Link
              to="/notifications"
              className="relative rounded-2xl bg-white/90 p-2.5 text-slate-600 shadow-sm hover:bg-white dark:bg-slate-800 dark:text-slate-200"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500" />}
            </Link>
          </div>
        </div>
        {/* Subtle decorative hill illustration matching Screenshot 2 */}
        <svg
          className="pointer-events-none absolute -bottom-2 right-4 h-20 w-36 opacity-35"
          viewBox="0 0 160 80"
          fill="none"
        >
          <circle cx="115" cy="24" r="14" fill="#FDE68A" />
          <path d="M10 80L60 32L105 70L135 45L160 80H10Z" fill="#A78BFA" />
        </svg>
      </div>

      {/* 7-Day Horizontal Date Strip matching Screenshot 2 */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
        {weekDays.map((d) => {
          const active = d.iso === selectedDate;
          return (
            <button
              key={d.iso}
              onClick={() => setSelectedDate(d.iso)}
              className={`flex flex-col items-center rounded-2xl py-2.5 transition ${
                active
                  ? 'bg-gradient-to-b from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/25'
                  : 'bg-white/80 text-slate-600 hover:bg-violet-50 dark:bg-slate-900/80 dark:text-slate-300'
              }`}
            >
              <span className={`text-[11px] font-semibold ${active ? 'text-violet-100' : 'text-slate-400'}`}>
                {d.label}
              </span>
              <span className="mt-0.5 text-base font-extrabold">{d.dayNum}</span>
            </button>
          );
        })}
      </div>

      {/* Today Progress Card with Circular Ring matching Screenshot 2 */}
      <button
        onClick={() => navigate('/statistics')}
        className="df-glass-card flex w-full items-center justify-between rounded-3xl p-4 text-left transition hover:shadow-md sm:p-5"
      >
        <div className="flex items-center gap-4">
          <div className="relative flex h-20 w-20 items-center justify-center">
            <svg className="-rotate-90 h-20 w-20" viewBox="0 0 80 80">
              <circle
                cx="40"
                cy="40"
                r={radius}
                stroke="currentColor"
                strokeWidth="7"
                fill="none"
                className="text-violet-100 dark:text-slate-800"
              />
              <circle
                cx="40"
                cy="40"
                r={radius}
                stroke="#7C3AED"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute text-base font-extrabold text-slate-900 dark:text-white">
              {summary.completionRate}%
            </span>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Tiến độ hôm nay</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {summary.completed}/{summary.total} công việc
            </p>
            {summary.overdue > 0 && (
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                <AlertTriangle className="h-3 w-3" /> {summary.overdue} quá hạn
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-slate-400" />
      </button>

      {/* Today's Timeline List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Lịch trình hôm nay</h2>
          <button
            onClick={() => openCreateModal({ date: selectedDate })}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-white/70 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : occurrences.length === 0 ? (
          <div className="df-glass-card rounded-3xl p-8 text-center">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Chưa có công việc nào trong ngày này.
            </p>
            <button
              onClick={() => openCreateModal({ date: selectedDate })}
              className="mt-3 rounded-2xl bg-violet-100 px-4 py-2 text-xs font-bold text-violet-700 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-300"
            >
              + Tạo lịch trình đầu tiên
            </button>
          </div>
        ) : (
          <div className="relative space-y-3 pl-1">
            {occurrences.map((occ) => {
              const isDone = occ.status === 'COMPLETED';
              const isOverdue = occ.status === 'OVERDUE';
              const isFuture = toLocalDateStr(new Date(occ.start_at)) > todayStr;
              return (
                <div key={occ.id} className="flex items-center gap-3">
                  <div className="w-14 shrink-0 text-xs font-semibold text-slate-400">
                    {occ.all_day ? (
                      'Cả ngày'
                    ) : (
                      <div className="leading-tight">
                        <div>{formatTime(occ.start_at)}</div>
                        {occ.end_at && <div className="text-[10px] font-medium text-slate-400/80">{formatTime(occ.end_at)}</div>}
                      </div>
                    )}
                  </div>

                  <div className="relative flex items-center">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isDone ? 'bg-emerald-500' : isOverdue ? 'bg-rose-500' : 'bg-violet-400'
                      }`}
                    />
                  </div>

                  <div
                    className={`flex flex-1 items-center justify-between rounded-2xl px-4 py-3.5 transition ${
                      isDone
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/35'
                        : isOverdue
                          ? 'bg-rose-50/90 dark:bg-rose-950/35'
                          : 'bg-white/90 shadow-sm dark:bg-slate-900/90'
                    }`}
                    style={{
                      borderLeft: !isDone ? `4px solid ${occ.category_color || '#8B5CF6'}` : undefined,
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <button
                        onClick={() => void toggleComplete(occ)}
                        aria-label="Đánh dấu hoàn thành"
                        title={isFuture ? 'Chưa đến ngày thực hiện' : 'Đánh dấu hoàn thành'}
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ${
                          isDone
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : isFuture
                              ? 'cursor-not-allowed border-slate-300 opacity-45'
                              : 'border-violet-400 hover:border-violet-600'
                        }`}
                      >
                        {isDone && <Check className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        onClick={() => openCreateModal({ occurrence: occ })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className={`truncate text-sm font-semibold ${
                            isDone
                              ? 'text-slate-600 line-through dark:text-slate-400'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {occ.title}
                        </p>
                        {(occ.category_name || occ.location) && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">
                            {occ.category_name}
                            {occ.category_name && occ.location ? ' • ' : ''}
                            {occ.location}
                          </p>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Habits & Goals Cards (Visible on Mobile & Desktop) */}
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Thói quen hôm nay */}
        <div className="df-glass-card rounded-3xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <Flame className="h-4 w-4 text-amber-500" /> Thói quen hôm nay
            </h3>
            <Link to="/habits" className="text-xs font-bold text-violet-600 hover:underline">
              Xem tất cả →
            </Link>
          </div>
          {habits.length === 0 ? (
            <Link to="/habits" className="block rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
              + Thêm thói quen hàng ngày
            </Link>
          ) : (
            <div className="space-y-2">
              {habits.slice(0, 3).map((h) => {
                const done = h.logs.some((l) => l.log_date === todayStr);
                return (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-2xl bg-white/80 px-3 py-2 dark:bg-slate-800/80"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">{h.name}</p>
                      <p className="text-[10px] text-slate-400">
                        {h.habit_time || '08:00'} • Hàng ngày • Chuỗi {h.streak} ngày
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={done}
                      onClick={() => void quickCheckInHabit(h.id)}
                      className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                        done ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-600 text-white'
                      }`}
                    >
                      {done ? '✓ Đã hoàn thành' : 'Đã hoàn thành'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mục tiêu Tuần / Tháng / Năm */}
        <div className="df-glass-card rounded-3xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <Target className="h-4 w-4 text-violet-600" /> Mục tiêu (Tuần/Tháng/Năm)
            </h3>
            <Link to="/goals" className="text-xs font-bold text-violet-600 hover:underline">
              Chi tiết →
            </Link>
          </div>
          {goals.length === 0 ? (
            <Link to="/goals" className="block rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
              + Đặt mục tiêu tuần, tháng, năm
            </Link>
          ) : (
            <div className="space-y-2.5">
              {goals.slice(0, 3).map((g) => {
                const pct = Math.min(100, Math.round((g.current_value / Math.max(1, g.target_value)) * 100));
                const periodLabel = g.period_type === 'WEEKLY' ? 'Tuần' : g.period_type === 'MONTHLY' ? 'Tháng' : 'Năm';
                return (
                  <Link key={g.id} to="/goals" className="block rounded-2xl bg-white/80 p-2.5 dark:bg-slate-800/80">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-bold text-slate-800 dark:text-slate-100">{g.title}</span>
                      <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                        {periodLabel}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                        <div className="h-full rounded-full bg-violet-600" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {g.current_value}/{g.target_value}p ({pct}%)
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
