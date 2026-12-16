import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ALL_DAILY, CANDIDATES, LIVE_CANDIDATES } from './lquid.config';
import { BENCH_CANDIDATE_FROM, CANDIDATE_FROM, DAILY_SLEEVE_FROM, StrategyConfig } from './core/strategies';
import { PORTFOLIO_START } from './core/portfolio';
import { strategyFamily } from './core/weighting';
import { Tier, TIERS } from './core/lifecycle';
import { ALAB_CHANNEL_ID } from './core/alab-channel';
import { ALAB_CHANNEL_V2 } from './core/alab-channel-v2';

export const familyOfCfg = (c: { id: string; family?: string }) => c.family ?? c.id;
/**
 * Every family the registry places (the daily strategies, the scouted candidates and alab_channel). Intraday rungs and the
 * session model are pinned active outside it. alab_channel is in the registry so it can be retired by hand (audit-logged),
 * but it is PINNED: the weekly review never moves it (PINNED_FAMILIES; docs/ALAB-CHANNEL.md).
 */
export const MANAGED_FAMILIES: string[] = [...new Set(ALL_DAILY.map(familyOfCfg)), ALAB_CHANNEL_ID];
/** in the registry, never moved by the weekly review (reported only): retired by hand when its own exit is met */
export const PINNED_FAMILIES: ReadonlySet<string> = new Set([ALAB_CHANNEL_ID]);
const CAND = new Set([...CANDIDATES, ...LIVE_CANDIDATES].map(familyOfCfg));
/** Bench-only short families (docs/SHORT-SIDE-SPEC.md): never moved to active until a portfolio short spec exists. */
export const SHORT_FAMILIES: ReadonlySet<string> = new Set(ALL_DAILY.filter((c) => c.side === 'short').map(familyOfCfg));

/** Where a family sits before any change is logged: the originals are active from their first sleeve session, candidates start on the bench. */
export function defaultPlacement(family: string): { tier: Tier; since: string; reason: string; kind: string } {
  if (family === ALAB_CHANNEL_ID) return { tier: 'active', since: ALAB_CHANNEL_V2.forwardFrom, kind: 'init', reason: `${ALAB_CHANNEL_ID}@${ALAB_CHANNEL_V2.version} (Jeremy, Dec 16, 2026): ALAB channel test. Active and pinned (the weekly review never moves it). Exit: retire by hand if the channel breaks down for good or Jeremy ends the test` };
  if (CAND.has(family)) return { tier: 'bench', since: CANDIDATE_FROM[family] ?? BENCH_CANDIDATE_FROM, kind: 'scouted', reason: 'scouted candidate (docs/strategy-scouting.md): starts on the bench, paper traded in the background, hidden from the floor' };
  const starts = ALL_DAILY.filter((c) => familyOfCfg(c) === family).map((c) => DAILY_SLEEVE_FROM[c.id] ?? PORTFOLIO_START).sort();
  return { tier: 'active', since: starts[0] ?? PORTFOLIO_START, kind: 'init', reason: 'original strategy: active since its first forward session' };
}

export interface TierRow { family: string; tier: Tier; since: string; lastChange: string | null; reason: string | null }

/**
 * The tier registry (docs/strategy-lifecycle.md). The tier of a family decides whether the portfolio generates its signals
 * and the floor shows it (active), whether the bench ledger trades it in the background (bench), or neither (retired).
 * Every change is appended to lq_strategy_tier_log with its reason. Reads are synchronous after ready().
 */
@Injectable()
export class TierService {
  private readonly log = new Logger('Tiers');
  private map = new Map<string, TierRow>();
  private loadedAt = 0;
  private loading: Promise<void> | null = null;

  constructor(
    @InjectModel('StrategyTier') private readonly tiers: Model<any>,
    @InjectModel('TierLog') private readonly logs: Model<any>,
    /** read-only reports (scripts/lifecycle-report.ts): never creates the registry rows; uses the code defaults for a family with no row yet */
    @Optional() private readonly readOnly: boolean = false,
  ) {}

