/**
 * strategy_lifecycle@1.0.0 (docs/strategy-lifecycle.md): tiers, demotion, promotion, retirement and short flags for the
 * strategy families (Jeremy, t2922u, 2026-12-09).
 *
 *   active   on the floor, in the shared paper portfolio, displayed
 *   bench    still paper traded in the background (BenchService: its own ledger, outside the portfolio caps), counted in
 *            stats, hidden from the floor, desks and walls
 *   retired  no new signals; history kept
 *
 * Reason: a strategy that rarely trades or keeps losing should step back and keep being watched; new scouted ideas need a
 * place to prove themselves; a winner on the bench should be able to take a desk. Goal: move strategies between tiers on
 * FORWARD paper results only, with clear minimums, so nothing moves on thin data. Exit: LIFECYCLE_V1.enabled = false (or the
 * in-app switch) records proposals but moves nothing; any tier can be set back by hand (audit-logged).
 *
 * No backtests. The only input is closed forward paper trades (portfolio account since PORTFOLIO_START, and the bench
 * ledger). The comparison number is R (profit in units of the initial risk), which does not depend on position size, so
 * a bench trade and a portfolio trade are comparable.
 *
 * Pure functions, no I/O: the service and the tests use the same numbers.
 */
import { PORTFOLIO_START } from './portfolio';

export type Tier = 'active' | 'bench' | 'retired';
export const TIERS: Tier[] = ['active', 'bench', 'retired'];

export const LIFECYCLE_V1 = Object.freeze({
  id: 'strategy_lifecycle',
  version: '1.0.0',
  /** false = the review only proposes; no tier moves (the service still logs the proposal) */
  enabled: true,
  /** forward paper trades only */
  since: PORTFOLIO_START,
  /** desks on the floor (12 slots in the v9 art) */
  deskSlots: 12,
  /** never demote below this many active families */
  minActive: 4,
  rClip: Object.freeze([-2, 3]) as unknown as [number, number],
  /** shrinkage: shrunkR = sum(clipped R) / (n + shrinkK), so a thin record sits near 0 */
  shrinkK: 15,
  /** an active strategy that rarely produces: fewer than minEntries entries in minWeeks weeks in the tier */
  rare: Object.freeze({ minWeeks: 8, minEntries: 3 }),
  /** a bench candidate that never produces is retired after this many weeks with fewer than rare.minEntries entries */
  benchRareWeeks: 12,
  /** performance demotion: at least minTrades closed trades in the tier and shrunkR at or below maxShrunkR */
  demote: Object.freeze({ minTrades: 30, maxShrunkR: -0.1 }),
  /** retirement (from the bench only): enough trades, an adjustment (a second version) tried, and still no edge */
  retire: Object.freeze({ minWeeksOnBench: 8, minTotalTrades: 60, minVersions: 2, minLatestVersionTrades: 30, maxShrunkR: 0.05 }),
  /** promotion: a bench record that qualifies, into a free desk, or in place of a clearly weaker active one */
  promote: Object.freeze({ minTrades: 30, minShrunkR: 0.1, minWeeksOnBench: 4, weakestMinTrades: 20, beatWeakestBy: 0.1 }),
  /** no tier change for the same family within this many weeks of its last one (manual changes count) */
  cooldownWeeks: 4,
  /** consistent loser flag (report only; no short is built or placed) */
  short: Object.freeze({ minTrades: 30, maxShrunkR: -0.15, maxWinRate: 0.4, blockSize: 10, minBlocks: 3, negBlockShare: 0.6, zUpper: 1.28 }),
  limits: Object.freeze({ promotionsPerReview: 2, demotionsPerReview: 2 }),
  /** at most this many families on the bench at once when scouting (keeps the background run small) */
  benchMax: 8,
});
export const lifecycleKey = () => `${LIFECYCLE_V1.id}@${LIFECYCLE_V1.version}`;

/** Scouted ideas not built yet (docs/strategy-scouting.md): the weekly report names the next one when the bench has room. */
export const SCOUT_QUEUE: { id: string; name: string; source: string }[] = [
  { id: 'bollinger_reversion', name: 'Bollinger band (20, 2) lower-band reversion above the 200-day', source: 'John Bollinger, Bollinger on Bollinger Bands (2001)' },
  { id: 'nr7_breakout', name: 'NR7 narrow-range day, next-day high breakout', source: 'Toby Crabel, Day Trading with Short Term Price Patterns and Opening Range Breakout (1990)' },
  { id: 'golden_cross', name: '50-day over 200-day average crossover trend', source: 'widely published trend rule (Faber, "A Quantitative Approach to Tactical Asset Allocation", 2007, uses the 10-month average)' },
];

