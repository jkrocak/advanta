import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SignalContext, StrategyConfig } from './core/strategies';
import { LIVE, liveEvaluate } from './core/live';
import { decideDailyFill } from './core/open-fill';
import { historyGate, PORTFOLIO_ACCOUNT, PORTFOLIO_ALLOC_V1 } from './core/portfolio';
import { Quote } from './core/provisional';
import { Hi52Mode, HI52_DEFAULT_MODE, HI52_MODES, HI52_SETTING_ID, HI52_SHADOW_ACCOUNT, intradayKeyOf } from './core/hi52-intraday';
import { COST_PER_SIDE, eligibleFrom } from './lquid.config';
import { NewsService } from './news.service';
import { SkepticService } from './skeptic.service';
import { WeightingService } from './weighting.service';
import { PaperService } from './paper.service';
import { Bar } from './core/types';

/**
 * HI52 intraday switch and SHADOW recorder (docs/HI52-INTRADAY-SPEC.md). In shadow it never writes the account: no cash,
 * ledger, positions, orders, reservations, weights or skeptic verdicts. It reads a snapshot of the book WITHOUT the
 * portfolio lock (plain reads; a transaction in progress is invisible until it commits), so it can never block the
 * nightly or open-fill jobs. Each confirmed trigger gives one append-only row in lq_intraday_shadow, keyed by intradayKey.
 * The live path (real entries) is NOT built: the switch refuses 'live' until it is (a later round, after a clean shadow week).
 */
@Injectable()
export class Hi52IntradayService {
  private readonly log = new Logger('Hi52Intraday');

  constructor(
    @InjectModel('Setting') private readonly settings: Model<any>,
    @InjectModel('IntradayShadow') private readonly shadow: Model<any>,
    @InjectModel('PaperAccount') private readonly accounts: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    private readonly news: NewsService,
    @Optional() private readonly skeptic?: SkepticService,
    @Optional() private readonly weighting?: WeightingService,
  ) {}

  /** The stored switch; default shadow when never set. Never an env var. */
  async mode(): Promise<{ mode: Hi52Mode; by: string; at: Date | null; reason: string | null }> {
    const d = await this.settings.findById(HI52_SETTING_ID).lean<any>();
    return d && HI52_MODES.includes(d.mode) ? { mode: d.mode, by: d.by ?? 'unknown', at: d.at ?? null, reason: d.reason ?? null } : { mode: HI52_DEFAULT_MODE, by: 'default', at: null, reason: null };
  }

  /** Change the switch (logged with who and why). 'live' is refused until the live entry path is built and reviewed. */
  async setMode(mode: string, by: string, reason: string) {
    if (!HI52_MODES.includes(mode as Hi52Mode)) throw new BadRequestException('mode must be off, shadow or live');
    if (!reason || reason.trim().length < 3) throw new BadRequestException('a reason is required');
    if (mode === 'live') throw new BadRequestException('live is not available yet: the live entry path is built only after a clean shadow week (docs/HI52-INTRADAY-SPEC.md)');
    const from = (await this.mode()).mode;
    const at = new Date();
    await this.settings.findByIdAndUpdate(HI52_SETTING_ID, { $set: { mode, by, at, reason: reason.slice(0, 300) } }, { upsert: true });
    await this.shadow.create({ kind: 'switch', switch: { from, to: mode, by, reason: reason.slice(0, 300), at } });
    this.log.warn(`HI52 intraday switch: ${from} -> ${mode} by ${by}: ${reason}`);
    return this.mode();
  }

  /** display: how many would-be entries the shadow has recorded so far */
  async shadowCount(): Promise<number> {
    return this.shadow.countDocuments({ kind: 'shadow' });
  }

  async recent(limit = 100) {
    return this.shadow.find({}).sort({ createdAt: -1 }).limit(Math.min(500, Math.max(1, limit))).lean();
  }

