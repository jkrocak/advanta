/**
 * Deterministic trace of the four locked v1.0.0 strategies on synthetic bars (test fixture only, not market data).
 * Recorded once BEFORE the position engine was extended for range_reversion; locked-golden.spec.ts asserts the
 * current code still produces exactly the same signals, scores, exit signals and position exits.
 */
import { computeIndicators } from '../indicators';
import { openPosition, stepPosition } from '../position';
import { BASE_BREAKOUT_V1, CIPHER_V1, PEAD_V1, PULLBACK_RSI2_V1, evaluate, exitSignalAt, makeContext, StrategyConfig } from '../strategies';
import { Bar, EarningsEvent } from '../types';

export const LOCKED: StrategyConfig[] = [PULLBACK_RSI2_V1, BASE_BREAKOUT_V1, PEAD_V1, CIPHER_V1];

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

const r6 = (x: number | null | undefined) => (x == null || !isFinite(x) ? null : Math.round(x * 1e6) / 1e6);

export function lockedTrace() {
  const spy = walk(11, 1500, 0.0004);
  const spyUp = new Map<string, boolean>();
  const ind0 = computeIndicators(spy);
  spy.forEach((b, i) => spyUp.set(b.d, b.c > ind0.sma200[i]));
  const spyClose = new Map(spy.map((b) => [b.d, b.c]));
  const out: any[] = [];
  for (const seed of [3, 17, 29, 101, 577]) {
    const bars = walk(seed, 1500, seed % 2 ? 0.0006 : -0.0002);
    const ind = computeIndicators(bars);
    const earnings: EarningsEvent[] = [];
    for (let k = 300; k < bars.length; k += 63) earnings.push({ symbol: 'T' + seed, date: bars[k].d, time: 'after-hours', epsActual: 1 + (k % 5) * 0.1, epsEstimate: 1.1, surprisePct: null, source: 'fixture' });
    const ctx = makeContext('T' + seed, bars, ind, (d) => !!spyUp.get(d), (d) => spyClose.get(d) ?? NaN, earnings);
    for (const cfg of LOCKED) {
      const sigs: any[] = [];
      const exits: any[] = [];
      for (let i = 250; i < bars.length - 1; i++) {
        const ev = evaluate(ctx, i, cfg);
        if (exitSignalAt(ctx, i, cfg)) exits.push(i);
        if (!ev.setup) continue;
        // simulate a position from the next open (same order of operations as the paper engine)
        const entry = bars[i + 1].o * 1.0005;
        const st = openPosition(entry, cfg.exit);
        let res: any = null;
        for (let k = i + 1; k < bars.length && !res; k++) {
          const x = stepPosition(st, bars[k], exitSignalAt(ctx, k, cfg), cfg.exit, k === i + 1);
          if (x) res = { k, price: r6(x.price), reason: x.reason, held: st.barsHeld };
        }
        sigs.push({ i, score: r6(ev.setup.score), maxEntry: r6(ev.setup.maxEntry), stop: r6(st.stop), target: r6(st.target), res });
      }
      out.push({ seed, strategy: `${cfg.id}@${cfg.version}`, sigs, exits });
    }
  }
  return { configs: LOCKED.map((c) => JSON.parse(JSON.stringify(c))), trace: out };
}
