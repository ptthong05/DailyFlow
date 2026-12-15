import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Plus, Target, Trash2 } from 'lucide-react';
import { DateInput } from '../../components/DateInput';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

type PeriodType = 'WEEKLY' | 'MONTHLY' | 'YEARLY';
type TimeUnit = 'MINUTE' | 'HOUR';

interface GoalItem {
  id: string;
  title: string;
  description: string | null;
  period_type: PeriodType;
  target_value: number; // stored in minutes
  current_value: number; // stored in minutes
  unit: string;
  target_date: string | null;
  target_time: string | null;
  status: 'IN_PROGRESS' | 'COMPLETED';
  created_at: string;
}

const PERIOD_LABELS: Record<PeriodType, string> = {
  WEEKLY: 'Mục tiêu Tuần',
  MONTHLY: 'Mục tiêu Tháng',
  YEARLY: 'Mục tiêu Năm',
};

const PERIOD_BADGES: Record<PeriodType, string> = {
  WEEKLY: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  MONTHLY: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
  YEARLY: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
};

export function GoalsPage() {
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [activeTab, setActiveTab] = useState<'ALL' | PeriodType>('ALL');
  const [title, setTitle] = useState('');
  const [periodType, setPeriodType] = useState<PeriodType>('WEEKLY');
  const [targetAmount, setTargetAmount] = useState<string>('180');
  const [inputUnit, setInputUnit] = useState<TimeUnit>('MINUTE');
  const [targetDate, setTargetDate] = useState('');
  const [targetTime, setTargetTime] = useState('21:00');
  const [submitting, setSubmitting] = useState(false);

  // Per-goal inline progress inputs
  const [logValues, setLogValues] = useState<Record<string, string>>({});
  const [logUnits, setLogUnits] = useState<Record<string, TimeUnit>>({});

  const { addToast, refreshTick, triggerRefresh } = useUiStore();

  const load = () => {
    apiRequest<{ goals: GoalItem[] }>('/goals')
      .then((res) => setGoals(res.goals))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const filtered = useMemo(() => {
    if (activeTab === 'ALL') return goals;
    return goals.filter((g) => g.period_type === activeTab);
  }, [goals, activeTab]);

  const statsByPeriod = useMemo(() => {
    const countFor = (p: PeriodType) => {
      const list = goals.filter((g) => g.period_type === p);
      const done = list.filter((g) => g.status === 'COMPLETED').length;
      return { total: list.length, done };
    };
    return {
      WEEKLY: countFor('WEEKLY'),
      MONTHLY: countFor('MONTHLY'),
      YEARLY: countFor('YEARLY'),
    };
  }, [goals]);

  const numericTarget = Number(targetAmount) || 0;
  const nowLocal = new Date();
  const todayMinStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  const currentHHMM = `${String(nowLocal.getHours()).padStart(2, '0')}:${String(nowLocal.getMinutes()).padStart(2, '0')}`;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      addToast('error', 'Vui lòng nhập tên mục tiêu.');
      return;
    }
    if (numericTarget <= 0) {
      addToast('error', 'Thời lượng mục tiêu phải lớn hơn 0.');
      return;
    }
    if (!targetDate) {
      addToast('error', 'Vui lòng chọn ngày hạn hoàn thành.');
      return;
    }
    if (!targetTime) {
      addToast('error', 'Vui lòng chọn giờ hạn hoàn thành.');
      return;
    }
    const freshNow = new Date();
    const freshTodayStr = `${freshNow.getFullYear()}-${String(freshNow.getMonth() + 1).padStart(2, '0')}-${String(freshNow.getDate()).padStart(2, '0')}`;
    const freshHHMM = `${String(freshNow.getHours()).padStart(2, '0')}:${String(freshNow.getMinutes()).padStart(2, '0')}`;
    if (targetDate < freshTodayStr) {
      addToast('error', 'Không thể chọn ngày hạn hoàn thành trong quá khứ.');
      return;
    }
    if (targetDate === freshTodayStr && targetTime <= freshHHMM) {
      addToast('error', 'Giờ hạn hoàn thành hôm nay phải sau thời gian hiện tại.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          period_type: periodType,
          target_value: numericTarget,
          input_unit: inputUnit,
          unit: inputUnit === 'HOUR' ? 'giờ' : 'phút',
          target_date: targetDate,
          target_time: targetTime,
        }),
      });
      setTitle('');
      setTargetDate('');
      setTargetTime('21:00');
      addToast('success', `Đã thêm ${PERIOD_LABELS[periodType].toLowerCase()}.`);
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể tạo mục tiêu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddProgress = async (g: GoalItem, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawVal = Number(logValues[g.id] || 0);
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      addToast('error', 'Vui lòng nhập số phút hoặc số giờ hợp lệ.');
      return;
    }
    const unit = logUnits[g.id] || 'MINUTE';
    const addMinutes = Math.round(rawVal * (unit === 'HOUR' ? 60 : 1));

    try {
      const res = await apiRequest<{ goal: GoalItem }>(`/goals/${g.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ add_minutes: addMinutes }),
      });
      setLogValues((prev) => ({ ...prev, [g.id]: '' }));
      if (res.goal.status === 'COMPLETED' && g.status !== 'COMPLETED') {
        addToast('success', `Chúc mừng! Bạn đã hoàn thành mục tiêu "${g.title}"!`);
      } else {
        addToast('success', `Đã cộng thêm ${addMinutes} phút vào "${g.title}".`);
      }
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật tiến độ mục tiêu.');
    }
  };

  const toggleComplete = async (g: GoalItem) => {
    const nextStatus = g.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
    try {
      await apiRequest(`/goals/${g.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          current_value: nextStatus === 'COMPLETED' ? g.target_value : 0,
        }),
      });
      addToast('success', nextStatus === 'COMPLETED' ? `Đã hoàn thành mục tiêu "${g.title}"!` : 'Đã đặt lại mục tiêu.');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật mục tiêu.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/goals/${id}`, { method: 'DELETE' });
      addToast('info', 'Đã xóa mục tiêu.');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa mục tiêu.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Mục tiêu cá nhân</h1>
        <p className="text-xs text-slate-500">Đặt mục tiêu theo Tuần, Tháng, Năm tính bằng phút hoặc giờ</p>
      </div>

      {/* Period Summary Cards */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        {(['WEEKLY', 'MONTHLY', 'YEARLY'] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setActiveTab(p);
              setPeriodType(p);
            }}
            className={`df-glass-card rounded-2xl p-3 text-left transition sm:p-4 ${
              activeTab === p ? 'ring-2 ring-violet-500' : ''
            }`}
          >
            <p className="text-[11px] font-bold text-slate-500">{PERIOD_LABELS[p]}</p>
            <p className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
              {statsByPeriod[p].done}/{statsByPeriod[p].total}
            </p>
            <p className="text-[10px] text-emerald-600">Đã hoàn thành</p>
          </button>
        ))}
      </div>

      {/* Create Goal Form */}
      <form onSubmit={handleCreate} className="df-glass-card space-y-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Target className="h-4 w-4 text-violet-600" /> Thêm mục tiêu thời gian mới
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Tên mục tiêu *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Đọc sách, Học tiếng Anh..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Chu kỳ</label>
            <select
              value={periodType}
              onChange={(e) => setPeriodType(e.target.value as PeriodType)}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="WEEKLY">Tuần</option>
              <option value="MONTHLY">Tháng</option>
              <option value="YEARLY">Năm</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Thời lượng</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="180"
                className="w-20 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <select
                value={inputUnit}
                onChange={(e) => {
                  const next = e.target.value as TimeUnit;
                  setInputUnit(next);
                  if (next === 'HOUR' && targetAmount === '180') setTargetAmount('3');
                  if (next === 'MINUTE' && targetAmount === '3') setTargetAmount('180');
                }}
                className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-2.5 py-2.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="MINUTE">Phút</option>
                <option value="HOUR">Giờ</option>
              </select>
            </div>
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:from-violet-700 hover:to-indigo-700"
            >
              <Plus className="h-4 w-4" /> Thêm
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-violet-500" />
            <span>
              Hạn hoàn thành <span className="text-rose-500">*</span>:
            </span>
            <DateInput
              required
              min={todayMinStr}
              value={targetDate}
              onChange={setTargetDate}
              aria-label="Hạn hoàn thành"
              className="w-36 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-violet-500" />
            <input
              type="time"
              required
              min={targetDate === todayMinStr ? currentHHMM : undefined}
              value={targetTime}
              onChange={(e) => setTargetTime(e.target.value)}
              aria-label="Giờ gửi tổng kết mục tiêu"
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>
      </form>

      {/* Filter Tabs */}
      <div className="grid grid-cols-4 rounded-2xl bg-white/80 p-1 shadow-sm dark:bg-slate-900">
        {(
          [
            { id: 'ALL', label: 'Tất cả' },
            { id: 'WEEKLY', label: 'Tuần' },
            { id: 'MONTHLY', label: 'Tháng' },
            { id: 'YEARLY', label: 'Năm' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Goals List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="df-glass-card rounded-3xl p-8 text-center text-sm text-slate-500">
            Chưa có mục tiêu nào trong nhóm này.
          </div>
        ) : (
          filtered.map((g) => {
            const pct = Math.min(100, Math.round((g.current_value / Math.max(1, g.target_value)) * 100));
            const isDone = g.status === 'COMPLETED';
            const currHours = Math.round((g.current_value / 60) * 10) / 10;
            const targetHours = Math.round((g.target_value / 60) * 10) / 10;
            const inputVal = logValues[g.id] ?? '';
            const selectedUnit = logUnits[g.id] || (g.unit === 'giờ' ? 'HOUR' : 'MINUTE');

            return (
              <div key={g.id} className="df-glass-card space-y-3 rounded-3xl p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${PERIOD_BADGES[g.period_type]}`}>
                        {PERIOD_LABELS[g.period_type]}
                      </span>
                      {g.target_date && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                          <Calendar className="h-3 w-3 text-violet-500" />
                          Hạn: {new Date(`${g.target_date}T00:00:00`).toLocaleDateString('vi-VN')}
                          {g.target_time ? ` lúc ${g.target_time}` : ''}
                        </span>
                      )}
                    </div>
                    <h3
                      className={`mt-1.5 text-base font-extrabold ${
                        isDone ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {g.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void toggleComplete(g)}
                      title="Đánh dấu hoàn thành"
                      className={`rounded-xl p-1.5 transition ${
                        isDone ? 'bg-emerald-100 text-emerald-600' : 'text-slate-400 hover:bg-violet-50 hover:text-violet-600'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(g.id)}
                      title="Xóa mục tiêu"
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar & Time Readout */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {g.current_value} / {g.target_value} phút{' '}
                      <span className="text-slate-400">
                        ({currHours} / {targetHours} giờ)
                      </span>
                    </span>
                    <span className="font-extrabold text-violet-600 dark:text-violet-400">{pct}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isDone ? 'bg-emerald-500' : 'bg-gradient-to-r from-violet-600 to-indigo-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Inline Progress Input (Minutes or Hours) */}
                <form
                  onSubmit={(e) => void handleAddProgress(g, e)}
                  className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50/90 p-2.5 dark:bg-slate-800/70"
                >
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={inputVal}
                    onChange={(e) => setLogValues((prev) => ({ ...prev, [g.id]: e.target.value }))}
                    placeholder="Nhập số phút hoặc giờ..."
                    className="min-w-[130px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <select
                    value={selectedUnit}
                    onChange={(e) => setLogUnits((prev) => ({ ...prev, [g.id]: e.target.value as TimeUnit }))}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="MINUTE">Phút</option>
                    <option value="HOUR">Giờ</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700"
                  >
                    + Cộng
                  </button>
                </form>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
