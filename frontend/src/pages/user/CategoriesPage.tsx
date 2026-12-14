import { useEffect, useState } from 'react';
import { FolderKanban, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useUiStore } from '../../stores/uiStore';
import type { Category } from '../../types';

const PRESET_COLORS = ['#8B5CF6', '#3B82F6', '#22C55E', '#F59E0B', '#EC4899', '#EF4444', '#14B8A6'];

export function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#8B5CF6');
  const { addToast, refreshTick, triggerRefresh } = useUiStore();

  const load = () => {
    apiRequest<{ categories: Category[] }>('/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await apiRequest('/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), color }),
      });
      setName('');
      addToast('success', 'Đã tạo danh mục mới.');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể tạo danh mục.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/categories/${id}`, { method: 'DELETE' });
      addToast('info', 'Đã xóa danh mục (lịch trình vẫn được giữ nguyên).');
      triggerRefresh();
      load();
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Không thể xóa danh mục.');
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Danh mục công việc</h1>

      <form onSubmit={handleCreate} className="df-glass-card flex flex-wrap items-center gap-3 rounded-3xl p-4">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tên danh mục mới..."
          className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <div className="flex items-center gap-1.5">
          {PRESET_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-full transition ${color === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" /> Tạo danh mục
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => (
          <div key={cat.id} className="df-glass-card flex items-center justify-between rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-2xl text-white"
                style={{ backgroundColor: cat.color }}
              >
                <FolderKanban className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{cat.name}</p>
                <p className="text-xs text-slate-500">{cat.schedule_count ?? 0} lịch trình</p>
              </div>
            </div>
            <button
              onClick={() => void handleDelete(cat.id)}
              className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
