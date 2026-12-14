import { create } from 'zustand';
import { apiRequest, registerSessionInvalidHandler } from '../services/api';
import type { ThemeMode, User, UserSettings } from '../types';

export type FontSizeMode = 'SMALL' | 'MEDIUM' | 'LARGE';

interface AuthState {
  user: User | null;
  theme: ThemeMode;
  fontSize: FontSizeMode;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string, refreshToken: string) => void;
  updateUser: (user: User) => void;
  setTheme: (theme: ThemeMode) => void;
  setFontSize: (size: FontSizeMode) => void;
  syncSettings: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem('df_user');
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'DARK' || (theme === 'SYSTEM' && prefersDark);
  root.classList.toggle('dark', isDark);
}

export function applyFontSizeToDom(size: FontSizeMode) {
  const px = size === 'SMALL' ? '14px' : size === 'LARGE' ? '18px' : '16px';
  document.documentElement.style.fontSize = px;
}

export function mapDbFontSize(dbSize?: string | null): FontSizeMode {
  if (dbSize === 'SMALL') return 'SMALL';
  if (dbSize === 'LARGE') return 'LARGE';
  return 'MEDIUM';
}

export function mapUiFontSizeToDb(uiSize: FontSizeMode): 'SMALL' | 'NORMAL' | 'LARGE' {
  if (uiSize === 'SMALL') return 'SMALL';
  if (uiSize === 'LARGE') return 'LARGE';
  return 'NORMAL';
}

const initialTheme = (localStorage.getItem('df_theme') as ThemeMode) || 'LIGHT';
applyThemeToDom(initialTheme);
const initialFontSize = (localStorage.getItem('df_font_size') as FontSizeMode) || 'MEDIUM';
applyFontSizeToDom(initialFontSize);

export const useAuthStore = create<AuthState>((set, get) => ({
  user: getStoredUser(),
  theme: initialTheme,
  fontSize: initialFontSize,
  isAuthenticated: Boolean(localStorage.getItem('df_access_token') && getStoredUser()),

  setAuth: (user, accessToken, refreshToken) => {
    localStorage.setItem('df_access_token', accessToken);
    localStorage.setItem('df_refresh_token', refreshToken);
    localStorage.setItem('df_user', JSON.stringify(user));
    set({ user, isAuthenticated: true });
    if (user.role === 'USER') {
      void get().syncSettings();
    }
  },

  updateUser: (user) => {
    localStorage.setItem('df_user', JSON.stringify(user));
    set({ user });
  },

  setTheme: (theme) => {
    localStorage.setItem('df_theme', theme);
    applyThemeToDom(theme);
    set({ theme });
  },

  setFontSize: (fontSize) => {
    localStorage.setItem('df_font_size', fontSize);
    applyFontSizeToDom(fontSize);
    set({ fontSize });
  },

  syncSettings: async () => {
    try {
      const res = await apiRequest<{ settings: UserSettings }>('/settings');
      if (res.settings?.theme) {
        get().setTheme(res.settings.theme);
      }
      if (res.settings?.font_size) {
        get().setFontSize(mapDbFontSize(res.settings.font_size));
      }
    } catch {
      // ignore if unauthenticated or admin
    }
  },

  logout: async () => {
    try {
      if (localStorage.getItem('df_access_token')) {
        await apiRequest('/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore network error on logout
    } finally {
      localStorage.removeItem('df_access_token');
      localStorage.removeItem('df_refresh_token');
      localStorage.removeItem('df_user');
      localStorage.removeItem('df_theme');
      localStorage.removeItem('df_font_size');
      applyThemeToDom('LIGHT');
      applyFontSizeToDom('MEDIUM');
      set({ user: null, isAuthenticated: false, theme: 'LIGHT', fontSize: 'MEDIUM' });
    }
  },

  refreshProfile: async () => {
    try {
      const data = await apiRequest<{ profile: User }>('/profile');
      localStorage.setItem('df_user', JSON.stringify(data.profile));
      set({ user: data.profile, isAuthenticated: true });
    } catch {
      // ignore
    }
  },
}));

registerSessionInvalidHandler(() => {
  applyThemeToDom('LIGHT');
  applyFontSizeToDom('MEDIUM');
  useAuthStore.setState({ user: null, isAuthenticated: false, theme: 'LIGHT', fontSize: 'MEDIUM' });
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.replace('/login');
  }
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'df_theme' && e.newValue) {
      const t = e.newValue as ThemeMode;
      applyThemeToDom(t);
      useAuthStore.setState({ theme: t });
    } else if (e.key === 'df_font_size' && e.newValue) {
      const f = e.newValue as FontSizeMode;
      applyFontSizeToDom(f);
      useAuthStore.setState({ fontSize: f });
    } else if (e.key === 'df_access_token' && !e.newValue) {
      useAuthStore.setState({ user: null, isAuthenticated: false });
    } else if (e.key === 'df_user' && e.newValue) {
      try {
        useAuthStore.setState({ user: JSON.parse(e.newValue) as User, isAuthenticated: Boolean(localStorage.getItem('df_access_token')) });
      } catch {
        // ignore parse error
      }
    }
  });
}
