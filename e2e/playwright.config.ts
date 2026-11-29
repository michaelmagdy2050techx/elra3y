import { defineConfig, devices } from '@playwright/test';
import { E2E_ENV, PORTS } from './env.js';

const env = { ...process.env, ...E2E_ENV } as Record<string, string>;
const root = new URL('..', import.meta.url).pathname;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list']],
  use: { trace: 'off', locale: 'ar-EG', timezoneId: 'Africa/Cairo' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 5'], viewport: { width: 375, height: 812 } } },
  ],
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      cwd: root,
      env,
      url: `http://localhost:${PORTS.api}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @alraei/web exec next start --port ${PORTS.web}`,
      cwd: root,
      env,
      url: `http://localhost:${PORTS.web}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @alraei/admin exec vite preview --port ${PORTS.admin} --strictPort`,
      cwd: root,
      env,
      url: `http://localhost:${PORTS.admin}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
