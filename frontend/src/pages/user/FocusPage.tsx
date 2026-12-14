import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

export function FocusPage() {
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState<Array<{ id: string; duration_seconds: number; started_at: string }>>([]);
  const completingRef = useRef(false);
  const { addToast, refreshTick, triggerRefresh } = useUiStore();

  const loadSessions = () => {
    apiRequest<{ sessions: Array<{ id: string; duration_seconds: number; started_at: string }> }>('/focus-sessions')
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  };

  useEffect(() => {
    loadSessions();
  }, [refreshTick]);

  useEffect(() => {
    if (!running || secondsLeft <= 0) return;
    const id = setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(id);
  }, [running, secondsLeft]);

  useEffect(() => {
    if (!running || secondsLeft > 0 || completingRef.current) return;
    completingRef.current = true;
    setRunning(false);
    setSecondsLeft(focusMinutes * 60);
    void apiRequest('/focus-sessions', {
      method: 'POST',
      body: JSON.stringify({ duration_seconds: focusMinutes * 60 }),
    })
      .then(() => {
        addToast('success', 'Hoàn thành phiên tập trung Pomodoro!');
        loadSessions();
        triggerRefresh();
      })
      .catch((err) => {
        addToast('error', err instanceof Error ? err.message : 'Không thể lưu phiên tập trung.');
      })
      .finally(() => {
        completingRef.current = false;
      });
  }, [running, secondsLeft, focusMinutes]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Focus Mode – Pomodoro</h1>

      <div className="df-glass-card flex flex-col items-center rounded-3xl p-8 text-center">
        <div className="mb-4 flex gap-2">
          {[15, 25, 45, 60].map((m) => (
            <button
              key={m}
              onClick={() => {
                setRunning(false);
                setFocusMinutes(m);
                setSecondsLeft(m * 60);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                focusMinutes === m ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {m} phút
            </button>
          ))}
        </div>

        <div className="my-4 flex h-48 w-48 items-center justify-center rounded-full border-8 border-violet-200 bg-white shadow-inner dark:border-violet-900 dark:bg-slate-900">
          <span className="text-4xl font-extrabold tabular-nums text-violet-700 dark:text-violet-300">
            {mins}:{secs}
          </span>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-md"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Tạm dừng' : 'Bắt đầu'}
          </button>
          <button
            onClick={() => {
              setRunning(false);
              setSecondsLeft(focusMinutes * 60);
            }}
            className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 px-4 py-3 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-4 w-4" /> Đặt lại
          </button>
        </div>
      </div>

      <div className="df-glass-card rounded-3xl p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Timer className="h-4 w-4 text-violet-600" /> Lịch sử phiên tập trung
        </h2>
        {sessions.length === 0 ? (
          <p className="text-xs text-slate-500">Chưa có phiên tập trung nào được ghi nhận.</p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div key={s.id} className="flex justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {Math.round(s.duration_seconds / 60)} phút tập trung
                </span>
                <span className="text-slate-400">{new Date(s.started_at).toLocaleString('vi-VN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
