import { Rung } from './intraday';
import { LadderRules } from './ladder-engine';
import { RANGE_REVERSION_V1, RangeConfig, RISK_RAILS } from './strategies';

/**
 * Timeframe-ladder paper accounts (docs/LQUID-TIMEFRAME-LADDER.md, defaults approved 2026-12-02, t2317u).
 * One versioned account per rung + strategy. The rule set is copied from the daily strategy with NO new numbers:
 * every window, ATR and time stop is counted in the rung's own bars. Only the ladder's tier-B risk budget and
 * portfolio limits differ from the daily accounts. Forward only: an account starts at its first pass, with no
 * replay of earlier bars.
 */
export interface LadderConfig {
  kind: 'range_reversion' | 'random_control';
  id: string;
  family: string;
  version: string;
  name: string;
  short: string;
  rung: Rung;
  locked: true;
  /** random_control: id of the strategy account whose signals it mirrors */
  leader?: string;
  /** range_reversion: the daily rule set, applied to this rung's bars */
  base?: RangeConfig;
  rules: LadderRules;
  plan: { partialFrac: number; trailAtrMult: number; timeStopBars: number; maxBars: number };
  source: string[];
  rulesText: { entry: string[]; exit: string[]; notes?: string[] };
}

const deepFreeze = <T>(o: T): T => {
  Object.values(o as any).forEach((v) => v && typeof v === 'object' && !Object.isFrozen(v) && deepFreeze(v));
  return Object.freeze(o);
};

/** Tier B (1h, 4h) per the ladder doc §2 and §5. */
export const TIER_B_RULES: LadderRules = Object.freeze({
  startingEquity: RISK_RAILS.startingEquity,
  riskPerTrade: 0.0025,
  maxPositionPct: RISK_RAILS.maxPositionPct,
  minCashReserve: RISK_RAILS.minCashReserve,
  maxOpenRisk: 0.04,
  maxEntriesPerDay: 10,
  maxEntriesPerStockPerDay: 2,
  drawdownPause: RISK_RAILS.drawdownPause,
  costPerSide: 0.0005,
  staleMs: 4 * 24 * 3600e3,
});

const BAR_WORD: Record<Rung, string> = { '1h': 'hourly', '4h': '4-hour' };

function rangeOn(rung: Rung): LadderConfig {
  const id = `range_reversion_${rung}`;
  return deepFreeze({
    kind: 'range_reversion',
    id,
    family: id,
    version: '1.0.0',
    name: `Range reversion on ${rung} bars`,
    short: `Range ${rung}`,
    rung,
    locked: true,
    base: RANGE_REVERSION_V1,
    rules: TIER_B_RULES,
    plan: { ...RANGE_REVERSION_V1.exit.managed! },
    source: [...RANGE_REVERSION_V1.source, `Timeframe ladder (docs/LQUID-TIMEFRAME-LADDER.md): the same rule set on ${BAR_WORD[rung]} bars, every count in bars of this rung; tier-B risk 0.25% per trade, 4% total open risk, 10 entries a day, 2 per stock a day.`],
    rulesText: {
      entry: RANGE_REVERSION_V1.rulesText.entry.map((x) => x.replace(/sessions?/g, (m) => (m === 'session' ? 'bar' : 'bars')).replace('No earnings report scheduled within the next 5 bars', 'No earnings report scheduled within the next 5 sessions')),
      exit: RANGE_REVERSION_V1.rulesText.exit.map((x) => x.replace(/sessions?/g, (m) => (m === 'session' ? 'bar' : 'bars'))),
      notes: [
        `Bars: completed ${BAR_WORD[rung]} bars${rung === '4h' ? ' built from 1h (09:30–13:30 and 13:30–16:00 ET)' : ' from Yahoo (the 09:30 bar is a full hour; the last bar, 15:30–16:00, is half an hour)'}. Decided on a completed bar, filled at the next bar's open + 0.05%; stop wins when a bar touches both.`,
        'The earnings blackout stays 5 trading sessions (a calendar fact, not a bar count). The news veto reads stored news up to the bar end; news is refreshed nightly, so a story from the same day may be missed.',
        'Sizing: shares = floor($10,000 × 0.25% ÷ (entry − stop)), capped by 15% of equity per stock, 20% cash reserve and 4% total open risk.',
      ],
    },
  });
}

function controlFor(leader: LadderConfig): LadderConfig {
  const id = `random_${leader.rung}`;
  return deepFreeze({
    kind: 'random_control',
    id,
    family: id,
    version: '1.0.0',
    name: `Random-entry control (${leader.rung})`,
    short: `Random ${leader.rung}`,
    rung: leader.rung,
    locked: true,
    leader: leader.id,
    rules: TIER_B_RULES,
    plan: leader.plan,
    source: ['Timeframe ladder §6: every rung runs a random-entry control with the same stops, targets, sizes and costs; a strategy only counts as working if it beats its control net of costs.'],
    rulesText: {
      entry: [`Whenever ${leader.name} signals on a ${leader.rung} bar, pick one stock at random (deterministic hash) among the stocks with a completed bar at that time, and buy it at its next bar open.`],
      exit: [`Same geometry as the signal it mirrors: stop and target at the same % distance from the close, then the same management (50% at the target, breakeven, trail 3× the stock's own ATR, time stops at 15 / 40 bars).`],
      notes: ['Only the choice of stock is random; timing, sizing, costs and caps match. Compare net results only after the ladder doc\'s minimum sample (100 closed trades and 60 sessions).'],
    },
  });
}

export const RANGE_1H = rangeOn('1h');
export const RANDOM_1H = controlFor(RANGE_1H);
export const RANGE_4H = rangeOn('4h');
export const RANDOM_4H = controlFor(RANGE_4H);
/** Order matters: a control is processed after its leader at each timestamp. */
export const LADDER: LadderConfig[] = [RANGE_1H, RANDOM_1H, RANGE_4H, RANDOM_4H];
/**
 * Dec 4 2026 (Jeremy): the random_1h / random_4h shadow accounts are RETIRED. No new entries, no stepping, no mark
 * refresh; their accounts, positions, orders and ledger stay in the database read-only (archived: true) and their open
 * positions are frozen as they were. The "random pick" now lives on each real range trade as its logged `counterpart`
 * (core/counterpart.ts). Set to false (and un-archive the two accounts) to bring the controls back.
 */
export const RETIRE_CONTROLS = true;
/** The ladder configs the hourly pass actually runs. */
export const ACTIVE_LADDER: LadderConfig[] = LADDER.filter((c) => !(RETIRE_CONTROLS && c.kind === 'random_control'));
export const ladderKey = (c: LadderConfig) => `${c.family}@${c.version}`;
