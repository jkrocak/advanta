import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { AlabChannelLogSchema, LedgerSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, EquitySnapshotSchema } from './lquid.schemas';
import { PaperService } from './paper.service';
import { ALAB_CHANNEL_ID } from './core/alab-channel';
import { COST_PER_SIDE } from './lquid.config';

/**
 * alab_channel@2.0.0 through the app's own steps on a real (in-memory) MongoDB: the 4-hour layer (PaperService.alab4hPass,
 * called by the intraday job) and the daily layer (PaperService.alabChannelDay, the nightly's step 2b), one cycle end to end:
 * cash, ledger, orders, the one position per cycle, the state on the account and the append-only log.
 */
let rs: MongoMemoryReplSet;
let conn: Connection;
let M: Record<string, any>;
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_alab_unit')).asPromise();
  M = {
    acct: conn.model('PaperAccount', PaperAccountSchema), pos: conn.model('PaperPosition', PaperPositionSchema), ord: conn.model('PaperOrder', PaperOrderSchema),
    led: conn.model('Ledger', LedgerSchema), eq: conn.model('EquitySnapshot', EquitySnapshotSchema), log: conn.model('AlabChannelLog', AlabChannelLogSchema),
  };
  for (const m of Object.values(M)) await m.createCollection();
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); });
beforeEach(async () => {
  for (const m of Object.values(M)) await m.collection.deleteMany({});
  await M.acct.create({ name: 'portfolio', kind: 'portfolio', cash: 10000, hwm: 10000, startingEquity: 10000, startedOn: '2026-12-02', lastProcessedDate: '2026-12-16' });
});

const svc = () => new PaperService({ contextSeries: async () => null } as any, {} as any, {} as any, M.acct, M.pos, M.ord, M.led, M.eq, undefined, undefined, undefined, undefined, M.log);
const ctxOf = (bars: { d: string; o: number; h: number; l: number; c: number }[]) => new Map([['ALAB', { idx: new Map(bars.map((b, i) => [b.d, i])), bars }]]) as any;
const T0 = Date.UTC(2026, 11, 17, 14, 30);
const b4 = (k: number, s: string, half: 'A' | 'B', c: number) => ({ t: T0 + k * 864e5 / 2, d: `${s} ${half === 'A' ? '09:30' : '13:30'}`, s, o: c, h: c, l: c, c });

/** one nightly session for the ALAB step only, as portfolioDay runs it; then the account is saved */
async function night(p: PaperService, d: string, ctxs: any) {
  const acct = await M.acct.findOne({ name: 'portfolio' });
  let cash = acct.cash;
  const wallet = { get cash() { return cash; }, set cash(v: number) { cash = v; } };
  const allOpen = await M.pos.find({ account: 'portfolio', status: 'open' });
  const log: string[] = [];
  await (p as any).alabChannelDay(d, ctxs, acct, wallet, allOpen, log);
  acct.cash = cash;
  await acct.save();
  return log;
}

