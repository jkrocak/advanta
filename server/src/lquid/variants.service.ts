import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LquidDataService } from './lquid-data.service';
import { SkepticService } from './skeptic.service';
import { closeUtc } from './core/news';
import { Arms, ArmKey, ArmInput, computeArms, decisionIdx, pairsAt, statFor, VARIANTS_RULES } from './core/variants';

const RANK: Record<string, number> = { PASS: 0, REDUCE: 1, VETO: 2 };
const ARM_LABEL: Record<ArmKey, string> = { take: 'Take now (default)', wait: 'Wait for a signal', skeptic: 'Skeptic size' };
const ARM_RULE: Record<ArmKey, string> = {
  take: 'Buy as the strategy said: the real fill, or the next open.',
  wait: `Buy only after the price closes above the prior day's high, or the skeptic re-run says PASS. Next open after the trigger. Gives up after ${VARIANTS_RULES.maxWait} sessions.`,
  skeptic: 'What the skeptic would have done: the take-now result times its size (a veto = 0).',
};

/**
 * Strategy variants (docs/STRATEGY-VARIANTS.md): READ-ONLY. Works out, for every buy the skeptic flagged, what taking it now,
 * waiting for a signal, and following the skeptic's size would each have returned, rolled up under the parent strategy.
 * Writes nothing, places nothing, and nothing here feeds a trading decision.
 */
@Injectable()
export class VariantsService {
  private readonly log = new Logger('Variants');
  private cache: { at: number; value: any } | null = null;

  constructor(
    @InjectModel('PaperOrder') private readonly orders: Model<any>,
    @InjectModel('SkepticVerdict') private readonly verdicts: Model<any>,
    @Inject(SkepticService) private readonly skeptic: SkepticService,
    @Inject(LquidDataService) private readonly data: Pick<LquidDataService, 'getBars'>,
  ) {}

  private decisionAsOf(o: any): number {
    const hrs = /4h/i.test(String(o.strategyId)) ? 4 : 1;
    return o.signalT ? Math.min(Date.now(), o.signalT + hrs * 3600e3) : Math.min(Date.now(), closeUtc(o.signalDate) + 17.5 * 3600e3);
  }

  /** the verdict for one order: the logged one (stricter of its stages) or a read-only replay as of the decision */
  private async verdictFor(o: any, logged: Map<string, any[]>): Promise<{ verdict: string; mult: number; reasons: string[]; source: 'logged' | 'replay' | 'preview'; mode?: string } | null> {
    const base = [o.account, o.strategyId, o.symbol, o.signalDate, o.signalT ?? ''].join('|');
    const rows = [...(logged.get(base) ?? [])];
    if (rows.length) {
      rows.sort((a, b) => RANK[b.verdict] - RANK[a.verdict] || a.mult - b.mult);
      const r = rows[0];
      return { verdict: r.verdict, mult: r.mult ?? 1, reasons: r.reasons ?? [], source: 'logged', mode: r.mode };
    }
    try {
      const pending = o.status === 'pending';
      const res = await this.skeptic.evaluate(o.symbol, pending ? Date.now() : this.decisionAsOf(o), pending ? 'review' : 'queue', o.refPrice ?? null);
      return { verdict: res.verdict, mult: res.mult, reasons: res.reasons, source: pending ? 'preview' : 'replay' };
    } catch { return null; }
  }

  private async clearedChecks(symbol: string, kind: 'daily' | 'intraday', signalDate: string, bars: any[]): Promise<(boolean | null)[]> {
    const s0 = decisionIdx(kind, signalDate, bars);
    const out: (boolean | null)[] = [];
    for (let k = 1; k <= VARIANTS_RULES.maxWait; k++) {
      const i = s0 + k;
      if (s0 < 0 || !bars[i]) { out.push(null); continue; }
      if (bars[i].c > bars[i - 1].h) { out.push(null); break; } // price already triggered; the re-run is not needed
      try { out.push((await this.skeptic.evaluate(symbol, closeUtc(bars[i].d), 'review')).verdict === 'PASS'); } catch { out.push(null); }
      if (out[out.length - 1]) break;
    }
    while (out.length < VARIANTS_RULES.maxWait) out.push(null);
    return out;
  }

