import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import { JobQueueService } from './jobs/job-queue.service';
import { etParts } from './market-time';
import { PORTFOLIO_ACCOUNT } from './core/portfolio';
import { ALL_DAILY } from './lquid.config';
import { BENCH_CANDIDATE_FROM, CANDIDATE_FROM, strategyKey } from './core/strategies';
import { FamilyInput, LIFECYCLE_V1, LTrade, Review, reviewLifecycle, renderReport, Tier } from './core/lifecycle';
import { BenchService } from './bench.service';
import { familyOfCfg, MANAGED_FAMILIES, PINNED_FAMILIES, SHORT_FAMILIES, TierService } from './tiers.service';
import { ALAB_CHANNEL_V2 } from './core/alab-channel-v2';
import { fridayOnOrBefore } from './weighting.service';
import { strategyFamily } from './core/weighting';

export const LIFECYCLE_SETTING = 'lifecycle';
const TICK_MS = 10 * 60e3;
/** repo root: server/dist/src/lquid -> four levels up (the checkout the API runs from); LQUID_DOCS_DIR overrides */
const DOCS_DIR = () => process.env.LQUID_DOCS_DIR || path.resolve(__dirname, '../../../../docs');
const CODES: Record<string, string> = { base_breakout: 'BRKO', pullback_rsi2: 'PRSI', pead: 'PEAD', cipher_confluence: 'CIPH', range_reversion: 'RNGR', double7_pullback: 'DBL7', high52_momentum: 'HI52', wolfe_wave: 'WLFW', ibs_reversion: 'IBSR', turtle_breakout: 'TRTL', rs_line_high: 'RSHI', value_return: 'VRTN', value_return_short: 'VRTS', two_shelf_short: 'TSHS', two_shelf_long: 'TSHL', value_return_live: 'VRNL', value_return_short_live: 'VRSL', two_shelf_short_live: 'TSSL', two_shelf_long_live: 'TSLL', turtle_breakout_live: 'TRLL', high52_live: 'HI5L', alab_channel: 'ALCH' };

/** The weekly slot due at `now` (ET): Friday from 8 PM (after the nightly job and the 7 PM weights recompute), or a weekend catch-up. */
export function lifecycleSlot(now = new Date()): string | null {
  const p = etParts(now);
  if (p.weekday === 'Fri' && p.hour >= 20) return p.date;
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return fridayOnOrBefore(p.date);
  return null;
}

/**
 * Weekly lifecycle review (docs/strategy-lifecycle.md): reads closed forward trades from the portfolio and the bench ledger,
 * decides tier moves with core/lifecycle.ts, applies them (audit-logged) unless the switch is off, writes the report to
 * docs/strategy-reviews/ and lq_lifecycle_reports. Runs on its own Friday 8 PM ET queue job, or on request.
 */
