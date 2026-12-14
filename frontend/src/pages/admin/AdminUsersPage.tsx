import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Search, Unlock, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  role: 'ADMIN' | 'USER';
  status: 'ACTIVE' | 'LOCKED';
  locked_reason: string | null;
  schedule_count: number;
  created_at: string;
}

export function AdminUsersPage() {
  const [params] = useSearchParams();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState(params.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [lockTarget, setLockTarget] = useState<AdminUserRow | null>(null);
  const [lockReason, setLockReason] = useState('');
  const { addToast } = useUiStore();

  const load = () => {
    const q = new URLSearchParams();
    if (search.trim()) q.set('search', search.trim());
    if (statusFilter) q.set('status', statusFilter);
    apiRequest<{ users: AdminUserRow[] }>(`/admin/users?${q.toString()}`)
      .then((res) => setUsers(res.users))
      .catch(() => {});
  };

  useEffect(() => {
    const qSearch = params.get('search') || '';
    setSearch(qSearch);
  }, [params]);

  useEffect(() => {
    load();
  }, [search, statusFilter]);

  const handleLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockTarget) return;
    try {
      await apiRequest(`/admin/users/${lockTarget.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: lockReason }),
      });
      addToast('success', `Đã khóa tài khoản ${lockTarget.full_name}`);
      setLockTarget(null);
      setLockReason('');
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể khóa tài khoản.');
    }
  };

  const handleUnlock = async (u: AdminUserRow) => {
    try {
      await apiRequest(`/admin/users/${u.id}/unlock`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: 'Mở khóa tài khoản bởi quản trị viên' }),
      });
      addToast('success', `Đã mở khóa tài khoản ${u.full_name}`);
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể mở khóa tài khoản.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Quản lý tài khoản</h2>
        <p className="text-xs text-slate-500">
          Quản trị tài khoản người dùng (không hiển thị mật khẩu hay nội dung lịch trình riêng tư)
        </p>
      </div>

      <div className="df-glass-card flex flex-wrap gap-3 rounded-3xl p-4">
        <div className="flex flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-700 dark:bg-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo họ tên hoặc email..."
            className="w-full bg-transparent text-xs outline-none dark:text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động (ACTIVE)</option>
          <option value="LOCKED">Đã bị khóa (LOCKED)</option>
        </select>
      </div>

      <div className="df-glass-card min-w-0 rounded-3xl p-5">
        <div className="df-thin-scrollbar w-full overflow-x-auto pb-2">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                <th className="whitespace-nowrap pb-3 pr-4 font-semibold">Người dùng</th>
                <th className="whitespace-nowrap pb-3 pr-4 font-semibold">Vai trò</th>
                <th className="whitespace-nowrap pb-3 pr-4 font-semibold">Số lịch trình</th>
                <th className="whitespace-nowrap pb-3 pr-4 font-semibold">Trạng thái</th>
                <th className="whitespace-nowrap pb-3 pr-4 font-semibold">Lý do khóa</th>
                <th className="whitespace-nowrap pb-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id} className="text-slate-700 dark:text-slate-200">
                  <td className="whitespace-nowrap py-3 pr-4">
                    <p className="font-bold text-slate-900 dark:text-white">{u.full_name}</p>
                    <p className="text-[11px] text-slate-400">{u.email}</p>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        u.role === 'ADMIN' ? 'bg-violet-100 text-violet-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 font-semibold">{u.schedule_count}</td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        u.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td
                    className="min-w-[180px] max-w-[260px] truncate py-3 pr-4 text-slate-500 dark:text-slate-300"
                    title={u.locked_reason || ''}
                  >
                    {u.locked_reason || '—'}
                  </td>
                  <td className="whitespace-nowrap py-3 text-right">
                    {u.role === 'USER' && (
                      <>
                        {u.status === 'ACTIVE' ? (
                          <button
                            onClick={() => setLockTarget(u)}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                          >
                            <Lock className="h-3 w-3" /> Khóa
                          </button>
                        ) : (
                          <button
                            onClick={() => void handleUnlock(u)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-600 hover:bg-emerald-100"
                          >
                            <Unlock className="h-3 w-3" /> Mở khóa
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {lockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <form onSubmit={handleLockSubmit} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Khóa tài khoản: {lockTarget.full_name}
              </h3>
              <button type="button" onClick={() => setLockTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Lý do khóa tài khoản *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={lockReason}
              onChange={(e) => setLockReason(e.target.value)}
              placeholder="Nhập lý do khóa (sẽ được ghi vào Audit Log)..."
              className="w-full rounded-2xl border border-slate-200 p-3 text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLockTarget(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Xác nhận khóa
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
