import { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, Check, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import type { ScheduleOccurrence } from '../../types';

const WEEK_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const HOUR_HEIGHT = 88; // 88px per hour so 30m = 44px and 2.5h = 220px

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatMinutesHHMM(totalMinutes: number) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getMinuteBounds(occ: ScheduleOccurrence, selectedDate: string) {
  const s = new Date(occ.start_at);
  const startMin = s.getHours() * 60 + s.getMinutes();
  let endMin = startMin + 30;
  if (occ.end_at) {
    const e = new Date(occ.end_at);
    const eDateStr = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
    if (eDateStr === selectedDate) {
      endMin = e.getHours() * 60 + e.getMinutes();
    } else if (e > s) {
      endMin = 24 * 60;
    }
  }
  return {
    startMin,
    endMin: Math.max(startMin + 15, endMin),
  };
}

interface PositionedOccurrence {
  occ: ScheduleOccurrence;
  startMin: number;
  endMin: number;
  col: number;
  colCount: number;
}

function layoutTimedOccurrences(items: ScheduleOccurrence[], selectedDate: string): PositionedOccurrence[] {
  const enriched = items
    .map((occ) => {
      const { startMin, endMin } = getMinuteBounds(occ, selectedDate);
      return { occ, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const result: PositionedOccurrence[] = [];
  let cluster: Array<{ occ: ScheduleOccurrence; startMin: number; endMin: number; col: number }> = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(...cluster.map((c) => c.col)) + 1;
    for (const c of cluster) {
      result.push({ ...c, colCount: totalCols });
    }
    cluster = [];
    clusterMaxEnd = -1;
  };

  let colEnds: number[] = [];
  for (const item of enriched) {
    if (cluster.length > 0 && item.startMin > clusterMaxEnd) {
      flushCluster();
      colEnds = [];
    }
    let col = colEnds.findIndex((end) => end < item.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(item.endMin);
    } else {
      colEnds[col] = item.endMin;
    }
    cluster.push({ ...item, col });
    clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
  }
  flushCluster();
  return result;
}

function toLocalDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function CalendarPage() {
  const { selectedDate, setSelectedDate, openCreateModal, refreshTick, triggerRefresh, addToast } = useUiStore();
  const [viewMode, setViewMode] = useState<'DAY' | 'WEEK' | 'MONTH'>('DAY');
  const [occurrences, setOccurrences] = useState<ScheduleOccurrence[]>([]);
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const range = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    if (viewMode === 'DAY') {
      const from = new Date(`${selectedDate}T00:00:00+07:00`).toISOString();
      const to = new Date(`${selectedDate}T23:59:59.999+07:00`).toISOString();
      return { from, to };
    }
    if (viewMode === 'WEEK') {
      const dayOfWeek = base.getDay();
      const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const mon = new Date(base);
      mon.setDate(base.getDate() + mondayOffset);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      return {
        from: new Date(`${toLocalDateStr(mon)}T00:00:00+07:00`).toISOString(),
        to: new Date(`${toLocalDateStr(sun)}T23:59:59.999+07:00`).toISOString(),
      };
    }
    // MONTH
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
    return {
      from: new Date(`${toLocalDateStr(first)}T00:00:00+07:00`).toISOString(),
      to: new Date(`${toLocalDateStr(last)}T23:59:59.999+07:00`).toISOString(),
    };
  }, [selectedDate, viewMode]);

  useEffect(() => {
    const q = new URLSearchParams({ from: range.from, to: range.to });
    if (searchText.trim()) q.set('search', searchText.trim());
    apiRequest<{ occurrences: ScheduleOccurrence[] }>(`/occurrences?${q.toString()}`)
      .then((res) => setOccurrences(res.occurrences))
      .catch(() => {});
  }, [range, searchText, refreshTick]);

  const weekDays = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    const dayOfWeek = base.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(base);
    monday.setDate(base.getDate() + mondayOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return { iso: toLocalDateStr(d), label: WEEK_LABELS[d.getDay()], dayNum: d.getDate() };
    });
  }, [selectedDate]);

  const monthCells = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const startOffset = first.getDay() === 0 ? 6 : first.getDay() - 1;
    const totalDays = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= totalDays; d++) {
      const dt = new Date(base.getFullYear(), base.getMonth(), d);
      cells.push({ dateStr: toLocalDateStr(dt), dayNum: d });
    }
    return cells;
  }, [selectedDate]);

  const shiftDate = (deltaDays: number) => {
    const d = new Date(`${selectedDate}T00:00:00`);
    d.setDate(d.getDate() + deltaDays);
    setSelectedDate(toLocalDateStr(d));
  };

  const todayStr = toLocalDateStr(new Date());

  const toggleComplete = async (occ: ScheduleOccurrence) => {
    const nextStatus = occ.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    if (nextStatus === 'COMPLETED' && toLocalDateStr(new Date(occ.start_at)) > todayStr) {
      addToast('error', 'Chưa đến ngày thực hiện — không thể đánh dấu hoàn thành trước ngày!');
      return;
    }
    try {
      await apiRequest(`/occurrences/${occ.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      triggerRefresh();
      addToast('success', nextStatus === 'COMPLETED' ? 'Đã hoàn thành công việc.' : 'Đã mở lại công việc.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật.');
    }
  };

  const selectedDateFormatted = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  return (
    <div className="space-y-4">
      {/* Header matching Screenshot 2 top-right */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Lịch</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSearch((s) => !s)}
            className="rounded-xl bg-white p-2 text-slate-600 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-200"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedDate(toLocalDateStr(new Date()))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-violet-700 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-violet-300"
          >
            <CalendarIcon className="h-3.5 w-3.5" /> Hôm nay
          </button>
        </div>
      </div>

      {showSearch && (
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Tìm kiếm lịch trình..."
          className="w-full rounded-2xl border border-violet-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
      )}

      {/* Segmented Switch: Ngày | Tuần | Tháng */}
      <div className="grid grid-cols-3 rounded-2xl bg-white/80 p-1 shadow-sm dark:bg-slate-900">
        {(['DAY', 'WEEK', 'MONTH'] as const).map((m) => (
          <button
            key={m}
            onClick={() => setViewMode(m)}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              viewMode === m
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            {m === 'DAY' ? 'Ngày' : m === 'WEEK' ? 'Tuần' : 'Tháng'}
          </button>
        ))}
      </div>

      {/* Navigation + 7-day strip */}
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => shiftDate(viewMode === 'MONTH' ? -30 : viewMode === 'WEEK' ? -7 : -1)}
          className="rounded-xl bg-white p-2 text-slate-600 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-300"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-bold capitalize text-slate-800 dark:text-slate-200">{selectedDateFormatted}</p>
        <button
          onClick={() => shiftDate(viewMode === 'MONTH' ? 30 : viewMode === 'WEEK' ? 7 : 1)}
          className="rounded-xl bg-white p-2 text-slate-600 shadow-sm hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-300"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {viewMode !== 'MONTH' && (
        <div className="grid grid-cols-7 gap-1.5">
          {weekDays.map((d) => {
            const active = d.iso === selectedDate;
            return (
              <button
                key={d.iso}
                onClick={() => setSelectedDate(d.iso)}
                className={`flex flex-col items-center rounded-2xl py-2 transition ${
                  active
                    ? 'bg-gradient-to-b from-violet-600 to-indigo-600 text-white shadow-md'
                    : 'bg-white/80 text-slate-600 dark:bg-slate-900/80 dark:text-slate-300'
                }`}
              >
                <span className={`text-[10px] font-semibold ${active ? 'text-violet-100' : 'text-slate-400'}`}>
                  {d.label}
                </span>
                <span className="text-sm font-extrabold">{d.dayNum}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* DAY VIEW: Proportional Continuous Timeline */}
      {viewMode === 'DAY' && (() => {
        const allDayTasks = occurrences.filter((occ) => occ.all_day);
        const timedTasks = occurrences.filter((occ) => !occ.all_day && occ.status !== 'CANCELLED');
        const positioned = layoutTimedOccurrences(timedTasks, selectedDate);

        let minHour = 6;
        let maxHour = 23; // Covers 06:00 through 22:00..23:00
        for (const p of positioned) {
          minHour = Math.min(minHour, Math.floor(p.startMin / 60));
          maxHour = Math.max(maxHour, Math.ceil(p.endMin / 60));
        }
        const startHour = Math.max(0, minHour);
        const endHour = Math.min(24, Math.max(startHour + 1, maxHour));
        const hourRows = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
        const totalHeight = hourRows.length * HOUR_HEIGHT;
        const containerHeight = totalHeight + 28;

        const handleHourSlotClick = (hour: number) => {
          let candidateStart = hour * 60;
          const sortedBounds = [...positioned].sort((a, b) => a.startMin - b.startMin);
          let adjusted = false;
          for (const item of sortedBounds) {
            if (item.startMin <= candidateStart && item.endMin >= candidateStart) {
              candidateStart = item.endMin + 1;
              adjusted = true;
            }
          }
          if (candidateStart >= 24 * 60) {
            addToast('info', 'Ngày này không còn khung giờ trống.');
            return;
          }
          const nextTask = sortedBounds.find((item) => item.startMin > candidateStart);
          let candidateEnd = Math.min(23 * 60 + 59, candidateStart + 60);
          if (nextTask && candidateEnd >= nextTask.startMin) {
            candidateEnd = Math.max(candidateStart + 15, nextTask.startMin - 1);
          }
          const startStr = formatMinutesHHMM(candidateStart);
          const endStr = formatMinutesHHMM(candidateEnd);
          if (adjusted) {
            addToast('info', `Khung giờ đã có lịch, gợi ý bắt đầu từ ${startStr}.`);
          }
          openCreateModal({ date: selectedDate, startTime: startStr, endTime: endStr });
        };

        return (
          <div className="df-glass-card rounded-3xl p-4 space-y-3">
            {allDayTasks.length > 0 && (
              <div className="space-y-1.5 border-b border-slate-100 pb-3 dark:border-slate-800">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Cả ngày</p>
                {allDayTasks.map((occ) => {
                  const isDone = occ.status === 'COMPLETED';
                  const isFuture = toLocalDateStr(new Date(occ.start_at)) > todayStr;
                  return (
                    <div
                      key={occ.id}
                      onClick={() => openCreateModal({ occurrence: occ })}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-2 shadow-sm ${
                        isDone ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'bg-violet-50/90 dark:bg-violet-950/40'
                      }`}
                      style={{ borderLeft: `4px solid ${isDone ? '#22C55E' : occ.category_color || '#8B5CF6'}` }}
                    >
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleComplete(occ);
                        }}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          isDone
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : isFuture
                              ? 'cursor-not-allowed border-slate-300 opacity-45'
                              : 'border-violet-400'
                        }`}
                      >
                        {isDone && <Check className="h-3 w-3" />}
                      </button>
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{occ.title}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="relative flex" style={{ height: `${containerHeight}px` }}>
              {/* Left Hour Gutter */}
              <div className="relative w-12 shrink-0 select-none">
                {hourRows.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute left-0 right-1 text-xs font-medium text-slate-400"
                    style={{ top: `${idx * HOUR_HEIGHT + 2}px` }}
                  >
                    {`${String(hour).padStart(2, '0')}:00`}
                  </div>
                ))}
                <div
                  className="absolute left-0 right-1 text-xs font-medium text-slate-400"
                  style={{ top: `${totalHeight - 6}px` }}
                >
                  {`${String(endHour).padStart(2, '0')}:00`}
                </div>
              </div>

              {/* Right Grid + Proportional Spanning Task Boxes */}
              <div className="relative flex-1">
                {hourRows.map((hour, idx) => (
                  <div
                    key={hour}
                    onClick={() => handleHourSlotClick(hour)}
                    style={{ top: `${idx * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                    className="absolute left-0 right-0 cursor-pointer border-t border-slate-100 transition hover:bg-violet-50/35 dark:border-slate-800 dark:hover:bg-slate-800/35"
                  />
                ))}
                <div
                  style={{ top: `${totalHeight}px` }}
                  className="pointer-events-none absolute left-0 right-0 border-t border-slate-100 dark:border-slate-800"
                />

                {positioned.map(({ occ, startMin, endMin, col, colCount }) => {
                  const isDone = occ.status === 'COMPLETED';
                  const isOverdue = occ.status === 'OVERDUE';
                  const isFuture = toLocalDateStr(new Date(occ.start_at)) > todayStr;
                  const topPx = ((startMin - startHour * 60) / 60) * HOUR_HEIGHT + 2;
                  const rawHeight = ((endMin - startMin) / 60) * HOUR_HEIGHT - 4;
                  const heightPx = Math.max(40, rawHeight);
                  const isCompact = heightPx < 60;
                  const leftPct = (col / colCount) * 100;
                  const widthPct = (1 / colCount) * 100;

                  return (
                    <div
                      key={occ.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        openCreateModal({ occurrence: occ });
                      }}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                        borderLeft: `4px solid ${isDone ? '#22C55E' : isOverdue ? '#EF4444' : occ.category_color || '#8B5CF6'}`,
                      }}
                      className={`absolute z-10 flex cursor-pointer overflow-hidden rounded-2xl px-3.5 shadow-sm transition hover:shadow-md ${
                        isCompact ? 'items-center py-1.5' : 'items-start py-2.5'
                      } ${
                        isDone
                          ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
                          : isOverdue
                            ? 'bg-rose-50/95 dark:bg-rose-950/50'
                            : 'bg-violet-50/95 dark:bg-violet-950/50'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleComplete(occ);
                          }}
                          title={isFuture ? 'Chưa đến ngày thực hiện' : 'Đánh dấu hoàn thành'}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                            isDone
                              ? 'border-emerald-500 bg-emerald-500 text-white'
                              : isFuture
                                ? 'cursor-not-allowed border-slate-300 opacity-45'
                                : 'border-violet-400'
                          }`}
                        >
                          {isDone && <Check className="h-3 w-3" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          {isCompact ? (
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                                {occ.title}
                              </p>
                              <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {formatTime(occ.start_at)}
                                {occ.end_at ? ` - ${formatTime(occ.end_at)}` : ''}
                              </span>
                            </div>
                          ) : (
                            <>
                              <p className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                                {occ.title}
                              </p>
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {formatTime(occ.start_at)}
                                {occ.end_at ? ` - ${formatTime(occ.end_at)}` : ''}
                                {occ.category_name ? ` • ${occ.category_name}` : ''}
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* WEEK VIEW */}
      {viewMode === 'WEEK' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {weekDays.map((d) => {
            const dayTasks = occurrences.filter((o) => toLocalDateStr(new Date(o.start_at)) === d.iso);
            return (
              <div key={d.iso} className="df-glass-card flex flex-col rounded-2xl p-3">
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {d.label} {d.dayNum}
                  </span>
                  <button
                    onClick={() => openCreateModal({ date: d.iso })}
                    className="text-xs font-bold text-violet-600 hover:underline"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1.5">
                  {dayTasks.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Trống</p>
                  ) : (
                    dayTasks.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => openCreateModal({ occurrence: t })}
                        className="block w-full rounded-xl bg-violet-50 p-2 text-left text-xs dark:bg-slate-800"
                        style={{ borderLeft: `3px solid ${t.category_color || '#8B5CF6'}` }}
                      >
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-100">{t.title}</p>
                        <p className="text-[10px] text-slate-500">{formatTime(t.start_at)}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {viewMode === 'MONTH' && (
        <div className="df-glass-card rounded-3xl p-4">
          <div className="mb-2 grid grid-cols-7 text-center text-xs font-bold text-slate-400">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell, idx) => {
              if (!cell.dateStr) return <div key={idx} className="h-20 rounded-xl bg-slate-50/40 dark:bg-slate-900/20" />;
              const dayTasks = occurrences.filter((o) => toLocalDateStr(new Date(o.start_at)) === cell.dateStr);
              const isSelected = cell.dateStr === selectedDate;
              return (
                <button
                  key={cell.dateStr}
                  onClick={() => {
                    setSelectedDate(cell.dateStr!);
                    setViewMode('DAY');
                  }}
                  className={`flex h-20 flex-col items-start rounded-2xl border p-1.5 text-left transition ${
                    isSelected
                      ? 'border-violet-500 bg-violet-50/80 dark:bg-violet-950/50'
                      : 'border-slate-100 bg-white/80 hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900/60'
                  }`}
                >
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{cell.dayNum}</span>
                  <div className="mt-1 w-full space-y-0.5 overflow-hidden">
                    {dayTasks.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        className="truncate rounded px-1 py-0.5 text-[10px] font-semibold text-white"
                        style={{ backgroundColor: t.category_color || '#8B5CF6' }}
                      >
                        {t.title}
                      </div>
                    ))}
                    {dayTasks.length > 2 && (
                      <span className="text-[10px] font-semibold text-violet-600">+{dayTasks.length - 2} nữa</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
