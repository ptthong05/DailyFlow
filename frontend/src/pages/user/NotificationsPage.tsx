import { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, Clock } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import type { NotificationItem } from '../../types';

interface ParsedDailySummary {
  greeting: string;
  total: number;
  completed: number;
  completionRate: number;
  incomplete: number;
  incompleteRate: number;
  incompleteItems: string[];
  footer: string;
}

function parseDailySummary(message: string): ParsedDailySummary | null {
  const totalMatch = message.match(/Tổng công việc:\s*(\d+)/);
  const completedMatch = message.match(/Hoàn thành:\s*(\d+)\s*\((\d+)%\)/);
  const incompleteMatch = message.match(/Chưa hoàn thành:\s*(\d+)\s*\((\d+)%\)/);
  if (!totalMatch || !completedMatch || !incompleteMatch) return null;

  const lines = message.split('\n').map((l) => l.trim());
  const greeting = lines[0] || '';
  const pinIdx = lines.findIndex((l) => l.includes('Công việc chưa hoàn thành'));
  const incompleteItems: string[] = [];
  let footer = '';

  if (pinIdx !== -1) {
    for (let i = pinIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      if (line.startsWith('• ')) {
        const itemText = line.slice(2).trim();
        if (!itemText.startsWith('Không có công việc')) {
          incompleteItems.push(itemText);
        }
      } else {
        footer = line;
      }
    }
  }

  return {
    greeting,
    total: Number(totalMatch[1]),
    completed: Number(completedMatch[1]),
    completionRate: Number(completedMatch[2]),
    incomplete: Number(incompleteMatch[1]),
    incompleteRate: Number(incompleteMatch[2]),
    incompleteItems,
    footer,
  };
}

interface ParsedGoalSummary {
  rangeLabel: string;
  goalTitle: string;
  pct: number;
  statusLabel: string;
  targetStr: string;
  actualStr: string;
  remainingStr: string;
}

