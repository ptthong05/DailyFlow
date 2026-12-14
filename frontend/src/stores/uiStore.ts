import { create } from 'zustand';
import type { Priority, ScheduleOccurrence } from '../types';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface UiState {
  selectedDate: string;
  scheduleModalOpen: boolean;
  editingOccurrence: ScheduleOccurrence | null;
  prefillTitle: string | null;
  prefillDate: string | null;
  prefillStartTime: string | null;
  prefillEndTime: string | null;
  prefillPriority: Priority | null;
  refreshTick: number;
  toasts: ToastItem[];
  setSelectedDate: (date: string) => void;
  openCreateModal: (opts?: {
    title?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
    priority?: Priority;
    occurrence?: ScheduleOccurrence | null;
  }) => void;
  closeScheduleModal: () => void;
  triggerRefresh: () => void;
  addToast: (type: ToastItem['type'], message: string) => void;
  removeToast: (id: string) => void;
}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const useUiStore = create<UiState>((set) => ({
  selectedDate: getTodayStr(),
  scheduleModalOpen: false,
  editingOccurrence: null,
  prefillTitle: null,
  prefillDate: null,
  prefillStartTime: null,
  prefillEndTime: null,
  prefillPriority: null,
  refreshTick: 0,
  toasts: [],

  setSelectedDate: (date) => set({ selectedDate: date }),

  openCreateModal: (opts) =>
    set({
      scheduleModalOpen: true,
      editingOccurrence: opts?.occurrence || null,
      prefillTitle: opts?.title || null,
      prefillDate: opts?.date || null,
      prefillStartTime: opts?.startTime || null,
      prefillEndTime: opts?.endTime || null,
      prefillPriority: opts?.priority || null,
    }),

  closeScheduleModal: () =>
    set({
      scheduleModalOpen: false,
      editingOccurrence: null,
      prefillTitle: null,
      prefillDate: null,
      prefillStartTime: null,
      prefillEndTime: null,
      prefillPriority: null,
    }),

  triggerRefresh: () => set((s) => ({ refreshTick: s.refreshTick + 1 })),

  addToast: (type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts, { id, type, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3500);
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