  async overview(force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < 5 * 60e3) return this.cache.value;
    const t0 = Date.now();
    const [orders, vrows] = await Promise.all([
      this.orders.find({ side: 'buy', status: { $in: ['pending', 'filled', 'vetoed', 'skipped'] }, strategyId: { $not: /^random_/ } }).sort({ createdAt: -1 }).limit(300).lean<any[]>(),
      this.verdicts.find({}, { stored: 0 }).lean<any[]>(),
    ]);
    const logged = new Map<string, any[]>();
    for (const v of vrows) { const k = [v.account, v.strategyId, v.symbol, v.signalDate, v.signalT ?? ''].join('|'); (logged.get(k) ?? logged.set(k, []).get(k)!).push(v); }
    const barsCache = new Map<string, any[]>();
    const trades: any[] = [];
    for (const o of orders) {
      const v = await this.verdictFor(o, logged);
      if (!v) continue;
      if (!barsCache.has(o.symbol)) barsCache.set(o.symbol, await this.data.getBars(o.symbol).catch(() => []));
      const bars = barsCache.get(o.symbol)!;
      if (bars.length < 5) continue;
      const kind: 'daily' | 'intraday' = o.signalT ? 'intraday' : 'daily';
      const flagged = v.verdict !== 'PASS';
      const cleared = flagged ? await this.clearedChecks(o.symbol, kind, o.signalDate, bars) : [];
      const input: ArmInput = { kind, signalDate: o.signalDate, refPrice: o.refPrice ?? bars[bars.length - 1].c, fillPrice: o.status === 'filled' ? o.fillPrice : null, fillDate: o.status === 'filled' ? o.fillDate : null, mult: v.mult, bars, cleared };
      const arms = computeArms(input);
      trades.push({
        id: String(o._id), strategyId: o.strategyId, symbol: o.symbol, signalDate: o.signalDate, status: o.status, flagged,
        verdict: v.verdict, mult: v.mult, reasons: v.reasons.slice(0, 3), source: v.source, mode: v.mode ?? null, arms,
      });
    }

    const horizons = [...VARIANTS_RULES.horizons];
    const summarize = (rows: any[]) => {
      const flagged = rows.filter((r) => r.flagged);
      const passed = rows.filter((r) => !r.flagged);
      const mk = (arm: ArmKey) => ({
        arm, label: ARM_LABEL[arm], rule: ARM_RULE[arm],
        perH: Object.fromEntries(horizons.map((h) => [h, statFor(pairsAt(flagged, arm, h), h)])),
        entered: arm === 'wait' ? flagged.filter((r) => r.arms.wait.status === 'entered' || r.arms.wait.status === 'buy_next_open').length : null,
        expired: arm === 'wait' ? flagged.filter((r) => r.arms.wait.status === 'expired').length : null,
        waiting: arm === 'wait' ? flagged.filter((r) => r.arms.wait.status === 'waiting' || r.arms.wait.status === 'buy_next_open').length : null,
      });
      const baseline = Object.fromEntries(horizons.map((h) => [h, statFor(pairsAt(passed, 'take', h), h)]));
      return { total: rows.length, flagged: flagged.length, passed: passed.length, rows: (['take', 'wait', 'skeptic'] as ArmKey[]).map(mk), baseline };
    };
    const byStrat = new Map<string, any[]>();
    for (const t of trades) (byStrat.get(t.strategyId) ?? byStrat.set(t.strategyId, []).get(t.strategyId)!).push(t);
    const strategies = [...byStrat.entries()].map(([id, rows]) => ({ id, ...summarize(rows), trades: rows.filter((r) => r.flagged).sort((a, b) => (a.signalDate < b.signalDate ? 1 : -1)) }))
      .sort((a, b) => b.flagged - a.flagged || b.total - a.total);

    const watchlist = trades.filter((t) => t.flagged && (t.status === 'pending' || ['waiting', 'buy_next_open'].includes(t.arms.wait.status)))
      .map((t) => ({
        id: t.id, symbol: t.symbol, strategyId: t.strategyId, signalDate: t.signalDate, verdict: t.verdict, reason: t.reasons[0] ?? '', orderStatus: t.status,
        state: t.status === 'pending' ? 'order waiting for the open (the check runs again at the open)' : t.arms.wait.status === 'buy_next_open' ? `triggered (${t.arms.wait.trigger}) ${t.arms.wait.triggerDate}: the wait arm buys at the next open` : `waiting for a signal, ${t.arms.wait.sessionsLeft} session(s) left`,
        trigger: `closes above the prior day's high, or the skeptic re-run says PASS (max ${VARIANTS_RULES.maxWait} sessions)`,
      }));
    const value = { rules: VARIANTS_RULES, horizons, asOf: new Date().toISOString(), all: summarize(trades), strategies, watchlist, ms: Date.now() - t0 };
    this.cache = { at: Date.now(), value };
    return value;
  }
}
