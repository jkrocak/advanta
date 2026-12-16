import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { AlabChannelLogSchema, LedgerSchema, PaperAccountSchema, PaperOrderSchema, PaperPositionSchema, EquitySnapshotSchema } from './lquid.schemas';
import { PaperService } from './paper.service';
import { ALAB_CHANNEL_ID } from './core/alab-channel';
import { COST_PER_SIDE } from './lquid.config';

/**
 * alab_channel@1.0.0 through the nightly's own step (PaperService.alabChannelDay) on a real (in-memory) MongoDB: cash,
 * the ledger, orders, the one position per cycle, the ladder state on the account and the append-only log.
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

/** one nightly session for the ALAB step only, as portfolioDay runs it: account doc, open positions, a cash wallet; then the account is saved */
async function day(p: PaperService, d: string, ctxs: any) {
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

describe('alab_channel in the nightly', () => {
  const bars = [
    { d: '2026-12-16', o: 209, h: 212, l: 200, c: 209 }, // before its first forward session: never evaluated
    { d: '2026-12-17', o: 207, h: 208, l: 194, c: 196 }, // B1 (205) and B2 (195)
    { d: '2026-12-18', o: 200, h: 219, l: 199, c: 216 }, // S1 at 218: 2 buys -> sells half
    { d: '2026-12-21', o: 225, h: 231, l: 224, c: 230 }, // S2 at 229: the rest -> cycle complete
  ];
  it('buys, sells by the ladder, closes the cycle with its P&L and no R, and logs every step', async () => {
    const p = svc(), ctxs = ctxOf(bars);
    expect(await day(p, '2026-12-16', ctxs)).toEqual([]);
    const l1 = await day(p, '2026-12-17', ctxs);
    expect(l1.join('\n')).toContain('B1');
    let pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID }).lean();
    expect(pos).toMatchObject({ status: 'open', symbol: 'ALAB', strategyVersion: '1.0.0', shares: 2, entryDate: '2026-12-17' });
    expect(pos.state).toMatchObject({ ladder: true, cycle: 1, X: 1500, buysFilled: ['B1', 'B2'], nextSell: 218 });
    expect(pos.entry).toBeCloseTo((205 + 195) * (1 + COST_PER_SIDE) / 2);
    let acct = await M.acct.findOne({ name: 'portfolio' }).lean();
    expect(acct.cash).toBeCloseTo(10000 - (205 + 195) * (1 + COST_PER_SIDE));
    expect(acct.sleeveState.alab_channel).toMatchObject({ cycle: 1, open: true, held: 2, lastDate: '2026-12-17' });
    expect(await M.ord.countDocuments({ strategyId: ALAB_CHANNEL_ID, status: 'filled' })).toBe(2);
    expect(await M.led.countDocuments({ sleeve: ALAB_CHANNEL_ID, kind: 'buy' })).toBe(2);
    // the open row has no stop and no R; the allocator sees it as a daily holding with 0 risk
    expect(PaperService.openRow(pos, {}).openR).toBeNull();
    expect(PaperService.holdingOf(pos)).toMatchObject({ intraday: false, risk: 0 });

    await day(p, '2026-12-18', ctxs);
    pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID }).lean();
    expect(pos.shares).toBe(1);
    expect(pos.partials).toHaveLength(1);
    expect(pos.partials[0]).toMatchObject({ shares: 1, reason: 'S1 at 218' });

    await day(p, '2026-12-21', ctxs);
    pos = await M.pos.findOne({ strategyId: ALAB_CHANNEL_ID }).lean();
    const buy = (205 + 195) * (1 + COST_PER_SIDE), sell = (218 + 229) * (1 - COST_PER_SIDE);
    expect(pos).toMatchObject({ status: 'closed', exitDate: '2026-12-21', shares: 2, r: null });
    expect(pos.pnl).toBeCloseTo(sell - buy);
    expect(pos.exitReason).toContain('ladder sold out (cycle 1');
    acct = await M.acct.findOne({ name: 'portfolio' }).lean();
    expect(acct.cash).toBeCloseTo(10000 - buy + sell);
    expect(acct.sleeveState.alab_channel).toMatchObject({ open: false, held: 0, cycle: 1, buysFilled: [] });

    const kinds = (await M.log.find({}).sort({ date: 1, at: 1 }).lean()).map((r: any) => `${r.date} ${r.kind}${r.tranche ? ' ' + r.tranche : ''}`);
    expect(kinds).toEqual([
      '2026-12-17 cycle-start', '2026-12-17 buy B1', '2026-12-17 buy B2', '2026-12-17 day',
      '2026-12-18 sell S1', '2026-12-18 day',
      '2026-12-21 sell S2', '2026-12-21 cycle-complete', '2026-12-21 day',
    ]);
    const last = await M.log.findOne({ kind: 'day', date: '2026-12-21' }).lean();
    expect(last).toMatchObject({ held: 0, close: 230 });
    expect(last.realizedClosed).toBeCloseTo(sell - buy);
    await expect(M.log.updateOne({ kind: 'day' }, { $set: { close: 1 } })).rejects.toThrow('append-only');

    // the read-only view for the Strategies page
    const v: any = await p.alabChannel();
    expect(v.key).toBe('alab_channel@1.0.0');
    expect(v.cycles).toHaveLength(1);
    expect(v.cycles[0]).toMatchObject({ cycle: 1, bought: 2 });
    expect(v.ladder.buys.every((t: any) => !t.filled)).toBe(true);
    expect(v.events.length).toBeGreaterThan(3);
    // the sleeve's scorecard counts the cycle as a winning trade without an R
    const sm: any = await p.summary(ALAB_CHANNEL_ID, true);
    expect(sm.scorecard).toMatchObject({ trades: 1, wins: 1, avgR: null });
    expect(sm.strategy.key).toBe('alab_channel@1.0.0');
    expect(sm.account.startedOn).toBe('2026-12-17');
  });

  it('a session with no ALAB bar is logged and skipped; a session is never processed twice', async () => {
    const p = svc();
    expect((await day(p, '2026-12-17', ctxOf([bars[0]]))).join()).toContain('no ALAB bar');
    const ctxs = ctxOf(bars);
    await day(p, '2026-12-17', ctxs);
    await day(p, '2026-12-17', ctxs);
    expect(await M.led.countDocuments({ sleeve: ALAB_CHANNEL_ID })).toBe(2);
  });

  it('a buy the caps leave no room for is a skipped order with the reason', async () => {
    await M.acct.updateOne({ name: 'portfolio' }, { $set: { cash: 2100 } });
    await M.pos.create({ account: 'portfolio', symbol: 'AAA', strategyId: 'pullback_rsi2', strategyVersion: '1.0.0', status: 'open', entryDate: '2026-12-10', entry: 100, shares: 79, lastClose: 100, mark: 100, state: { stop: 92 } });
    const p = svc();
    await day(p, '2026-12-17', ctxOf(bars));
    const sk = await M.ord.find({ strategyId: ALAB_CHANNEL_ID, status: 'skipped' }).lean();
    expect(sk.map((o: any) => o.refPrice)).toEqual([205, 195]);
    expect(sk[0].statusReason).toContain('cash floor');
    expect(await M.pos.countDocuments({ strategyId: ALAB_CHANNEL_ID })).toBe(0);
  });
});