  /**
   * Record what high52_momentum@1.1.0 would do for a trigger confirmed at `now` (two sweeps). Same gates and order as the
   * nightly signal path, read only: held or pending in the sleeve, eligible, history, selection tilt, skeptic (dry run,
   * as of the trigger), news (headlines stamped at or before the trigger only), then sizing against the book snapshot
   * with every shared cap. Returns the row, or null when this stock already has a row this session.
   */
  async record(cfg: StrategyConfig, frozen: SignalContext, symbol: string, q: Quote, now: number, firstHitAt: number | null, day: string) {
    const intradayKey = intradayKeyOf(PORTFOLIO_ACCOUNT, cfg.id, symbol, day);
    if (await this.shadow.exists({ intradayKey })) return null;
    const ev = liveEvaluate(cfg, frozen, day, q.price);
    if (!ev?.allPass || !ev.setup) return null;
    const setup = ev.setup;
    const n = frozen.bars.length;
    const bars: Bar[] = [...frozen.bars, { d: day, o: q.price, h: q.price, l: q.price, c: q.price, v: 0 }];
    const atr = [...frozen.ind.atr14, frozen.ind.atr14[n - 1]];

    // read-only snapshot of the book (no lock)
    const acct = await this.accounts.findOne({ name: PORTFOLIO_ACCOUNT }).lean<any>();
    const open = await this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }).lean<any[]>();
    const pending = await this.orders.find({ account: PORTFOLIO_ACCOUNT, status: 'pending' }).lean<any[]>();
    const cash = Number(acct?.cash ?? 0);
    const equity = cash + open.reduce((a, p) => a + p.shares * (p.mark ?? p.lastClose), 0);
    const holdings = [...open.map(PaperService.holdingOf), ...pending.map(PaperService.reservationOf).filter((x): x is NonNullable<typeof x> => !!x)];

    const reasons: string[] = [];
    if (open.some((p) => p.strategyId === cfg.id && p.symbol === symbol)) reasons.push('already held in the HI52 sleeve');
    if (pending.some((o) => o.strategyId === cfg.id && o.symbol === symbol)) reasons.push('a HI52 order is already pending for it');
    if (day < eligibleFrom(symbol)) reasons.push(`not eligible before ${eligibleFrom(symbol)}`);
    const young = historyGate(cfg.kind, frozen.bars[0].d, day);
    if (young) reasons.push(young);
    let selection: any = null;
    try { await this.weighting?.ready(); selection = this.weighting?.selection(cfg.id, symbol, setup.score) ?? null; } catch { selection = null; }
    if (selection?.gated) reasons.push(`selection tilt: score ${Number(setup.score).toFixed(2)} under ${Number(selection.threshold).toFixed(2)}`);
    let skeptic: any = null;
    try {
      skeptic = this.skeptic ? await this.skeptic.check({ account: HI52_SHADOW_ACCOUNT, strategyId: cfg.id, symbol, signalDate: day, refPrice: q.price, livePrice: q.price, stage: 'fill', asOfMs: now, dryRun: true }) : null;
    } catch { skeptic = null; }
    if (skeptic?.enforced && skeptic.verdict === 'VETO') reasons.push(`skeptic veto: ${skeptic.reasons?.[0] ?? ''}`);
    let news: any = null;
    try { news = NewsService.snapshot(await this.news.read(symbol, bars, atr, n, now)); } catch { news = null; }
    if (news?.veto) reasons.push(`news veto: ${news.vetoReason}`);

    const fillPx = q.price * (1 + LIVE.slippage);
    const dec: any = decideDailyFill({ symbol, maxEntry: setup.maxEntry, plan: null }, cfg, fillPx, {
      equity, cash, holdings, paused: !!acct?.paused, held: () => false,
      ...(this.weighting ? { weight: (() => { try { return this.weighting!.mult(cfg.id, symbol); } catch { return 1; } })() } : {}),
    }, PORTFOLIO_ALLOC_V1, COST_PER_SIDE, 'cancel', skeptic?.enforced ? { mult: skeptic.mult } : null);
    if (dec.kind === 'drop') reasons.push(dec.reason);

    const decision = reasons.length
      ? { action: 'would-skip', reason: reasons[0], allReasons: reasons, ...(dec.kind === 'fill' ? { sizeIfAllowed: { shares: dec.shares, entry: dec.entry, binding: dec.binding } } : { sizing: dec.sizing ?? null }) }
      : { action: 'would-fill', shares: dec.shares, entry: dec.entry, cost: dec.shares * dec.entry, binding: dec.binding, stop: dec.st.stop, sizing: dec.sizing };
    try {
      const row = await this.shadow.create({
        kind: 'shadow', intradayKey, strategyId: cfg.id, strategyVersion: cfg.version, symbol, day, triggerAt: new Date(now), firstHitAt,
        quote: { price: q.price, time: q.time, delayMs: now - q.time, fillPrice: fillPx },
        setup: { score: setup.score, refPrice: setup.refPrice, notes: setup.notes },
        gates: { news, skeptic, selection },
        decision,
        book: { equity, cash, open: open.length, pendingReserved: pending.filter((o) => o.reserved?.shares > 0).length, paused: !!acct?.paused },
      });
      this.log.log(`HI52 shadow ${day} ${symbol}: ${decision.action}${'reason' in decision ? ` (${decision.reason})` : ` ${decision.shares} @ ${Number(decision.entry).toFixed(2)}`}`);
      return row.toObject();
    } catch (e: any) {
      if (e?.code === 11000) return null; // a row for this key already exists (race or re-sweep)
      throw e;
    }
  }
}
