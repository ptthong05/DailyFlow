import { useEffect, useState } from 'react';
import { Check, Copy, Plus, Search, Trash2, Calendar } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import type { Category, ScheduleOccurrence } from '../../types';

export function SchedulesPage() {
  const { openCreateModal, refreshTick, triggerRefresh, addToast } = useUiStore();
  const [occurrences, setOccurrences] = useState<ScheduleOccurrence[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  useEffect(() => {
    const q = new URLSearchParams();
    if (search.trim()) q.set('search', search.trim());
    if (statusFilter) q.set('status', statusFilter);
    if (categoryFilter) q.set('category_id', categoryFilter);

    Promise.all([
      apiRequest<{ occurrences: ScheduleOccurrence[] }>(`/occurrences?${q.toString()}`),
      apiRequest<{ categories: Category[] }>('/categories'),
    ])
      .then(([occRes, catRes]) => {
        setOccurrences(occRes.occurrences);
        setCategories(catRes.categories);
      })
      .catch(() => {});
  }, [search, statusFilter, categoryFilter, refreshTick]);

  const nowLocal = new Date();
  const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  const toLocalDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const toggleStatus = async (occ: ScheduleOccurrence) => {
    const next = occ.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    if (next === 'COMPLETED' && toLocalDateStr(new Date(occ.start_at)) > todayStr) {
      addToast('error', 'Chưa đến ngày thực hiện — không thể đánh dấu hoàn thành trước ngày!');
      return;
    }
    try {
      await apiRequest(`/occurrences/${occ.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      triggerRefresh();
      addToast('success', next === 'COMPLETED' ? 'Đã hoàn thành!' : 'Đã khôi phục chưa hoàn thành.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    }
  };

  const handleDuplicate = async (scheduleId: string) => {
    try {
      await apiRequest(`/schedules/${scheduleId}/duplicate`, { method: 'POST' });
      triggerRefresh();
      addToast('success', 'Đã sao chép lịch trình sang ngày kế tiếp.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể sao chép lịch trình.');
    }
  };

  const handleDelete = async (scheduleId: string) => {
    if (!window.confirm('Xóa lịch trình này và hủy các nhắc nhở chưa gửi?')) return;
    try {
      await apiRequest(`/schedules/${scheduleId}`, { method: 'DELETE' });
      triggerRefresh();
      addToast('info', 'Đã xóa lịch trình.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa lịch trình.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Quản lý lịch trình</h1>
          <p className="text-xs text-slate-500">Tìm kiếm, lọc, sao chép hoặc chỉnh sửa lịch trình của bạn</p>
        </div>
        <button
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md"
        >
          <Plus className="h-4 w-4" /> Thêm lịch trình
        </button>
      </div>

      <div className="df-glass-card grid gap-3 rounded-3xl p-4 sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên công việc..."
            className="w-full bg-transparent text-xs outline-none dark:text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="PENDING">Chưa thực hiện</option>
          <option value="COMPLETED">Đã hoàn thành</option>
          <option value="OVERDUE">Quá hạn</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2.5">
        {occurrences.length === 0 ? (
          <div className="df-glass-card rounded-3xl p-10 text-center text-sm text-slate-500">
            Không tìm thấy lịch trình phù hợp.
          </div>
        ) : (
          occurrences.map((occ) => {
            const isDone = occ.status === 'COMPLETED';
            const isFuture = toLocalDateStr(new Date(occ.start_at)) > todayStr;
            return (
              <div
                key={occ.id}
                className="df-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                style={{ borderLeft: `4px solid ${occ.category_color || '#8B5CF6'}` }}
              >
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => void toggleStatus(occ)}
                    title={isFuture ? 'Chưa đến ngày thực hiện' : 'Đánh dấu hoàn thành'}
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                      isDone
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : isFuture
                          ? 'cursor-not-allowed border-slate-300 opacity-45'
                          : 'border-violet-400'
                    }`}
                  >
                    {isDone && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button onClick={() => openCreateModal({ occurrence: occ })} className="text-left">
                    <p className={`text-sm font-bold ${isDone ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                      {occ.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                      <Calendar className="h-3 w-3" />
                      {new Date(occ.start_at).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {occ.category_name && (
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                          {occ.category_name}
                        </span>
                      )}
                      {occ.status === 'OVERDUE' && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Quá hạn
                        </span>
                      )}
                    </p>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void handleDuplicate(occ.schedule_id)}
                    title="Sao chép"
                    className="rounded-xl p-2 text-slate-500 hover:bg-violet-50 hover:text-violet-600"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => void handleDelete(occ.schedule_id)}
                    title="Xóa"
                    className="rounded-xl p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
