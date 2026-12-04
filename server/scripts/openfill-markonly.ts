/** One-off MARK-ONLY refresh: IntradayService.markPortfolio() only (stored 1h bars, no Yahoo, no ladder, no fills). Paper only. */
import { config as loadEnv } from 'dotenv';
const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath) { console.error('DOTENV_CONFIG_PATH required'); process.exit(2); }
loadEnv({ path: envPath });
process.env.LQUID_SCHEDULER = 'off'; process.env.LQUID_INTRADAY = 'off'; process.env.LQUID_PROVISIONAL = 'off'; process.env.LQUID_LAB = 'off';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { IntradayService } from '../src/lquid/intraday.service';
import { TRADING_MODE } from '../src/lquid/lquid.config';
(async () => {
  if (TRADING_MODE !== 'paper') { console.error('refused: not paper'); process.exit(2); }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const svc: any = app.get(IntradayService);
    console.log('markPortfolio ->', JSON.stringify(await svc.markPortfolio()));
  } finally { await app.close(); }
})().catch((e) => { console.error(String((e as Error).message).replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')); process.exit(1); });
