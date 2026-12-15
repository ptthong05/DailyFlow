import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export function PrivacyPolicyPage() {
  return (
    <div className="df-lavender-bg min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-2xl border border-violet-200 bg-white/90 px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" /> Về trang chủ DailyFlow
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Privacy Policy
          </span>
        </div>

        <article className="df-glass-card space-y-6 rounded-3xl p-6 text-sm leading-relaxed text-slate-700 dark:text-slate-200 sm:p-8">
          <header className="border-b border-slate-200/80 pb-4 dark:border-slate-800">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              Chính sách quyền riêng tư – DailyFlow
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Cập nhật lần cuối: 15/12/2026 • Ứng dụng: https://daily-flow-gold.vercel.app
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Dữ liệu chúng tôi thu thập</h2>
            <p>
              Khi bạn đăng ký tài khoản hoặc sử dụng <strong>Đăng nhập bằng Google</strong> trên DailyFlow, chúng tôi chỉ
              thu thập thông tin cơ bản cần thiết để vận hành tài khoản:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Họ tên hiển thị, địa chỉ email và ảnh đại diện (từ hồ sơ Google hoặc do bạn tự cập nhật).</li>
              <li>Dữ liệu bạn chủ động tạo trong ứng dụng: lịch trình, danh mục, thói quen, mục tiêu và cài đặt cá nhân.</li>
              <li>Thông tin liên kết kênh nhắc nhở (như Telegram Chat ID) nếu bạn chủ động bật kết nối.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Mục đích sử dụng dữ liệu</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Xác thực đăng nhập, bảo vệ phiên làm việc và gửi mã OTP khôi phục mật khẩu qua email.</li>
              <li>Hiển thị, đồng bộ lịch trình cá nhân và gửi thông báo nhắc nhở đúng giờ theo cấu hình của bạn.</li>
              <li>DailyFlow không bán, cho thuê hay chia sẻ dữ liệu cá nhân của bạn cho bên thứ ba vì mục đích quảng cáo.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Bảo mật &amp; Quyền xóa dữ liệu</h2>
            <p>
              Mật khẩu người dùng được băm an toàn bằng bcrypt và dữ liệu được truyền qua kết nối HTTPS. Bạn có thể yêu cầu
              xóa tài khoản trực tiếp tại mục <strong>Hồ sơ cá nhân</strong> trong ứng dụng hoặc gửi yêu cầu qua email hỗ trợ.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Thông tin liên hệ</h2>
            <p>
              Mọi thắc mắc về quyền riêng tư hoặc hỗ trợ tài khoản, vui lòng liên hệ:{' '}
              <a href="mailto:ptthong.www@gmail.com" className="font-bold text-violet-600 hover:underline">
                ptthong.www@gmail.com
              </a>
              .
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
