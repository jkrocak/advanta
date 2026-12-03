import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { computeIndicators } from './core/indicators';
import { dailyOf, greenDot, redDot, resampleAt, wave, Wave } from './core/cipher';
import { Bar } from './core/types';
import { NewsService } from './news.service';
import { sizeBucket } from './core/news';
import { volumeShelf } from './core/shelf';
import { alignment, breadthArrow, phaseMixArrow, phaseModel, trendArrow, vixArrow } from './core/phase-model';

export const SCAN_VERSION = 7;
/** SEC filing names are upper-case ("ASTERA LABS, INC."): show them title-cased. */
const cleanName = (n?: string | null) => (n ? (n === n.toUpperCase() ? n.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()) : n) : null);
import { DAILY_SLEEVE_FROM, evaluate, latestEvent, makeContext, SignalContext, strategyKey } from './core/strategies';
import { stablePhase } from './core/phase';
import { LquidDataService } from './lquid-data.service';
import { EarningsService } from './earnings.service';
import { byClosest, closestOf, countConditions } from './core/closeness';
import { HISTORY_GATE, historyYears, PORTFOLIO_ALLOC_V1 } from './core/portfolio';
import { CONTEXT_SYMBOLS, eligibleFrom, MARKET_SYMBOL, STRATEGIES, UNIVERSE } from './lquid.config';

@Injectable()
export class AnalysisService {
  constructor(
    private readonly data: LquidDataService,
    private readonly earnings: EarningsService,
    private readonly news: NewsService,
    @InjectModel('Scan') private readonly scanModel: Model<any>,
  ) {}

  async market() {
    const spy = await this.data.getBars(MARKET_SYMBOL);
    const ind = computeIndicators(spy);
    const up = new Map<string, boolean>();
    const close = new Map<string, number>();
    spy.forEach((b, i) => {
      up.set(b.d, b.c > ind.sma200[i]);
      close.set(b.d, b.c);
    });
    const i = spy.length - 1;
    return {
      bars: spy,
      marketUp: (d: string) => up.get(d) === true,
      marketClose: (d: string) => close.get(d) ?? NaN,
      summary: i >= 0 ? { symbol: MARKET_SYMBOL, date: spy[i].d, close: spy[i].c, sma200: ind.sma200[i], uptrend: up.get(spy[i].d) === true, change1d: i > 0 ? spy[i].c / spy[i - 1].c - 1 : null } : null,
    };
  }

  /** SPY, QQQ and ^VIX daily bars (context series for record-only snapshots). */
  async contextSeries() {
    const [spy, qqq, vix] = await Promise.all([this.data.getBars(MARKET_SYMBOL), this.data.getBars(CONTEXT_SYMBOLS[0]), this.data.getBars(CONTEXT_SYMBOLS[1])]);
    return { spy, qqq, vix };
  }

  private ctxCache: { at: number; value: any } | null = null;
  /** Market "arrows" (display / record-only context). Cached 5 minutes. Uses only stored bars and the latest scan. */
  async marketContext(now = Date.now()) {
    if (this.ctxCache && now - this.ctxCache.at < 5 * 60 * 1000) return this.ctxCache.value;
    const [spy, qqq, vix, scan] = await Promise.all([this.data.getBars(MARKET_SYMBOL), this.data.getBars(CONTEXT_SYMBOLS[0]), this.data.getBars(CONTEXT_SYMBOLS[1]), this.latestScan()]);
    const rows: any[] = (scan as any)?.rows || [];
    const spyA = trendArrow(spy), qqqA = trendArrow(qqq), vixA = vixArrow(vix), br = breadthArrow(rows), mix = phaseMixArrow(rows);
    const arrows = [
      { id: 'spy', label: 'S&P 500 (SPY) trend', ...spyA, source: 'daily bars (Yahoo chart)', tip: 'up = close > 50-day > 200-day; down = close and 50-day below the 200-day' },
      { id: 'qqq', label: 'Nasdaq-100 (QQQ) trend', ...qqqA, source: 'daily bars (Yahoo chart)', tip: 'same test as SPY' },
      { id: 'breadth', label: 'Breadth: universe above 200-day', arrow: br.arrow, value: br.value, source: `latest scan (${(scan as any)?.date ?? 'n/a'})`, tip: 'up ≥ 60%, down ≤ 40% of the 250 stocks above their 200-day average' },
      { id: 'phases', label: 'Breadth: phase mix', arrow: mix.arrow, value: mix.value, mix: mix.mix, source: `latest scan (${(scan as any)?.date ?? 'n/a'})`, tip: 'draft phase model; up when uptrend+recovery share beats downtrend+topping by 10 points' },
      { id: 'vix', label: 'Volatility (VIX) — sentiment proxy', ...vixA, source: 'daily closes of ^VIX (Yahoo chart; CBOE CSV as fallback later)', tip: 'up (calm) = VIX < 20 and not above its 50-day; down (fear) = VIX > 30 or > 1.2× its 50-day' },
    ];
    const value = { date: spy.at(-1)?.d ?? null, arrows, alignment: alignment(arrows.map((a) => a.arrow as any)), note: 'Context only (draft phase model). No strategy uses it; nothing here is advice.' };
    this.ctxCache = { at: now, value };
    return value;
  }

