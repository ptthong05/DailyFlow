import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface StatsData {
  totalValid: number;
  completed: number;
  pending: number;
  overdue: number;
  completionRate: number;
  byCategory: Array<{ name: string; color: string; count: number; minutes: number }>;
  dailyBreakdown: Array<{ date: string; total: number; completed: number }>;
}

export function StatisticsPage() {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [stats, setStats] = useState<StatsData | null>(null);
  const { refreshTick } = useUiStore();

  useEffect(() => {
    apiRequest<StatsData>(`/statistics/${period}`)
      .then(setStats)
      .catch(() => {});
  }, [period, refreshTick]);

  const exportCsv = () => {
    if (!stats) return;
    const rows = [
      ['Ngày', 'Tổng công việc', 'Hoàn thành'],
      ...stats.dailyBreakdown.map((d) => [d.date, String(d.total), String(d.completed)]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dailyflow-stats-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Thống kê năng suất</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-2xl bg-white/80 p-1 shadow-sm dark:bg-slate-900">
            {(
              [
                { id: 'daily', label: 'Hôm nay' },
                { id: 'weekly', label: '7 ngày' },
                { id: 'monthly', label: '30 ngày' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  period === p.id ? 'bg-violet-600 text-white' : 'text-slate-500'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-white px-3.5 py-2 text-xs font-bold text-violet-700 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-violet-300"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      {!stats || stats.totalValid === 0 ? (
        <div className="df-glass-card rounded-3xl p-10 text-center text-sm text-slate-500">
          Chưa có dữ liệu công việc trong khoảng thời gian này.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="df-glass-card rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Tỷ lệ hoàn thành</p>
              <p className="mt-1 text-2xl font-extrabold text-violet-600">{stats.completionRate}%</p>
            </div>
            <div className="df-glass-card rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Đã hoàn thành</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-600">{stats.completed}</p>
            </div>
            <div className="df-glass-card rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Chưa xong</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-800 dark:text-white">{stats.pending}</p>
            </div>
            <div className="df-glass-card rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Quá hạn</p>
              <p className="mt-1 text-2xl font-extrabold text-rose-500">{stats.overdue}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="df-glass-card rounded-3xl p-5">
              <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">Tiến độ theo ngày</h2>
              <div className="flex h-44 items-end gap-2">
                {stats.dailyBreakdown.slice(-10).map((d) => {
                  const maxVal = Math.max(1, ...stats.dailyBreakdown.map((x) => x.total));
                  const totalH = Math.round((d.total / maxVal) * 100);
                  const doneH = d.total > 0 ? Math.round((d.completed / d.total) * totalH) : 0;
                  return (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <div className="relative flex h-32 w-full max-w-[28px] items-end overflow-hidden rounded-t-xl bg-violet-100 dark:bg-slate-800">
                        <div
                          className="w-full rounded-t-xl bg-gradient-to-t from-violet-600 to-indigo-500 transition-all"
                          style={{ height: `${doneH}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-medium text-slate-400">{d.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="df-glass-card rounded-3xl p-5">
              <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">Thời gian dự kiến theo danh mục</h2>
              <div className="space-y-3">
                {stats.byCategory.map((c) => (
                  <div key={c.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-700 dark:text-slate-200">{c.name}</span>
                      <span className="text-slate-500">
                        {c.count} việc • {Math.round((c.minutes / 60) * 10) / 10} giờ
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full"
                        style={{
                          backgroundColor: c.color,
                          width: `${Math.min(100, Math.round((c.count / stats.totalValid) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