function parseGoalSummary(message: string): ParsedGoalSummary | null {
  const pctMatch = message.match(/Tiến độ:\s*(\d+)%\s*\(([^)]+)\)/);
  const targetMatch = message.match(/Mục tiêu:\s*(.+)/g);
  const actualMatch = message.match(/Thực hiện:\s*(.+)/);
  const remMatch = message.match(/Còn thiếu:\s*(.+)/);
  if (!pctMatch || !targetMatch || !actualMatch || !remMatch) return null;

  const lines = message.split('\n').map((l) => l.trim());
  const rangeLabel = lines[0] || '';
  const goalLine = lines.find((l) => l.startsWith('📚 Mục tiêu:')) || '';
  const goalTitle = goalLine.replace('📚 Mục tiêu:', '').trim();
  const targetValueLine = lines.find((l) => l.startsWith('Mục tiêu:')) || '';
  const targetStr = targetValueLine.replace('Mục tiêu:', '').trim();

  return {
    rangeLabel,
    goalTitle,
    pct: Number(pctMatch[1]),
    statusLabel: pctMatch[2].trim(),
    targetStr,
    actualStr: actualMatch[1].trim(),
    remainingStr: remMatch[1].trim(),
  };
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const { triggerRefresh, addToast, refreshTick } = useUiStore();

  const load = () => {
    apiRequest<{ notifications: NotificationItem[] }>('/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'PATCH' });
      load();
      triggerRefresh();
      addToast('success', 'Đã đánh dấu tất cả là đã đọc.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể đánh dấu đã đọc.');
    }
  };

  const toggleRead = async (n: NotificationItem) => {
    try {
      await apiRequest(`/notifications/${n.id}/read`, {
        method: 'PATCH',
        body: JSON.stringify({ is_read: n.is_read === 0 }),
      });
      load();
      triggerRefresh();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật thông báo.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Trung tâm thông báo</h1>
        <button
          onClick={() => void markAllRead()}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-100 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-300"
        >
          <CheckCheck className="h-4 w-4" /> Đọc tất cả
        </button>
      </div>

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="df-glass-card rounded-3xl p-10 text-center text-sm text-slate-500">
            Chưa có thông báo nào.
          </div>
        ) : (
          notifications.map((n) => {
            const parsedGoal = n.title.startsWith('📊 BÁO CÁO MỤC TIÊU') ? parseGoalSummary(n.message) : null;
            if (parsedGoal) {
              const r = 56;
              const c = 2 * Math.PI * r;
              const offset = c - (parsedGoal.pct / 100) * c;
              return (
                <button
                  key={n.id}
                  onClick={() => void toggleRead(n)}
                  className={`df-glass-card w-full rounded-2xl p-5 text-left transition ${
                    n.is_read === 0 ? 'ring-2 ring-violet-400/50' : 'opacity-85'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">{n.title}</p>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {n.channel}
                      </span>
                      {n.is_read === 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-violet-600" />}
                    </div>
                  </div>

                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{parsedGoal.rangeLabel}</p>
                  <p className="mt-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
                    📚 Mục tiêu: {parsedGoal.goalTitle}
                  </p>

                  <div className="my-4 flex justify-center">
                    <div className="relative h-36 w-36">
                      <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
                        <circle cx="70" cy="70" r={r} fill="none" stroke="#FDA4AF" strokeWidth="14" />
                        <circle
                          cx="70"
                          cy="70"
                          r={r}
                          fill="none"
                          stroke="#22C55E"
                          strokeWidth="14"
                          strokeLinecap="round"
                          strokeDasharray={c}
                          strokeDashoffset={offset}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{parsedGoal.pct}%</span>
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {parsedGoal.statusLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center dark:border-slate-800">
                    <div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">{parsedGoal.targetStr}</p>
                      <p className="text-[11px] text-slate-500">Mục tiêu</p>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-emerald-600">{parsedGoal.actualStr}</p>
                      <p className="text-[11px] text-slate-500">Thực hiện</p>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-rose-500">{parsedGoal.remainingStr}</p>
                      <p className="text-[11px] text-slate-500">Còn thiếu</p>
                    </div>
                  </div>

                  <p className="mt-3 text-[11px] text-slate-400">
                    {new Date(n.created_at).toLocaleString('vi-VN')}
                  </p>
                </button>
              );
            }

            const parsedSummary = n.title.startsWith('📊 TỔNG KẾT NGÀY') ? parseDailySummary(n.message) : null;
            if (parsedSummary) {
              const r = 34;
              const c = 2 * Math.PI * r;
              const offset = c - (parsedSummary.completionRate / 100) * c;
              return (
                <button
                  key={n.id}
                  onClick={() => void toggleRead(n)}
                  className={`df-glass-card w-full rounded-2xl p-5 text-left transition ${
                    n.is_read === 0 ? 'ring-2 ring-violet-400/50' : 'opacity-85'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">{n.title}</p>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {n.channel}
                      </span>
                      {n.is_read === 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-violet-600" />}
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-slate-700 dark:text-slate-300">{parsedSummary.greeting}</p>

                  <div className="mt-3 grid grid-cols-3 gap-3">
                    <div>
                      <p className="text-[11px] text-slate-500">Tổng công việc</p>
                      <p className="text-lg font-extrabold text-slate-900 dark:text-white">{parsedSummary.total}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Hoàn thành</p>
                      <p className="text-lg font-extrabold text-emerald-600">{parsedSummary.completed}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Chưa hoàn thành</p>
                      <p className="text-lg font-extrabold text-rose-500">{parsedSummary.incomplete}</p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-5 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div className="relative h-20 w-20 shrink-0">
                      <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
                        <circle cx="40" cy="40" r={r} fill="none" stroke="#FBCFE8" strokeWidth="8" />
                        <circle
                          cx="40"
                          cy="40"
                          r={r}
                          fill="none"
                          stroke="#22C55E"
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={c}
                          strokeDashoffset={offset}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {parsedSummary.completionRate}%
                        </span>
                        <span className="text-[9px] text-slate-500">Hoàn thành</span>
                      </div>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Hoàn thành: {parsedSummary.completionRate}%</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Clock className="h-3.5 w-3.5 text-rose-500" />
                        <span>Chưa hoàn thành: {parsedSummary.incompleteRate}%</span>
                      </div>
                    </div>
                  </div>

                  {parsedSummary.incompleteItems.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        📌 Công việc chưa hoàn thành
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                        {parsedSummary.incompleteItems.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {parsedSummary.footer && (
                    <p className="mt-3 text-xs text-slate-700 dark:text-slate-300">{parsedSummary.footer}</p>
                  )}

                  <p className="mt-2 text-[11px] text-slate-400">
                    {new Date(n.created_at).toLocaleString('vi-VN')}
                  </p>
                </button>
              );
            }

            return (
              <button
                key={n.id}
                onClick={() => void toggleRead(n)}
                className={`df-glass-card flex w-full items-start gap-3.5 rounded-2xl p-4 text-left transition ${
                  n.is_read === 0 ? 'ring-2 ring-violet-400/50' : 'opacity-80'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
                  <Bell className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</p>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {n.channel}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {new Date(n.created_at).toLocaleString('vi-VN')}
                  </p>
                </div>
                {n.is_read === 0 && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-violet-600" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
