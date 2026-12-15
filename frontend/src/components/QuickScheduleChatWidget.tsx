import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  Plus,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { DateInput } from './DateInput';
import { useUiStore } from '../stores/uiStore';

interface ChatProposal {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  reminderMinutes: number;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text?: string;
  proposal?: ChatProposal;
  conflicts?: Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>;
  nextAvailableStartAt?: string | null;
  saved?: boolean;
  cancelled?: boolean;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  sender: 'bot',
  text: 'Xin chào! Để AI nhận diện chính xác nhất, bạn nên viết theo cấu trúc:\n"Tiêu đề" lúc "giờ" ngày "ngày"\nVí dụ: "Học tiếng anh" lúc "5 am - 9 am" ngày "14/12"',
};

function formatDisplayDate(isoDate: string) {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function QuickScheduleChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);

  const listEndRef = useRef<HTMLDivElement>(null);
  const { triggerRefresh, setSelectedDate, addToast } = useUiStore();

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const handleNewConversation = () => {
    setMessages([{ ...WELCOME_MESSAGE, id: `welcome-${Date.now()}` }]);
    setInput('');
    setSending(false);
    setSavingId(null);
    addToast('info', 'Đã bắt đầu cuộc trò chuyện mới.');
  };

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await apiRequest<{
        proposal: ChatProposal;
        conflicts: Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>;
        nextAvailableStartAt?: string | null;
      }>('/ai/parse-schedule', {
        method: 'POST',
        body: JSON.stringify({ prompt: trimmed, consent: true }),
      });

      const botMsg: ChatMessage = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        proposal: res.proposal,
        conflicts: res.conflicts || [],
        nextAvailableStartAt: res.nextAvailableStartAt ?? null,
        saved: false,
        cancelled: false,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text:
            (err instanceof Error ? err.message : 'Không thể phân tích lịch trình.') +
            ' Hãy thử lại theo cấu trúc: "Tiêu đề" lúc "giờ" ngày "ngày".',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const updateProposalField = (msgId: string, field: keyof ChatProposal, value: string) => {
    const existingMsg = messages.find((m) => m.id === msgId);
    const updatedProposal = existingMsg?.proposal ? { ...existingMsg.proposal, [field]: value } : null;

    setMessages((prev) =>
      prev.map((m) => {
        if (m.id === msgId && m.proposal) {
          return { ...m, proposal: { ...m.proposal, [field]: value } };
        }
        return m;
      })
    );
    if (updatedProposal && (field === 'date' || field === 'startTime' || field === 'endTime')) {
      const p = updatedProposal;
      if (p.date && p.startTime) {
        const startDateObj = new Date(`${p.date}T${p.startTime}:00+07:00`);
        const endDateObj = p.endTime ? new Date(`${p.date}T${p.endTime}:00+07:00`) : null;
        if (!Number.isNaN(startDateObj.getTime()) && (!endDateObj || (!Number.isNaN(endDateObj.getTime()) && endDateObj > startDateObj))) {
          const startIso = startDateObj.toISOString();
          const endIso = endDateObj ? endDateObj.toISOString() : null;
          apiRequest<{
            conflicts: Array<{ id: string; title: string; start_at?: string; end_at?: string | null }>;
            nextAvailableStartAt?: string | null;
          }>('/schedules/check-conflict', {
            method: 'POST',
            body: JSON.stringify({ start_at: startIso, end_at: endIso }),
          })
            .then((res) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === msgId
                    ? { ...m, conflicts: res.conflicts, nextAvailableStartAt: res.nextAvailableStartAt ?? null }
                    : m
                )
              );
            })
            .catch(() => {});
        }
      }
    }
  };

  const nowLocal = new Date();
  const todayMinStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  const handleConfirmSave = async (msg: ChatMessage) => {
    if (!msg.proposal || msg.saved || msg.cancelled || (msg.conflicts && msg.conflicts.length > 0)) return;
    if (!msg.proposal.title.trim()) {
      addToast('error', 'Vui lòng nhập tiêu đề công việc.');
      return;
    }
    if (!msg.proposal.date || !msg.proposal.startTime) {
      addToast('error', 'Vui lòng nhập đầy đủ ngày và giờ bắt đầu.');
      return;
    }
    if (msg.proposal.endTime && msg.proposal.endTime <= msg.proposal.startTime) {
      addToast('error', 'Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    if (msg.proposal.date < todayMinStr) {
      addToast('error', 'Chỉ được tạo lịch trình cho hôm nay hoặc các ngày kế tiếp.');
      return;
    }
    setSavingId(msg.id);
    try {
      const p = msg.proposal;
      const startIso = new Date(`${p.date}T${p.startTime}:00+07:00`).toISOString();
      const endIso = p.endTime ? new Date(`${p.date}T${p.endTime}:00+07:00`).toISOString() : null;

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
        typeof setRes.settings?.default_reminder === 'number' ? setRes.settings.default_reminder : p.reminderMinutes ?? 15;

      await apiRequest('/schedules', {
        method: 'POST',
        body: JSON.stringify({
          title: p.title,
          start_at: startIso,
          end_at: endIso,
          priority: p.priority,
          confirm_conflict: false,
          reminders: targetChannels.map((channel) => ({
            minutes_before: minutesBefore,
            channel,
            is_enabled: true,
          })),
        }),
      });

      setMessages((prev) => [
        ...prev.map((m) => (m.id === msg.id ? { ...m, saved: true } : m)),
        {
          id: `ok-${Date.now()}`,
          sender: 'bot',
          text: `Đã tạo lịch "${p.title}" (${p.startTime} - ${p.endTime}, ngày ${formatDisplayDate(p.date)})!`,
        },
      ]);
      setSelectedDate(p.date);
      triggerRefresh();
      addToast('success', `Đã thêm lịch "${p.title}"`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể lưu lịch trình.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCancelProposal = (msg: ChatMessage) => {
    if (msg.saved || msg.cancelled) return;
    setMessages((prev) => [
      ...prev.map((m) => (m.id === msg.id ? { ...m, cancelled: true } : m)),
      {
        id: `cancel-${Date.now()}`,
        sender: 'bot',
        text: 'Đã huỷ đặt lịch này. Bạn có thể nhập lịch mới bất cứ lúc nào.',
      },
    ]);
  };

  return (
    <>
      {/* Floating Chat Box Launcher at Bottom-Right Corner (above mobile bottom nav) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Mở chat box đặt lịch nhanh"
        className="fixed bottom-[82px] right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-200 bg-white text-violet-600 shadow-lg shadow-violet-500/25 transition hover:scale-105 hover:bg-violet-50 active:scale-95 dark:border-violet-800 dark:bg-slate-900 dark:text-violet-300 lg:bottom-6 lg:right-6"
      >
        {open ? <X className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
        {!open && (
          <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-400 opacity-75" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-violet-600" />
          </span>
        )}
      </button>

      {/* Chat Box Popup */}
      {open && (
        <div className="fixed bottom-[140px] right-3 z-50 flex h-[480px] max-h-[75vh] w-[calc(100vw-1.5rem)] max-w-sm flex-col overflow-hidden rounded-3xl border border-violet-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95 lg:bottom-20 lg:right-6">
          {/* Header */}
          <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
                <MessageSquarePlus className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">Chat đặt lịch AI</p>
                <p className="text-[11px] text-violet-100">Cấu trúc: &quot;Tiêu đề&quot; lúc &quot;giờ&quot; ngày &quot;ngày&quot;</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleNewConversation}
                title="Cuộc trò chuyện mới"
                aria-label="Cuộc trò chuyện mới"
                className="rounded-xl p-1.5 text-white/90 hover:bg-white/20 hover:text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Đóng"
                aria-label="Đóng chat"
                className="rounded-xl p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sticky Structure Hint Bar */}
          <div className="border-b border-violet-100 bg-violet-50/70 px-3.5 py-2 text-[11px] text-violet-800 dark:border-slate-800 dark:bg-violet-950/40 dark:text-violet-200">
            <span className="font-bold">Gợi ý cú pháp:</span>{' '}
            <code className="rounded bg-white/80 px-1.5 py-0.5 font-semibold text-violet-700 dark:bg-slate-800 dark:text-violet-300">
              &quot;Tiêu đề&quot; lúc &quot;giờ&quot; ngày &quot;ngày&quot;
            </code>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.text && (
                  <div
                    className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                      m.sender === 'user'
                        ? 'rounded-br-sm bg-gradient-to-r from-violet-600 to-indigo-600 font-medium text-white'
                        : 'rounded-bl-sm bg-violet-50/90 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {m.text}
                  </div>
                )}

                {m.proposal && (
                  <div className="w-full max-w-[94%] space-y-2.5 overflow-hidden rounded-2xl rounded-bl-sm border border-violet-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-violet-700 dark:text-violet-300">Đã trích xuất lịch</span>
                      {m.saved && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Đã đặt lịch
                        </span>
                      )}
                      {m.cancelled && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                          <XCircle className="h-3 w-3" /> Đã huỷ
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div>
                        <span className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
                          Tiêu đề
                        </span>
                        <input
                          type="text"
                          disabled={Boolean(m.saved || m.cancelled)}
                          value={m.proposal.title}
                          onChange={(e) => updateProposalField(m.id, 'title', e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-violet-500 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <span className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                          <Calendar className="h-3 w-3" /> Ngày
                        </span>
                        <DateInput
                          min={todayMinStr}
                          disabled={Boolean(m.saved || m.cancelled)}
                          value={m.proposal.date}
                          onChange={(val) => updateProposalField(m.id, 'date', val)}
                          aria-label="Ngày lịch trình"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <span className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                          <Clock className="h-3 w-3" /> Giờ
                        </span>
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-[11px] font-medium text-slate-500">Bắt đầu</span>
                            <input
                              type="time"
                              disabled={Boolean(m.saved || m.cancelled)}
                              value={m.proposal.startTime}
                              onChange={(e) => updateProposalField(m.id, 'startTime', e.target.value)}
                              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-[11px] font-medium text-slate-500">Kết thúc</span>
                            <input
                              type="time"
                              disabled={Boolean(m.saved || m.cancelled)}
                              value={m.proposal.endTime}
                              onChange={(e) => updateProposalField(m.id, 'endTime', e.target.value)}
                              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {m.conflicts && m.conflicts.length > 0 && !m.saved && !m.cancelled && (() => {
                      const fmtHM = (iso: string) =>
                        new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
                      const suggestedHM = m.nextAvailableStartAt ? fmtHM(m.nextAvailableStartAt) : null;
                      return (
                        <div className="space-y-1.5 rounded-xl bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
                          <div className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              Trùng giờ với:{' '}
                              {m.conflicts
                                .map((c) =>
                                  c.start_at
                                    ? `${c.title} (${fmtHM(c.start_at)}${c.end_at ? ` - ${fmtHM(c.end_at)}` : ''})`
                                    : c.title
                                )
                                .join(', ')}
                              . {suggestedHM ? `Vui lòng đặt từ ${suggestedHM} trở đi.` : 'Vui lòng đổi giờ khác hoặc huỷ lịch.'}
                            </span>
                          </div>
                          {suggestedHM && m.proposal && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!m.nextAvailableStartAt || !m.proposal) return;
                                const nextStart = new Date(m.nextAvailableStartAt);
                                const startHHMM = fmtHM(m.nextAvailableStartAt);
                                const [sh, sm] = m.proposal.startTime.split(':').map(Number);
                                const [eh, em] = (m.proposal.endTime || '').split(':').map(Number);
                                const dur = !Number.isNaN(eh) && !Number.isNaN(em) && eh * 60 + em > sh * 60 + sm
                                  ? eh * 60 + em - (sh * 60 + sm)
                                  : 60;
                                const newEndMin = Math.min(23 * 60 + 59, nextStart.getHours() * 60 + nextStart.getMinutes() + dur);
                                const endHHMM = `${String(Math.floor(newEndMin / 60)).padStart(2, '0')}:${String(newEndMin % 60).padStart(2, '0')}`;
                                updateProposalField(m.id, 'startTime', startHHMM);
                                updateProposalField(m.id, 'endTime', endHHMM);
                              }}
                              className="rounded-lg bg-amber-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-amber-700"
                            >
                              Đổi sang {suggestedHM}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {!m.saved && !m.cancelled && (
                      <div className="space-y-1.5 pt-0.5">
                        {(!m.conflicts || m.conflicts.length === 0) && (
                          <button
                            type="button"
                            disabled={savingId === m.id}
                            onClick={() => void handleConfirmSave(m)}
                            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
                          >
                            {savingId === m.id ? 'Đang lưu...' : 'Xác nhận đặt lịch'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCancelProposal(m)}
                          className="w-full rounded-xl border border-rose-200 bg-rose-50/70 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          Huỷ lịch
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => void sendPrompt('"Học tiếng anh" lúc "5 am - 9 am" ngày "14/12"')}
                  className="rounded-xl border border-violet-200 bg-violet-50/70 px-2.5 py-1.5 text-left text-[11px] font-medium text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300"
                >
                  Thử: &quot;Học tiếng anh&quot; lúc &quot;5 am - 9 am&quot; ngày &quot;14/12&quot;
                </button>
              </div>
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-violet-50 px-3.5 py-2 text-slate-500 dark:bg-slate-800">
                  Đang phân tích lịch...
                </div>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-100 bg-white/90 p-2.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='"Tiêu đề" lúc "giờ" ngày "ngày"...'
              className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-violet-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Gửi"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