@Injectable()
export class LifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Lifecycle');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectModel('LifecycleReport') private readonly reports: Model<any>,
    @InjectModel('PaperPosition') private readonly positions: Model<any>,
    @InjectModel('Setting') private readonly settings: Model<any>,
    private readonly tiers: TierService,
    private readonly bench: BenchService,
    @Optional() @Inject(JobQueueService) private readonly queue?: JobQueueService,
  ) {}

  onModuleInit() {
    this.queue?.register<{ slot: string; reason?: string }, any>('lifecycle_review', {
      lane: 'lifecycle',
      maxFailures: 3,
      handler: (p) => this.review({ slot: p.slot, apply: true, reason: p.reason ?? `weekly ${p.slot}`, by: 'lifecycle review' }),
      summarize: (r) => ({ key: r?.review?.key, moves: r?.review?.moves?.length ?? 0, file: r?.file }),
    });
    if (process.env.NODE_ENV === 'test' || process.env.LQUID_SCHEDULER === 'off') return;
    this.tiers.ready(true).catch(() => null);
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), TICK_MS);
    setTimeout(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), 120_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick(now = new Date()) {
    if (!this.queue) return;
    const slot = lifecycleSlot(now);
    if (slot) await this.queue.enqueue('lifecycle_review', { slot }, `lifecycle:${slot}`);
  }

  /** In-app switch: { _id: 'lifecycle', mode: 'on' | 'off' } in lq_settings; config LIFECYCLE_V1.enabled also gates. Off = proposals only. */
  async on(): Promise<boolean> {
    const s = await this.settings.findOne({ _id: LIFECYCLE_SETTING }).lean<any>();
    return LIFECYCLE_V1.enabled && s?.mode !== 'off';
  }
  async setMode(mode: string, by: string) {
    if (mode !== 'on' && mode !== 'off') throw new Error('mode must be on or off');
    await this.settings.updateOne({ _id: LIFECYCLE_SETTING }, { $set: { mode, by, at: new Date() } }, { upsert: true });
    this.log.warn(`lifecycle auto-apply set to ${mode} by ${by}`);
    return { on: await this.on(), mode };
  }

  /** Gather the per-family inputs: closed forward trades from both ledgers, entries in tier, versions. */
  async inputs(): Promise<FamilyInput[]> {
    await this.tiers.ready(true);
    const [pos, benchTrades, openPos] = await Promise.all([
      this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'closed', exitDate: { $gte: LIFECYCLE_V1.since } }, { strategyId: 1, strategyVersion: 1, r: 1, exitDate: 1 }).lean<any[]>(),
      this.bench.closedTrades(),
      this.positions.find({ account: PORTFOLIO_ACCOUNT, status: 'open' }, { strategyId: 1, entryDate: 1 }).lean<any[]>(),
    ]);
    const out: FamilyInput[] = [];
    for (const family of MANAGED_FAMILIES) {
      const row = this.tiers.row(family);
      const cfgs = ALL_DAILY.filter((c) => familyOfCfg(c) === family);
      const trades: LTrade[] = [
        ...pos.filter((p) => strategyFamily(String(p.strategyId)) === family && Number.isFinite(p?.r)).map((p) => ({ r: Number(p.r), exitDate: String(p.exitDate), version: `${p.strategyId}@${p.strategyVersion}`, source: 'portfolio' as const })),
        ...benchTrades.filter((b) => b.family === family),
      ];
      const since = row.since;
      let entries: number;
      if (row.tier === 'bench') entries = await this.bench.entriesSince(family, since);
      else {
        const closedPos = await this.positions.countDocuments({ account: PORTFOLIO_ACCOUNT, status: 'closed', strategyId: { $in: [...cfgs.map((c) => c.id), ...(family === ALAB_CHANNEL_V2.id ? [family] : [])] }, entryDate: { $gte: since } });
        entries = closedPos + openPos.filter((p) => strategyFamily(String(p.strategyId)) === family && String(p.entryDate) >= since).length;
      }
      const versions = [...new Set([...cfgs.map(strategyKey), ...(family === ALAB_CHANNEL_V2.id ? [`${ALAB_CHANNEL_V2.id}@${ALAB_CHANNEL_V2.version}`] : []), ...trades.map((t) => t.version)])];
      out.push({ family, tier: row.tier, tierSince: since, lastChange: row.lastChange, trades, entriesInTier: entries, versions, managed: !PINNED_FAMILIES.has(family), ...(SHORT_FAMILIES.has(family) ? { noPromote: true } : {}) });
    }
    return out;
  }

  /** Decide and render for a date. No writes (the tier moves and the files are the caller's). */
  async compute(today: string) {
    const rv = reviewLifecycle(await this.inputs(), today);
    const before = await this.latestDate();
    const scouted = (await this.tiers.history(200))
      .filter((l: any) => l.kind === 'scouted' && (!before || iso(l.at) > before))
      .map((l: any) => ({ family: String(l.family), at: iso(l.at), note: String(l.reason) }));
    const names = { ...Object.fromEntries(ALL_DAILY.map((c) => [familyOfCfg(c), c.short])), [ALAB_CHANNEL_V2.id]: ALAB_CHANNEL_V2.short };
    return { rv, before, scouted, names };
  }

  /** The review as it would run today, with its markdown (no writes). Same numbers the Friday job uses. */
  async preview(today = ctDate()) {
    const { rv, before, scouted, names } = await this.compute(today);
    rv.enabled = await this.on();
    return { review: rv, markdown: renderReport(rv, { scouted, prevDate: before, names, codes: CODES }) };
  }

  /**
   * The Friday report. apply = move tiers (if the switch is on) and write the file; false = compute and return only.
   * Returns { review, markdown, applied, file }.
   */
  async review(o: { slot?: string; apply?: boolean; reason?: string; by?: string } = {}) {
    if (this.running) throw new Error('a lifecycle review is already running');
    this.running = true;
    try {
      const today = o.slot ?? ctDate();
      const apply = o.apply !== false;
      const live = apply && (await this.on());
      const { rv, before, scouted, names } = await this.compute(today);
      rv.enabled = await this.on();
      if (apply && !live && rv.moves.length) rv.notes.unshift('lifecycle auto-apply is OFF: the moves below are proposals only; nothing moved');
      if (live) {
        for (const m of rv.moves) {
          const fam = rv.rows.find((r) => r.family === m.family)!;
          await this.tiers.set(m.family, m.to, { reason: m.reason, by: o.by ?? 'lifecycle review', kind: m.kind, slot: today, evidence: { tierStats: fam.tierStats, allStats: fam.allStats, weeksInTier: fam.weeksInTier } });
        }
      }
      const markdown = renderReport(rv, { scouted, prevDate: before, names, codes: CODES });
      let file: string | null = null;
      if (apply) {
        try {
          const dir = path.join(DOCS_DIR(), 'strategy-reviews');
          fs.mkdirSync(dir, { recursive: true });
          file = path.join(dir, `${today}-lifecycle.md`);
          fs.writeFileSync(file, markdown);
        } catch (e) { this.log.warn(`report file: ${(e as Error).message}`); file = null; }
        await this.reports.create({ key: rv.key, date: today, slot: today, reason: o.reason ?? 'manual', computedAt: new Date(), applied: live, review: { ...rv, rows: rv.rows.map(({ trades, ...r }) => r) }, markdown, file });
      }
      this.log.log(`lifecycle ${today}: ${rv.moves.length} move${rv.moves.length === 1 ? '' : 's'}${live ? ' applied' : ' (not applied)'}; ${rv.shortFlags.length} short flag${rv.shortFlags.length === 1 ? '' : 's'}`);
      return { review: rv, markdown, applied: live, file };
    } finally {
      this.running = false;
    }
  }

  private async latestDate(): Promise<string | null> {
    const r = await this.reports.findOne({}, { date: 1 }).sort({ computedAt: -1 }).lean<any>();
    return r?.date ?? null;
  }
  async latest() {
    return this.reports.findOne({}).sort({ computedAt: -1 }).lean();
  }

  /** The Trades page line and the lifecycle panel: tiers, bench stats, switch. */
  async overview() {
    const [bench, on] = await Promise.all([this.bench.overview(), this.on()]);
    return {
      key: `${LIFECYCLE_V1.id}@${LIFECYCLE_V1.version}`, on, config: LIFECYCLE_V1,
      tiers: this.tiers.snapshot().map((t) => ({ ...t, tier: t.tier as Tier })),
      bench: bench.bench, benchLastProcessed: bench.lastProcessedDate,
      benchFamilies: this.benchFamilies(bench.bench),
    };
  }

  /**
   * Display only (Strategies page "Bench" section): every family on the bench with its code, versions, side, trigger,
   * the close-based parent of an intraday "_live" version, its first forward session, its rules and its bench counts.
   */
  benchFamilies(rows: { family: string; closed: number; open: number; pending: number; avgR: number; shrunkR: number; winRate: number }[] = []) {
    const by = new Map(rows.map((r) => [r.family, r]));
    return this.tiers.snapshot().filter((t) => t.tier === 'bench').map((t) => {
      const cfgs = ALL_DAILY.filter((c) => familyOfCfg(c) === t.family);
      const c = cfgs[cfgs.length - 1];
      const r = by.get(t.family);
      return {
        family: t.family, code: CODES[t.family] ?? t.family.slice(0, 4).toUpperCase(), name: c?.name ?? t.family, short: c?.short ?? t.family,
        versions: cfgs.map((x) => x.version), side: c?.side ?? 'long', trigger: c?.trigger ?? 'close', parent: c?.parent ?? null,
        parentName: c?.parent ? (ALL_DAILY.find((x) => familyOfCfg(x) === c.parent && !x.trigger)?.short ?? c.parent) : null,
        forwardFrom: CANDIDATE_FROM[t.family] ?? BENCH_CANDIDATE_FROM, since: t.since,
        closed: r?.closed ?? 0, open: r?.open ?? 0, pending: r?.pending ?? 0, avgR: r?.avgR ?? null, shrunkR: r?.shrunkR ?? null, winRate: r?.winRate ?? null,
        rulesText: c?.rulesText ?? null, source: c?.source ?? [],
      };
    }).sort((a, b) => a.family.localeCompare(b.family));
  }
}

const iso = (d: any) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
export const ctDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
