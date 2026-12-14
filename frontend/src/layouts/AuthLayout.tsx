import { Outlet, Link } from 'react-router-dom';

export function AuthLayout() {
  return (
    <div className="df-lavender-bg flex min-h-screen flex-col items-center justify-center p-4">
      <Link to="/" className="mb-6 flex items-center gap-2.5">
        <img src="/icon.svg" alt="DailyFlow" className="h-10 w-10 rounded-2xl shadow-md" />
        <div>
          <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">DailyFlow</span>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Quản lý lịch trình thông minh</p>
        </div>
      </Link>
      <div className="df-glass-card w-full max-w-md rounded-3xl p-7">
        <Outlet />
      </div>
    </div>
  );
}
