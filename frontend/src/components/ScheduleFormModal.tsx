import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Equal,
  MapPin,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../services/api';
import { DateInput } from './DateInput';
import { useUiStore } from '../stores/uiStore';
import type { Category, NotificationChannel, Priority } from '../types';

const CATEGORY_COLORS = ['#8B5CF6', '#3B82F6', '#22C55E', '#F59E0B', '#EC4899', '#EF4444', '#14B8A6'];

export function ScheduleFormModal() {
  const {
    scheduleModalOpen,
    editingOccurrence,
    prefillTitle,
    prefillDate,
    prefillStartTime,
    prefillEndTime,
    prefillPriority,
    selectedDate,
    closeScheduleModal,
    triggerRefresh,
    addToast,
  } = useUiStore();

  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(selectedDate);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [allDay, setAllDay] = useState(false);
  const [frequency, setFrequency] = useState<'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('NONE');
  const [untilDate, setUntilDate] = useState('');
  const [reminders, setReminders] = useState<number[]>([10]);
  const [channels, setChannels] = useState<NotificationChannel[]>(['IN_APP']);
  const [connectedIntegrations, setConnectedIntegrations] = useState<NotificationChannel[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(CATEGORY_COLORS[0]);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [conflicts, setConflicts] = useState<
    Array<{ id: string; title: string; start_at: string; end_at?: string | null }>
  >([]);
  const [nextAvailableStartAt, setNextAvailableStartAt] = useState<string | null>(null);

  useEffect(() => {
    if (!scheduleModalOpen) return;
    Promise.all([
      apiRequest<{ categories: Category[] }>('/categories'),
      apiRequest<{ settings: { default_reminder?: number } }>('/settings'),
      apiRequest<{ integrations: Array<{ provider: string; status: string }> }>('/integrations').catch(() => ({
        integrations: [],
      })),
      editingOccurrence
        ? apiRequest<{
            schedule: {
              reminders: Array<{ minutes_before: number; channel: NotificationChannel; is_enabled: number | boolean }>;
            };
          }>(`/schedules/${editingOccurrence.schedule_id}`).catch(() => ({
            schedule: {
              reminders: [] as Array<{
                minutes_before: number;
                channel: NotificationChannel;
                is_enabled: number | boolean;
              }>,
            },
          }))
        : Promise.resolve({
            schedule: {
              reminders: [] as Array<{
                minutes_before: number;
                channel: NotificationChannel;
                is_enabled: number | boolean;
              }>,
            },
          }),
    ])
      .then(([catRes, setRes, integRes, schedRes]) => {
        setCategories(catRes.categories);
        if (!editingOccurrence && catRes.categories.length > 0) {
          setCategoryId((prev) => prev || catRes.categories[0].id);
        }
        if (!editingOccurrence && typeof setRes.settings?.default_reminder === 'number') {
          setReminders([setRes.settings.default_reminder]);
        }
        const connected = (integRes.integrations || [])
          .filter((i) => i.status === 'CONNECTED')
          .map((i) => i.provider as NotificationChannel);
        setConnectedIntegrations(connected);
        if (!editingOccurrence) {
          setChannels(['IN_APP', ...connected]);
        } else {
          const rawRems = schedRes.schedule?.reminders || [];
          const activeRems = rawRems.filter((r) => Boolean(r.is_enabled));
          const mins = Array.from(new Set(activeRems.map((r) => r.minutes_before)));
          const chs = Array.from(new Set(activeRems.map((r) => r.channel)));
          if (mins.length > 0) {
            setReminders(mins);
          } else if (typeof setRes.settings?.default_reminder === 'number') {
            setReminders([setRes.settings.default_reminder]);
          }
          setChannels(chs.length > 0 ? chs : ['IN_APP', ...connected]);
        }
      })
      .catch(() => {});
  }, [scheduleModalOpen, editingOccurrence]);

  useEffect(() => {
    if (!scheduleModalOpen) return;
    setConflicts([]);
    setNextAvailableStartAt(null);
    setNewCategoryName('');
    setNewCategoryColor(CATEGORY_COLORS[0]);
    if (editingOccurrence) {
      setTitle(editingOccurrence.title);
      const s = new Date(editingOccurrence.start_at);
      const localDate = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
      setDate(localDate);
      setStartTime(`${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`);
      if (editingOccurrence.end_at) {
        const e = new Date(editingOccurrence.end_at);
        setEndTime(`${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`);
      } else {
        setEndTime('');
      }
      setAllDay(Boolean(editingOccurrence.all_day));
      setCategoryId(editingOccurrence.category_id || '');
      setPriority(editingOccurrence.priority || 'MEDIUM');
      setDescription(editingOccurrence.description || '');
      setLocation(editingOccurrence.location || '');
      setFrequency('NONE');
      setShowAdvanced(Boolean(editingOccurrence.location));
      setShowReminderPicker(false);
    } else {
      setTitle(prefillTitle || '');
      setDate(prefillDate || selectedDate);
      const st = prefillStartTime || '09:00';
      setStartTime(st);
      if (prefillEndTime) {
        setEndTime(prefillEndTime);
      } else {
        const [hh, mm] = st.split(':').map(Number);
        const endH = Math.min(23, (hh || 9) + 2);
        setEndTime(`${String(endH).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}`);
      }
      setAllDay(false);
      setCategoryId('');
      setFrequency('NONE');
      setUntilDate('');
      setReminders([10]);
      setChannels(['IN_APP']);
      setPriority(prefillPriority || 'MEDIUM');
      setDescription('');
      setLocation('');
      setShowAdvanced(false);
    }
  }, [scheduleModalOpen, editingOccurrence, prefillTitle, prefillDate, prefillStartTime, prefillEndTime, prefillPriority, selectedDate]);

  const isLockedForEdit = Boolean(
    editingOccurrence && (editingOccurrence.status === 'COMPLETED' || editingOccurrence.status === 'OVERDUE')
  );

  useEffect(() => {
    if (!scheduleModalOpen || isLockedForEdit || allDay || !date || !startTime) {
      setConflicts([]);
      setNextAvailableStartAt(null);
      return;
    }
    const startIso = new Date(`${date}T${startTime}:00+07:00`).toISOString();
    const endIso = endTime ? new Date(`${date}T${endTime}:00+07:00`).toISOString() : null;
    if (endIso && new Date(endIso) <= new Date(startIso)) {
      setConflicts([]);
      setNextAvailableStartAt(null);
      return;
    }
    apiRequest<{
      conflicts: Array<{ id: string; title: string; start_at: string; end_at?: string | null }>;
      nextAvailableStartAt?: string | null;
    }>('/schedules/check-conflict', {
      method: 'POST',
      body: JSON.stringify({
        start_at: startIso,
        end_at: endIso,
        exclude_schedule_id: editingOccurrence?.schedule_id,
      }),
    })
      .then((res) => {
        setConflicts(res.conflicts || []);
        setNextAvailableStartAt(res.nextAvailableStartAt ?? null);
      })
      .catch(() => {});
  }, [scheduleModalOpen, isLockedForEdit, date, startTime, endTime, allDay, editingOccurrence]);

  const nowLocal = new Date();
  const todayMinStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  if (!scheduleModalOpen) return null;

  const ensureOrCreateCategory = async (rawName: string): Promise<{ category: Category; existed: boolean } | null> => {
    const trimmed = rawName.trim();
    if (!trimmed) return null;
    const existing = categories.find((c) => c.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategoryId(existing.id);
      return { category: existing, existed: true };
    }
    const res = await apiRequest<{ category: Category }>('/categories', {
      method: 'POST',
      body: JSON.stringify({ name: trimmed, color: newCategoryColor }),
    });
    setCategories((prev) => [...prev, res.category]);
    setCategoryId(res.category.id);
    return { category: res.category, existed: false };
  };

  const handleQuickCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed || creatingCategory || isLockedForEdit) return;
    setCreatingCategory(true);
    try {
      const result = await ensureOrCreateCategory(trimmed);
      if (result) {
        setNewCategoryName('');
        const nextIdx = (CATEGORY_COLORS.indexOf(newCategoryColor) + 1) % CATEGORY_COLORS.length;
        setNewCategoryColor(CATEGORY_COLORS[nextIdx]);
        addToast(
          result.existed ? 'info' : 'success',
          result.existed ? `Đã chọn danh mục "${result.category.name}".` : `Đã thêm danh mục "${result.category.name}".`
        );
        if (!result.existed) triggerRefresh();
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể tạo danh mục mới.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const submitForm = async (confirmConflict = false) => {
    if (isLockedForEdit) {
      addToast('error', 'Không thể chỉnh sửa công việc đã hoàn thành hoặc đã quá hạn.');
      return;
    }
    if (!title.trim()) {
      addToast('error', 'Vui lòng nhập tên công việc.');
      return;
    }
    if (!date) {
      addToast('error', 'Vui lòng chọn ngày thực hiện.');
      return;
    }
    if (!allDay && !startTime) {
      addToast('error', 'Vui lòng chọn giờ bắt đầu.');
      return;
    }
    if (!allDay && endTime && endTime <= startTime) {
      addToast('error', 'Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    if (!editingOccurrence && date < todayMinStr) {
      addToast('error', 'Chỉ được tạo lịch trình cho hôm nay hoặc các ngày kế tiếp.');
      return;
    }

    setSubmitting(true);
    try {
      let effectiveCategoryId = categoryId;
      if (newCategoryName.trim()) {
        const createdCat = await ensureOrCreateCategory(newCategoryName);
        if (createdCat) {
          effectiveCategoryId = createdCat.category.id;
          setNewCategoryName('');
        }
      }

      const startIso = allDay
        ? new Date(`${date}T08:00:00+07:00`).toISOString()
        : new Date(`${date}T${startTime}:00+07:00`).toISOString();
      const endIso =
        !allDay && endTime ? new Date(`${date}T${endTime}:00+07:00`).toISOString() : null;

      if (editingOccurrence) {
        const metadataPayload: Record<string, unknown> = {
          title: title.trim(),
          description: description || null,
          location: location || null,
          category_id: effectiveCategoryId || null,
          all_day: allDay,
          priority,
          reminders: reminders.flatMap((m) =>
            (channels.length > 0 ? channels : (['IN_APP'] as NotificationChannel[])).map((ch) => ({
              minutes_before: m,
              channel: ch,
              is_enabled: true,
            }))
          ),
        };
        if (!editingOccurrence.is_recurring) {
          metadataPayload.start_at = startIso;
          metadataPayload.end_at = endIso;
        }

        await apiRequest(`/schedules/${editingOccurrence.schedule_id}`, {
          method: 'PUT',
          body: JSON.stringify(metadataPayload),
        });

        const occTimeChanged =
          Boolean(editingOccurrence.is_recurring) &&
          (startIso !== new Date(editingOccurrence.start_at).toISOString() ||
            (endIso ?? null) !== (editingOccurrence.end_at ? new Date(editingOccurrence.end_at).toISOString() : null));
        if (occTimeChanged) {
          await apiRequest(`/occurrences/${editingOccurrence.id}/reschedule`, {
            method: 'PATCH',
            body: JSON.stringify({
              start_at: startIso,
              end_at: endIso,
              title_override: title.trim(),
            }),
          });
        }
        addToast('success', 'Đã cập nhật lịch trình.');
      } else {
        await apiRequest('/schedules', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            description: description || null,
            location: location || null,
            category_id: effectiveCategoryId || null,
            start_at: startIso,
            end_at: endIso,
            all_day: allDay,
            priority,
            confirm_conflict: confirmConflict,
            recurrence:
              frequency !== 'NONE'
                ? {
                    frequency,
                    interval_value: 1,
                    until_date: untilDate || null,
                    occurrence_limit: 14,
                  }
                : null,
            reminders: reminders.flatMap((m) =>
              (channels.length > 0 ? channels : (['IN_APP'] as NotificationChannel[])).map((ch) => ({
                minutes_before: m,
                channel: ch,
                is_enabled: true,
              }))
            ),
          }),
        });
        addToast('success', 'Tạo lịch trình thành công!');
      }

      triggerRefresh();
      closeScheduleModal();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.details) {
        const det = err.details as {
          conflicts?: Array<{ id: string; title: string; start_at: string; end_at?: string | null }>;
        };
        if (det.conflicts) {
          setConflicts(det.conflicts);
          return;
        }
      }
      addToast('error', err instanceof Error ? err.message : 'Không thể lưu lịch trình.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm(false);
  };

  const selectedCat = categories.find((c) => c.id === categoryId);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 sm:max-w-lg sm:rounded-3xl">
        {/* Header */}
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={closeScheduleModal}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {editingOccurrence ? (isLockedForEdit ? 'Chi tiết lịch trình' : 'Chỉnh sửa lịch trình') : 'Tạo lịch trình'}
          </h2>
          <div className="w-8" />
        </div>

        {isLockedForEdit && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {editingOccurrence?.status === 'COMPLETED'
              ? 'Công việc này đã hoàn thành — không thể chỉnh sửa.'
              : 'Công việc này đã quá hạn — không thể chỉnh sửa.'}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset
            disabled={isLockedForEdit}
            className={isLockedForEdit ? 'pointer-events-none space-y-4 opacity-50 select-none' : 'space-y-4'}
          >
          {/* Task Title */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
              Tên công việc <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="Ví dụ: Học bài 📚, Tập thể dục..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm font-medium text-slate-900 outline-none transition focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              autoFocus
            />
          </div>

          {/* Date & Time */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Thời gian</label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                Cả ngày
              </label>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                <Calendar className="h-4 w-4 text-violet-500" />
                <DateInput
                  min={editingOccurrence ? undefined : todayMinStr}
                  value={date}
                  onChange={setDate}
                  aria-label="Ngày"
                  className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
                />
              </div>
              {!allDay && (
                <div className="flex items-center gap-2">
                  <div className="flex flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                    <Clock className="h-4 w-4 text-slate-400" />
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
                    />
                  </div>
                  <span className="text-slate-400">→</span>
                  <div className="flex flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Recurrence */}
          {!editingOccurrence && (
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Lặp lại</label>
              <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
                <Repeat className="h-4 w-4 text-slate-400" />
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                  className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
                >
                  <option value="NONE">Không lặp lại</option>
                  <option value="DAILY">Hàng ngày</option>
                  <option value="WEEKLY">Hàng tuần</option>
                  <option value="MONTHLY">Hàng tháng</option>
                </select>
              </div>
              {frequency !== 'NONE' && (
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <span>Kết thúc vào ngày (tuỳ chọn):</span>
                  <DateInput
                    value={untilDate}
                    onChange={setUntilDate}
                    aria-label="Ngày kết thúc lặp lại"
                    className="w-36 rounded-lg border border-slate-200 px-2 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  />
                </div>
              )}
            </div>
          )}

          {/* Reminders */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Nhắc nhở <Bell className="h-3.5 w-3.5 text-violet-500" />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {reminders.map((min) => (
                <span
                  key={min}
                  className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300"
                >
                  {min === 0 ? 'Đúng giờ bắt đầu' : `Trước ${min} phút`}
                  <button
                    type="button"
                    onClick={() => setReminders((prev) => prev.filter((x) => x !== min))}
                    className="rounded-full p-0.5 hover:bg-violet-200/70"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setShowReminderPicker((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                <Plus className="h-3.5 w-3.5" /> Thêm nhắc nhở
              </button>
            </div>
            {showReminderPicker && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[0, 5, 10, 15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      if (!reminders.includes(m)) setReminders((prev) => [...prev, m]);
                      setShowReminderPicker(false);
                    }}
                    className="rounded-lg border border-violet-200 px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-800 dark:text-violet-300"
                  >
                    {m === 0 ? 'Đúng giờ' : `${m} phút`}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Danh mục</label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: selectedCat?.color || '#8B5CF6' }}
              />
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none dark:text-slate-100"
              >
                <option value="">Không có danh mục</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-2 flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                title="Nhấn để đổi màu danh mục mới"
                onClick={() => {
                  const idx = CATEGORY_COLORS.indexOf(newCategoryColor);
                  setNewCategoryColor(CATEGORY_COLORS[(idx + 1) % CATEGORY_COLORS.length]);
                }}
                className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white transition hover:scale-110 dark:ring-slate-700"
                style={{ backgroundColor: newCategoryColor }}
              />
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickCreateCategory();
                  }
                }}
                maxLength={100}
                placeholder="Nhập danh mục mới để thêm..."
                className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={!newCategoryName.trim() || creatingCategory}
                onClick={() => void handleQuickCreateCategory()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingCategory ? 'Đang thêm...' : 'Thêm'}
              </button>
            </div>
          </div>

          {/* Priority */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Ưu tiên</label>
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPriority('LOW')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  priority === 'LOW'
                    ? 'bg-white text-emerald-600 shadow-sm dark:bg-slate-700 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ArrowDown className="h-3.5 w-3.5 text-emerald-500" /> Thấp
              </button>
              <button
                type="button"
                onClick={() => setPriority('MEDIUM')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  priority === 'MEDIUM'
                    ? 'border border-violet-300 bg-violet-50 text-violet-700 shadow-sm dark:border-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Equal className="h-3.5 w-3.5 text-violet-600" /> Trung bình
              </button>
              <button
                type="button"
                onClick={() => setPriority('HIGH')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  priority === 'HIGH'
                    ? 'bg-white text-rose-600 shadow-sm dark:bg-slate-700 dark:text-rose-400'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ArrowUp className="h-3.5 w-3.5 text-rose-500" /> Cao
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Ghi chú</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Nhập ghi chú (tùy chọn)..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Collapsible Advanced Fields (NFR-USA-03) */}
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs font-semibold text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950/40"
          >
            <span>Tùy chọn nâng cao (Địa điểm, Kênh thông báo)</span>
            {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdvanced && (
            <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Địa điểm</label>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Phòng họp, Google Meet, Thư viện..."
                    className="w-full bg-transparent text-xs outline-none dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Kênh nhận nhắc nhở (tự động chọn các kênh đã liên kết)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'IN_APP', label: 'Trong ứng dụng' },
                      { id: 'TELEGRAM', label: 'Telegram' },
                      { id: 'MESSENGER', label: 'Messenger' },
                      { id: 'ZALO', label: 'Zalo' },
                      { id: 'WEB_PUSH', label: 'Web Push' },
                    ] as Array<{ id: NotificationChannel; label: string }>
                  ).map((opt) => {
                    const active = channels.includes(opt.id);
                    const isConnected = connectedIntegrations.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'MESSENGER' || opt.id === 'ZALO') {
                            addToast('info', `Tính năng thông báo qua ${opt.label} sắp ra mắt!`);
                            return;
                          }
                          setChannels((prev) => {
                            if (prev.includes(opt.id)) {
                              return prev.length > 1 ? prev.filter((c) => c !== opt.id) : prev;
                            }
                            return [...prev, opt.id];
                          });
                        }}
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/60 dark:text-violet-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                        {isConnected ? ' • Đã nối' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          </fieldset>

          {/* Conflict Warning (Hide confirm when overlapping) */}
          {conflicts.length > 0 && (() => {
            const fmtHM = (iso: string) =>
              new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
            const suggestedHM = nextAvailableStartAt ? fmtHM(nextAvailableStartAt) : null;
            const applySuggestedTime = () => {
              if (!nextAvailableStartAt) return;
              const nextStart = new Date(nextAvailableStartAt);
              const nextDateStr = `${nextStart.getFullYear()}-${String(nextStart.getMonth() + 1).padStart(2, '0')}-${String(nextStart.getDate()).padStart(2, '0')}`;
              const startHHMM = fmtHM(nextAvailableStartAt);
              const [sh, sm] = startTime.split(':').map(Number);
              const [eh, em] = (endTime || '').split(':').map(Number);
              const durMin = !Number.isNaN(eh) && !Number.isNaN(em) && eh * 60 + em > sh * 60 + sm
                ? eh * 60 + em - (sh * 60 + sm)
                : 60;
              const newStartMin = nextStart.getHours() * 60 + nextStart.getMinutes();
              const newEndMin = Math.min(23 * 60 + 59, newStartMin + durMin);
              const endHHMM = `${String(Math.floor(newEndMin / 60)).padStart(2, '0')}:${String(newEndMin % 60).padStart(2, '0')}`;
              setDate(nextDateStr);
              setStartTime(startHHMM);
              setEndTime(endHHMM);
            };
            return (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                <p className="font-bold">Không thể đặt lịch trùng thời gian với {conflicts.length} lịch trình:</p>
                <ul className="mt-1 list-disc pl-4">
                  {conflicts.map((c) => (
                    <li key={c.id}>
                      {c.title} ({fmtHM(c.start_at)}
                      {c.end_at ? ` - ${fmtHM(c.end_at)}` : ''})
                    </li>
                  ))}
                </ul>
                {suggestedHM ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium">
                      Vui lòng đặt giờ bắt đầu từ <b>{suggestedHM}</b> trở đi.
                    </span>
                    <button
                      type="button"
                      onClick={applySuggestedTime}
                      className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                    >
                      Đổi sang {suggestedHM}
                    </button>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[11px]">Vui lòng đổi ngày hoặc khung giờ khác.</p>
                )}
              </div>
            );
          })()}

          {conflicts.length === 0 && (
            <button
              type="submit"
              disabled={submitting || isLockedForEdit}
              className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting ? 'Đang lưu...' : editingOccurrence ? 'Lưu thay đổi' : 'Tạo lịch trình'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
