import 'reflect-metadata';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/bootstrap.js';
import { loadEnv, type Env } from '../../src/config/env.js';
import { MessageOutbox } from '../../src/messaging/log.driver.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { RedisService } from '../../src/redis/redis.module.js';

export interface TestApp {
  app: INestApplication;
  env: Env;
  prisma: PrismaService;
  redis: RedisService;
  outbox: MessageOutbox;
  /** عميل HTTP جديد بكوكيز خاصة بيه (زي متصفح منفصل) */
  client: () => Promise<TestClient>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(
  options: { env?: Record<string, string>; controllers?: Type[] } = {},
): Promise<TestApp> {
  const env = loadEnv({ ...process.env, ...options.env });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(env)],
    controllers: options.controllers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false, rawBody: true });
  configureApp(app, env);
  await app.init();

  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);
  const outbox = app.get(MessageOutbox);

  const reset = async (): Promise<void> => {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) {
      await prisma.$executeRawUnsafe(
        `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
      );
    }
    await redis.flushdb();
    outbox.clear();
  };

  return {
    app,
    env,
    prisma,
    redis,
    outbox,
    client: () => TestClient.create(app),
    reset,
    close: async () => {
      await app.close();
    },
  };
}

/** عميل بيحتفظ بالكوكيز وبيبعت CSRF token أوتوماتيك */
export class TestClient {
  readonly agent: ReturnType<typeof request.agent>;
  private csrf = '';

  private constructor(app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  static async create(app: INestApplication): Promise<TestClient> {
    const client = new TestClient(app);
    const res = await client.agent.get('/api/auth/csrf').expect(200);
    client.csrf = (res.body as { csrfToken: string }).csrfToken;
    return client;
  }

  get(url: string) {
    return this.agent.get(url);
  }

  post(url: string, body?: object) {
    return this.agent
      .post(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.agent
      .patch(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }

  put(url: string, body?: object) {
    return this.agent
      .put(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }

  delete(url: string) {
    return this.agent.delete(url).set('x-csrf-token', this.csrf);
  }
}