export interface LTrade {
  r: number;
  exitDate: string;
  /** strategy id + version that ran it (to count adjustments) */
  version: string;
  source: 'portfolio' | 'bench';
}

export interface FamilyInput {
  family: string;
  tier: Tier;
  /** YYYY-MM-DD the family entered its current tier (a new strategy: its first forward session) */
  tierSince: string;
  /** YYYY-MM-DD of the last tier change that was logged, or null */
  lastChange: string | null;
  /** closed forward trades from both ledgers (any tier) */
  trades: LTrade[];
  /** entries (open + closed + pending filled) since tierSince in the ledger of the current tier */
  entriesInTier: number;
  /** distinct strategy versions known for the family (configs + versions seen in trades) */
  versions: string[];
  /** false = pinned (not tier-managed): reported only */
  managed: boolean;
  /** true = may never be promoted to active (bench-only shorts, docs/SHORT-SIDE-SPEC.md); retire rules still apply */
  noPromote?: boolean;
}

export interface Stats { n: number; meanR: number; shrunkR: number; winRate: number; se: number; blocks: number; negBlocks: number; sumR: number }

const clip = (r: number) => Math.min(LIFECYCLE_V1.rClip[1], Math.max(LIFECYCLE_V1.rClip[0], r));
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Shrunk average R of a list of closed trades (oldest first by exit date). */
export function statsOf(trades: { r: number; exitDate: string }[]): Stats {
  const xs = trades.filter((t) => Number.isFinite(t.r)).sort((a, b) => a.exitDate.localeCompare(b.exitDate)).map((t) => clip(t.r));
  const n = xs.length;
  const sum = xs.reduce((a, x) => a + x, 0);
  const mean = n ? sum / n : 0;
  const varr = n > 1 ? xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1) : 0;
  const B = LIFECYCLE_V1.short.blockSize;
  let blocks = 0, neg = 0;
  for (let i = 0; i + B <= n; i += B) { blocks++; if (xs.slice(i, i + B).reduce((a, x) => a + x, 0) < 0) neg++; }
  return { n, sumR: r3(sum), meanR: r3(mean), shrunkR: r3(sum / (n + LIFECYCLE_V1.shrinkK)), winRate: n ? xs.filter((x) => x > 0).length / n : 0, se: n > 1 ? r3(Math.sqrt(varr / n)) : 0, blocks, negBlocks: neg };
}

