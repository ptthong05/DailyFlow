import { useState } from 'react';
import { Calendar, CheckCircle2, Sparkles, Clock, AlertTriangle, FileEdit } from 'lucide-react';
import { DateInput } from '../../components/DateInput';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface AiProposal {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  reminderMinutes: number;
}

export function AssistantPage() {
  const [prompt, setPrompt] = useState('');
  const [proposal, setProposal] = useState<AiProposal | null>(null);
  const [conflicts, setConflicts] = useState<
    Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>
  >([]);
  const [nextAvailableStartAt, setNextAvailableStartAt] = useState<string | null>(null);
  const [freeSlots, setFreeSlots] = useState<Array<{ startTime: string; endTime: string }>>([]);
  const [loading, setLoading] = useState(false);
  const { addToast, triggerRefresh, openCreateModal } = useUiStore();

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const res = await apiRequest<{
        proposal: AiProposal;
        conflicts: Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>;
        nextAvailableStartAt?: string | null;
      }>('/ai/parse-schedule', {
        method: 'POST',
        body: JSON.stringify({ prompt, consent: true }),
      });
      setProposal(res.proposal);
      setConflicts(res.conflicts || []);
      setNextAvailableStartAt(res.nextAvailableStartAt ?? null);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể phân tích yêu cầu.');
    } finally {
      setLoading(false);
    }
  };

  const updateProposal = (patch: Partial<AiProposal>) => {
    if (!proposal) return;
    const next = { ...proposal, ...patch };
    setProposal(next);
    if ('date' in patch || 'startTime' in patch || 'endTime' in patch) {
      if (next.date && next.startTime) {
        const startIso = new Date(`${next.date}T${next.startTime}:00+07:00`).toISOString();
        const endIso = next.endTime ? new Date(`${next.date}T${next.endTime}:00+07:00`).toISOString() : null;
        if (!endIso || new Date(endIso) > new Date(startIso)) {
          apiRequest<{
            conflicts: Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>;
            nextAvailableStartAt?: string | null;
          }>('/schedules/check-conflict', {
            method: 'POST',
            body: JSON.stringify({ start_at: startIso, end_at: endIso }),
          })
            .then((res) => {
              setConflicts(res.conflicts || []);
              setNextAvailableStartAt(res.nextAvailableStartAt ?? null);
            })
            .catch(() => {});
        }
      }
    }
  };

  const handleConfirmSave = async () => {
    if (!proposal || conflicts.length > 0) return;
    if (!proposal.title.trim()) {
      addToast('error', 'Vui lòng nhập tiêu đề công việc.');
      return;
    }
    if (!proposal.date || !proposal.startTime || !proposal.endTime) {
      addToast('error', 'Vui lòng nhập đầy đủ ngày, giờ bắt đầu và giờ kết thúc.');
      return;
    }
    if (proposal.endTime <= proposal.startTime) {
      addToast('error', 'Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    if (proposal.date < todayStr) {
      addToast('error', 'Chỉ được tạo lịch trình cho hôm nay hoặc các ngày kế tiếp.');
      return;
    }
    try {
      const [integRes, setRes] = await Promise.all([
        apiRequest<{ integrations: Array<{ provider: string; status: string }> }>('/integrations').catch(() => ({
          integrations: [],
        })),
        apiRequest<{ settings: { default_reminder?: number } }>('/settings').catch(() => ({
          settings: {} as { default_reminder?: number },
        })),
      ]);
      const targetChannels: Array<'IN_APP' | 'TELEGRAM' | 'MESSENGER' | 'ZALO'> = ['IN_APP'];
      for (const integ of integRes.integrations || []) {
        if (
          integ.status === 'CONNECTED' &&
          (integ.provider === 'TELEGRAM' || integ.provider === 'MESSENGER' || integ.provider === 'ZALO')
        ) {
          targetChannels.push(integ.provider);
        }
      }
      const minutesBefore =
        typeof setRes.settings?.default_reminder === 'number'
          ? setRes.settings.default_reminder
          : proposal.reminderMinutes;

      await apiRequest('/schedules', {
        method: 'POST',
        body: JSON.stringify({
          title: proposal.title,
          start_at: new Date(`${proposal.date}T${proposal.startTime}:00+07:00`).toISOString(),
          end_at: new Date(`${proposal.date}T${proposal.endTime}:00+07:00`).toISOString(),
          priority: proposal.priority,
          confirm_conflict: false,
          reminders: targetChannels.map((channel) => ({
            minutes_before: minutesBefore,
            channel,
            is_enabled: true,
          })),
        }),
      });
      addToast('success', 'Đã xác nhận và lưu lịch trình từ AI!');
      setProposal(null);
      setPrompt('');
      triggerRefresh();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Lưu thất bại.');
    }
  };

  const loadFreeSlots = async () => {
    try {
      const res = await apiRequest<{ freeSlots: Array<{ startTime: string; endTime: string }> }>('/ai/suggest-schedule', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFreeSlots(res.freeSlots);
      if (res.freeSlots.length === 0) {
        addToast('info', 'Không còn khung giờ trống phù hợp hôm nay.');
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể gợi ý khung giờ trống.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Trợ lý AI tạo lịch</h1>
          <p className="text-xs text-slate-500">Nhập lịch bằng ngôn ngữ tự nhiên – chỉ lưu sau khi bạn xác nhận</p>
        </div>
        <button
          onClick={() => void loadFreeSlots()}
          className="rounded-2xl bg-violet-100 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-300"
        >
          Gợi ý khung giờ trống
        </button>
      </div>

      <form onSubmit={handleAnalyze} className="df-glass-card space-y-3 rounded-3xl p-5">
        <div className="rounded-2xl bg-violet-50/80 px-3.5 py-2.5 text-xs text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
          Bạn nên viết theo cấu trúc:{' '}
          <code className="rounded bg-white/80 px-1.5 py-0.5 font-bold text-violet-700 dark:bg-slate-800 dark:text-violet-300">
            &quot;Tiêu đề&quot; lúc &quot;giờ&quot; ngày &quot;ngày&quot;
          </code>{' '}
          (Ví dụ: <em>&quot;Học tiếng anh&quot; lúc &quot;5 am - 9 am&quot; ngày &quot;14/12&quot;</em>)
        </div>
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='Ví dụ: "Học tiếng anh" lúc "5 am - 9 am" ngày "14/12"'
          className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-md"
          >
            <Sparkles className="h-4 w-4" /> {loading ? 'Đang phân tích...' : 'Phân tích lịch trình'}
          </button>
        </div>
      </form>

      {freeSlots.length > 0 && (
        <div className="df-glass-card rounded-3xl p-4">
          <p className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-200">Khung giờ còn trống hôm nay:</p>
          <div className="flex flex-wrap gap-2">
            {freeSlots.map((s) => (
              <span
                key={s.startTime}
                className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                {s.startTime} – {s.endTime}
              </span>
            ))}
          </div>
        </div>
      )}

      {proposal && (
        <div className="df-glass-card space-y-4 rounded-3xl border-2 border-violet-300 p-5 dark:border-violet-800">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-violet-700 dark:text-violet-300">
              Bản đề xuất lịch trình (Chờ xác nhận)
            </h2>
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-700">
              {proposal.priority}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={proposal.title}
              onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:col-span-2"
            />
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
              <Calendar className="h-4 w-4 text-violet-500" />
              <DateInput
                value={proposal.date}
                onChange={(val) => updateProposal({ date: val })}
                aria-label="Ngày đề xuất"
                className="w-full bg-transparent outline-none dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
              <Clock className="h-4 w-4 text-violet-500" />
              <input
                type="time"
                value={proposal.startTime}
                onChange={(e) => updateProposal({ startTime: e.target.value })}
                className="bg-transparent outline-none dark:text-white"
              />
              <span>→</span>
              <input
                type="time"
                value={proposal.endTime}
                onChange={(e) => updateProposal({ endTime: e.target.value })}
                className="bg-transparent outline-none dark:text-white"
              />
            </div>
          </div>

          {conflicts.length > 0 && (() => {
            const fmtHM = (iso: string) =>
              new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
            const suggestedHM = nextAvailableStartAt ? fmtHM(nextAvailableStartAt) : null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Trùng giờ với:{' '}
                    {conflicts
                      .map((c) =>
                        c.start_at
                          ? `${c.title} (${fmtHM(c.start_at)}${c.end_at ? ` - ${fmtHM(c.end_at)}` : ''})`
                          : c.title
                      )
                      .join(', ')}
                    . {suggestedHM ? `Vui lòng đặt từ ${suggestedHM} trở đi.` : 'Vui lòng chọn giờ khác hoặc từ chối.'}
                  </span>
                </div>
                {suggestedHM && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!nextAvailableStartAt || !proposal) return;
                      const nextStart = new Date(nextAvailableStartAt);
                      const startHHMM = fmtHM(nextAvailableStartAt);
                      const [sh, sm] = proposal.startTime.split(':').map(Number);
                      const [eh, em] = (proposal.endTime || '').split(':').map(Number);
                      const dur = !Number.isNaN(eh) && !Number.isNaN(em) && eh * 60 + em > sh * 60 + sm
                        ? eh * 60 + em - (sh * 60 + sm)
                        : 60;
                      const newEndMin = Math.min(23 * 60 + 59, nextStart.getHours() * 60 + nextStart.getMinutes() + dur);
                      const endHHMM = `${String(Math.floor(newEndMin / 60)).padStart(2, '0')}:${String(newEndMin % 60).padStart(2, '0')}`;
                      updateProposal({ startTime: startHHMM, endTime: endHHMM });
                    }}
                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                  >
                    Đổi sang {suggestedHM}
                  </button>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="rounded-2xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600"
            >
              Từ chối
            </button>
            <button
              type="button"
              onClick={() =>
                openCreateModal({
                  title: proposal.title,
                  date: proposal.date,
                  startTime: proposal.startTime,
                  endTime: proposal.endTime,
                  priority: proposal.priority,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100"
            >
              <FileEdit className="h-4 w-4" /> Điền vào form lịch
            </button>
            {conflicts.length === 0 && (
              <button
                type="button"
                onClick={() => void handleConfirmSave()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Xác nhận &amp; Lưu
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
