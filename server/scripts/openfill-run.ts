/**
 * One-off runner for the morning open-fill job from this worktree, using the app's own
 * OpenFillService.preview / OpenFillService.run (fillOpenOrders). Does not start the
 * production API and does not restart pm2.
 *
 * Env is loaded from DOTENV_CONFIG_PATH (required) and is never printed. Other schedulers
 * are forced off so booting Nest cannot start intraday, provisional, lab, or the openfill timer.
 *
 * Usage (from server/):
 *   DOTENV_CONFIG_PATH=/path/to/server/.env npx ts-node --transpile-only scripts/openfill-run.ts preview
 *   DOTENV_CONFIG_PATH=/path/to/server/.env npx ts-node --transpile-only scripts/openfill-run.ts fill
 *
 * Optional: OPENFILL_OUT=/path/to/out.json to write the JSON result (no secrets).
 */
import { config as loadEnv } from 'dotenv';

const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath) {
  console.error('DOTENV_CONFIG_PATH is required (path to the server env file). The file is not printed.');
  process.exit(2);
}
loadEnv({ path: envPath });
// Force every other job timer off in THIS process only. Do not set LQUID_OPENFILL=off
// (that would refuse the real fill). The openfill timer itself is gated by LQUID_SCHEDULER.
process.env.LQUID_SCHEDULER = 'off';
process.env.LQUID_INTRADAY = 'off';
process.env.LQUID_PROVISIONAL = 'off';
process.env.LQUID_LAB = 'off';

import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'fs';
import { AppModule } from '../src/app.module';
import { OpenFillService } from '../src/lquid/openfill.service';
import { TRADING_MODE } from '../src/lquid/lquid.config';
import { etDate, etInstant } from '../src/lquid/core/open-fill';

function redact(s: string): string {
  return s.replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, '<email>');
}

(async () => {
  const mode = process.argv[2];
  if (mode !== 'preview' && mode !== 'fill') {
    console.error('usage: openfill-run.ts preview|fill');
    process.exit(2);
  }
  if (TRADING_MODE !== 'paper') {
    console.error('refused: TRADING_MODE is not paper');
    process.exit(2);
  }
  const now = new Date();
  const key = etDate(now.getTime());
  if (key !== '2026-12-04') {
    console.error(`refused: ET date is ${key}, expected 2026-12-04 (this one-time run is pinned to today)`);
    process.exit(2);
  }
  console.log(`openfill-run ${mode} key=${key} ledgerAt=${new Date(etInstant(key, 9, 30)).toISOString()} mode=${TRADING_MODE}`);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const svc = app.get(OpenFillService);
    const result = mode === 'preview' ? await svc.preview(now) : await svc.run({ now, final: true });
    const json = JSON.stringify(result, null, 2);
    console.log(json);
    const out = process.env.OPENFILL_OUT;
    if (out) writeFileSync(out, json, { mode: 0o600 });
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(`openfill-run failed: ${redact((e as Error).message || String(e))}`);
  process.exit(1);
});
