import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FlowController } from './flow.controller';
import { FlowService } from './flow.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { mongoFlowDb } from './flow.io';

/**
 * Section 5 gate 5: the Flow view is isolated from trading. Modelled on crypto/crypto.isolation.spec.ts.
 * Static: no imports of the paper engine, strategies, scheduler, jobs or order code; no models, no job registration, no
 * write calls; no trading file imports it. Runtime: the DB adapter only reads; every non-GET answers 405 (Allow: GET).
 */
const LQ = join(__dirname, '..');
const SRC = join(LQ, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const src = (f: string) => readFileSync(f, 'utf8');
const prod = (fs: string[]) => fs.filter((f) => f.endsWith('.ts') && !/spec\.ts$/.test(f));
const flowFiles = prod(walk(__dirname));

describe('Flow view is isolated from trading (static)', () => {
  it('has its own module and only these production files', () => {
    expect(flowFiles.map((f) => f.slice(__dirname.length + 1)).sort()).toEqual(['flow.controller.ts', 'flow.core.ts', 'flow.io.ts', 'flow.module.ts', 'flow.service.ts', 'flow.snapshot.ts', 'flow.universe.ts']);
  });
  it('imports only market-time, the universe list, the auth guard, Nest, mongoose types and axios', () => {
    for (const f of flowFiles) {
      const imports = [...src(f).matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      for (const i of imports) expect(['../market-time', '../universe', '../../common/guards/jwt-auth.guard', '@nestjs/common', '@nestjs/mongoose', 'mongoose', 'axios'].includes(i) || i.startsWith('./flow.'), `${f}: ${i}`).toBe(true);
      const code = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/paper\.service|intraday|openfill|scheduler|markrefresh|provisional|phase\.service|core\/|lab\/|jobs\/|session\.service|bench\.service|tiers\.service|lifecycle|weighting|skeptic|strateg/i);
    }
  });
  it('registers no models, no job types, no timers; makes no write calls', () => {
    for (const f of flowFiles) {
      const t = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // code only
      expect(t, f).not.toMatch(/InjectModel|forFeature|MongooseModule|JobQueue|lq_jobs|@Cron|@Interval|setInterval|OnModuleInit|onModuleInit/);
      expect(t, f).not.toMatch(/\.(insert|insertOne|insertMany|update|updateOne|updateMany|replaceOne|delete|deleteOne|deleteMany|bulkWrite|findOneAndUpdate|findOneAndReplace|findOneAndDelete|findByIdAndUpdate|save|create|drop|createIndex)\(/);
      expect(t, f).not.toMatch(/\$out|\$merge/);
      expect(t, f).not.toMatch(/lq_paper_|lq_ledger|lq_equity|lq_orders/);
    }
  });
  it('no trading code imports or mentions the Flow module; only app.module.ts registers it', () => {
    const others = prod(walk(SRC)).filter((f) => !f.startsWith(__dirname));
    for (const f of others) {
      if (f.endsWith('app.module.ts')) continue;
      expect(src(f), f).not.toMatch(/flow\/|FlowService|FlowModule|FlowController/);
    }
    expect(src(join(SRC, 'app.module.ts'))).toMatch(/import \{ FlowModule \} from '\.\/lquid\/flow\/flow\.module'/);
    expect(src(join(LQ, 'lquid.module.ts'))).not.toMatch(/flow/i);
  });
  it('the GET handlers need a sign-in (JwtAuthGuard), like every /api/lquid route except health', () => {
    for (const h of ['overview', 'stock']) {
      const guards = Reflect.getMetadata('__guards__', (FlowController.prototype as any)[h]) ?? [];
      expect(guards).toContain(JwtAuthGuard);
    }
  });
});

describe('the DB adapter only reads', () => {
  it('lq_daily_bars by aggregate ($match / $project), lq_companies by find; nothing else is called', async () => {
    const calls: string[] = [];
    const coll = (name: string) =>
      new Proxy({}, {
        get: (_t, k) => (...args: any[]) => {
          calls.push(`${name}.${String(k)}`);
          if (k === 'aggregate') { for (const st of args[0]) expect(Object.keys(st)).toEqual([expect.stringMatching(/^\$(match|project)$/)]); }
          if (k !== 'aggregate' && k !== 'find') throw new Error(`unexpected ${String(k)}`);
          return { toArray: async () => [] };
        },
      });
    const db = mongoFlowDb({ db: { collection: coll } } as any);
    await db.dailyWindow(['AAPL'], '2026-11-01', '2026-12-18');
    await db.sectors(['AAPL']);
    expect(calls).toEqual(['lq_daily_bars.aggregate', 'lq_companies.find']);
  });
});

describe('HTTP: GET only, everything else 405', () => {
  let app: INestApplication;
  let allow = true;
  beforeAll(async () => {
    const svc = { overview: async () => ({ enabled: true, readOnly: true, board: null }), stock: async (s: string) => (s === 'AAPL' ? { detail: null } : undefined) };
    const mod = await Test.createTestingModule({ controllers: [FlowController], providers: [{ provide: FlowService, useValue: svc }] })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => allow })
      .compile();
    app = mod.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(async () => { await app?.close(); });

  it('GET overview and a tracked stock answer 200; an untracked stock and an unknown path 404', async () => {
    const s = app.getHttpServer();
    expect((await request(s).get('/api/lquid/flow/overview')).status).toBe(200);
    expect((await request(s).get('/api/lquid/flow/stock/aapl')).status).toBe(200);
    expect((await request(s).get('/api/lquid/flow/stock/ZZZZ')).status).toBe(404);
    expect((await request(s).get('/api/lquid/flow/nope')).status).toBe(404);
  });
  for (const m of ['post', 'put', 'patch', 'delete'] as const) {
    it(`${m.toUpperCase()} on every Flow path is 405 with Allow: GET`, async () => {
      const s = app.getHttpServer();
      for (const p of ['/api/lquid/flow', '/api/lquid/flow/overview', '/api/lquid/flow/stock/AAPL', '/api/lquid/flow/anything/else']) {
        const r = await request(s)[m](p).send({ x: 1 });
        expect(r.status, `${m} ${p}`).toBe(405);
        expect(r.headers.allow).toBe('GET');
      }
    });
  }
  it('a non-GET is 405 even without a sign-in (nothing to authorise: there is no write route)', async () => {
    allow = false;
    const s = app.getHttpServer();
    expect((await request(s).post('/api/lquid/flow/overview')).status).toBe(405);
    expect((await request(s).get('/api/lquid/flow/overview')).status).toBe(403); // the guard stub denies; the real guard answers 401
    allow = true;
  });
});
