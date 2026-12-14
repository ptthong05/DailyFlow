import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';
import type { User } from '../types';

interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  fallback?: string;
  className?: string;
}

export function UserAvatar({ name, avatarUrl, fallback = 'U', className = 'h-10 w-10 text-sm' }: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initial = name?.trim().charAt(0)?.toUpperCase() || fallback;
  const showImage = Boolean(avatarUrl && !imgError);

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 font-bold text-white shadow-sm ${className}`}
    >
      {showImage ? (
        <img
          src={avatarUrl || ''}
          alt={name || 'Avatar'}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

/**
 * Center-crops and resizes an uploaded image file to 256x256 JPEG Data URL
 * so avatars remain sharp, lightweight, and compatible with backend JSON limits.
 */
async function resizeAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ảnh quá lớn. Vui lòng chọn ảnh dưới 5MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

    const srcMin = Math.min(img.width, img.height);
    const sx = (img.width - srcMin) / 2;
    const sy = (img.height - srcMin) / 2;
    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, size, size);

    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface EditableAvatarHeaderProps {
  fallback?: string;
  sizeClass?: string;
}

export function EditableAvatarHeader({ fallback = 'U', sizeClass = 'h-16 w-16 text-xl' }: EditableAvatarHeaderProps) {
  const { user, updateUser } = useAuthStore();
  const { addToast } = useUiStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      const dataUrl = await resizeAvatarImage(file);
      const res = await apiRequest<{ profile: User }>('/profile', {
        method: 'PUT',
        body: JSON.stringify({ avatar_url: dataUrl }),
      });
      updateUser(res.profile);
      addToast('success', 'Đã cập nhật ảnh đại diện!');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploading(true);
    try {
      const res = await apiRequest<{ profile: User }>('/profile', {
        method: 'PUT',
        body: JSON.stringify({ avatar_url: null }),
      });
      updateUser(res.profile);
      addToast('info', 'Đã khôi phục ảnh đại diện mặc định.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa ảnh đại diện.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          title="Nhấn để đổi ảnh đại diện"
          className="group relative rounded-full focus:outline-none disabled:opacity-60"
        >
          <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} fallback={fallback} className={sizeClass} />
          <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-violet-600 text-white shadow-sm transition group-hover:scale-110 dark:border-slate-900">
            <Camera className="h-3 w-3" />
          </span>
        </button>

        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{user?.full_name}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60 dark:bg-violet-950/60 dark:text-violet-300"
            >
              {uploading ? 'Đang tải...' : 'Đổi avatar'}
            </button>
            {user?.avatar_url && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleRemoveAvatar()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
              >
                <Trash2 className="h-3 w-3" /> Xóa
              </button>
            )}
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />
    </div>
  );
}
