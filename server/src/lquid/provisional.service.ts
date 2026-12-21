import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { TierService } from './tiers.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { countConditions } from './core/closeness';
import { computeIndicators } from './core/indicators';
import { derive4h, IBar } from './core/intraday';
import { hourlyBars } from './core/hourlyCache';
import { LADDER } from './core/ladder-config';
import { historyGate, PORTFOLIO_ACCOUNT } from './core/portfolio';
import { formingHourBar, formingSlots, missingOf, morningClearDate, nextWatchAt, outcomeOf, parseSpark, provisionalDailyBar, Quote, quoteIsToday, triggerText, WATCH, WATCH_TF, watchSlot } from './core/provisional';
import { DAILY_SLEEVE_FROM, evaluate, makeContext } from './core/strategies';
import { Bar } from './core/types';
import { EarningsService } from './earnings.service';
import { LquidDataService } from './lquid-data.service';
import { ALL_DAILY, eligibleFrom, MARKET_SYMBOL, STRATEGIES, UNIVERSE } from './lquid.config';
import { etParts } from './market-time';

const TICK_MS = 60e3;
const DAILY_IDS = ALL_DAILY.map((c) => c.id);
const RANGE_RUNGS = LADDER.filter((c) => c.kind === 'range_reversion');
const yieldNow = () => new Promise((r) => setImmediate(r));

class RateLimited extends Error {}

/**
 * Provisional watch (provisional_watch@1.0.0): every 15 minutes in market hours, batch quotes for the universe,
 * the current price as a provisional close, the same entry conditions recomputed. Rows go to lq_provisional_signals.
 * This service READS orders and positions only. It never writes an order, a position, the ledger or cash.
 */
