/**
 * Portfolio decisions golden (recorded 2026-12-13 BEFORE the intraday "_live" bench versions were added,
 * docs/INTRADAY-TRIGGER-SPEC.md): for every portfolio strategy (STRATEGIES), on synthetic bars (test fixture only),
 * every check result, setup, and the portfolio fill decision (decideDailyFill on a fixed part-invested book with the
 * shared caps). portfolio-decisions-golden.spec.ts asserts the current code is byte-identical, so the portfolio path
 * is unchanged by the intraday build.
 */
import { computeIndicators } from '../indicators';
import { evaluate, makeContext, strategyKey } from '../strategies';
import { decideDailyFill } from '../open-fill';
import { PORTFOLIO_ALLOC_V1 } from '../portfolio';
import { STRATEGIES } from '../../lquid.config';
import { Bar, EarningsEvent } from '../types';

function walk(seed: number, n: number, drift: number): Bar[] {
  let s = seed, px = 40 + (seed % 50);
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: Bar[] = [];
  for (let k = 0; k < n; k++) {
    const d = new Date(Date.UTC(2015, 0, 5) + Math.floor(k / 5) * 7 * 864e5 + (k % 5) * 864e5).toISOString().slice(0, 10);
    const o = px * (1 + (rnd() - 0.5) * 0.02);
    const shock = rnd() < 0.02 ? (rnd() - 0.4) * 0.25 : 0;
    px = Math.max(3, o * (1 + drift + (rnd() - 0.5) * 0.045 + shock));
    const h = Math.max(o, px) * (1 + rnd() * 0.02), l = Math.min(o, px) * (1 - rnd() * 0.02);
    out.push({ d, o: +o.toFixed(4), h: +h.toFixed(4), l: +l.toFixed(4), c: +px.toFixed(4), v: Math.floor(1e5 * (0.5 + rnd() * (shock ? 4 : 1.2))) });
  }
  return out;
}
const r6 = (x: any) => (typeof x === 'number' ? (isFinite(x) ? Math.round(x * 1e6) / 1e6 : String(x)) : x);
const clean = (o: any): any => (Array.isArray(o) ? o.map(clean) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clean(v)])) : r6(o));

export function portfolioDecisionsTrace() {
  const spy = walk(11, 700, 0.0004);
  const ind0 = computeIndicators(spy);
  const spyUp = new Map(spy.map((b, i) => [b.d, b.c > ind0.sma200[i]] as [string, boolean]));
  const spyClose = new Map(spy.map((b) => [b.d, b.c]));
  const book = { equity: 10000, cash: 6000, holdings: [{ sleeve: 'pullback_rsi2', symbol: 'ZZZ', cost: 1500, value: 1600, risk: 80, intraday: false }], paused: false, held: () => false };
  const out: any[] = [];
  for (const seed of [3, 29, 101]) {
    const bars = walk(seed, 700, seed % 2 ? 0.0006 : -0.0002);
    const ind = computeIndicators(bars);
    const earnings: EarningsEvent[] = [];
    for (let k = 300; k < bars.length; k += 63) earnings.push({ symbol: 'T' + seed, date: bars[k].d, time: 'after-hours', epsActual: 1 + (k % 5) * 0.1, epsEstimate: 1.1, surprisePct: null, source: 'fixture' });
    const ctx = makeContext('T' + seed, bars, ind, (d) => !!spyUp.get(d), (d) => spyClose.get(d) ?? NaN, earnings);
    for (const cfg of STRATEGIES) {
      const rows: any[] = [];
      for (let i = 400; i < bars.length - 1; i += 3) {
        const ev = evaluate(ctx, i, cfg);
        const row: any = { i, pass: ev.allPass, items: ev.items.map((x) => [x.pass, x.value]), setup: ev.setup };
        if (ev.setup) row.fill = decideDailyFill({ symbol: 'T' + seed, maxEntry: ev.setup.maxEntry, plan: ev.setup.plan ?? null }, cfg, bars[i + 1].o, book as any, PORTFOLIO_ALLOC_V1, 0.0005, 'cancel', null);
        rows.push(row);
      }
      out.push({ seed, strategy: strategyKey(cfg), rows });
    }
  }
  return clean({ ids: STRATEGIES.map(strategyKey), configs: JSON.parse(JSON.stringify(STRATEGIES)), trace: out });
}
