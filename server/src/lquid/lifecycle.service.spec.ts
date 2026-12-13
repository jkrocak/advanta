import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BenchStateSchema, BenchTradeSchema, LifecycleReportSchema, PaperPositionSchema, SettingSchema, StrategyTierSchema, TierLogSchema } from './lquid.schemas';
import { TierService } from './tiers.service';
import { BenchService } from './bench.service';
import { LifecycleService, lifecycleSlot } from './lifecycle.service';

let rs: MongoMemoryReplSet;
let conn: Connection;
let M: Record<string, any>;
let docs: string;
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_life_unit')).asPromise();
  M = {
    Trade: conn.model('BenchTrade', BenchTradeSchema), State: conn.model('BenchState', BenchStateSchema), Tier: conn.model('StrategyTier', StrategyTierSchema),
    Log: conn.model('TierLog', TierLogSchema), Rep: conn.model('LifecycleReport', LifecycleReportSchema), Pos: conn.model('PaperPosition', PaperPositionSchema), Set: conn.model('Setting', SettingSchema),
  };
  for (const m of Object.values(M)) await m.createCollection();
  docs = fs.mkdtempSync(path.join(os.tmpdir(), 'lq-docs-'));
  process.env.LQUID_DOCS_DIR = docs;
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); fs.rmSync(docs, { recursive: true, force: true }); });
beforeEach(async () => { for (const m of Object.values(M)) await m.collection.deleteMany({}); });

const make = () => {
  const tiers = new TierService(M.Tier, M.Log);
  const bench = new BenchService(M.Trade, M.State, tiers, {} as any);
  return { tiers, svc: new LifecycleService(M.Rep, M.Pos, M.Set, tiers, bench) };
};
const closed = (strategyId: string, n: number, r: number) => M.Pos.insertMany(Array.from({ length: n }, (_, i) => ({ account: 'portfolio', symbol: `S${i}`, strategyId, strategyVersion: '1.0.0', status: 'closed', entryDate: '2026-12-03', exitDate: `2026-12-${String(4 + (i % 20)).padStart(2, '0')}`, r })));

describe('LifecycleService weekly review (in-memory MongoDB)', () => {
  it('with ~5 closed trades nothing moves, the report is written and stored', async () => {
    const { svc, tiers } = make();
    await closed('range_reversion', 3, -1);
    await closed('high52_momentum', 2, -1);
    const out = await svc.review({ slot: "2026-12-11", apply: true, by: "test" });
    expect(out.review.moves).toEqual([]);
    expect(out.applied).toBe(true);
    expect(out.file && fs.existsSync(out.file)).toBe(true);
    expect(fs.readFileSync(out.file!, 'utf8')).toContain('# Strategy lifecycle review, 2026-12-11');
    expect((await M.Rep.find({}).lean()).length).toBe(1);
    expect(tiers.tierOf('range_reversion')).toBe('active');
    const ov = await svc.overview();
    expect(ov.tiers.filter((t: any) => t.tier === 'bench').map((t: any) => t.family).sort()).toEqual(['high52_live', 'ibs_reversion', 'rs_line_high', 'turtle_breakout', 'turtle_breakout_live', 'two_shelf_long', 'two_shelf_long_live', 'two_shelf_short', 'two_shelf_short_live', 'value_return', 'value_return_live', 'value_return_short', 'value_return_short_live']);
    // display only: every bench family with code, versions, side, trigger, parent pairing, forward start and rules
    const bf = ov.benchFamilies;
    expect(bf.map((b: any) => b.family)).toEqual(ov.tiers.filter((t: any) => t.tier === 'bench').map((t: any) => t.family).sort());
    expect(bf.find((b: any) => b.family === 'value_return_live')).toMatchObject({ code: 'VRNL', trigger: 'intraday', parent: 'value_return', parentName: 'Value return', side: 'long', forwardFrom: '2026-12-14', versions: ['1.0.0'] });
    expect(bf.find((b: any) => b.family === 'two_shelf_short')).toMatchObject({ code: 'TSHS', side: 'short', trigger: 'close', parent: null, forwardFrom: '2026-12-14' });
    expect(bf.find((b: any) => b.family === 'ibs_reversion')).toMatchObject({ code: 'IBSR', forwardFrom: '2026-12-09' });
    for (const b of bf) expect(b.rulesText?.entry?.length).toBeGreaterThan(0);
  });

  it('a poor active strategy over 30+ trades goes to the bench with an audited reason; auto-apply off only proposes', async () => {
    const { svc, tiers } = make();
    await closed('pullback_rsi2', 40, -0.7);
    await M.Set.updateOne({ _id: 'lifecycle' }, { $set: { mode: 'off' } }, { upsert: true });
    const dry = await svc.review({ slot: '2027-03-05', apply: true, by: 'test' });
    expect(dry.applied).toBe(false);
    expect(dry.review.moves[0]).toMatchObject({ family: 'pullback_rsi2', to: 'bench', kind: 'demote_perf' });
    expect(tiers.tierOf('pullback_rsi2')).toBe('active');
    await M.Set.updateOne({ _id: 'lifecycle' }, { $set: { mode: 'on' } });
    const live = await svc.review({ slot: '2027-03-05', apply: true, by: 'test' });
    expect(live.applied).toBe(true);
    expect(tiers.tierOf('pullback_rsi2')).toBe('bench');
    const log = (await tiers.history(50)).find((l: any) => l.family === 'pullback_rsi2' && l.kind === 'demote_perf') as any;
    expect(log).toMatchObject({ from: 'active', to: 'bench', by: 'test', slot: '2027-03-05' });
    expect(log.reason).toContain('poor forward record');
    expect(live.review.shortFlags.map((s: any) => s.family)).toContain('pullback_rsi2'); // 40 trades at -0.7R: flagged as a possible short, nothing built
    expect(live.markdown).toContain('Short candidates');
  });

  it('the Friday slot is due from 8 PM ET, with a weekend catch-up', () => {
    expect(lifecycleSlot(new Date('2026-12-11T23:30:00Z'))).toBeNull(); // Fri 6:30 PM ET
    expect(lifecycleSlot(new Date('2026-12-12T01:30:00Z'))).toBe('2026-12-11'); // Fri 8:30 PM ET
    expect(lifecycleSlot(new Date('2026-12-13T15:00:00Z'))).toBe('2026-12-11'); // Sun
    expect(lifecycleSlot(new Date('2026-12-09T15:00:00Z'))).toBeNull(); // Wed
  });
});
