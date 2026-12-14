// Node 18 compatibility: MongoDB driver uses globalThis.crypto (Web Crypto API)
import { webcrypto } from 'crypto';
if (typeof (globalThis as any).crypto === 'undefined') {
  (globalThis as any).crypto = webcrypto;
}

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // behind Caddy on the same machine: take the client address from X-Forwarded-For only when the hop is local (login limiter)
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableCors({
    origin: configService.get('FRONTEND_URL'),
    credentials: true,
  });

  const port = configService.get<number>('PORT') || 3001;
  const host = configService.get<string>('LISTEN_HOST') || '127.0.0.1';
  await app.listen(port, host);
  console.log(`Server running on http://${host}:${port}/api`);
}
bootstrap();
