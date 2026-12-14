import { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../services/api';

interface AdminDashboardData {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    lockedUsers: number;
    totalSchedules: number;
    totalNotifications: number;
    totalJobs: number;
    sentJobs: number;
    failedJobs: number;
    pendingJobs: number;
    successRate: number;
  };
  growth: Array<{ label: string; users: number; schedules: number }>;
  channelStats: Array<{ channel: string; count: number }>;
  latestScheduler: {
    started_at: string;
    status: string;
    processed_count: number;
  } | null;
  recentAudits: Array<{
    id: string;
    action: string;
    target_type: string;
    reason: string | null;
    created_at: string;
    actor_name: string | null;
  }>;
  auditPagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const CHANNEL_LABELS: Record<string, string> = {
  TELEGRAM: 'Telegram',
  ZALO: 'Zalo',
  MESSENGER: 'Messenger',
};

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [chartTab, setChartTab] = useState<'users' | 'schedules'>('users');
  const [rangeLabel, setRangeLabel] = useState('7 ngày gần đây');
  const [activityPage, setActivityPage] = useState(1);

  useEffect(() => {
    const days = rangeLabel.includes('30') ? 30 : 7;
    apiRequest<AdminDashboardData>(`/admin/dashboard?activityPage=${activityPage}&activityLimit=10&days=${days}`)
      .then(setData)
      .catch(() => {});
  }, [activityPage, rangeLabel]);

  const kpis = data?.kpis || {
    totalUsers: 0,
    activeUsers: 0,
    lockedUsers: 0,
    totalSchedules: 0,
    totalNotifications: 0,
    totalJobs: 0,
    sentJobs: 0,
    failedJobs: 0,
    pendingJobs: 0,
    successRate: 100,
  };

  const growth = data?.growth || [];
  const seriesVals = growth.map((g) => (chartTab === 'users' ? g.users : g.schedules));
  const maxSeries = Math.max(1, ...seriesVals);
  const minSeries = Math.min(...seriesVals, 0);

  // Build SVG polyline points
  const chartPoints = growth.map((g, idx) => {
    const x = growth.length > 1 ? 20 + (idx / (growth.length - 1)) * 340 : 190;
    const val = chartTab === 'users' ? g.users : g.schedules;
    const norm = maxSeries === minSeries ? 0.5 : (val - minSeries) / (maxSeries - minSeries);
    const y = 125 - norm * 90;
    return { x, y, label: g.label, val };
  });

  const linePath = chartPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    chartPoints.length > 0
      ? `${linePath} L ${chartPoints[chartPoints.length - 1].x} 140 L ${chartPoints[0].x} 140 Z`
      : '';

  const totalChannelsMap = new Map<string, number>();
  for (const c of data?.channelStats || []) totalChannelsMap.set(c.channel, c.count);
  const channelOrder = ['TELEGRAM', 'ZALO', 'MESSENGER'];
  const maxChannelVal = Math.max(1, ...channelOrder.map((c) => totalChannelsMap.get(c) || 0));
  const auditPagination = data?.auditPagination || { page: activityPage, limit: 10, total: 0, totalPages: 1 };

  const donutRadius = 46;
  const donutCirc = 2 * Math.PI * donutRadius;
  const successDash = (kpis.successRate / 100) * donutCirc;

  return (
    <div className="space-y-5">
      {/* Welcome Banner matching Screenshot 1 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 shadow-sm dark:bg-violet-950 dark:text-violet-300">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Chào mừng, Admin!</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Theo dõi tổng quan hoạt động và tình trạng hệ thống DailyFlow.
            </p>
          </div>
        </div>

        <select
          value={rangeLabel}
          onChange={(e) => setRangeLabel(e.target.value)}
          className="rounded-2xl border border-violet-100 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value="7 ngày gần đây">7 ngày gần đây</option>
          <option value="30 ngày gần đây">30 ngày gần đây</option>
        </select>
      </div>

      {/* 5 KPI Cards Row matching Screenshot 1 */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="df-glass-card rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng số tài khoản</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{kpis.totalUsers}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] font-semibold text-emerald-600">↑ Hoạt động ổn định</p>
        </div>

        <div className="df-glass-card rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tài khoản hoạt động</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{kpis.activeUsers}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] font-semibold text-emerald-600">
            ↑ {kpis.totalUsers > 0 ? Math.round((kpis.activeUsers / kpis.totalUsers) * 100) : 100}% tổng tài khoản
          </p>
        </div>

        <div className="df-glass-card rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tài khoản bị khóa</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{kpis.lockedUsers}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] font-semibold text-rose-500">Cần theo dõi định kỳ</p>
        </div>

        <div className="df-glass-card rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng số lịch trình</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{kpis.totalSchedules}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] font-semibold text-emerald-600">Số liệu tổng hợp ẩn danh</p>
        </div>

        <div className="df-glass-card rounded-3xl p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-300">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng số thông báo</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{kpis.totalNotifications}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] font-semibold text-emerald-600">
            ↑ {kpis.successRate}% tỷ lệ thành công
          </p>
        </div>
      </div>

      {/* Middle Row (2 Columns) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Growth Line Chart */}
        <div className="df-glass-card min-w-0 rounded-3xl p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <TrendingUp className="h-4 w-4 text-violet-600" /> Tăng trưởng tài khoản
            </h3>
            <div className="flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                onClick={() => setChartTab('users')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  chartTab === 'users' ? 'bg-violet-600 text-white' : 'text-slate-500'
                }`}
              >
                Tài khoản
              </button>
              <button
                onClick={() => setChartTab('schedules')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  chartTab === 'schedules' ? 'bg-violet-600 text-white' : 'text-slate-500'
                }`}
              >
                Lịch trình
              </button>
            </div>
          </div>

          <svg viewBox="0 0 380 165" className="w-full">
            <defs>
              <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {areaPath && <path d={areaPath} fill="url(#areaGrad)" />}
            {linePath && <path d={linePath} fill="none" stroke="#7C3AED" strokeWidth="2.5" strokeLinecap="round" />}
            {chartPoints.map((p) => (
              <g key={p.label}>
                <circle cx={p.x} cy={p.y} r="3.5" fill="#FFFFFF" stroke="#7C3AED" strokeWidth="2" />
                <text x={p.x} y="156" textAnchor="middle" className="fill-slate-400 text-[9px]">
                  {p.label}
                </text>
              </g>
            ))}
          </svg>
        </div>

        {/* Notification Delivery Rate Donut */}
        <div className="df-glass-card min-w-0 rounded-3xl p-5 lg:col-span-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Clock className="h-4 w-4 text-violet-600" /> Tỷ lệ gửi thông báo
          </h3>
          <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <svg className="-rotate-90 h-28 w-28" viewBox="0 0 110 110">
                <circle
                  cx="55"
                  cy="55"
                  r={donutRadius}
                  stroke="currentColor"
                  strokeWidth="12"
                  fill="none"
                  className="text-slate-100 dark:text-slate-800"
                />
                <circle
                  cx="55"
                  cy="55"
                  r={donutRadius}
                  stroke="#7C3AED"
                  strokeWidth="12"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${successDash} ${donutCirc}`}
                />
              </svg>
              <div className="absolute text-center">
                <span className="block text-base font-extrabold text-slate-900 dark:text-white">
                  {kpis.successRate}%
                </span>
                <span className="text-[10px] text-slate-400">Thành công</span>
              </div>
            </div>

            <div className="w-full space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2 w-2 rounded-full bg-violet-600" /> Thành công
                </span>
                <span className="font-bold text-slate-900 dark:text-white">{kpis.sentJobs}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2 w-2 rounded-full bg-pink-500" /> Thất bại
                </span>
                <span className="font-bold text-slate-900 dark:text-white">{kpis.failedJobs}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2 w-2 rounded-full bg-slate-300" /> Đang chờ
                </span>
                <span className="font-bold text-slate-900 dark:text-white">{kpis.pendingJobs}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row (2 Columns) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Notifications by Channel Bar Chart (Telegram, Zalo, Messenger only) */}
        <div className="df-glass-card min-w-0 rounded-3xl p-5 lg:col-span-4">
          <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">Thông báo theo kênh</h3>
          <div className="df-thin-scrollbar w-full overflow-x-auto pb-2">
            <div className="flex h-48 min-w-[260px] items-end justify-around gap-3 pt-4">
              {channelOrder.map((ch, idx) => {
                const count = totalChannelsMap.get(ch) || 0;
                const pct = count === 0 ? 6 : Math.max(14, Math.round((count / maxChannelVal) * 100));
                const barGradients = [
                  'from-violet-600 to-purple-500',
                  'from-sky-500 to-cyan-400',
                  'from-blue-500 to-indigo-400',
                ];
                return (
                  <div key={ch} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{count}</span>
                    <div className="flex h-32 w-full max-w-[48px] items-end">
                      <div
                        className={`w-full rounded-t-xl bg-gradient-to-t ${barGradients[idx]} transition-all`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="whitespace-nowrap text-center text-[11px] font-medium text-slate-500">
                      {CHANNEL_LABELS[ch] || ch}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Recent Activities Table (Horizontal scroll + 10 rows/page pagination) */}
        <div className="df-glass-card min-w-0 rounded-3xl p-5 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Hoạt động gần đây</h3>
            <span className="text-xs text-slate-500">
              Tổng: <strong>{auditPagination.total}</strong> bản ghi (10 dòng/trang)
            </span>
          </div>
          <div className="df-thin-scrollbar w-full overflow-x-auto pb-2">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Thời gian</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Người thực hiện</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Hành động</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Chi tiết</th>
                  <th className="whitespace-nowrap pb-2.5 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.recentAudits || []).map((a) => (
                  <tr key={a.id} className="text-slate-700 dark:text-slate-200">
                    <td className="whitespace-nowrap py-2.5 pr-4 text-slate-500">
                      {new Date(a.created_at).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium">{a.actor_name || 'system'}</td>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-semibold">{a.action}</td>
                    <td className="min-w-[200px] max-w-[280px] truncate py-2.5 pr-4 text-slate-500" title={a.reason || a.target_type}>
                      {a.reason || a.target_type}
                    </td>
                    <td className="whitespace-nowrap py-2.5">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                        Thành công
                      </span>
                    </td>
                  </tr>
                ))}
                {(data?.recentAudits || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Chưa có hoạt động nào được ghi nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-500">
              Trang <strong>{auditPagination.page}</strong> / {auditPagination.totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={activityPage <= 1}
                onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Trước
              </button>
              <button
                type="button"
                disabled={activityPage >= auditPagination.totalPages}
                onClick={() => setActivityPage((p) => Math.min(auditPagination.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Sau <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
