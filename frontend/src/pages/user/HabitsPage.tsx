import { useEffect, useState } from 'react';
import { Check, Clock, Flame, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface Habit {
  id: string;
  name: string;
  frequency: string;
  habit_time: string;
  streak: number;
  logs: Array<{ log_date: string }>;
}

export function HabitsPage() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [name, setName] = useState('');
  const [habitTime, setHabitTime] = useState('08:00');
  const { addToast, refreshTick, triggerRefresh } = useUiStore();

  const nowLocal = new Date();
  const today = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  const load = () => {
    apiRequest<{ habits: Habit[] }>('/habits')
      .then((res) => setHabits(res.habits))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await apiRequest('/habits', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), habit_time: habitTime }),
      });
      setName('');
      addToast('success', 'Đã thêm thói quen hàng ngày mới.');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể thêm thói quen.');
    }
  };

  const markCompleted = async (id: string) => {
    try {
      await apiRequest(`/habits/${id}/check-in`, { method: 'POST', body: JSON.stringify({ date: today }) });
      addToast('success', 'Đã hoàn thành thói quen hôm nay!');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể ghi nhận thói quen.');
    }
  };

  const deleteHabit = async (id: string) => {
    try {
      await apiRequest(`/habits/${id}`, { method: 'DELETE' });
      addToast('info', 'Đã xóa thói quen.');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa thói quen.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Theo dõi thói quen</h1>
        <p className="text-xs text-slate-500">Thói quen thực hiện hàng ngày theo khung giờ cố định</p>
      </div>

      <form onSubmit={handleCreate} className="df-glass-card flex flex-wrap items-center gap-2.5 rounded-3xl p-4">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Thói quen hàng ngày (vd: Thiền 10 phút)..."
          className="min-w-[180px] flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
          <Clock className="h-4 w-4 text-violet-500" />
          <input
            type="time"
            value={habitTime}
            onChange={(e) => setHabitTime(e.target.value)}
            className="bg-transparent text-xs font-semibold text-slate-800 outline-none dark:text-white"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" /> Thêm
        </button>
      </form>

      <div className="space-y-3">
        {habits.length === 0 ? (
          <div className="df-glass-card rounded-3xl p-8 text-center text-sm text-slate-500">
            Chưa có thói quen nào. Hãy thêm thói quen đầu tiên!
          </div>
        ) : (
          habits.map((h) => {
            const doneToday = h.logs.some((l) => l.log_date === today);
            return (
              <div key={h.id} className="df-glass-card flex items-center justify-between gap-2 rounded-2xl p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                    <Flame className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{h.name}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-semibold text-violet-600 dark:text-violet-400">{h.habit_time || '08:00'}</span>
                      {' • '}Hàng ngày{' • '}Chuỗi: <strong>{h.streak}</strong> ngày
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => void markCompleted(h.id)}
                    disabled={doneToday}
                    className={`inline-flex items-center gap-1 rounded-2xl px-3.5 py-2 text-xs font-bold transition ${
                      doneToday
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-violet-600 text-white hover:bg-violet-700'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" /> Đã hoàn thành
                  </button>
                  <button
                    onClick={() => void deleteHabit(h.id)}
                    className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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
