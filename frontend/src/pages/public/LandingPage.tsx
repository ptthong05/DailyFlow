import { Link, Navigate } from 'react-router-dom';
import { BellRing, CalendarCheck2, ShieldCheck, Smartphone, Sparkles, ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';

export function LandingPage() {
  const { isAuthenticated, user } = useAuthStore();

  if (isAuthenticated && user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard'} replace />;
  }

  return (
    <div className="df-lavender-bg min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="DailyFlow" className="h-10 w-10 rounded-2xl shadow-md" />
          <div>
            <span className="text-xl font-extrabold text-slate-900 dark:text-white">DailyFlow</span>
            <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              PWA v1.1
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="rounded-2xl px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white/80 dark:text-slate-200"
          >
            Đăng nhập
          </Link>
          <Link
            to="/register"
            className="rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-500/25 hover:from-violet-700 hover:to-indigo-700"
          >
            Bắt đầu miễn phí
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/80 px-4 py-1.5 text-xs font-semibold text-violet-700 shadow-sm dark:border-violet-800 dark:bg-slate-900 dark:text-violet-300">
            <Sparkles className="h-3.5 w-3.5" /> Hệ thống quản lý lịch trình cá nhân thông minh
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
            Làm chủ thời gian mỗi ngày cùng{' '}
            <span className="bg-gradient-to-r from-violet-600 to-indigo-600 bg-clip-text text-transparent">
              DailyFlow
            </span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
            Tạo lịch trình nhanh trong 10 giây, quản lý theo ngày/tuần/tháng, tự động nhắc nhở qua Web Push &amp;
            Telegram Bot, cài đặt trực tiếp như ứng dụng di động (PWA).
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-500/30 transition hover:from-violet-700 hover:to-indigo-700"
            >
              Trải nghiệm ngay <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/register"
              className="rounded-2xl border border-violet-200 bg-white/90 px-7 py-3.5 text-sm font-bold text-slate-700 shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Tạo tài khoản mới
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: CalendarCheck2,
              title: 'Lịch trình trực quan',
              desc: 'Timeline hàng ngày, lịch Ngày/Tuần/Tháng, hỗ trợ lịch lặp lại và cảnh báo trùng giờ.',
            },
            {
              icon: BellRing,
              title: 'Nhắc nhở đa kênh',
              desc: 'Scheduler tự động mỗi phút gửi thông báo qua In-App, Web Push và Telegram Bot.',
            },
            {
              icon: Smartphone,
              title: 'Cài đặt PWA tiện lợi',
              desc: 'Thêm trực tiếp vào màn hình chính điện thoại hoặc máy tính không cần App Store.',
            },
            {
              icon: ShieldCheck,
              title: 'Bảo mật & Quản trị',
              desc: 'Phân quyền chặt chẽ USER & ADMIN, bảo vệ dữ liệu cá nhân và giám sát hệ thống.',
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="df-glass-card rounded-3xl p-6">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="mx-auto flex max-w-6xl items-center justify-center gap-4 px-4 pb-8 text-xs text-slate-500 dark:text-slate-400">
        <span>© {new Date().getFullYear()} DailyFlow</span>
        <span>•</span>
        <Link to="/privacy" className="font-semibold text-violet-600 hover:underline dark:text-violet-400">
          Chính sách quyền riêng tư
        </Link>
      </footer>
    </div>
  );
}