  async context(symbol: string, mkt?: Awaited<ReturnType<AnalysisService['market']>>): Promise<SignalContext | null> {
    const bars = await this.data.getBars(symbol);
    if (bars.length < 60) return null;
    mkt = mkt || (await this.market());
    return makeContext(symbol, bars, computeIndicators(bars), mkt.marketUp, mkt.marketClose, await this.earnings.forSymbol(symbol));
  }

  /** Full read of one stock: phase with evidence, each strategy's rule checklist, recent bars. */
  async analyze(symbol: string, days = 260) {
    const mkt = await this.market();
    const ctx = await this.context(symbol, mkt);
    if (!ctx) return null;
    const { bars, ind } = ctx;
    const i = bars.length - 1;
    const phase = stablePhase(bars, ind, i);
    const meta = await this.data.meta(symbol);
    const ath = bars.reduce((m, b) => (b.h > m.h ? b : m), bars[0]);
    const from = Math.max(0, bars.length - days);
    const strategies = STRATEGIES.map((cfg) => {
      const ev = evaluate(ctx, i, cfg);
      const out: any = { key: strategyKey(cfg), id: cfg.id, name: cfg.name, short: cfg.short, kind: cfg.kind, checklist: ev.items, signal: ev.setup, extra: ev.extra };
      if (cfg.kind === 'base_breakout' && isFinite(ev.extra.pivot)) {
        out.rules = cfg.rules;
        out.plan = { pivot: ev.extra.pivot, baseLow: ev.extra.baseLow, baseDepth: ev.extra.depth, buyUpTo: ev.extra.pivot * (1 + cfg.rules.buyZonePct), stopIfFilledAtPivot: ev.extra.pivot * (1 - cfg.exit.stopLossPct), targetIfFilledAtPivot: ev.extra.pivot * (1 + (cfg.exit.profitTargetPct ?? 0)), minVolume: ind.vol50[i] * cfg.rules.breakoutVolumeMult };
      }
      return out;
    });
    return {
      symbol,
      asOf: bars[i].d,
      source: meta?.source,
      last: bars[i],
      change1d: bars[i].c / bars[i - 1].c - 1,
      indicators: { sma5: ind.sma5[i], sma20: ind.sma20[i], sma50: ind.sma50[i], sma200: ind.sma200[i], atr14: ind.atr14[i], atrPct: ind.atr14[i] / bars[i].c, rsi14: ind.rsi14[i], rsi2: ind.rsi2[i], adx14: ind.adx14[i], relVol: bars[i].v / ind.vol50[i] },
      allTimeHigh: { price: ath.h, date: ath.d, drawdown: bars[i].c / ath.h - 1 },
      lastEarnings: latestEvent(ctx, i),
      news: await this.news.read(symbol, bars, ind.atr14, i).catch((e) => ({ error: (e as Error).message })),
      phase,
      shelf: volumeShelf(bars, i, ind.atr14[i]),
      stage: (() => { const r = phaseModel(bars, ind, i); return { phase: r.phase, date: r.date, why: r.why, checks: Object.values(r.checks), channel: r.channel, pivots: { highs: r.pivots.highs.slice(-3), lows: r.pivots.lows.slice(-3) } }; })(),
      strategies,
      market: mkt.summary,
      cipher: { daily: oscSeries(bars, dailyOf(bars).w, from), weekly: (() => { const wk = resampleAt(bars, i, 'week'); return oscSeries(wk, wave(wk), Math.max(0, wk.length - 104)); })() },
      chart: bars.slice(from).map((b, k) => ({ ...b, sma50: ind.sma50[from + k], sma200: ind.sma200[from + k] })),
    };
  }

