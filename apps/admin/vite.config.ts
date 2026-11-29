import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // الـ API على نفس الدومين (/api) عشان الكوكيز تبقى same-origin
  server: { port: 5173, proxy: { '/api': { target: apiUrl, changeOrigin: false } } },
  preview: { port: 5173, proxy: { '/api': { target: apiUrl, changeOrigin: false } } },
  test: { environment: 'jsdom' },
});
