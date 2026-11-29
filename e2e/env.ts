import { config } from 'dotenv';

config({ path: new URL('../.env', import.meta.url).pathname, quiet: true });

/** بيئة منفصلة للـ E2E: قاعدة بيانات وRedis وبورتات مختلفة عن التطوير */
function derive(url: string, path: string): string {
  const u = new URL(url);
  u.pathname = path;
  return u.toString();
}

const baseDb =
  process.env['DATABASE_URL'] ?? 'postgresql://alraei:alraei_dev_password@localhost:5432/alraei';
const dbName = new URL(baseDb).pathname.replace(/^\//, '');

export const PORTS = { api: 4100, web: 3100, admin: 5180 } as const;
export const STAFF_PASSWORD = 'E2E-Staff-Password-1';
export const OTP = '123456';

export const E2E_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: process.env['E2E_DATABASE_URL'] ?? derive(baseDb, `/${dbName}_e2e`),
  REDIS_URL:
    process.env['E2E_REDIS_URL'] ??
    derive(process.env['REDIS_URL'] ?? 'redis://localhost:6379', '/14'),
  API_PORT: String(PORTS.api),
  PUBLIC_WEB_URL: `http://localhost:${PORTS.web}`,
  CORS_ORIGINS: `http://localhost:${PORTS.web},http://localhost:${PORTS.admin}`,
  JWT_ACCESS_SECRET: 'e2e-access-secret-e2e-access-secret',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-e2e-refresh-secret',
  OTP_SECRET: 'e2e-otp-secret-e2e-otp-secret-e2e-otp',
  OTP_MODE: 'fixed',
  OTP_FIXED_CODE: OTP,
  STAFF_OTP_DRIVER: 'log',
  WHATSAPP_DRIVER: 'log',
  SMS_DRIVER: 'log',
  COOKIE_SECURE: 'false',
  S3_ENDPOINT: process.env['S3_ENDPOINT'] ?? 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: process.env['S3_BUCKET'] ?? 'alraei-results',
  S3_ACCESS_KEY_ID: process.env['S3_ACCESS_KEY_ID'] ?? 'alraei_minio',
  S3_SECRET_ACCESS_KEY: process.env['S3_SECRET_ACCESS_KEY'] ?? 'alraei_minio_secret',
  S3_FORCE_PATH_STYLE: 'true',
  FILE_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  SEED_STAFF_PASSWORD: STAFF_PASSWORD,
  API_INTERNAL_URL: `http://localhost:${PORTS.api}`,
  NEXT_PUBLIC_SITE_URL: `http://localhost:${PORTS.web}`,
  NEXT_DIST_DIR: '.next-e2e',
};
