import { RISK_RAILS } from './strategies';
import { SESSION_PARAMS } from './session';
import { Book, PORTFOLIO_ALLOC_V1, sizeEntry } from './portfolio';

/** The session-model sleeve id (a sleeve of the shared paper portfolio; positions live in the same collections as every other sleeve). */
export const SESSION_ID = 'session_model';

const deepFreeze = <T>(o: T): T => {
  Object.values(o as any).forEach((v) => v && typeof v === 'object' && !Object.isFrozen(v) && deepFreeze(v));
  return Object.freeze(o);
};

/** Frozen v1 of the session model ("Power of Three"), as shown on the Strategies page. Rules live in session.ts (SESSION_PARAMS). */
export const SESSION_V1 = deepFreeze({
  kind: 'session_model',
  id: SESSION_ID,
  version: '1.0.0',
  name: 'Session model (Asia, London, New York)',
  short: 'Session',
  rung: '15m',
  locked: true,
  noDesk: true,
  source: [
    'The "session model" / "Power of Three" idea (ICT / smart-money teaching, widely shared): Asia builds a range, London often sweeps one side of it (the fake move), New York delivers the real move the other way. Origin and results are community claims, unverified; the "London fakes, New York delivers" part is mostly backed by hand-picked charts, not published studies.',
    'Nothing here was fitted to past data. Rules frozen on 2026-12-09 as v1; any change is a new version, tested separately.',
    'Long side only is traded (the shared paper portfolio is long-only). The mirror short setup is recorded as observed and never traded.',
  ],
  rulesText: {
    entry: [
      'Instruments: ES=F and NQ=F (index futures), 15-minute bars from free Yahoo data. Paper exposure in dollars of the index price (fractional units), not a contract.',
      'Sessions, US Central time (CT), exact: Asia 18:00 (evening before) to 01:00; London 01:00 to 08:30; New York 08:30 (cash open) to 15:00. A bar belongs to a session by its start time.',
      'Asia range = highest high and lowest low of the Asia bars. Needs at least 22 of 28 Asia bars and 24 of 30 London bars, or no trade that day.',
      'Setup (long): London trades below the Asia low and never above the Asia high. If London took out both sides, or neither, no trade.',
      'Trigger: the first 15-minute New York bar that starts at or after 08:30 CT, closes by 11:00 CT, and closes back above the Asia low. If any New York bar trades at or below the London low first, the setup is void.',
      'Entry: the next 15-minute bar\'s open + 0.05%. Stop = the London low (the sweep low). Target = the Asia high. Skip if reward to risk from the entry is under 1:1.',
      'One trade per instrument per day.',
    ],
    exit: [
      'Stop: the London low (a gap through it fills at the open). Stop wins when a bar touches both.',
      'Target: the Asia high (a gap above fills at the open). Everything is sold at the target.',
      'Flat: sold at the 15:00 CT close if neither was hit (nothing is held overnight).',
    ],
    notes: [
      'Sizing: shared $10,000 paper portfolio. Risk 0.5% of equity to the stop, at most 5% of equity per trade, at most 20% of equity in this strategy, plus the portfolio caps. 5 bp cost per side.',
      'Forward paper results only, from 2026-12-09. The mirror short (London sweeps the Asia high, New York closes back below it) is logged as observed and not traded.',
      'Yahoo futures bars are free but limited to about 60 days of 15-minute history; a day with too few bars is recorded as "no data".',
    ],
  },
  rules: { ...SESSION_PARAMS, asia: { ...SESSION_PARAMS.asia }, london: { ...SESSION_PARAMS.london }, ny: { ...SESSION_PARAMS.ny } },
  exit: { stopLossPct: 0.01, profitTargetPct: null, exitOnCloseAboveSma5: false, timeStopBars: null },
  risk: RISK_RAILS,
});

export interface SessionSize { units: number; dollars: number; binding: string; skip?: string; limits: Record<string, number> }
/**
 * Paper exposure for one entry, through the same portfolio allocator as every sleeve. Futures units are fractional, so the
 * allocator is asked in dollars of notional (price 1, stop scaled to the same fraction); every cap applies unchanged
 * (0.5% risk, 5% per trade, 20% per strategy, cash floor, per-instrument and open-risk caps). Under $10 = no trade.
 */
export function sizeSession(book: Book, symbol: string, entry: number, stop: number, weight?: number): SessionSize {
  const z = sizeEntry(book, { sleeve: SESSION_ID, symbol, entry: 1, stop: 1 - (entry - stop) / entry, riskPerTrade: SESSION_PARAMS.riskPerTrade, intraday: false, ...(weight != null ? { weight } : {}) }, PORTFOLIO_ALLOC_V1);
  const dollars = z.shares;
  if (!(dollars >= 10)) return { units: 0, dollars: 0, binding: z.binding, skip: z.skip ?? 'under $10 of room', limits: z.limits as Record<string, number> };
  const units = Math.floor((dollars / entry) * 1e4) / 1e4;
  return { units, dollars: units * entry, binding: z.binding, limits: z.limits as Record<string, number> };
}
