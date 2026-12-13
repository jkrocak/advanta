import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SignalContext, StrategyConfig } from './core/strategies';
import { fillBench } from './core/bench';
import { fillShort, isShort } from './core/short';
import { frozenBefore, GuardMark, guardStep, isArmed, LIVE, LIVE_TRIGGER_VERSION, liveEvaluate } from './core/live';
import { Quote } from './core/provisional';
import { COST_PER_SIDE, eligibleFrom, LIVE_CANDIDATES, TRADING_MODE } from './lquid.config';
import { etParts, sessionOf } from './market-time';
import { sparkOnce } from './markrefresh.service';
import { PaperService } from './paper.service';
import { ProvisionalService } from './provisional.service';
import { familyOfCfg, TierService } from './tiers.service';
import { Hi52IntradayService } from './hi52-intraday.service';
import { HIGH52_V1_1, Hi52Mode } from './core/hi52-intraday';

const TICK_MS = 60e3;
const BATCH = 20;
const SPACING_MS = 1000;
const STALE_QUOTE_MS = 15 * 60e3;
const REARM_FROM_SWEEP_MS = 20 * 60e3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Intraday triggers for the bench "_live" versions (docs/INTRADAY-TRIGGER-SPEC.md, live_trigger@1.0.0). Paper, bench only.
 * Regular hours (9:30 to 16:00 ET) on trading days, every 5 minutes; off when LQUID_SCHEDULER=off (or LQUID_LIVE=off).
 *  - At the first sweep of a session: context frozen from completed daily bars (the prior session), and an armed list:
 *    strategy and symbol pairs whose trigger is within 1 x ATR of the prior close.
 *  - Every 15 minutes: re-armed from the provisional watch's universe quote sweep when it is fresh.
 *  - Each sweep: batch quotes (20 per call, 1 s apart) for the armed symbols and today's intraday entries. The condition
 *    is read on the live price; it must hold on two consecutive sweeps; the fill is that quote plus 5 bp slippage (plus
 *    the 5 bp cost), with the same gap rules as the bench fill (cancel at or through the stop or target). The quote's
 *    own timestamp gives the measured delay. Quotes after a fill feed that trade's entry-day settle (BenchService).
 * Writes only lq_bench_trades. Never the portfolio, its orders, ledger, cash or the floor.
 */
