import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import pg from 'pg';
import { Redis } from 'ioredis';
import { E2E_ENV } from './env.js';

/**
 * بيتشغل قبل Playwright: قاعدة بيانات E2E جديدة (migrations + seed)، و Redis فاضي،
 * وبناء نسخ الإنتاج من الـ 3 تطبيقات بإعدادات الـ E2E.
 */
async function prepare(): Promise<void> {
  const url = new URL(E2E_ENV['DATABASE_URL']!);
  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith('_e2e')) throw new Error(`Refusing to use non-e2e database ${dbName}`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${dbName}"`);
  await client.end();

  const env = { ...process.env, ...E2E_ENV };
  const api = new URL('../apps/api', import.meta.url).pathname;
  execSync('pnpm exec prisma migrate deploy', { cwd: api, env, stdio: 'pipe' });
  execSync('pnpm exec tsx prisma/seed.ts', { cwd: api, env, stdio: 'pipe' });

  const redis = new Redis(E2E_ENV['REDIS_URL']!);
  await redis.flushdb();
  await redis.quit();

  // قاعدة البيانات اتعملت من جديد، فالـ ids اتغيرت: بيانات Next المتخزنة من التشغيل اللي فات مبقتش صالحة
  rmSync(new URL('../apps/web/.next-e2e/cache', import.meta.url).pathname, {
    recursive: true,
    force: true,
  });

  if (process.env['E2E_SKIP_BUILD'] !== '1') {
    const root = new URL('..', import.meta.url).pathname;
    for (const pkg of ['@alraei/api', '@alraei/web', '@alraei/admin']) {
      console.log(`Building ${pkg}...`);
      execSync(`pnpm --filter ${pkg} build`, { cwd: root, env, stdio: 'inherit' });
    }
  }
}

await prepare();