describe('alab_channel@2.0.0 in the app', () => {
  const daily = [
    { d: '2026-12-16', o: 209, h: 212, l: 200, c: 209 }, // before the first forward session: never evaluated
    { d: '2026-12-17', o: 207, h: 208, l: 194, c: 196 }, // daily D1 (205) and D2 (195)
    { d: '2026-12-18', o: 210, h: 230, l: 209, c: 228 }, // daily S1 (218) half, S2 (229) the rest
  ];
  const sliceUsd = 1500 * 0.5 * 0.25;
  const buy = (raw: number) => { const px = raw * (1 + COST_PER_SIDE); const sh = Math.floor((sliceUsd / px) * 1e4 + 1e-9) / 1e4; return { sh, usd: sh * px }; };

  it('the 4-hour slices and the daily ladder share one position and one X, keep their own shares, and close the cycle together', async () => {
    const p = svc();
    expect(await p.alab4hPass([b4(-1, '2026-12-16', 'B', 199)])).toEqual({ processed: 0 }); // before Dec 17
    expect(await night(p, '2026-12-16', ctxOf(daily))).toEqual([]);

    // 4h bar Dec 17 09:30-13:30 closes at 199: H1 (210) and H2 (200) buy at that close, fractional shares
    const r1: any = await p.alab4hPass([b4(0, '2026-12-17', 'A', 199)]);
    expect(r1).toMatchObject({ processed: 1, through: '2026-12-17 09:30' });
    let pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID, status: 'open' }).lean();
    const h = buy(199);
    expect(pos.shares).toBeCloseTo(2 * h.sh, 4);
    expect(pos.strategyVersion).toBe('2.0.0');
    expect(pos.state).toMatchObject({ ladder: true, version: '2.0.0', cycle: 1, X: 1500 });
    expect(Number.isInteger(pos.shares)).toBe(false);

    // the nightly: daily D1 and D2 on the same cycle and X
    await night(p, '2026-12-17', ctxOf(daily));
    pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID, status: 'open' }).lean();
    const d1 = buy(205), d2 = buy(195);
    expect(pos.shares).toBeCloseTo(2 * h.sh + d1.sh + d2.sh, 4);
    expect(await M.ord.countDocuments({ strategyId: ALAB_CHANNEL_ID, status: 'filled' })).toBe(4);

    // 4h: the 09:30 bar again (already done) and the 13:30 bar at 208.5 >= 199 * 1.045: H1 and H2 sell their own shares
    await p.alab4hPass([b4(0, '2026-12-17', 'A', 199), b4(1, '2026-12-17', 'B', 208.5)]);
    pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID, status: 'open' }).lean();
    expect(pos.shares).toBeCloseTo(d1.sh + d2.sh, 4); // the daily layer's shares are untouched
    expect(pos.partials.map((x: any) => x.reason)).toEqual(['4h H1', '4h H2']);

    // the nightly Dec 18: daily S1 sells half, S2 the rest -> nothing held -> the cycle closes
    await night(p, '2026-12-18', ctxOf(daily));
    pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID }).lean();
    expect(pos).toMatchObject({ status: 'closed', exitDate: '2026-12-18', r: null });
    const sold = 2 * h.sh * 208.5 * (1 - COST_PER_SIDE); // the 4h sells (the daily sells come on top)
    const acct = await M.acct.findOne({ name: 'portfolio' }).lean();
    const buys = 2 * h.usd + d1.usd + d2.usd;
    expect(pos.pnl).toBeCloseTo(acct.cash - 10000, 6); // everything bought was sold: the cycle's P&L is the cash change
    expect(acct.cash).toBeGreaterThan(10000 - buys + sold);
    expect(acct.sleeveState.alab_channel).toMatchObject({ version: '2.0.0', open: false, cycle: 1, lastDate: '2026-12-18' });
    expect(await M.led.countDocuments({ sleeve: ALAB_CHANNEL_ID })).toBe(8);

    const kinds = (await M.log.find({}).sort({ _id: 1 }).lean()).map((r: any) => `${r.kind}${r.tranche ? ' ' + r.layer + ' ' + r.tranche : ''}`);
    expect(kinds.filter((k) => k !== 'day')).toEqual(['cycle-start', 'buy 4h H1', 'buy 4h H2', 'buy daily D1', 'buy daily D2', 'sell 4h H1', 'sell 4h H2', 'sell daily S1', 'sell daily S2', 'daily-reset', 'cycle-complete']);
    await expect(M.log.updateOne({ kind: 'day' }, { $set: { close: 1 } })).rejects.toThrow('append-only');

    const v: any = await p.alabChannel();
    expect(v.key).toBe('alab_channel@2.0.0');
    expect(v.cycles).toHaveLength(1);
    expect(v.ladder.h4.map((x: any) => x.slice)).toEqual([null, null, null, null]);
    const sm: any = await p.summary(ALAB_CHANNEL_ID, true);
    expect(sm.scorecard).toMatchObject({ trades: 1, avgR: null });
    expect(sm.strategy.key).toBe('alab_channel@2.0.0');
    expect(sm.account.startedOn).toBe('2026-12-17');
  });

  it('the allocator sees the open ALAB position as a daily holding with no risk; a slice with no room is a skipped order', async () => {
    const p = svc();
    await p.alab4hPass([b4(0, '2026-12-17', 'A', 205)]);
    const pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID }).lean();
    expect(PaperService.holdingOf(pos)).toMatchObject({ intraday: false, risk: 0 });
    expect(PaperService.openRow(pos, {}).openR).toBeNull();

    await M.acct.updateOne({ name: 'portfolio' }, { $set: { cash: 2005 } });
    await M.pos.create({ account: 'portfolio', symbol: 'AAA', strategyId: 'pullback_rsi2', strategyVersion: '1.0.0', status: 'open', entryDate: '2026-12-10', entry: 100, shares: 78, lastClose: 100, mark: 100, state: { stop: 92 } });
    await p.alab4hPass([b4(1, '2026-12-17', 'B', 199)]); // H2 (200) has no room under the cash floor
    const sk = await M.ord.find({ strategyId: ALAB_CHANNEL_ID, status: 'skipped' }).lean();
    expect(sk.map((o: any) => o.statusReason)).toEqual([expect.stringContaining('4h H2: cash floor')]);
  });

  it('a session with no ALAB bar is logged and skipped; a session is never processed twice', async () => {
    const p = svc();
    expect((await night(p, '2026-12-17', ctxOf([daily[0]]))).join()).toContain('no ALAB bar');
    const ctxs = ctxOf(daily);
    await night(p, '2026-12-17', ctxs);
    await night(p, '2026-12-17', ctxs);
    expect(await M.led.countDocuments({ sleeve: ALAB_CHANNEL_ID })).toBe(2);
  });
});
