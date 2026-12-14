import { useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface SchedulerLog {
  id: string;
  started_at: string;
  finished_at: string | null;
  processed_count: number;
  success_count: number;
  failed_count: number;
  status: string;
  error_message: string | null;
}

const PAGE_SIZE = 20;

export function AdminMonitoringPage() {
  const [logs, setLogs] = useState<SchedulerLog[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<{ pendingCount: number; failedCount: number; sentCount: number } | null>(null);
  const { addToast } = useUiStore();

  const load = (targetPage = page) => {
    Promise.all([
      apiRequest<{ counts: { pendingCount: number; failedCount: number; sentCount: number } }>('/admin/scheduler/status'),
      apiRequest<{ logs: SchedulerLog[]; total: number; page: number; totalPages: number }>(
        `/admin/scheduler/logs?page=${targetPage}&limit=${PAGE_SIZE}`
      ),
    ])
      .then(([sRes, lRes]) => {
        setCounts(sRes.counts);
        setLogs(lRes.logs);
        setTotal(lRes.total ?? lRes.logs.length);
        setTotalPages(lRes.totalPages ?? 1);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load(page);
  }, [page]);

  const triggerRun = async () => {
    const res = await apiRequest<{ message: string; summary: { processed: number; success: number; failed: number } }>(
      '/admin/scheduler/run-now',
      { method: 'POST' }
    );
    addToast('success', `${res.message} (Đã xử lý: ${res.summary.processed})`);
    if (page !== 1) {
      setPage(1);
    } else {
      load(1);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Giám sát hệ thống &amp; Scheduler</h2>
          <p className="text-xs text-slate-500">Chu kỳ quét tác vụ tự động mỗi 60 giây</p>
        </div>
        <button
          onClick={() => void triggerRun()}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md"
        >
          <Play className="h-3.5 w-3.5" /> Chạy Scheduler ngay
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="df-glass-card rounded-3xl p-4">
          <p className="text-xs font-medium text-slate-500">Tác vụ đang chờ</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{counts?.pendingCount ?? 0}</p>
        </div>
        <div className="df-glass-card rounded-3xl p-4">
          <p className="text-xs font-medium text-slate-500">Đã gửi thành công</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-600">{counts?.sentCount ?? 0}</p>
        </div>
        <div className="df-glass-card rounded-3xl p-4">
          <p className="text-xs font-medium text-slate-500">Tác vụ thất bại</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-600">{counts?.failedCount ?? 0}</p>
        </div>
      </div>

      <div className="df-glass-card overflow-x-auto rounded-3xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Activity className="h-4 w-4 text-violet-600" /> Nhật ký chạy Scheduler
          </h3>
          <span className="text-xs text-slate-500">
            Tổng: <strong>{total}</strong> bản ghi ({PAGE_SIZE} dòng/trang)
          </span>
        </div>

        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
              <th className="pb-2.5 font-semibold">Bắt đầu</th>
              <th className="pb-2.5 font-semibold">Kết thúc</th>
              <th className="pb-2.5 font-semibold">Đã xử lý</th>
              <th className="pb-2.5 font-semibold">Thành công</th>
              <th className="pb-2.5 font-semibold">Thất bại</th>
              <th className="pb-2.5 font-semibold">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((l) => (
              <tr key={l.id} className="text-slate-700 dark:text-slate-200">
                <td className="py-2.5 whitespace-nowrap">{new Date(l.started_at).toLocaleString('vi-VN')}</td>
                <td className="py-2.5 whitespace-nowrap">
                  {l.finished_at ? new Date(l.finished_at).toLocaleTimeString('vi-VN') : '—'}
                </td>
                <td className="py-2.5 font-semibold">{l.processed_count}</td>
                <td className="py-2.5 font-semibold text-emerald-600">{l.success_count}</td>
                <td className="py-2.5 font-semibold text-rose-600">{l.failed_count}</td>
                <td className="py-2.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      l.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {l.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination Controls (20 rows/page) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          <span className="text-slate-500">
            Trang <strong>{page}</strong> / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Sau <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
