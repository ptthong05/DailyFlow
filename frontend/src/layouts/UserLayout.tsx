import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Home,
  ListTodo,
  LogOut,
  Plus,
  Sparkles,
  Target,
  Timer,
  Flame,
  User as UserIcon,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { UserAvatar } from '../components/UserAvatar';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';
import { ScheduleFormModal } from '../components/ScheduleFormModal';
import { QuickScheduleChatWidget } from '../components/QuickScheduleChatWidget';

const desktopNav = [
  { to: '/dashboard', label: 'Trang chủ', icon: Home },
  { to: '/calendar', label: 'Lịch', icon: CalendarDays },
  { to: '/schedules', label: 'Lịch trình', icon: ListTodo },
  { to: '/categories', label: 'Danh mục', icon: FolderKanban },
  { to: '/statistics', label: 'Thống kê', icon: BarChart3 },
  { to: '/notifications', label: 'Thông báo', icon: Bell },
  { to: '/assistant', label: 'Trợ lý AI', icon: Sparkles },
  { to: '/habits', label: 'Thói quen', icon: Flame },
  { to: '/goals', label: 'Mục tiêu', icon: Target },
  { to: '/focus', label: 'Focus Mode', icon: Timer },
  { to: '/settings', label: 'Cá nhân & Cài đặt', icon: UserIcon },
];

const mobileQuickTabs = [
  { to: '/dashboard', label: 'Trang chủ', icon: Home },
  { to: '/habits', label: 'Thói quen', icon: Flame },
  { to: '/goals', label: 'Mục tiêu', icon: Target },
  { to: '/schedules', label: 'Lịch trình', icon: ListTodo },
  { to: '/focus', label: 'Focus', icon: Timer },
  { to: '/assistant', label: 'Trợ lý AI', icon: Sparkles },
];

export function UserLayout() {
  const { user, logout, refreshProfile, syncSettings } = useAuthStore();
  const { openCreateModal, refreshTick, triggerRefresh } = useUiStore();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const syncVersionRef = useRef<number | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollArrows = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateScrollArrows();
    window.addEventListener('resize', updateScrollArrows);
    return () => window.removeEventListener('resize', updateScrollArrows);
  }, []);

  const handleTabsMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = tabsScrollRef.current;
    if (!el || e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };

    const onMove = (ev: MouseEvent) => {
      if (!dragStateRef.current.active || !tabsScrollRef.current) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      if (Math.abs(dx) > 4) {
        dragStateRef.current.moved = true;
      }
      tabsScrollRef.current.scrollLeft = dragStateRef.current.scrollLeft - dx;
    };

    const onUp = () => {
      dragStateRef.current.active = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setTimeout(() => {
        dragStateRef.current.moved = false;
      }, 0);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    void refreshProfile();
    void syncSettings();
  }, [refreshProfile, syncSettings]);

  useEffect(() => {
    apiRequest<{ unreadCount: number }>('/notifications')
      .then((res) => setUnreadCount(res.unreadCount))
      .catch(() => {});
  }, [refreshTick]);

  // Poll sync version so completions marked from Telegram / Messenger / Zalo sync live to web UI
  useEffect(() => {
    let active = true;
    const pollSync = () => {
      if (document.visibilityState === 'hidden') return;
      apiRequest<{ version: number }>('/schedules/sync-version')
        .then((res) => {
          if (!active) return;
          if (syncVersionRef.current !== null && res.version > syncVersionRef.current) {
            triggerRefresh();
          }
          syncVersionRef.current = res.version;
        })
        .catch(() => {});
    };
    pollSync();
    const timer = setInterval(pollSync, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [triggerRefresh]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="df-lavender-bg flex min-h-screen">
      {/* Desktop Sidebar (SRS 9.4) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-violet-100 bg-white/80 p-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 lg:flex">
        <div className="space-y-5 overflow-y-auto">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <img src="/icon.svg" alt="DailyFlow" className="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <span className="text-lg font-extrabold text-slate-900 dark:text-white">DailyFlow</span>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Lịch trình mỗi ngày</p>
            </div>
          </div>

          <button
            onClick={() => openCreateModal()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-500/20 transition hover:from-violet-700 hover:to-indigo-700"
          >
            <Plus className="h-4 w-4" /> Tạo lịch trình
          </button>

          <nav className="space-y-1">
            {desktopNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20'
                        : 'text-slate-600 hover:bg-violet-50 hover:text-violet-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.to === '/notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex items-center gap-3 rounded-2xl bg-violet-50/70 px-3 py-2 dark:bg-slate-800/80">
            <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} fallback="U" className="h-9 w-9 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{user?.full_name}</p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-950/30"
          >
            <LogOut className="h-4 w-4" /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-36 lg:pb-20">
        {/* Mobile Quick Access Strip for Habits, Goals & Tools */}
        <div className="sticky top-0 z-30 flex items-center gap-1 border-b border-violet-100/70 bg-white/85 px-2 pb-1.5 pt-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 lg:hidden">
          {canScrollLeft && (
            <button
              type="button"
              aria-label="Cuộn sang trái"
              onClick={() => tabsScrollRef.current?.scrollBy({ left: -140, behavior: 'smooth' })}
              className="mb-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 hover:bg-violet-200 dark:bg-slate-800 dark:text-violet-300"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          <div
            ref={tabsScrollRef}
            onScroll={updateScrollArrows}
            onMouseDown={handleTabsMouseDown}
            onClickCapture={(e) => {
              if (dragStateRef.current.moved) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            onWheel={(e) => {
              const el = tabsScrollRef.current;
              if (!el || el.scrollWidth <= el.clientWidth) return;
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                el.scrollLeft += e.deltaY;
              }
            }}
            className="df-thin-scrollbar flex min-w-0 flex-1 cursor-grab select-none items-center gap-1.5 overflow-x-auto pb-2 active:cursor-grabbing touch-pan-x"
          >
            {mobileQuickTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  draggable={false}
                  className={({ isActive }) =>
                    `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                        : 'bg-violet-50/80 text-slate-600 hover:bg-violet-100 dark:bg-slate-800 dark:text-slate-300'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </NavLink>
              );
            })}
          </div>
          {canScrollRight && (
            <button
              type="button"
              aria-label="Cuộn sang phải"
              onClick={() => tabsScrollRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
              className="mb-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 hover:bg-violet-200 dark:bg-slate-800 dark:text-violet-300"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 sm:px-6 lg:py-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation matching Screenshot 2 */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-violet-100 bg-white/95 px-2 pb-2 pt-1.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-around">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${
                isActive ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'
              }`
            }
          >
            <Home className="h-5 w-5" />
            <span>Trang chủ</span>
          </NavLink>

          <NavLink
            to="/calendar"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${
                isActive ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'
              }`
            }
          >
            <CalendarDays className="h-5 w-5" />
            <span>Lịch</span>
          </NavLink>

          <button
            onClick={() => openCreateModal()}
            aria-label="Thêm lịch trình"
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-500/40 transition active:scale-95"
          >
            <Plus className="h-7 w-7" />
          </button>

          <NavLink
            to="/statistics"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${
                isActive ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'
              }`
            }
          >
            <BarChart3 className="h-5 w-5" />
            <span>Thống kê</span>
          </NavLink>

          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${
                isActive ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'
              }`
            }
          >
            <UserIcon className="h-5 w-5" />
            <span>Cá nhân</span>
          </NavLink>
        </div>
      </nav>

      <QuickScheduleChatWidget />
      <ScheduleFormModal />
    </div>
  );
}
