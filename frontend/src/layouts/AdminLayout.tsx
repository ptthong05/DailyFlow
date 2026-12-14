import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Home,
  LogOut,
  Mail,
  Menu,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { UserAvatar } from '../components/UserAvatar';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';

const adminNav = [
  { to: '/admin/dashboard', label: 'Tổng quan', icon: Home },
  { to: '/admin/users', label: 'Quản lý tài khoản', icon: Users },
  { to: '/admin/email-google', label: 'Cấu hình Email & Google', icon: Mail },
  { to: '/admin/notifications', label: 'Thông báo', icon: Bell },
];

export function AdminLayout() {
  const { user, logout } = useAuthStore();
  const { refreshTick, triggerRefresh } = useUiStore();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState<
    Array<{ id: string; title: string; message: string; is_read: number; created_at: string }>
  >([]);
  const [bellOpen, setBellOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadNotifications = () => {
    apiRequest<{
      unreadCount: number;
      notifications: Array<{ id: string; title: string; message: string; is_read: number; created_at: string }>;
    }>('/admin/notifications')
      .then((res) => {
        setUnreadCount(res.unreadCount);
        setRecentNotifs(res.notifications.slice(0, 5));
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 15_000);
    return () => clearInterval(timer);
  }, [refreshTick]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="df-lavender-bg flex min-h-screen">
      {/* Left Sidebar matching Screenshot 1 */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col justify-between border-r border-violet-100/80 bg-white/90 p-4 backdrop-blur-xl transition-transform dark:border-slate-800 dark:bg-slate-900/95 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="mb-6 flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-2.5">
              <img src="/icon.svg" alt="DailyFlow" className="h-9 w-9 rounded-xl shadow-sm" />
              <div>
                <span className="text-lg font-extrabold text-slate-900 dark:text-white">DailyFlow</span>
                <div>
                  <span className="inline-block rounded-md bg-violet-600 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
                    ADMIN
                  </span>
                </div>
              </div>
            </div>
            <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-1 text-slate-500 lg:hidden">
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="space-y-1.5">
            {adminNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/25'
                        : 'text-slate-600 hover:bg-violet-50 hover:text-violet-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.to === '/admin/notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <LogOut className="h-4 w-4 text-slate-500" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar matching Screenshot 1 */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-violet-100/70 bg-white/70 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Trang quản trị</h1>
          </div>

          <form onSubmit={handleSearchSubmit} className="hidden max-w-md flex-1 items-center sm:flex">
            <div className="flex w-full items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-3.5 py-2 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm tài khoản, lịch trình, thông báo..."
                className="w-full bg-transparent text-xs text-slate-700 outline-none dark:text-slate-200"
              />
              <kbd className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                Ctrl + K
              </kbd>
            </div>
          </form>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-label="Thông báo quản trị"
              className="relative rounded-full p-2 text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 top-12 z-50 w-80 overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Thông báo ({unreadCount} mới)
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        void apiRequest('/admin/notifications/read-all', { method: 'PATCH' })
                          .then(() => triggerRefresh())
                          .catch(() => {});
                      }}
                      className="text-[11px] font-bold text-violet-600 hover:underline"
                    >
                      Đọc tất cả
                    </button>
                  )}
                </div>
                <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                  {recentNotifs.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-400">Chưa có thông báo nào.</p>
                  ) : (
                    recentNotifs.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          if (n.is_read === 0) {
                            void apiRequest(`/admin/notifications/${n.id}/read`, {
                              method: 'PATCH',
                              body: JSON.stringify({ is_read: true }),
                            })
                              .then(() => triggerRefresh())
                              .catch(() => {});
                          }
                          navigate('/admin/notifications');
                        }}
                        className={`block w-full px-4 py-2.5 text-left text-xs transition hover:bg-violet-50/50 dark:hover:bg-slate-800 ${
                          n.is_read === 0 ? 'bg-violet-50/60 dark:bg-violet-950/30' : ''
                        }`}
                      >
                        <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen(false);
                    navigate('/admin/notifications');
                  }}
                  className="block w-full border-t border-slate-100 bg-violet-50/60 py-2.5 text-center text-xs font-bold text-violet-700 hover:bg-violet-100 dark:border-slate-800 dark:bg-slate-800 dark:text-violet-300"
                >
                  Quản lý &amp; Gửi thông báo →
                </button>
              </div>
            )}

            <button
              onClick={() => navigate('/admin/profile')}
              className="flex items-center gap-2.5 rounded-2xl py-1 pl-1 pr-2 transition hover:bg-violet-50 dark:hover:bg-slate-800"
            >
              <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} fallback="A" className="h-9 w-9 text-sm" />
              <div className="hidden text-left sm:block">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{user?.full_name || 'Admin'}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Quản trị viên</p>
              </div>
              <ChevronDown className="hidden h-4 w-4 text-slate-400 sm:block" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
