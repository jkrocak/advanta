import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios, { AxiosInstance } from 'axios';
import { etParts } from '../market-time';
import { LAB_ID, LAB_IDEA, LAB_VERSION, RULES, applyDayRules, pillars, qualifies, simulate, type Bar } from './momentum';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TICK_MS = 10 * 60 * 1000; // one pass every 10 minutes inside the morning window
const MAX_CALLS = 40; // per pass; Yahoo throttles, so stay gentle
const MAX_CHARTS = 8; // 1-minute charts per pass (only stocks that passed every pillar)
const Q = 'https://query2.finance.yahoo.com';

/**
 * LAB morning job (record only, paper/simulated, never trades, never feeds the portfolio).
 * Weekdays 06:00–09:45 CT (07:00–10:45 ET): screen Yahoo gainers/most-actives, score the five pillars, and for stocks
 * that pass all of them simulate the frozen first-pullback rules on 1-minute bars. Writes only lq_lab_* tables.
 */
@Injectable()
export class LabService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Lab');
  private timer: NodeJS.Timeout | null = null;
  private http: AxiosInstance | null = null;
  private crumb = '';
  private calls = 0;
  private cache = new Map<string, { float: number | null; news: { title: string; at: number } | null }>(); // per day
  private cacheDay = '';
  private busy = false;

  constructor(
    @InjectModel('LabCandidate') private readonly cands: Model<any>,
    @InjectModel('LabTrade') private readonly trades: Model<any>,
    @InjectModel('LabRun') private readonly runs: Model<any>,
  ) {}

  onApplicationBootstrap() {
    if (process.env.LQUID_SCHEDULER === 'off' || process.env.LQUID_LAB === 'off') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(`lab: ${e.message}`)), TICK_MS);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Inside the window on a weekday? (holidays: Yahoo returns no movers and the pass records nothing) */
  inWindow(now = new Date()) {
    const p = etParts(now);
    if (p.weekday === 'Sat' || p.weekday === 'Sun') return false;
    const m = p.hour * 60 + p.minute;
    return m >= RULES.windowEt.from && m <= RULES.flatEt + 15;
  }
  async tick() { if (this.inWindow() && !this.busy) await this.pass(); }

  private async session() {
    if (this.http && this.crumb) return;
    const jar: string[] = [];
    const h = axios.create({ timeout: 15000, headers: { 'User-Agent': UA, Accept: 'application/json,text/plain,*/*' }, validateStatus: () => true });
    const r = await h.get('https://fc.yahoo.com/');
    for (const c of ([] as string[]).concat(r.headers['set-cookie'] || [])) jar.push(c.split(';')[0]);
    h.defaults.headers.common.Cookie = jar.join('; ');
    const c = await h.get(`${Q}/v1/test/getcrumb`);
    if (c.status !== 200 || typeof c.data !== 'string' || c.data.length > 20) throw new Error(`yahoo crumb ${c.status}`);
    this.http = h; this.crumb = c.data;
  }
  private async get(path: string, params: Record<string, any> = {}) {
    if (this.calls >= MAX_CALLS) throw new Error('call budget');
    await this.session();
    this.calls++;
    const r = await this.http!.get(`${Q}${path}`, { params: { ...params, crumb: this.crumb } });
    if (r.status === 429) throw new Error('yahoo 429 (throttled)');
    if (r.status === 401 || r.status === 403) { this.http = null; this.crumb = ''; throw new Error(`yahoo ${r.status}`); }
    if (r.status !== 200) throw new Error(`yahoo ${r.status} ${path}`);
    return r.data;
  }

  /** One pass. `dry` = fetch and score but write nothing (for a manual dry run). */
  async pass(opts: { dry?: boolean; now?: Date } = {}) {
    this.busy = true; this.calls = 0;
    const now = opts.now ?? new Date();
    const day = etParts(now).date;
    if (this.cacheDay !== day) { this.cache.clear(); this.cacheDay = day; }
    const out: any = { idea: LAB_ID, day, at: now.toISOString(), candidates: [] as any[], trades: [] as any[], error: null };
    try {
      // 1) movers: three screener lists
      const lists: [string, any[]][] = [];
      for (const id of ['day_gainers', 'small_cap_gainers', 'most_actives']) {
        const d = await this.get('/v1/finance/screener/predefined/saved', { scrIds: id, count: 100 });
        lists.push([id, d?.finance?.result?.[0]?.quotes || []]);
      }
      const by = new Map<string, any>();
      for (const [id, qs] of lists) for (const q of qs) {
        if (!q?.symbol || /[.^=]/.test(q.symbol)) continue;
        const x = by.get(q.symbol) ?? { q, sources: [] as string[] };
        x.sources.push(id); by.set(q.symbol, x);
      }
      const all = [...by.values()];
      const top = all.filter((x) => (x.q.regularMarketChangePercent ?? 0) > 0).sort((a, b) => b.q.regularMarketChangePercent - a.q.regularMarketChangePercent)[0]?.q.symbol;
      // 2) cheap pillars first; float and news only for stocks that already pass volume, gain and price
      for (const x of all) {
        const q = x.q, sym = q.symbol;
        const base = { price: q.regularMarketPrice ?? null, changePct: q.regularMarketChangePercent ?? null, volume: q.regularMarketVolume ?? null, avgVolume: q.averageDailyVolume3Month ?? null };
        let p = pillars({ ...base, float: null, news: null, topGainer: sym === top });
        let extra = this.cache.get(sym) ?? null;
        if (p.relVol.pass && p.gain.pass && p.price.pass && !extra && this.calls < MAX_CALLS - MAX_CHARTS) {
          extra = { float: null, news: null };
          try { const s = await this.get(`/v10/finance/quoteSummary/${encodeURIComponent(sym)}`, { modules: 'defaultKeyStatistics' }); extra.float = s?.quoteSummary?.result?.[0]?.defaultKeyStatistics?.floatShares?.raw ?? null; } catch (e) { this.log.warn(`lab float ${sym}: ${(e as Error).message}`); }
          try {
            const s = await this.get('/v1/finance/search', { q: sym, quotesCount: 0, newsCount: 6 });
            const since = now.getTime() / 1000 - 24 * 3600;
            const n = (s?.news || []).find((a: any) => (a.relatedTickers || []).includes(sym) && a.providerPublishTime >= since);
            extra.news = n ? { title: n.title, at: n.providerPublishTime * 1000 } : null;
            (extra as any).newsKnown = true;
          } catch (e) { this.log.warn(`lab news ${sym}: ${(e as Error).message}`); }
          this.cache.set(sym, extra);
        }
        if (extra) p = pillars({ ...base, float: extra.float, news: (extra as any).newsKnown ? !!extra.news : null, topGainer: sym === top });
        const ok = qualifies(p);
        out.candidates.push({ symbol: sym, sources: x.sources, snapshot: { ...base, float: extra?.float ?? null, news: extra?.news ?? null, name: q.shortName ?? null }, pillars: p, qualified: ok });
      }
      // 3) record candidates (keep the first time each passed all pillars)
      const qualifiedAt = new Map<string, number>();
      for (const c of out.candidates) {
        if (opts.dry) { if (c.qualified) qualifiedAt.set(c.symbol, now.getTime()); continue; }
        const prev = await this.cands.findOne({ idea: LAB_ID, day, symbol: c.symbol }, { qualifiedAt: 1 }).lean<any>();
        const qa = prev?.qualifiedAt ?? (c.qualified ? now : null);
        await this.cands.updateOne({ idea: LAB_ID, day, symbol: c.symbol }, { $set: { lastSeenAt: now, sources: c.sources, snapshot: c.snapshot, pillars: c.pillars, qualified: c.qualified || !!prev?.qualifiedAt, qualifiedAt: qa }, $setOnInsert: { firstSeenAt: now }, $inc: { seen: 1 } }, { upsert: true });
        if (qa) qualifiedAt.set(c.symbol, +new Date(qa));
      }
      if (!opts.dry) for (const r of await this.cands.find({ idea: LAB_ID, day, qualifiedAt: { $ne: null } }, { symbol: 1, qualifiedAt: 1 }).lean<any[]>()) qualifiedAt.set(r.symbol, +new Date(r.qualifiedAt));
      // 4) simulate the frozen rules on 1-minute bars for qualified stocks (entries only after they qualified)
      const sims: any[] = [];
      for (const [sym, fromT] of [...qualifiedAt].slice(0, MAX_CHARTS)) {
        try {
          const bars = await this.bars1m(sym, day);
          const t = simulate(sym, bars, fromT);
          if (t) sims.push(t);
        } catch (e) { this.log.warn(`lab bars ${sym}: ${(e as Error).message}`); }
      }
      const { kept, stoppedBy } = applyDayRules(sims);
      out.trades = kept; out.stoppedBy = stoppedBy;
      if (!opts.dry) for (const t of kept) await this.trades.updateOne({ idea: LAB_ID, day, symbol: t.symbol }, { $set: { ...t, entryAt: new Date(t.entryAt), exitAt: t.exitAt ? new Date(t.exitAt) : null, updatedAt: now } }, { upsert: true });
    } catch (e) {
      out.error = (e as Error).message;
      this.log.warn(`lab pass: ${out.error}`);
    } finally {
      this.busy = false;
    }
    out.calls = this.calls;
    if (!opts.dry) await this.runs.create({ idea: LAB_ID, day, at: now, ok: !out.error, calls: this.calls, candidates: out.candidates.length, qualified: out.candidates.filter((c: any) => c.qualified).length, error: out.error, stoppedBy: out.stoppedBy ?? null });
    return out;
  }

  private async bars1m(sym: string, day: string): Promise<Bar[]> {
    const d = await this.get(`/v8/finance/chart/${encodeURIComponent(sym)}`, { interval: '1m', range: '1d', includePrePost: true });
    const r = d?.chart?.result?.[0];
    const ts: number[] = r?.timestamp || [], q = r?.indicators?.quote?.[0] || {};
    const out: Bar[] = [];
    ts.forEach((t, i) => {
      const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i];
      if ([o, h, l, c].some((x) => x == null || !isFinite(x))) return;
      const p = etParts(new Date(t * 1000));
      if (p.date !== day) return;
      out.push({ t: t * 1000, o, h, l, c, v: v ?? 0, m: p.hour * 60 + p.minute });
    });
    return out;
  }

  /** Lab view: ideas with status and counts. */
  async summary() {
    const [days, cand, qual, trades, last] = await Promise.all([
      this.runs.distinct('day', { idea: LAB_ID, ok: true }),
      this.cands.countDocuments({ idea: LAB_ID }),
      this.cands.countDocuments({ idea: LAB_ID, qualified: true }),
      this.trades.find({ idea: LAB_ID }).sort({ entryAt: -1 }).limit(50).lean<any[]>(),
      this.runs.findOne({ idea: LAB_ID }).sort({ at: -1 }).lean<any>(),
    ]);
    const closed = trades.filter((t) => !t.open && t.r != null);
    const recent = await this.cands.find({ idea: LAB_ID }).sort({ lastSeenAt: -1 }).limit(40).lean<any[]>();
    return {
      ideas: [{
        id: LAB_ID, idea: LAB_IDEA, version: LAB_VERSION, name: 'Momentum: 1-minute first pullback', source: 'Ross Cameron (Warrior Trading) course transcript; author results unverified',
        status: 'forward test', startedOn: days.length ? [...days].sort()[0] : null, daysRun: days.length, firstLookOn: '2026-12-10',
        candidates: cand, qualified: qual, trades: closed.length, openTrades: trades.length - closed.length,
        winRate: closed.length ? closed.filter((t) => t.r > 0).length / closed.length : null,
        avgR: closed.length ? closed.reduce((a, t) => a + t.r, 0) / closed.length : null,
        lastRun: last ? { at: last.at, ok: last.ok, error: last.error, candidates: last.candidates, qualified: last.qualified } : null,
        rules: RULES,
      }],
      recentCandidates: recent.map((c) => ({ day: c.day, symbol: c.symbol, name: c.snapshot?.name ?? null, pillars: c.pillars, qualified: c.qualified, lastSeenAt: c.lastSeenAt })),
      trades: trades.map((t) => ({ day: t.day, symbol: t.symbol, entryAt: t.entryAt, entry: t.entry, stop: t.stop, target: t.target, exitAt: t.exitAt, exit: t.exit, reason: t.reason, r: t.r, open: t.open })),
    };
  }

  /** First-look summary (markdown + numbers) over the last `days` ET days. Read only. */
  async firstLook(days = 7) {
    const runs = await this.runs.find({ idea: LAB_ID }).sort({ at: 1 }).lean<any[]>();
    const allDays = [...new Set(runs.map((r) => r.day))].sort().slice(-days);
    const cands = await this.cands.find({ idea: LAB_ID, day: { $in: allDays } }).lean<any[]>();
    const trades = await this.trades.find({ idea: LAB_ID, day: { $in: allDays } }).lean<any[]>();
    const closed = trades.filter((t) => !t.open && t.r != null);
    const pk = ['relVol', 'gain', 'price', 'float', 'news'];
    const unknown: Record<string, number> = {}, passed: Record<string, number> = {};
    for (const c of cands) for (const k of pk) { const p = c.pillars?.[k]; if (p?.pass == null) unknown[k] = (unknown[k] ?? 0) + 1; else if (p.pass) passed[k] = (passed[k] ?? 0) + 1; }
    const reasons: Record<string, number> = {};
    for (const t of closed) reasons[t.reason] = (reasons[t.reason] ?? 0) + 1;
    const errs = runs.filter((r) => allDays.includes(r.day) && !r.ok).length;
    const n = closed.length, wins = closed.filter((t) => t.r > 0).length, avgR = n ? closed.reduce((a, t) => a + t.r, 0) / n : null;
    const md = [
      `# Lab first look: ${LAB_ID}`,
      `Forward test of a known idea with frozen rules; simulated fills; not trading. Days: ${allDays.join(', ') || 'none yet'}.`,
      `- Passes: ${runs.filter((r) => allDays.includes(r.day)).length} (${errs} with data errors)`,
      `- Candidates logged: ${cands.length}; passed all pillars: ${cands.filter((c) => c.qualified).length}`,
      `- Pillar passes: ${pk.map((k) => `${k} ${passed[k] ?? 0}`).join(', ')}; unknown (counted as not passed): ${pk.map((k) => `${k} ${unknown[k] ?? 0}`).join(', ')}`,
      `- Simulated trades: ${n} closed, ${trades.length - n} open` + (n ? `; win rate ${Math.round((wins / n) * 100)}%; average ${avgR!.toFixed(2)} R; exits ${Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''),
      `- Sample size: ${n < 30 ? `too small to judge (${n} trades). Real judgment needs a month or two.` : `${n} trades; still check across market regimes before drawing conclusions.`}`,
      `- Not modelled: Level 2 / tape exits (fixed substitutes used), halts, gaps inside a bar, real queue position.`,
    ].join('\n');
    return { idea: LAB_ID, days: allDays, candidates: cands.length, qualified: cands.filter((c) => c.qualified).length, trades: n, open: trades.length - n, winRate: n ? wins / n : null, avgR, reasons, unknown, passed, errors: errs, markdown: md };
  }
}
