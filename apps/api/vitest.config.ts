import { config } from 'dotenv';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

config({ path: new URL('../../.env', import.meta.url).pathname, quiet: true });

/** قاعدة بيانات منفصلة للاختبارات: نفس السيرفر واسم القاعدة + _test */
function testDatabaseUrl(): string {
  if (process.env['TEST_DATABASE_URL']) return process.env['TEST_DATABASE_URL'];
  const url = new URL(
    process.env['DATABASE_URL'] ?? 'postgresql://alraei:alraei_dev_password@localhost:5432/alraei',
  );
  url.pathname = `${url.pathname.replace(/^\//, '')}_test`;
  return url.toString();
}

function testRedisUrl(): string {
  if (process.env['TEST_REDIS_URL']) return process.env['TEST_REDIS_URL'];
  const url = new URL(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
  url.pathname = '/15';
  return url.toString();
}

const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl(),
  REDIS_URL: testRedisUrl(),
  JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret',
  JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret',
  OTP_SECRET: 'test-otp-secret-test-otp-secret-test',
  OTP_MODE: 'fixed',
  OTP_FIXED_CODE: '123456',
  WHATSAPP_DRIVER: 'log',
  SMS_DRIVER: 'log',
  STAFF_OTP_DRIVER: 'log',
  COOKIE_SECURE: 'false',
  RUN_WORKERS: 'true',
  MESSAGE_MAX_ATTEMPTS: '2',
  MESSAGE_RETRY_BACKOFF_MS: '50',
  S3_ENDPOINT: process.env['S3_ENDPOINT'] ?? 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'alraei-results-test',
  S3_ACCESS_KEY_ID: process.env['S3_ACCESS_KEY_ID'] ?? 'alraei_minio',
  S3_SECRET_ACCESS_KEY: process.env['S3_SECRET_ACCESS_KEY'] ?? 'alraei_minio_secret',
  S3_FORCE_PATH_STYLE: 'true',
  FILE_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'test-verify-token',
  WHATSAPP_APP_SECRET: 'test-app-secret',
};

// globalSetup بيشتغل في الـ process الرئيسي، فلازم يشوف نفس المتغيرات
Object.assign(process.env, testEnv);

export default defineConfig({
  // swc عشان decorators و emitDecoratorMetadata (الـ DI في NestJS محتاجهم)
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
    // كل ملفات الاختبار بتشارك نفس قاعدة البيانات، فبتشتغل ورا بعض
    fileParallelism: false,
    hookTimeout: 60_000,
    env: testEnv,
  },
});
