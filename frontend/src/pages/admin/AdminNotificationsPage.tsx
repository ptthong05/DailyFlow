import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, ChevronLeft, ChevronRight, Inbox, Megaphone, Send, UserPlus, UserX } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';

interface SentBroadcastItem {
  id: string;
  title: string;
  message: string;
  recipientCount: number;
  includeConnectedChannels: boolean;
  actorName: string;
  created_at: string;
}

interface AdminInboxNotificationRow {
  id: string;
  title: string;
  message: string;
  channel: string;
  is_read: number;
  created_at: string;
}

const PAGE_SIZE = 20;

export function AdminNotificationsPage() {
  const [sentItems, setSentItems] = useState<SentBroadcastItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [inboxItems, setInboxItems] = useState<AdminInboxNotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [inboxPage, setInboxPage] = useState(1);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [includeChannels, setIncludeChannels] = useState(false);
  const [sending, setSending] = useState(false);

  const { addToast, triggerRefresh, refreshTick } = useUiStore();

  const loadSent = (targetPage = page) => {
    apiRequest<{
      items: SentBroadcastItem[];
      total: number;
      page: number;
      totalPages: number;
    }>(`/admin/notifications/sent?page=${targetPage}&limit=${PAGE_SIZE}`)
      .then((res) => {
        setSentItems(res.items || []);
        setTotal(res.total ?? 0);
        setTotalPages(res.totalPages ?? 1);
      })
      .catch(() => {});
  };

  const loadInbox = () => {
    apiRequest<{ notifications: AdminInboxNotificationRow[]; unreadCount: number }>('/admin/notifications')
      .then((res) => {
        setInboxItems(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSent(page);
  }, [page, refreshTick]);

  useEffect(() => {
    loadInbox();
    const timer = setInterval(loadInbox, 15_000);
    return () => clearInterval(timer);
  }, [refreshTick]);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      addToast('error', 'Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.');
      return;
    }
    setSending(true);
    try {
      const res = await apiRequest<{ message: string }>('/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          include_connected_channels: includeChannels,
        }),
      });
      addToast('success', res.message);
      setTitle('');
      setMessage('');
      setPage(1);
      triggerRefresh();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể gửi thông báo.');
    } finally {
      setSending(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/admin/notifications/read-all', { method: 'PATCH' });
      triggerRefresh();
      addToast('success', 'Đã đánh dấu tất cả thông báo đã nhận là đã đọc.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật trạng thái thông báo.');
    }
  };

  const handleToggleRead = async (n: AdminInboxNotificationRow) => {
    try {
      await apiRequest(`/admin/notifications/${n.id}/read`, {
        method: 'PATCH',
        body: JSON.stringify({ is_read: n.is_read === 0 }),
      });
      triggerRefresh();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật thông báo.');
    }
  };

  const inboxTotalPages = Math.max(1, Math.ceil(inboxItems.length / PAGE_SIZE));
  const pagedInbox = inboxItems.slice((inboxPage - 1) * PAGE_SIZE, inboxPage * PAGE_SIZE);

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Thông báo hệ thống</h2>
        <p className="text-xs text-slate-500">
          Gửi thông báo tới toàn bộ người dùng, theo dõi lịch sử đã gửi và các thông báo nhận được
        </p>
      </div>

      {/* Broadcast Form */}
      <form onSubmit={handleBroadcast} className="df-glass-card space-y-4 rounded-3xl p-5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
          <Megaphone className="h-4 w-4 text-violet-600" /> Gửi thông báo đến toàn bộ User
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Tiêu đề thông báo *
          </label>
          <input
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Thông báo cập nhật hệ thống DailyFlow"
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Nội dung thông báo *
          </label>
          <textarea
            rows={3}
            required
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Nhập nội dung muốn gửi tới tất cả người dùng đang hoạt động..."
            className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeChannels}
              onChange={(e) => setIncludeChannels(e.target.checked)}
              className="rounded border-slate-300 text-violet-600"
            />
            Gửi kèm qua kênh đã kết nối (Telegram / Messenger / Zalo)
          </label>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" /> {sending ? 'Đang gửi...' : 'Gửi đến toàn bộ User'}
          </button>
        </div>
      </form>

      {/* Sent Broadcast Notifications (20 rows/page + horizontal scroll) */}
      <div className="df-glass-card min-w-0 rounded-3xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Thông báo đã gửi</h3>
          </div>
          <span className="text-xs text-slate-500">
            Tổng: <strong>{total}</strong> thông báo ({PAGE_SIZE} dòng/trang)
          </span>
        </div>

        {sentItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">Chưa có thông báo nào đã gửi.</p>
        ) : (
          <div className="df-thin-scrollbar w-full overflow-x-auto pb-2">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Thời gian</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Tiêu đề</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Nội dung</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Người nhận</th>
                  <th className="whitespace-nowrap pb-2.5 pr-4 font-semibold">Kênh gửi</th>
                  <th className="whitespace-nowrap pb-2.5 font-semibold">Người gửi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sentItems.map((item) => (
                  <tr key={item.id} className="text-slate-700 dark:text-slate-200">
                    <td className="whitespace-nowrap py-2.5 pr-4 text-slate-500">
                      {new Date(item.created_at).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td
                      className="min-w-[160px] max-w-[220px] truncate py-2.5 pr-4 font-bold text-slate-900 dark:text-white"
                      title={item.title}
                    >
                      {item.title}
                    </td>
                    <td
                      className="min-w-[220px] max-w-[300px] truncate py-2.5 pr-4 text-slate-600 dark:text-slate-300"
                      title={item.message}
                    >
                      {item.message}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-semibold text-violet-700 dark:text-violet-300">
                      {item.recipientCount} user
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                        {item.includeConnectedChannels ? 'Trong app + Kênh nối' : 'Trong app'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 font-medium">{item.actorName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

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

      {/* Received Notifications Box (Moved all admin inbox alerts here) */}
      <div className="df-glass-card min-w-0 rounded-3xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Thông báo đã nhận</h3>
            {unreadCount > 0 && (
              <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {unreadCount} chưa đọc
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-300"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Đánh dấu tất cả đã đọc
            </button>
          )}
        </div>

        {inboxItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">Chưa có thông báo đã nhận nào.</p>
        ) : (
          <div className="space-y-2.5">
            {pagedInbox.map((n) => {
              const lowerTitle = n.title.toLowerCase();
              const isNewUser = lowerTitle.includes('đăng ký');
              const isDeletedUser = lowerTitle.includes('xóa tài khoản');
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleToggleRead(n)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                    n.is_read === 0
                      ? 'border-violet-200 bg-violet-50/70 dark:border-violet-800 dark:bg-violet-950/30'
                      : 'border-slate-100 bg-white/70 opacity-75 dark:border-slate-800 dark:bg-slate-900/50'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isNewUser
                        ? 'bg-emerald-100 text-emerald-600'
                        : isDeletedUser
                          ? 'bg-rose-100 text-rose-600'
                          : 'bg-violet-100 text-violet-600'
                    }`}
                  >
                    {isNewUser ? (
                      <UserPlus className="h-4 w-4" />
                    ) : isDeletedUser ? (
                      <UserX className="h-4 w-4" />
                    ) : (
                      <Bell className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</p>
                      <span className="text-[10px] text-slate-400">
                        {new Date(n.created_at).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                  </div>
                  {n.is_read === 0 && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-violet-600" />}
                </button>
              );
            })}
          </div>
        )}

        {inboxItems.length > PAGE_SIZE && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-500">
              Trang <strong>{inboxPage}</strong> / {inboxTotalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={inboxPage <= 1}
                onClick={() => setInboxPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Trước
              </button>
              <button
                type="button"
                disabled={inboxPage >= inboxTotalPages}
                onClick={() => setInboxPage((p) => Math.min(inboxTotalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-violet-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Sau <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