@Injectable()
export class ProvisionalService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Provisional');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private quoteCache: { at: number; map: Map<string, Quote> } | null = null;
  /** highest / lowest price seen per symbol in the forming 1h bar */
  private seen = new Map<string, { t: number; h: number; l: number }>();
  /** Read-only: the last universe quote sweep if it is at most `maxAgeMs` old (the intraday trigger job re-arms from it). */
  cachedQuotes(maxAgeMs: number, now = Date.now()): Map<string, Quote> | null {
    return this.quoteCache && now - this.quoteCache.at <= maxAgeMs ? this.quoteCache.map : null;
  }
  /** batch quote fetcher (replaceable in tests) */
  fetchBatch: (symbols: string[]) => Promise<Quote[]> = (s) => this.yahooSpark(s);
  spacingMs: number = WATCH.spacingMs;

  constructor(
    private readonly data: LquidDataService,
    private readonly earnings: EarningsService,
    @InjectModel('ProvisionalSignal') private readonly rows: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('JobRun') private readonly runs: Model<any>,
    @InjectModel('IntradayBars') private readonly hourBars: Model<any>,
    @InjectModel('Scan') private readonly scans: Model<any>,
    @Optional() @Inject(TierService) private readonly tiers?: TierService,
  ) {}

  onModuleInit() {
    if (process.env.LQUID_PROVISIONAL === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), TICK_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.clearMorning(now);
      await this.settleDaily();
      await this.settleIntraday();
      const slot = watchSlot(now);
      if (slot && !(await this.runs.findOne({ name: 'watch', key: slot }).lean())) await this.watchPass(slot, now);
    } finally {
      this.running = false;
    }
  }

  private async yahooSpark(symbols: string[]): Promise<Quote[]> {
    const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=1d&interval=1d`;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await axios.get(url, { timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)' } });
        return parseSpark(res.data);
      } catch (e: any) {
        if (e?.response?.status !== 429) throw e;
        if (attempt >= 2) throw new RateLimited('HTTP 429');
        await new Promise((r) => setTimeout(r, attempt === 0 ? 15000 : 45000));
      }
    }
  }

  /** Batch quotes for SPY + the universe, cached for a few minutes; stops politely on repeated 429s. */
  async quotes(now = Date.now()): Promise<{ map: Map<string, Quote>; failed: number; rateLimited: boolean }> {
    if (this.quoteCache && now - this.quoteCache.at < WATCH.quoteCacheMs) return { map: this.quoteCache.map, failed: 0, rateLimited: false };
    const all = [MARKET_SYMBOL, ...UNIVERSE];
    const map = new Map<string, Quote>();
    let failed = 0, rateLimited = false;
    for (let k = 0; k < all.length; k += WATCH.quoteBatch) {
      const batch = all.slice(k, k + WATCH.quoteBatch);
      if (rateLimited) { failed += batch.length; continue; }
      try {
        for (const q of await this.fetchBatch(batch)) map.set(q.symbol, q);
      } catch (e) {
        failed += batch.length;
        if (e instanceof RateLimited) rateLimited = true;
        else this.log.warn(`quotes ${batch[0]}…: ${(e as Error).message}`);
      }
      if (this.spacingMs) await new Promise((r) => setTimeout(r, this.spacingMs));
    }
    this.quoteCache = { at: now, map };
    return { map, failed, rateLimited };
  }

  /** One watch step. Upserts provisional rows only. */
  async watchPass(slot: string, now = new Date()) {
    const run = await this.runs.create({ name: 'watch', key: slot, status: 'running', startedAt: new Date() });
    const summary: any = { likely: 0, checked: 0 };
    try {
      const date = etParts(now).date;
      const { map, failed, rateLimited } = await this.quotes(now.getTime());
      summary.quotes = { ok: map.size, failed, rateLimited };
      const spy = map.get(MARKET_SYMBOL);
      if (!spy || !quoteIsToday(spy, now)) {
        run.status = 'skipped';
        summary.note = 'market closed or quotes not from today: nothing read';
        return summary;
      }
      // provisional market filter (SPY above its 200-day with today's price as the close)
      const spyBars = (await this.data.getBars(MARKET_SYMBOL)).filter((b) => b.d < date);
      const spyAll = [...spyBars, provisionalDailyBar(date, spy, [], spyBars[spyBars.length - 1]?.c ?? spy.price)];
      const si = computeIndicators(spyAll);
      const up = new Map<string, boolean>(spyAll.map((b, i) => [b.d, b.c > si.sma200[i]]));
      const close = new Map<string, number>(spyAll.map((b) => [b.d, b.c]));
      const marketUp = (d: string) => up.get(d) === true;
      const marketClose = (d: string) => close.get(d) ?? NaN;
      // not listed when the sleeve already holds the stock or has an order for it (the nightly run would not signal it)
      const busy = new Set<string>();
      for (const p of await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }, { strategyId: 1, symbol: 1 }).lean<any[]>()) busy.add(`${p.strategyId}|${p.symbol}`);
      for (const o of await this.orders.find({ account: PORTFOLIO_ACCOUNT, status: 'pending' }, { strategyId: 1, symbol: 1 }).lean<any[]>()) busy.add(`${o.strategyId}|${o.symbol}`);
      const slots = formingSlots(now);
      // strategy_lifecycle: only active families are watched for potential buys (bench and retired ones never reach the board)
      await this.tiers?.ready();
      const activeCfgs = this.tiers?.activeDaily() ?? STRATEGIES;
      const h1docs: Map<string, IBar[]> = await hourlyBars(this.hourBars, '1h'); // shared copy (core/hourlyCache.ts)
      for (const s of UNIVERSE) {
        const q = map.get(s);
        if (!q || !quoteIsToday(q, now)) continue;
        summary.checked++;
        const daily = (await this.data.getBars(s)).filter((b: Bar) => b.d < date);
        if (daily.length < 2) continue;
        const h1 = (h1docs.get(s) ?? []).filter((b) => !slots || b.t < slots.h1.t);
        const earnings = await this.earnings.forSymbol(s);
        const all = [...daily, provisionalDailyBar(date, q, h1.filter((b) => b.s === date), daily[daily.length - 1].c)];
        const ctx = makeContext(s, all, computeIndicators(all), marketUp, marketClose, earnings);
        const i = all.length - 1;
        for (const cfg of activeCfgs) {
          if (DAILY_SLEEVE_FROM[cfg.id] && date < DAILY_SLEEVE_FROM[cfg.id]) continue;
          if (date < eligibleFrom(s) || busy.has(`${cfg.id}|${s}`)) continue;
          const ev = evaluate(ctx, i, cfg);
          const ok = !!ev.setup && !historyGate(cfg.kind, all[0].d, date);
          const cc = countConditions(ev.items);
          const spark = [...daily.slice(-24).map((b: Bar) => b.c), q.price].map((x) => +x.toFixed(2));
          summary.likely += (await this.mark({ tf: 'daily', strategyId: cfg.id, strategyVersion: cfg.version, symbol: s, barKey: date }, ok, q.price, triggerText(cfg.kind, ev.items), missingOf(ev.items), now, { met: cc.met, of: cc.of, spark })) ? 1 : 0;
        }
        // 1h / 4h range sleeves on the forming bar
        if (slots && h1.length > 50) {
          const k = `${s}|${slots.h1.t}`;
          const prev = this.seen.get(k);
          const seen = { t: slots.h1.t, h: Math.max(prev?.h ?? q.price, q.price), l: Math.min(prev?.l ?? q.price, q.price) };
          this.seen.set(k, seen);
          const f1 = formingHourBar(slots.h1, h1, q, seen, date);
          for (const cfg of RANGE_RUNGS) {
            if (busy.has(`${cfg.id}|${s}`)) continue;
            let series: IBar[], slot = slots.h1;
            if (cfg.rung === '1h') series = [...h1, f1];
            else {
              slot = slots.h4;
              const part = [...h1.filter((b) => b.t >= slots.h4.t), f1];
              const p4: IBar = { d: slots.h4.d, s: date, t: slots.h4.t, o: part[0].o, h: Math.max(...part.map((b) => b.h)), l: Math.min(...part.map((b) => b.l)), c: f1.c, v: part.reduce((a, b) => a + b.v, 0) };
              series = [...derive4h(h1).filter((b) => b.t < slots.h4.t), p4];
            }
            const c2 = makeContext(s, series, computeIndicators(series), () => true, () => NaN, earnings);
            const ev = evaluate(c2, series.length - 1, cfg.base!);
            summary.likely += (await this.mark({ tf: cfg.rung, strategyId: cfg.id, strategyVersion: cfg.version, symbol: s, barKey: slot.d, barT: slot.t }, !!ev.setup?.plan, q.price, triggerText('range_reversion', ev.items), missingOf(ev.items), now, { ...(() => { const cc = countConditions(ev.items); return { met: cc.met, of: cc.of }; })(), spark: [...series.slice(-24).map((b) => b.c), q.price].map((x) => +x.toFixed(2)) })) ? 1 : 0;
          }
        }
        await yieldNow();
      }
      for (const [k, v] of this.seen) if (slots && v.t < slots.h1.t) this.seen.delete(k);
      run.status = rateLimited ? 'partial' : 'ok';
      return summary;
    } catch (e) {
      run.status = 'error';
      run.error = (e as Error).message;
      this.log.error(`watch ${slot}: ${run.error}`);
      return summary;
    } finally {
      run.summary = summary;
      run.finishedAt = new Date();
      await run.save();
    }
  }

  /** Met → insert or refresh a "likely" row. Not met → only note it on an existing still-open row (a likely row stays until settled). */
  private async mark(key: any, met: boolean, price: number, trigger: string, missing: string[], now: Date, extra: { met: number; of: number; spark: number[] }): Promise<boolean> {
    if (met) {
      await this.rows.updateOne(
        { ...key },
        { $setOnInsert: { ...key, status: 'likely', seenIntraday: true, firstSeen: now, firstPrice: price }, $set: { lastSeen: now, price, trigger, stillMet: true, missingNow: [], ...extra }, $inc: { checks: 1 } },
        { upsert: true },
      );
      return true;
    }
    await this.rows.updateOne({ ...key, status: 'likely' }, { $set: { price, stillMet: false, missingNow: missing.slice(0, 3), met: extra.met, of: extra.of, spark: extra.spark } });
    return false;
  }

  /** Daily rows settle after the nightly run for their date: confirmed (the run created a real order) or didn't confirm. */
  async settleDaily() {
    const done = await this.runs.find({ name: 'daily', status: 'ok' }, { key: 1 }).sort({ startedAt: -1 }).limit(3).lean<any[]>();
    for (const { key } of done) {
      const open = await this.rows.find({ tf: 'daily', barKey: key, status: 'likely' }).lean<any[]>();
      const real = await this.orders.find({ account: PORTFOLIO_ACCOUNT, signalDate: key, strategyId: { $in: DAILY_IDS } }).lean<any[]>();
      const scan = open.length ? await this.scans.findOne({ date: key, strategyId: 'all' }, { rows: 1 }).lean<any>() : null;
      for (const r of open) {
        const o = real.find((x) => x.strategyId === r.strategyId && x.symbol === r.symbol);
        const why = o ? [] : ((scan?.rows ?? []).find((x: any) => x.symbol === r.symbol)?.strategies?.[r.strategyId]?.missing ?? []).map((m: any) => `${m.rule} (${m.value})`);
        await this.settle(r, o, why.length ? why : o ? [] : ['the close did not hold every condition']);
      }
      // real signals the watch never saw intraday (measured too)
      for (const o of real) await this.addUnseen({ tf: 'daily', strategyId: o.strategyId, strategyVersion: o.strategyVersion, symbol: o.symbol, barKey: key }, o);
    }
    await this.refreshOutcomes('daily');
  }

  /** 1h / 4h rows settle once the hourly pass has processed their bar; they clear after the next bar. */
  async settleIntraday(now = new Date()) {
    const pf: any = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }, { sleeveT: 1 }).lean();
    if (!pf) return;
    for (const cfg of RANGE_RUNGS) {
      const T = pf.sleeveT?.[cfg.id];
      if (!T) continue;
      const open = await this.rows.find({ tf: cfg.rung, strategyId: cfg.id, status: 'likely', barT: { $lte: T } }).lean<any[]>();
      for (const r of open) {
        const o = await this.orders.findOne({ account: PORTFOLIO_ACCOUNT, strategyId: cfg.id, symbol: r.symbol, signalT: r.barT }).lean<any>();
        await this.settle(r, o, o ? [] : [r.stillMet === false && r.missingNow?.length ? r.missingNow[0] : `the ${cfg.rung} close did not hold every condition`]);
      }
      for (const o of await this.orders.find({ account: PORTFOLIO_ACCOUNT, strategyId: cfg.id, signalT: { $gte: T - 3 * 864e5, $lte: T } }).lean<any[]>()) {
        await this.addUnseen({ tf: cfg.rung, strategyId: cfg.id, strategyVersion: cfg.version, symbol: o.symbol, barKey: o.signalDate, barT: o.signalT }, o);
      }
      await this.rows.updateMany({ tf: cfg.rung, strategyId: cfg.id, clearedAt: null, status: { $ne: 'likely' }, barT: { $lt: T } }, { $set: { clearedAt: now } });
    }
    await this.refreshOutcomes({ $in: ['1h', '4h'] });
  }

  private async settle(r: any, o: any, missing: string[]) {
    const out = outcomeOf(o);
    await this.rows.updateOne({ _id: r._id }, { $set: { status: o ? 'confirmed' : 'not_confirmed', confirmed: !!o, settledAt: new Date(), orderId: o ? String(o._id) : null, orderStatus: out.orderStatus, filled: o ? out.filled : false, fillPrice: out.fillPrice, fillDate: out.fillDate, skipReason: out.skipReason, outcome: out.text, missing } });
  }

  /** Insert-only: an existing row is left exactly as it is. timestamps: false stops Mongoose adding $set updatedAt on every
   *  match (it bumped settled rows each tick and made the floor desks show them as just updated); the times go in on insert. */
  private async addUnseen(key: any, o: any) {
    const out = outcomeOf(o);
    const at = new Date();
    await this.rows.updateOne(key, { $setOnInsert: { ...key, createdAt: at, updatedAt: at, seenIntraday: false, firstSeen: null, price: o.refPrice, status: 'confirmed', confirmed: true, settledAt: new Date(), orderId: String(o._id), orderStatus: out.orderStatus, filled: out.filled, fillPrice: out.fillPrice, fillDate: out.fillDate, skipReason: out.skipReason, outcome: out.text, trigger: (o.notes ?? [])[0] ?? '' } }, { upsert: true, timestamps: false });
  }

  /** Confirmed rows whose order was still pending: record the fill, skip or cancel once it happens. */
  private async refreshOutcomes(tf: any) {
    const rows = await this.rows.find({ tf, status: 'confirmed', orderStatus: 'pending' }).lean<any[]>();
    for (const r of rows) {
      const o = await this.orders.findOne({ _id: r.orderId }).lean<any>();
      if (!o || o.status === 'pending') continue;
      const out = outcomeOf(o);
      await this.rows.updateOne({ _id: r._id }, { $set: { orderStatus: out.orderStatus, filled: out.filled, fillPrice: out.fillPrice, fillDate: out.fillDate, skipReason: out.skipReason, outcome: out.text } });
    }
  }

  /** Next session morning (≥ 09:25 ET): yesterday's daily rows (and any older intraday rows) move to the review section. */
  async clearMorning(now = new Date()) {
    const d = morningClearDate(now);
    if (!d) return 0;
    const r = await this.rows.updateMany({ clearedAt: null, barKey: { $lt: d } }, { $set: { clearedAt: now } });
    return r?.modifiedCount ?? 0;
  }

  /** Waiting list (rows not cleared), the review sections (last cleared daily session / last cleared bar per rung), counts. */
  async board() {
    const board = await this.rows.find({ clearedAt: null }).sort({ tf: 1, status: 1, firstSeen: 1 }).lean<any[]>();
    const lastDaily = await this.rows.findOne({ tf: 'daily', clearedAt: { $ne: null } }).sort({ barKey: -1 }).lean<any>();
    const review: any[] = lastDaily ? await this.rows.find({ tf: 'daily', barKey: lastDaily.barKey, clearedAt: { $ne: null } }).lean<any[]>() : [];
    for (const tf of ['1h', '4h']) {
      const last = await this.rows.findOne({ tf, clearedAt: { $ne: null } }).sort({ barT: -1 }).lean<any>();
      if (last) review.push(...(await this.rows.find({ tf, barT: last.barT, clearedAt: { $ne: null } }).lean<any[]>()));
    }
    const lastRun: any = await this.runs.findOne({ name: 'watch' }).sort({ startedAt: -1 }).lean();
    const lastOk: any = await this.runs.findOne({ name: 'watch', status: { $in: ['ok', 'partial'] } }).sort({ startedAt: -1 }).lean();
    const now = new Date();
    const [seen, seenConfirmed, unseen] = await Promise.all([
      this.rows.countDocuments({ seenIntraday: true, status: { $ne: 'likely' } }),
      this.rows.countDocuments({ seenIntraday: true, status: 'confirmed' }),
      this.rows.countDocuments({ seenIntraday: false }),
    ]);
    const n = (st: string) => board.filter((r) => r.status === st).length;
    return {
      version: WATCH.version,
      rules: WATCH_TF,
      everyMin: WATCH.everyMin,
      /** all instants are UTC ISO strings; the browser converts to the viewer's zone */
      now: now.toISOString(),
      marketOpen: watchSlot(now) != null,
      lastCheckedAt: lastOk?.finishedAt ?? null,
      nextCheckAt: nextWatchAt(now).toISOString(),
      note: 'Provisional = not a signal. It never creates an order or a trade. Only the nightly run (daily) or the bar close (1h / 4h) does.',
      lastRun: lastRun ? { key: lastRun.key, status: lastRun.status, finishedAt: lastRun.finishedAt, summary: lastRun.summary } : null,
      counts: { likely: n('likely'), confirmed: n('confirmed'), notConfirmed: n('not_confirmed') },
      board,
      review,
      match: { settled: seen, confirmed: seenConfirmed, missedIntraday: unseen },
    };
  }
}
