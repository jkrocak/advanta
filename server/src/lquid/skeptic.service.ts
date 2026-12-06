import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { closeUtc, relevant } from './core/news';
import { combineVerdicts, evaluateSkeptic, SKEPTIC_RULES, SkepticInput, SkepticResult } from './core/skeptic';

export type SkepticMode = 'enforce' | 'shadow' | 'off';
const RANK: Record<SkepticMode, number> = { off: 0, shadow: 1, enforce: 2 };
const asMode = (x: unknown): SkepticMode | null => { const s = String(x ?? '').trim().toLowerCase(); return s === 'off' || s === 'shadow' || s === 'enforce' ? s : null; };
const SETTING_ID = 'skeptic';

/** What is stored on an order (order.skeptic) and in lq_skeptic_verdicts. */
export interface StoredSkeptic extends SkepticResult {
  mode: SkepticMode;
  /** true only in 'enforce' mode: a verdict that is not enforced is logged and shown but changes nothing */
  enforced: boolean;
  key: string;
  /** set on the order after the open-fill stage: the two stages combined (stricter verdict, smaller size) */
  stages?: Record<string, { verdict: string; mult: number; asOf: string }>;
}
export interface CheckArgs {
  account: string;
  strategyId: string;
  symbol: string;
  signalDate: string;
  signalT?: number;
  refPrice?: number;
  stage: 'queue' | 'fill';
  asOfMs: number;
  /** the price at the decision: the signal price (intraday) or the live open (morning fill) */
  livePrice?: number;
  /** preview: compute and return, write nothing */
  dryRun?: boolean;
  /** fill stage: when the order was created (epoch ms). An order created before the On switch was set is never enforced (forward-only). */
  orderCreatedMs?: number;
}

/**
 * Gathers the skeptic's inputs from what is already stored (news, earnings calendar, daily bars; no fetching) and
 * logs every verdict in lq_skeptic_verdicts (append-only). The kill switch lives in lq_settings (flip it in the app) with
 * the env fallback LQUID_SKEPTIC=off|shadow that only Jeremy sets; the stricter of the two wins.
 */
@Injectable()
export class SkepticService {
  private readonly log = new Logger('Skeptic');
  private modeCache: { at: number; value: { mode: SkepticMode; env: SkepticMode | null; db: SkepticMode | null; since: number | null } } | null = null;
  private heartbeat = new Map<number, number | null>();

  constructor(
    @InjectModel('News') private readonly news: Model<any>,
    @InjectModel('Company') private readonly company: Model<any>,
    @InjectModel('Earnings') private readonly earnings: Model<any>,
    @InjectModel('SkepticVerdict') private readonly verdicts: Model<any>,
    @InjectModel('Setting') private readonly settings: Model<any>,
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @Inject(LquidDataService) private readonly data: Pick<LquidDataService, 'getBars'>,
  ) {}

  /* ---------------- kill switch ---------------- */
  async mode(): Promise<{ mode: SkepticMode; env: SkepticMode | null; db: SkepticMode | null; since: number | null }> {
    if (this.modeCache && Date.now() - this.modeCache.at < 10_000) return this.modeCache.value;
    const env = asMode(process.env.LQUID_SKEPTIC);
    let db: SkepticMode | null = null;
    let since: number | null = null;
    try { const row = await this.settings.findOne({ _id: SETTING_ID }).lean<any>(); db = asMode(row?.mode); since = row?.at ? new Date(row.at).getTime() : null; } catch (e) { this.log.warn(`mode read failed: ${(e as Error).message}`); }
    // Default is SHADOW (Dec 6, 2026, Jeremy: learn from the check, do not exclude anything): until someone presses On in the app,
    // verdicts are logged and shown and nothing is changed. An env value only ever makes it stricter (off beats shadow beats on).
    const modes = [env ?? 'enforce', db ?? 'shadow'] as SkepticMode[];
    const value = { mode: modes.sort((a, b) => RANK[a] - RANK[b])[0], env, db, since: db === 'enforce' ? since : null };
    this.modeCache = { at: Date.now(), value };
    return value;
  }

  async setMode(mode: string, by: string) {
    const m = asMode(mode);
    if (!m) throw new Error('mode must be enforce, shadow or off');
    await this.settings.updateOne({ _id: SETTING_ID }, { $set: { mode: m, by, at: new Date() } }, { upsert: true });
    this.modeCache = null;
    this.log.warn(`skeptic mode set to ${m} by ${by}`);
    return this.mode();
  }