@Injectable()
export class IntradayTriggerService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('LiveTriggers');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private day: string | null = null;
  private lastSlot = -1;
  private lastArmSlot = -1;
  private frozen = new Map<string, SignalContext>();
  private armed = new Map<string, Set<string>>(); // strategy id -> symbols
  private guard = new Map<string, GuardMark>(); // `${id}|${symbol}` -> previous sweep's hit
  /** replaceable in tests */
  fetchQuotes: (symbols: string[]) => Promise<Quote[]> = (s) => sparkOnce(s);
  clock: () => number = () => Date.now();

  constructor(
    private readonly paper: PaperService,
    private readonly tiers: TierService,
    private readonly provisional: ProvisionalService,
    @InjectModel('BenchTrade') private readonly trades: Model<any>,
    @Optional() private readonly hi52?: Hi52IntradayService,
  ) {}

  /** The portfolio HI52 intraday version runs only in SHADOW and only while HI52 is an active family (docs/HI52-INTRADAY-SPEC.md). */
  static shadowConfigs(mode: Hi52Mode | null | undefined, hi52Tier: string): StrategyConfig[] {
    return mode === 'shadow' && hi52Tier === 'active' ? [HIGH52_V1_1] : [];
  }

  static shouldSchedule(env: Record<string, string | undefined> = process.env, mode: string = TRADING_MODE): boolean {
    return mode === 'paper' && env.NODE_ENV !== 'test' && env.LQUID_SCHEDULER !== 'off' && env.LQUID_LIVE !== 'off';
  }

  /** Regular hours on a trading day (holidays and early closes from market-time). */
  static inSession(now: number): boolean {
    return sessionOf(new Date(now)).isCore;
  }

  onModuleInit() {
    if (!IntradayTriggerService.shouldSchedule()) { this.log.log(`${LIVE_TRIGGER_VERSION}: not scheduled (scheduler off or not paper)`); return; }
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), TICK_MS);
    const s = sessionOf(new Date(this.clock()));
    this.hi52?.mode().then((m) => this.log.log(`HI52 intraday switch = ${m.mode} (${m.by}${m.at ? `, ${new Date(m.at).toISOString()}` : ''}): ${m.mode === 'shadow' ? 'high52_momentum@1.1.0 records would-be entries to lq_intraday_shadow on the same 5-minute schedule; the portfolio HI52 1.0.0 keeps trading on the close' : m.mode}`)).catch(() => null);
    this.log.log(`${LIVE_TRIGGER_VERSION} scheduled: every ${LIVE.sweepMin} min in regular hours (9:30 to 16:00 ET) on trading days, ${LIVE_CANDIDATES.length} live bench strategies (${LIVE_CANDIDATES.map((c) => c.id).join(', ')}); now: ${s.label}${s.isCore ? '' : ', idle until the next regular session'}`);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    const now = this.clock();
    if (!IntradayTriggerService.inSession(now)) return;
    const p = etParts(new Date(now));
    const slot = Math.floor((p.hour * 60 + p.minute) / LIVE.sweepMin);
    if (this.day === p.date && slot === this.lastSlot) return;
    await this.pass(now);
  }

  /** The live configs that may trigger today: on the bench, not before their first forward session. */
  private liveToday(day: string): StrategyConfig[] {
    return LIVE_CANDIDATES.filter((c) => {
      if (this.tiers.tierOf(familyOfCfg(c)) !== 'bench') return false;
      const r = this.tiers.row(familyOfCfg(c));
      return !(r.lastChange ? day <= r.lastChange : day < r.since);
    });
  }

  private arm(cfgs: StrategyConfig[], day: string, ref: (s: string) => number | null) {
    for (const c of cfgs) {
      const set = new Set<string>();
      for (const [s, f] of this.frozen) {
        if (day < eligibleFrom(s)) continue;
        const r = ref(s);
        if (r != null && isArmed(c, f, day, r)) set.add(s);
      }
      for (const k of this.guard.keys()) if (k.startsWith(`${c.id}|`)) set.add(k.slice(c.id.length + 1)); // keep a pending guard armed
      this.armed.set(c.id, set);
    }
  }

  /** One sweep (exposed for tests). Returns what it did. */
  async pass(now = this.clock()) {
    if (this.running) return { busy: true };
    this.running = true;
    try {
      await this.tiers.ready();
      const p = etParts(new Date(now));
      const day = p.date;
      const slot = Math.floor((p.hour * 60 + p.minute) / LIVE.sweepMin);
      const cfgs = this.liveToday(day);
      const shadowCfgs = this.hi52 ? IntradayTriggerService.shadowConfigs((await this.hi52.mode()).mode, this.tiers.tierOf('high52_momentum')) : [];
      if (this.day !== day) {
        const { ctxs } = await this.paper.buildContexts();
        this.frozen = new Map([...ctxs].map(([s, c]) => [s, frozenBefore(c, day)] as [string, SignalContext]).filter(([, c]) => c.bars.length > 0));
        this.guard.clear();
        this.day = day;
        this.arm([...cfgs, ...shadowCfgs], day, (s) => { const b = this.frozen.get(s)!.bars; return b[b.length - 1].c; });
        this.lastArmSlot = slot;
        this.log.log(`live ${day}: context frozen at the prior close for ${this.frozen.size} stocks; armed ${[...this.armed.values()].reduce((a, x) => a + x.size, 0)} strategy-stock pairs`);
      } else if (slot - this.lastArmSlot >= 3) {
        const q = this.provisional.cachedQuotes(REARM_FROM_SWEEP_MS, now);
        if (q) { this.arm([...cfgs, ...shadowCfgs], day, (s) => q.get(s)?.price ?? null); this.lastArmSlot = slot; }
      }
      this.lastSlot = slot;

      const ids = cfgs.map((c) => c.id);
      for (const c of shadowCfgs) if (!this.armed.has(c.id)) this.arm([c], day, (s) => { const b = this.frozen.get(s)!.bars; return b[b.length - 1].c; });
      const openToday = await this.trades.find({ strategyId: { $in: LIVE_CANDIDATES.map((c) => c.id) }, status: 'open', entryDate: day, 'live.trigger': 'intraday', 'live.settled': { $ne: true } });
      const symbols = new Set<string>(openToday.map((t: any) => String(t.symbol)));
      for (const id of [...ids, ...shadowCfgs.map((c) => c.id)]) for (const s of this.armed.get(id) ?? []) symbols.add(s);
      if (!symbols.size) return { day, slot, symbols: 0, fills: 0 };

      const quotes = new Map<string, Quote>();
      const list = [...symbols];
      for (let k = 0; k < list.length; k += BATCH) {
        try { for (const q of await this.fetchQuotes(list.slice(k, k + BATCH))) quotes.set(q.symbol, q); } catch (e) { this.log.warn(`quotes: ${(e as Error).message}`); break; }
        if (k + BATCH < list.length) await sleep(SPACING_MS);
      }

      // quotes after a fill feed that trade's entry-day settle
      for (const t of openToday) {
        const q = quotes.get(t.symbol);
        if (!q || !(q.time > t.live.fillT)) continue;
        t.live = { ...t.live, postHigh: Math.max(t.live.postHigh ?? -Infinity, q.price), postLow: Math.min(t.live.postLow ?? Infinity, q.price), lastQuoteAt: q.time };
        t.markModified('live');
        await t.save();
      }

      const busy = new Set((await this.trades.find({ strategyId: { $in: ids }, $or: [{ status: { $in: ['open', 'pending'] } }, { signalDate: day }] }, { strategyId: 1, symbol: 1 }).lean<any[]>()).map((x) => `${x.strategyId}|${x.symbol}`));
      let fills = 0;
      const out: string[] = [];
      for (const cfg of [...cfgs, ...shadowCfgs]) {
        const shadow = shadowCfgs.includes(cfg);
        for (const s of this.armed.get(cfg.id) ?? []) {
          const key = `${cfg.id}|${s}`;
          const q = quotes.get(s);
          const f = this.frozen.get(s);
          if (!q || !f || (!shadow && busy.has(key)) || now - q.time > STALE_QUOTE_MS) continue;
          const ev = liveEvaluate(cfg, f, day, q.price);
          const g = guardStep(this.guard.get(key) ?? null, !!ev?.allPass, now, slot, q.price);
          if (g.next) this.guard.set(key, g.next); else this.guard.delete(key);
          if (!g.confirm || !ev?.setup) continue;
          this.guard.delete(key);
          if (shadow) {
            // portfolio HI52 1.1.0 in SHADOW: record only, never the account
            const row: any = await this.hi52!.record(cfg, f, s, q, now, g.firstAt, day);
            if (row) out.push(`HI52 shadow ${s}: ${row.decision.action}${row.decision.reason ? ` (${row.decision.reason})` : ` ${row.decision.shares} @ ${Number(row.decision.entry).toFixed(2)}`}`);
            continue;
          }
          busy.add(key);
          const px = isShort(cfg) ? q.price * (1 - LIVE.slippage) : q.price * (1 + LIVE.slippage);
          const base = { family: familyOfCfg(cfg), strategyId: cfg.id, strategyVersion: cfg.version, symbol: s, signalDate: day, refPrice: q.price, pivot: ev.setup.pivot, maxEntry: ev.setup.maxEntry, score: ev.setup.score, plan: ev.setup.plan ?? null, notes: ev.setup.notes, ...(isShort(cfg) ? { side: 'short' } : {}) };
          const live = { trigger: 'intraday', replay: false, firstHitAt: g.firstAt, confirmAt: now, fillT: q.time, fillPrice: q.price, quoteDelayMs: now - q.time, slippage: LIVE.slippage, postHigh: null, postLow: null };
          const dec: any = isShort(cfg) ? fillShort(base, cfg, px, COST_PER_SIDE) : fillBench(base, cfg, px, COST_PER_SIDE);
          if (dec.kind !== 'fill') {
            await this.trades.create({ ...base, status: 'cancelled', statusReason: dec.reason ?? dec.kind, live });
            out.push(`${cfg.id} ${s}: trigger confirmed at ${q.price.toFixed(2)} but cancelled (${dec.reason ?? dec.kind})`);
            continue;
          }
          await this.trades.create({ ...base, status: 'open', entryDate: day, entry: dec.entry, shares: dec.shares, state: dec.st, partials: [], lastClose: q.price, mark: q.price, live });
          fills++;
          out.push(`${cfg.id} ${s}: ${isShort(cfg) ? 'SELL SHORT' : 'BUY'} ${dec.shares} @ ${dec.entry.toFixed(2)} (quote ${q.price.toFixed(2)}, ${Math.round((now - q.time) / 1000)} s old)`);
        }
      }
      for (const l of out) this.log.log(`live ${day}: ${l}`);
      return { day, slot, symbols: symbols.size, quotes: quotes.size, fills, events: out };
    } finally {
      this.running = false;
    }
  }
}