  /** Load (at most once a minute) and make sure every managed family has a row and a logged first placement. */
  ready(force = false): Promise<void> {
    if (force || Date.now() - this.loadedAt > 60_000) {
      this.loading = this.load().catch((e) => { this.log.warn(`load: ${(e as Error).message}`); });
    }
    return this.loading ?? Promise.resolve();
  }

  private async load() {
    const rows = await this.tiers.find({}).lean<any[]>();
    const have = new Set(rows.map((r) => r.family));
    for (const family of MANAGED_FAMILIES) {
      if (have.has(family) || this.readOnly) continue;
      const d = defaultPlacement(family);
      const at = new Date();
      await this.tiers.updateOne({ family }, { $setOnInsert: { family, tier: d.tier, since: d.since, lastChange: null, reason: d.reason, by: 'registry', at } }, { upsert: true });
      await this.logs.create({ family, from: null, to: d.tier, kind: d.kind, reason: d.reason, by: 'registry', slot: 'init', at, evidence: { since: d.since } });
      this.log.log(`registry: ${family} placed ${d.tier} (${d.kind})`);
    }
    const all = have.size === MANAGED_FAMILIES.length || this.readOnly ? rows : await this.tiers.find({}).lean<any[]>();
    this.map = new Map(all.map((r) => [String(r.family), { family: String(r.family), tier: r.tier as Tier, since: String(r.since), lastChange: r.lastChange ?? null, reason: r.reason ?? null }]));
    this.loadedAt = Date.now();
  }

  tierOf(familyOrId: string): Tier {
    const f = this.known(familyOrId);
    return this.map.get(f)?.tier ?? (MANAGED_FAMILIES.includes(f) ? defaultPlacement(f).tier : 'active');
  }
  row(family: string): TierRow {
    const f = this.known(family);
    return this.map.get(f) ?? { family: f, tier: this.tierOf(f), since: defaultPlacement(f).since, lastChange: null, reason: null };
  }
  /** a strategy id (any version) or family -> the registry family (ids like cipher_confluence_v1_1 map to cipher_confluence) */
  private known(x: string) {
    return MANAGED_FAMILIES.includes(x) ? x : strategyFamily(x);
  }
  isActive(idOrFamily: string): boolean { return this.tierOf(idOrFamily) === 'active'; }
  isBench(idOrFamily: string): boolean { return this.tierOf(idOrFamily) === 'bench'; }
  activeDaily(): StrategyConfig[] { return ALL_DAILY.filter((c) => this.isActive(c.id)); }
  benchDaily(): StrategyConfig[] { return ALL_DAILY.filter((c) => this.isBench(c.id)); }
  snapshot(): TierRow[] { return MANAGED_FAMILIES.map((f) => this.row(f)); }

  /** Change a tier. Updates the row and appends the audit entry. */
  async set(family: string, to: Tier, o: { reason: string; by: string; kind: string; slot?: string; evidence?: any }): Promise<TierRow> {
    if (!MANAGED_FAMILIES.includes(family)) throw new Error(`unknown strategy family: ${family}`);
    if (!TIERS.includes(to)) throw new Error('tier must be active, bench or retired');
    if (to === 'bench' && PINNED_FAMILIES.has(family)) throw new Error(`${family} has no bench ledger: it is active or retired (docs/ALAB-CHANNEL.md)`);
    if (to === 'active' && SHORT_FAMILIES.has(family)) throw new Error(`${family} is a bench-only short strategy: it cannot be made active (docs/SHORT-SIDE-SPEC.md)`);
    await this.ready(true);
    const from = this.tierOf(family);
    if (from === to) return this.row(family);
    const at = new Date();
    const today = at.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    await this.tiers.updateOne({ family }, { $set: { tier: to, since: today, lastChange: today, reason: o.reason, by: o.by, at } }, { upsert: true });
    await this.logs.create({ family, from, to, kind: o.kind, reason: o.reason, by: o.by, slot: o.slot ?? null, at, evidence: o.evidence ?? null });
    this.log.warn(`tier ${family}: ${from} -> ${to} (${o.kind}) by ${o.by}: ${o.reason}`);
    await this.ready(true);
    return this.row(family);
  }

  async history(limit = 50) {
    return this.logs.find({}).sort({ at: -1 }).limit(Math.min(200, Math.max(1, limit))).lean();
  }
}