  /* ---------------- inputs ---------------- */
  /** newest stored story anywhere, as of the instant (the feed heartbeat); cached 5 minutes per instant */
  private async feedAgeHours(asOfMs: number): Promise<number | null> {
    const key = Math.floor(asOfMs / 300e3);
    if (!this.heartbeat.has(key)) {
      if (this.heartbeat.size > 200) this.heartbeat.clear();
      const row = await this.news.findOne({ fetchedAt: { $lte: new Date(asOfMs) } }, { fetchedAt: 1 }).sort({ fetchedAt: -1 }).lean<any>();
      this.heartbeat.set(key, row?.fetchedAt ? new Date(row.fetchedAt).getTime() : null);
    }
    const t = this.heartbeat.get(key);
    return t == null ? null : Math.max(0, (asOfMs - t) / 3600e3);
  }

  async inputs(symbol: string, asOfMs: number, stage: SkepticInput['stage'], livePrice?: number | null): Promise<SkepticInput> {
    const R = SKEPTIC_RULES;
    const from = new Date(asOfMs - R.newsWindowHours * 3600e3);
    const to = new Date(asOfMs);
    const [rows, co, stored14, feedAge, allBars] = await Promise.all([
      this.news.find({ symbol, publishedAt: { $gt: from, $lte: to } }).sort({ publishedAt: -1 }).lean<any[]>(),
      this.company.findOne({ symbol }).lean<any>(),
      this.news.countDocuments({ symbol, publishedAt: { $gt: new Date(asOfMs - R.noCoverageDays * 864e5), $lte: to } }),
      this.feedAgeHours(asOfMs),
      this.data.getBars(symbol),
    ]);
    const name: string | null = co?.name ?? null;
    const bars = allBars.filter((b) => closeUtc(b.d) <= asOfMs);
    const lastD = bars.length ? bars[bars.length - 1].d : new Date(asOfMs).toISOString().slice(0, 10);
    const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const [covered, erows] = await Promise.all([
      this.earnings.countDocuments({ date: { $gte: addDays(lastD, -14), $lte: addDays(lastD, R.earningsHorizonDays) } }),
      this.earnings.find({ symbol, date: { $gte: lastD, $lte: addDays(lastD, R.earningsHorizonDays) } }).lean<any[]>(),
    ]);
    return {
      symbol, stage, asOfMs, companyName: name, livePrice: livePrice ?? null,
      headlines: rows.map((x) => ({ title: x.title, publishedAt: new Date(x.publishedAt).toISOString(), source: x.source, publisher: x.publisher, broad: !!x.broad, about: x.source === 'sec' || relevant(x.title, symbol, name) })),
      storedStories14d: stored14, feedAgeHours: feedAge, bars,
      earnings: { covered: covered > 0, rows: erows.map((e) => ({ date: e.date, time: e.time })) },
    };
  }

  /** Compute a verdict as of an instant. Writes nothing (reports, previews, tests). */
  async evaluate(symbol: string, asOfMs: number, stage: SkepticInput['stage'] = 'review', livePrice?: number | null): Promise<SkepticResult> {
    return evaluateSkeptic(await this.inputs(symbol, asOfMs, stage, livePrice));
  }

  /* ---------------- the gate ---------------- */
  static keyOf(a: Pick<CheckArgs, 'account' | 'strategyId' | 'symbol' | 'signalDate' | 'signalT' | 'stage'>) {
    return [a.account, a.strategyId, a.symbol, a.signalDate, a.signalT ?? '', a.stage].join('|');
  }

  /**
   * Run the skeptic on one order at one stage. Idempotent: the same order and stage has one logged verdict, and a re-run
   * (a recovered job, the nightly after the open job) gets that verdict back instead of a new one. Returns null when the
   * switch is off. Never throws: if the check itself fails the order is trimmed (REDUCE), not silently passed.
   */
  async check(a: CheckArgs): Promise<StoredSkeptic | null> {
    const m = await this.mode();
    if (m.mode === 'off') return null;
    const key = SkepticService.keyOf(a);
    try {
      const have = await this.verdicts.findOne({ key }).lean<any>();
      if (have?.stored) return have.stored as StoredSkeptic;
      const res = await this.evaluate(a.symbol, a.asOfMs, a.stage, a.livePrice);
      // On is forward-only: an order created before the switch was pressed is judged (logged) but never changed
      const enforced = m.mode === 'enforce' && !(m.since != null && a.orderCreatedMs != null && a.orderCreatedMs < m.since);
      const stored: StoredSkeptic = { ...res, mode: m.mode, enforced, key };
      if (!a.dryRun) {
        await this.verdicts.create({
          key, account: a.account, strategyId: a.strategyId, symbol: a.symbol, signalDate: a.signalDate, signalT: a.signalT ?? null, refPrice: a.refPrice ?? null,
          stage: a.stage, verdict: res.verdict, mult: res.mult, mode: m.mode, enforced, reasons: res.reasons, asOf: new Date(a.asOfMs), rules: SKEPTIC_RULES.version, stored,
        });
        if (res.verdict !== 'PASS') this.log.log(`${a.stage} ${a.strategyId} ${a.symbol}: ${res.verdict}${stored.enforced ? '' : ' (shadow, not enforced)'}: ${res.reasons[0]}`);
      }
      return stored;
    } catch (e) {
      this.log.error(`skeptic failed on ${a.symbol} (${a.stage}): ${(e as Error).message}`);
      const rr = { verdict: 'REDUCE' as const, mult: SKEPTIC_RULES.reduceMult, reasons: [`skeptic error: ${(e as Error).message}. The order is trimmed rather than passed unchecked`] };
      return { v: SKEPTIC_RULES.version, stage: a.stage, symbol: a.symbol, ...rr, asOf: new Date(a.asOfMs).toISOString(), evidence: null as any, mode: m.mode, enforced: m.mode === 'enforce', key };
    }
  }

