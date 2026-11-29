import 'reflect-metadata';
import { config } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

config({ path: new URL('../../../.env', import.meta.url).pathname, quiet: true });

async function main(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule.register(env), { rawBody: true });
  configureApp(app, env);

  if (env.NODE_ENV !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('معمل الراعي الصالح API')
      .setVersion('0.1.0')
      .setDescription(
        'كل الطلبات اللي بتغير بيانات (POST/PUT/PATCH/DELETE) محتاجة هيدر x-csrf-token من GET /api/auth/csrf',
      )
      .addCookieAuth('rs_pt_at', { type: 'apiKey', in: 'cookie' }, 'patient')
      .addCookieAuth('rs_st_at', { type: 'apiKey', in: 'cookie' }, 'staff')
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc));
  }

  await app.listen(env.API_PORT);
}

void main();
