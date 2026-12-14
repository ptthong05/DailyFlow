import { Download, Monitor, Smartphone } from 'lucide-react';

export function InstallPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Cài đặt ứng dụng (PWA)</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Cài đặt DailyFlow trực tiếp lên màn hình chính mà không cần qua App Store hay Google Play.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="df-glass-card rounded-3xl p-5">
          <Smartphone className="mb-3 h-7 w-7 text-violet-600" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Android (Chrome / Edge)</h2>
          <ol className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <li>1. Mở DailyFlow trên Chrome.</li>
            <li>2. Chạm biểu tượng menu <strong>⋮</strong> ở góc trên.</li>
            <li>3. Chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong>.</li>
          </ol>
        </div>

        <div className="df-glass-card rounded-3xl p-5">
          <Download className="mb-3 h-7 w-7 text-indigo-600" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">iOS (Safari)</h2>
          <ol className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <li>1. Mở DailyFlow bằng trình duyệt Safari.</li>
            <li>2. Chạm nút <strong>Chia sẻ (Share)</strong> ở thanh dưới.</li>
            <li>3. Chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.</li>
          </ol>
        </div>

        <div className="df-glass-card rounded-3xl p-5">
          <Monitor className="mb-3 h-7 w-7 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Máy tính (Windows / macOS)</h2>
          <ol className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <li>1. Mở DailyFlow bằng Chrome hoặc Edge.</li>
            <li>2. Nhấn biểu tượng <strong>Cài đặt</strong> trên thanh địa chỉ.</li>
            <li>3. Xác nhận mở ứng dụng ở chế độ standalone.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