  /** The order's skeptic field after a stage: the stricter verdict and smaller size of the stages so far. */
  static merge(prev: StoredSkeptic | null | undefined, cur: StoredSkeptic): StoredSkeptic {
    if (prev && prev.stage === cur.stage && prev.key === cur.key) return prev; // a re-run of the same stage: already merged
    const prevE = prev?.enforced ? prev : null;
    const c = combineVerdicts(prevE ? { verdict: prevE.verdict, mult: prevE.mult, reasons: prevE.reasons.map((r) => `[queue] ${r}`) } : null, { verdict: cur.verdict, mult: cur.mult, reasons: cur.reasons.map((r) => (prevE ? `[open] ${r}` : r)) });
    const stages = { ...(prev?.stages ?? {}), ...(prev ? { [prev.stage]: { verdict: prev.verdict, mult: prev.mult, asOf: prev.asOf } } : {}), [cur.stage]: { verdict: cur.verdict, mult: cur.mult, asOf: cur.asOf } };
    return { ...cur, verdict: cur.enforced ? c.verdict : cur.verdict, mult: cur.enforced ? c.mult : cur.mult, reasons: cur.enforced ? c.reasons : cur.reasons, stages };
  }

  /* ---------------- app ---------------- */
  private previewCache: { at: number; value: Record<string, any> } | null = null;
  /**
   * What the skeptic says about each order still waiting, as of now. A preview for the trade cards: computed on read,
   * written nowhere, and not the real check (that runs at the open, with the live open price). Cached for a minute.
   */
  async previewPending(): Promise<Record<string, any>> {
    if (this.previewCache && Date.now() - this.previewCache.at < 60_000) return this.previewCache.value;
    const out: Record<string, any> = {};
    const m = await this.mode();
    if (m.mode !== 'off') {
      const rows = await this.orders.find({ status: 'pending', side: 'buy' }, { symbol: 1, strategyId: 1, refPrice: 1, skeptic: 1 }).lean<any[]>();
      for (const o of rows) {
        if (o.skeptic) continue; // already has a real verdict
        try { const r = await this.evaluate(o.symbol, Date.now(), 'review'); out[String(o._id)] = { ...r, preview: true, mode: m.mode, enforced: m.mode === 'enforce' }; } catch { /* no preview for this one */ }
      }
    }
    this.previewCache = { at: Date.now(), value: out };
    return out;
  }

  async overview(limit = 60) {
    const [m, recent, agg] = await Promise.all([
      this.mode(),
      this.verdicts.find({}, { stored: 0 }).sort({ createdAt: -1 }).limit(limit).lean<any[]>(),
      this.verdicts.aggregate([{ $group: { _id: { verdict: '$verdict', enforced: '$enforced' }, n: { $sum: 1 } } }]),
    ]);
    const counts: Record<string, number> = { PASS: 0, REDUCE: 0, VETO: 0, total: 0, shadow: 0 };
    for (const r of agg) { counts[r._id.verdict] = (counts[r._id.verdict] ?? 0) + r.n; counts.total += r.n; if (!r._id.enforced) counts.shadow += r.n; }
    return { version: SKEPTIC_RULES.version, mode: m.mode, env: m.env, db: m.db, counts, recent: recent.map((r) => ({ key: r.key, strategyId: r.strategyId, symbol: r.symbol, stage: r.stage, signalDate: r.signalDate, refPrice: r.refPrice, verdict: r.verdict, mult: r.mult, enforced: r.enforced, reasons: r.reasons, asOf: r.asOf, createdAt: r.createdAt })) };
  }
}
