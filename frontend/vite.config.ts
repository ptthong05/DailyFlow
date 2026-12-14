import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'DailyFlow – Quản lý lịch trình cá nhân thông minh',
        short_name: 'DailyFlow',
        description: 'Nền tảng quản lý lịch trình cá nhân thông minh và nhắc nhở tự động',
        theme_color: '#8B5CF6',
        background_color: '#F8F7FF',
        display: 'standalone',
        start_url: '/dashboard',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
