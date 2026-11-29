import pg from 'pg';
import { E2E_ENV } from './env.js';

/** قراية مباشرة من قاعدة بيانات الـ E2E (للتأكد من الرسايل اللي اتبعتت مثلاً) */
export async function query<T extends pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString: E2E_ENV['DATABASE_URL'] });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** بيستنى لحد ما الشرط يتحقق (الرسايل بتتبعت من الطابور في الخلفية) */
export async function eventually<T>(
  fn: () => Promise<T | undefined | null>,
  timeoutMs = 15_000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('eventually: timed out');
    await new Promise((r) => setTimeout(r, 250));
  }
}
