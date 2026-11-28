import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './config/env.js';

/** إعدادات مشتركة بين التشغيل الفعلي والاختبارات. */
export function configureApp(app: INestApplication, env: Env): void {
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.setGlobalPrefix('api', { exclude: ['health'] });
}
