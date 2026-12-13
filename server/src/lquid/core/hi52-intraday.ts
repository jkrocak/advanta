/**
 * high52_momentum@1.1.0 (docs/HI52-INTRADAY-SPEC.md): the portfolio HI52 rules with intraday trigger timing. Built in
 * SHADOW only: it records what it would have entered (lq_intraday_shadow) and changes nothing in the account. The rules
 * are 1.0.0's exactly (HI52 has no ATR, so no stop change); the trigger level, SPY filter and context are frozen at the
 * prior close and the condition is read on the live price (core/live.ts). Pure, no I/O.
 */
import { HIGH52_V1, StrategyConfig } from './strategies';

export type Hi52Mode = 'off' | 'shadow' | 'live';
export const HI52_MODES: Hi52Mode[] = ['off', 'shadow', 'live'];
export const HI52_DEFAULT_MODE: Hi52Mode = 'shadow';
export const HI52_SETTING_ID = 'hi52_intraday';
export const HI52_SHADOW_ACCOUNT = 'hi52_intraday_shadow'; // skeptic key namespace: never collides with a real portfolio verdict

const freeze = (o: any) => { Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)); return Object.freeze(o); };

export const HIGH52_V1_1: StrategyConfig = freeze({
  ...JSON.parse(JSON.stringify(HIGH52_V1)),
  version: '1.1.0',
  name: `${HIGH52_V1.name} (intraday trigger)`,
  trigger: 'intraday',
  parent: 'high52_momentum',
  source: [
    ...HIGH52_V1.source,
    'high52_momentum@1.1.0 (docs/HI52-INTRADAY-SPEC.md; Jeremy 2026-12-13 3:31 PM CT: "If we meet those conditions at any point, then I say we go ahead with it"): rules unchanged, trigger timing intraday. Context frozen at the prior close (the prior 251-session highest close, the SPY filter); the live price trading above that level on two consecutive 5-minute sweeps. SHADOW until a clean shadow week and the flip.',
  ],
});

export const intradayKeyOf = (account: string, strategyId: string, symbol: string, day: string) => `${account}|${strategyId}|${symbol}|${day}`;