  /** Screen the universe with every active strategy. Stored per date. */
  async scan() {
    const mkt = await this.market();
    const rows: any[] = [];
    const companies = await this.news.companies();
    for (const s of UNIVERSE) {
      const ctx = await this.context(s, mkt);
      if (!ctx) continue;
      const i = ctx.bars.length - 1;
      const b = ctx.bars[i];
      const phase = stablePhase(ctx.bars, ctx.ind, i);
      const per: Record<string, any> = {};
      const histY = historyYears(ctx.bars[0].d, b.d);
      for (const cfg of STRATEGIES) {
        const ev = evaluate(ctx, i, cfg);
        // universe_v1 additions only trade from their effective session; before that a rule match is not a signal
        const lowConfidence = HISTORY_GATE.kinds.includes(cfg.kind) && histY < HISTORY_GATE.minYears;
        const live = !DAILY_SLEEVE_FROM[cfg.id] || b.d >= DAILY_SLEEVE_FROM[cfg.id];
        per[cfg.id] = { passed: ev.items.filter((x) => x.pass).length, total: ev.items.length, ...countConditions(ev.items), signal: !!ev.setup && b.d >= eligibleFrom(s) && !lowConfidence && live, ...(lowConfidence ? { lowConfidence } : {}) };
      }
      const brk = evaluate(ctx, i, STRATEGIES.find((x) => x.kind === 'base_breakout')!);
      const le = latestEvent(ctx, i);
      rows.push({
        symbol: s,
        date: b.d,
        close: b.c,
        change1d: b.c / ctx.bars[i - 1].c - 1,
        phase: phase.phase,
        rsi2: ctx.ind.rsi2[i],
        aboveSma200: b.c > ctx.ind.sma200[i],
        pivot: brk.extra.pivot,
        distToPivot: brk.extra.pivot / b.c - 1,
        baseDepth: brk.extra.depth,
        relVol: b.v / ctx.ind.vol50[i],
        atrPct: ctx.ind.atr14[i] / b.c,
        news: await this.news.read(s, ctx.bars, ctx.ind.atr14, i).then((n) => ({ recent: n.storiesRecent, ratio: n.volumeRatio, sentiment: n.sentiment, bad: n.bad.length, veto: n.veto, absorption: n.absorption, bigDropMinorNews: n.bigDropMinorNews })).catch(() => null),
        lastEarnings: le ? { date: le.date, surprisePct: le.surprisePct, epsActual: le.epsActual, epsEstimate: le.epsEstimate } : null,
        added: eligibleFrom(s) !== '0000-00-00',
        name: cleanName(companies.get(s)?.name) ?? null,
        sector: companies.get(s)?.sector ?? null,
        industry: companies.get(s)?.industry ?? null,
        marketCap: companies.get(s)?.marketCap ?? null,
        sizeBucket: sizeBucket(companies.get(s)?.marketCap ?? null),
        adv50: (() => { let t = 0, n = 0; for (let k = Math.max(0, i - 49); k <= i; k++) { t += ctx.bars[k].c * ctx.bars[k].v; n++; } return n ? t / n : null; })(),
        stage: (() => { try { return phaseModel(ctx.bars, ctx.ind, i).phase; } catch { return null; } })(),
        historyYears: histY,
        lowConfidence: histY < HISTORY_GATE.minYears,
        closest: closestOf(per, PORTFOLIO_ALLOC_V1.sleeveOrder),
        strategies: per,
        signals: STRATEGIES.filter((c) => per[c.id].signal).map((c) => c.id),
      });
    }
    rows.sort(byClosest(PORTFOLIO_ALLOC_V1.sleeveOrder));
    const date = mkt.summary?.date;
    const doc = { date, v: SCAN_VERSION, strategyId: 'all', strategies: STRATEGIES.map(strategyKey), rows, createdAt: new Date() };
    await this.scanModel.updateOne({ date, strategyId: 'all' }, { $set: doc }, { upsert: true });
    return { ...doc, market: mkt.summary };
  }

  async latestScan() {
    return this.scanModel.findOne({ strategyId: 'all' }).sort({ date: -1 }).lean();
  }

  private factsCache: { at: number; map: Map<string, any>; asOf: string | null } | null = null;
  static readonly FACTS_TTL_MS = 5 * 60 * 1000;

  /** Company facts, cached in memory for a few minutes. Reads Mongo only; sector/industry/market cap are written by the nightly job (never fetched per request). */
  async companyFacts(now = Date.now()) {
    if (this.factsCache && now - this.factsCache.at < AnalysisService.FACTS_TTL_MS) return this.factsCache;
    const map = await this.news.companies();
    let max = 0;
    for (const c of map.values()) if (c.marketCapAt && +new Date(c.marketCapAt) > max) max = +new Date(c.marketCapAt);
    this.factsCache = { at: now, map, asOf: max ? new Date(max).toISOString() : null };
    return this.factsCache;
  }

  /** Company facts (name, sector, size) are refreshed independently of the nightly scan, so overlay the freshest ones on read. */
  async withCompanyFacts(scan: any) {
    if (!scan?.rows) return scan;
    const { map: companies, asOf } = await this.companyFacts();
    return {
      ...scan,
      companyFactsAsOf: asOf,
      rows: scan.rows.map((r: any) => {
        const c = companies.get(r.symbol);
        if (!c) return r;
        return { ...r, name: cleanName(c.name) ?? r.name, sector: c.sector ?? r.sector, industry: c.industry ?? r.industry, marketCap: c.marketCap ?? r.marketCap, sizeBucket: sizeBucket(c.marketCap ?? r.marketCap ?? null) };
      }),
    };
  }
}

function oscSeries(bars: Bar[], w: Wave, from: number) {
  const r = (x: number) => (isFinite(x) ? Math.round(x * 100) / 100 : null);
  const out = [];
  for (let k = from; k < bars.length; k++) out.push({ d: bars[k].d, wt1: r(w.wt1[k]), wt2: r(w.wt2[k]), mf: r(w.mf[k]), dot: greenDot(w, k) ? 'g' : redDot(w, k) ? 'r' : null });
  return out;
}