export const weeksBetween = (from: string, to: string) => (Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / (7 * 864e5);

export type MoveKind = 'demote_rare' | 'demote_perf' | 'retire' | 'retire_rare' | 'promote' | 'swap_out';
export interface Move { family: string; from: Tier; to: Tier; kind: MoveKind; reason: string }
export interface ShortFlag { family: string; tier: Tier; n: number; shrunkR: number; winRate: number; reason: string }
export interface FamilyRow extends FamilyInput { tierStats: Stats; allStats: Stats; weeksInTier: number; versionCount: number; coolingDown: boolean; shortFlag: boolean }
export interface Review {
  key: string;
  date: string;
  enabled: boolean;
  rows: FamilyRow[];
  moves: Move[];
  shortFlags: ShortFlag[];
  /** why nothing moved (or what blocked a candidate), one line each */
  notes: string[];
  activeAfter: number;
  freeSlots: number;
}

const f2 = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(2);

export function shortFlagFor(all: Stats): { flag: boolean; reason: string } {
  const S = LIFECYCLE_V1.short;
  if (all.n < S.minTrades) return { flag: false, reason: `only ${all.n} closed trades (needs ${S.minTrades})` };
  const consistent = all.blocks >= S.minBlocks && all.negBlocks / all.blocks >= S.negBlockShare;
  const upper = all.meanR + S.zUpper * all.se;
  const ok = all.shrunkR <= S.maxShrunkR && all.winRate <= S.maxWinRate && consistent && upper < 0;
  return { flag: ok, reason: `${all.n} trades, shrunk ${f2(all.shrunkR)}R, win ${(all.winRate * 100).toFixed(0)}%, ${all.negBlocks}/${all.blocks} losing blocks of ${S.blockSize}, 90% upper bound ${f2(upper)}R` };
}

/** The weekly decision. Pure: the same input always gives the same moves. */
export function reviewLifecycle(input: FamilyInput[], today: string): Review {
  const C = LIFECYCLE_V1;
  const notes: string[] = [];
  const rows: FamilyRow[] = input.map((f) => {
    const tierTrades = f.trades.filter((t) => t.exitDate >= f.tierSince && (f.tier === 'bench' ? t.source === 'bench' : true));
    const tierStats = statsOf(tierTrades);
    const allStats = statsOf(f.trades);
    const sf = shortFlagFor(allStats);
    return { ...f, tierStats, allStats, weeksInTier: Math.max(0, weeksBetween(f.tierSince, today)), versionCount: f.versions.length, coolingDown: f.lastChange != null && weeksBetween(f.lastChange, today) < C.cooldownWeeks, shortFlag: sf.flag };
  });
  const moves: Move[] = [];
  const moved = new Set<string>();
  const managed = rows.filter((r) => r.managed);

  // 1) demotions of active families
  const activeNow = managed.filter((r) => r.tier === 'active');
  const dem: { row: FamilyRow; move: Move; sev: number }[] = [];
  for (const r of activeNow) {
    if (r.tierStats.n >= C.demote.minTrades && r.tierStats.shrunkR <= C.demote.maxShrunkR && !r.coolingDown) {
      dem.push({ row: r, sev: r.tierStats.shrunkR, move: { family: r.family, from: 'active', to: 'bench', kind: 'demote_perf', reason: `poor forward record: ${r.tierStats.n} closed trades, shrunk average ${f2(r.tierStats.shrunkR)}R (demote at ${f2(C.demote.maxShrunkR)}R or worse, min ${C.demote.minTrades} trades); still paper traded on the bench` } });
    } else if (r.weeksInTier >= C.rare.minWeeks && r.entriesInTier < C.rare.minEntries && !r.coolingDown) {
      dem.push({ row: r, sev: 1, move: { family: r.family, from: 'active', to: 'bench', kind: 'demote_rare', reason: `rarely produces: ${r.entriesInTier} entries in ${r.weeksInTier.toFixed(1)} weeks (needs ${C.rare.minEntries} in ${C.rare.minWeeks}); still paper traded on the bench` } });
    } else if (r.tierStats.n > 0 && r.tierStats.n < C.demote.minTrades) {
      notes.push(`${r.family}: ${r.tierStats.n} closed trades, under the ${C.demote.minTrades} needed to judge; no change`);
    }
  }
  dem.sort((a, b) => a.sev - b.sev);
  let activeCount = activeNow.length;
  for (const d of dem) {
    if (moves.filter((m) => m.from === 'active').length >= C.limits.demotionsPerReview) { notes.push(`${d.row.family}: qualifies to move to the bench, deferred (at most ${C.limits.demotionsPerReview} demotions per review)`); continue; }
    if (activeCount - 1 < C.minActive) { notes.push(`${d.row.family}: qualifies to move to the bench, held back (keeps at least ${C.minActive} active)`); continue; }
    moves.push(d.move); moved.add(d.row.family); activeCount--;
  }

  // 2) retirements from the bench
  for (const r of managed.filter((x) => x.tier === 'bench' && !moved.has(x.family))) {
    const R = C.retire;
    if (r.weeksInTier >= C.benchRareWeeks && r.entriesInTier < C.rare.minEntries) {
      moves.push({ family: r.family, from: 'bench', to: 'retired', kind: 'retire_rare', reason: `too rare to learn from: ${r.entriesInTier} entries in ${r.weeksInTier.toFixed(1)} weeks on the bench (needs ${C.rare.minEntries} in ${C.benchRareWeeks})` });
      moved.add(r.family);
      continue;
    }
    const latest = latestVersionTrades(r);
    const poor = r.allStats.n >= R.minTotalTrades && r.allStats.shrunkR < R.maxShrunkR;
    if (poor && r.weeksInTier >= R.minWeeksOnBench && r.versionCount >= R.minVersions && latest.n >= R.minLatestVersionTrades && latest.shrunkR < R.maxShrunkR && !r.coolingDown) {
      moves.push({ family: r.family, from: 'bench', to: 'retired', kind: 'retire', reason: `no demonstrable edge after adjustment: ${r.allStats.n} forward trades over ${r.versionCount} versions, shrunk average ${f2(r.allStats.shrunkR)}R; newest version ${latest.n} trades at ${f2(latest.shrunkR)}R (retire below ${f2(R.maxShrunkR)}R). Treated as random: not trusted` });
      moved.add(r.family);
    } else if (poor && r.versionCount < R.minVersions) {
      notes.push(`${r.family}: weak on the bench (${f2(r.allStats.shrunkR)}R over ${r.allStats.n} trades) but no adjusted version has been tried yet, so it stays on the bench until one has`);
    }
  }

  // 3) promotions from the bench
  const P = C.promote;
  const cands = managed
    .filter((r) => r.tier === 'bench' && !moved.has(r.family))
    .filter((r) => {
      if (r.tierStats.n < P.minTrades) return false;
      if (r.tierStats.shrunkR < P.minShrunkR) return false;
      if (r.weeksInTier < P.minWeeksOnBench) return false;
      if (r.coolingDown) { notes.push(`${r.family}: qualifies for a desk but changed tier within ${C.cooldownWeeks} weeks; waits`); return false; }
      if (r.shortFlag) return false;
      if (r.noPromote) { notes.push(`${r.family}: qualifies for a desk on its own record, but it is a bench-only short and cannot be promoted (docs/SHORT-SIDE-SPEC.md)`); return false; }
      return true;
    })
    .sort((a, b) => b.tierStats.shrunkR - a.tierStats.shrunkR);
  for (const r of managed.filter((x) => x.tier === 'bench' && !moved.has(x.family) && !cands.includes(x))) {
    if (r.tierStats.n > 0 && r.tierStats.n < P.minTrades) notes.push(`${r.family} (bench): ${r.tierStats.n} closed trades, needs ${P.minTrades} before it can be promoted`);
  }
  let free = C.deskSlots - activeCount;
  let promos = 0;
  const weakest = [...managed.filter((r) => r.tier === 'active' && !moved.has(r.family))].sort((a, b) => a.tierStats.shrunkR - b.tierStats.shrunkR)[0];
  for (const c of cands) {
    if (promos >= C.limits.promotionsPerReview) { notes.push(`${c.family}: qualifies for a desk, deferred (at most ${C.limits.promotionsPerReview} promotions per review)`); continue; }
    if (free > 0) {
      moves.push({ family: c.family, from: 'bench', to: 'active', kind: 'promote', reason: `earned a free desk: ${c.tierStats.n} bench trades, shrunk average ${f2(c.tierStats.shrunkR)}R (needs ${P.minTrades} trades and ${f2(P.minShrunkR)}R)` });
      moved.add(c.family); free--; activeCount++; promos++;
    } else if (weakest && !moved.has(weakest.family) && !weakest.coolingDown && weakest.tierStats.n >= P.weakestMinTrades && c.tierStats.shrunkR - weakest.tierStats.shrunkR >= P.beatWeakestBy && !moves.some((m) => m.kind === 'swap_out')) {
      moves.push({ family: weakest.family, from: 'active', to: 'bench', kind: 'swap_out', reason: `swapped out for ${c.family}: ${weakest.tierStats.n} trades at ${f2(weakest.tierStats.shrunkR)}R against ${c.tierStats.n} bench trades at ${f2(c.tierStats.shrunkR)}R (needs a ${f2(P.beatWeakestBy)}R lead and ${P.weakestMinTrades}+ trades on the weakest)` });
      moves.push({ family: c.family, from: 'bench', to: 'active', kind: 'promote', reason: `took the desk of ${weakest.family}: ${c.tierStats.n} bench trades, shrunk average ${f2(c.tierStats.shrunkR)}R vs ${f2(weakest.tierStats.shrunkR)}R` });
      moved.add(weakest.family); moved.add(c.family); promos++;
    } else notes.push(`${c.family}: qualifies on its own record but no desk is free and it does not beat the weakest active strategy by ${f2(P.beatWeakestBy)}R on ${P.weakestMinTrades}+ trades`);
  }

  const shortFlags: ShortFlag[] = rows.filter((r) => r.shortFlag).map((r) => ({ family: r.family, tier: r.tier, n: r.allStats.n, shrunkR: r.allStats.shrunkR, winRate: r.allStats.winRate, reason: shortFlagFor(r.allStats).reason }));
  if (!C.enabled && moves.length) notes.unshift('lifecycle is OFF: the moves below are proposals only; nothing moved');
  return { key: lifecycleKey(), date: today, enabled: C.enabled, rows, moves, shortFlags, notes, activeAfter: activeCount, freeSlots: Math.max(0, C.deskSlots - activeCount) };
}

/** Trades of the family's newest version (the one with the latest first-exit), for the "adjusted and still poor" test. */
export function latestVersionTrades(r: Pick<FamilyInput, 'trades' | 'versions'>): Stats {
  const lastSeen = new Map<string, string>();
  for (const t of r.trades) { const d = lastSeen.get(t.version); if (!d || t.exitDate > d) lastSeen.set(t.version, t.exitDate); }
  const newest = [...lastSeen.entries()].sort((a, b) => b[1].localeCompare(a[1]))[0]?.[0];
  return statsOf(r.trades.filter((t) => t.version === newest));
}

/* ------------------------------------------------------------------ report ------------------------------------------------------------------ */

export interface ReportExtras {
  /** families first added to the registry since the last report (scouting additions) */
  scouted: { family: string; at: string; note: string }[];
  /** the last report's date, if any */
  prevDate: string | null;
  names: Record<string, string>;
  codes: Record<string, string>;
}

export function renderReport(rv: Review, x: ReportExtras): string {
  const nm = (f: string) => `${x.codes[f] ?? f} ${x.names[f] ? `(${x.names[f]})` : ''}`.trim();
  const L: string[] = [];
  const C = LIFECYCLE_V1;
  L.push(`# Strategy lifecycle review, ${rv.date}`);
  L.push('');
  L.push(`Config: ${rv.key}. Forward paper trades only (portfolio since ${C.since}, plus the bench ledger); no backtests. Paper only, nothing here is advice.${rv.enabled ? '' : ' **Lifecycle is OFF: proposals only.**'}`);
  L.push('');
  L.push('## Tier moves');
  if (!rv.moves.length) L.push('- None. Nothing met a rule on enough forward trades.');
  for (const m of rv.moves) L.push(`- **${nm(m.family)}**: ${m.from} -> **${m.to}**. ${m.reason}`);
  if (rv.notes.length) { L.push(''); L.push('Why nothing else moved:'); for (const n of rv.notes) L.push(`- ${n}`); }
  L.push('');
  L.push(`Desks: ${rv.activeAfter} of ${C.deskSlots} in use after this review, ${rv.freeSlots} free.`);
  L.push('');
  L.push('## All strategies');
  L.push('| Strategy | Tier | Weeks in tier | Trades in tier | Shrunk R | Win % | All forward trades | All shrunk R | Entries in tier | Versions |');
  L.push('|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rv.rows) L.push(`| ${nm(r.family)}${r.managed ? '' : ' (pinned)'} | ${r.tier} | ${r.weeksInTier.toFixed(1)} | ${r.tierStats.n} | ${f2(r.tierStats.shrunkR)} | ${(r.tierStats.winRate * 100).toFixed(0)} | ${r.allStats.n} | ${f2(r.allStats.shrunkR)} | ${r.entriesInTier} | ${r.versionCount} |`);
  L.push('');
  L.push('Shrunk R = sum of each trade\'s R (clipped to -2..+3) divided by (trades + 15), so a thin record sits near zero.');
  L.push('');
  L.push('## Bench leaders');
  const bench = rv.rows.filter((r) => r.tier === 'bench').sort((a, b) => b.tierStats.shrunkR - a.tierStats.shrunkR);
  if (!bench.length) L.push('- No strategies on the bench.');
  for (const r of bench) L.push(`- ${nm(r.family)}: ${r.tierStats.n} closed bench trades, shrunk ${f2(r.tierStats.shrunkR)}R, win ${(r.tierStats.winRate * 100).toFixed(0)}%; needs ${C.promote.minTrades} trades and ${f2(C.promote.minShrunkR)}R for a desk${r.tierStats.n >= C.promote.minTrades && r.tierStats.shrunkR >= C.promote.minShrunkR ? ' (qualifies)' : ''}.`);
  L.push('');
  L.push('## Scouting');
  if (!x.scouted.length) L.push(`- No strategies added since ${x.prevDate ?? 'the start'}.`);
  for (const s of x.scouted) L.push(`- Added ${s.at}: ${nm(s.family)}. ${s.note}`);
  const onBench = rv.rows.filter((r) => r.tier === 'bench').length;
  const next = SCOUT_QUEUE.filter((q) => !rv.rows.some((r) => r.family === q.id))[0];
  L.push(`- Bench holds ${onBench} of ${C.benchMax}.${next && onBench < C.benchMax ? ` Next in the queue (docs/strategy-scouting.md): ${next.name} (${next.source}).` : ''}`);
  L.push('');
  L.push('## Short candidates (flag only; no short is built or placed)');
  if (!rv.shortFlags.length) L.push('- None. A flag needs 30+ closed trades that keep losing.');
  for (const s of rv.shortFlags) L.push(`- ${nm(s.family)} (${s.tier}): ${s.reason}`);
  L.push('');
  return L.join('\n');
}
