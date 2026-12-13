/**
 * Deterministic trace of every LONG daily strategy (portfolio sleeves and long bench candidates) run through the bench
 * mechanics (signal -> fillBench at the next open -> stepBench each session) on synthetic bars (test fixture only, not
 * market data). Recorded on 2026-12-13 BEFORE the short side was added (SHORT-SIDE-SPEC.md); bench-long-golden.spec.ts
 * asserts the current code still produces byte-identical configs, signals, fills, exits, P&L and R for those ids.
 */
import { computeIndicators } from '../indicators';
import { evaluate, exitSignalAt, makeContext, StrategyConfig } from '../strategies';
import { fillBench, stepBench, BenchTrade } from '../bench';
import { ALL_DAILY } from '../../lquid.config';
import { Bar, EarningsEvent } from '../types';

export function walk(seed: number, n: number, drift: number): Bar[] {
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

/** The long daily strategies by id (default: every config without a short side). */
export function longIds(): string[] {
  return ALL_DAILY.filter((c) => (c as any).side !== 'short').map((c) => c.id);
}

export function benchLongTrace(ids: string[] = longIds()) {
  const cfgs: StrategyConfig[] = ids.map((id) => ALL_DAILY.find((c) => c.id === id)!).filter(Boolean);
  const spy = walk(11, 900, 0.0004);
  const spyUp = new Map<string, boolean>();
  const ind0 = computeIndicators(spy);
  spy.forEach((b, i) => spyUp.set(b.d, b.c > ind0.sma200[i]));
  const spyClose = new Map(spy.map((b) => [b.d, b.c]));
  const out: any[] = [];
  for (const seed of [3, 17, 29, 101]) {
    const bars = walk(seed, 900, seed % 2 ? 0.0006 : -0.0002);
    const ind = computeIndicators(bars);
    const earnings: EarningsEvent[] = [];
    for (let k = 300; k < bars.length; k += 63) earnings.push({ symbol: 'T' + seed, date: bars[k].d, time: 'after-hours', epsActual: 1 + (k % 5) * 0.1, epsEstimate: 1.1, surprisePct: null, source: 'fixture' });
    const ctx = makeContext('T' + seed, bars, ind, (d) => !!spyUp.get(d), (d) => spyClose.get(d) ?? NaN, earnings);
    for (const cfg of cfgs) {
      const trades: any[] = [];
      let busyUntil = -1;
      for (let i = 260; i < bars.length - 1; i++) {
        if (i <= busyUntil) continue;
        const ev = evaluate(ctx, i, cfg);
        if (!ev.setup) continue;
        const o = { symbol: 'T' + seed, maxEntry: ev.setup.maxEntry, plan: ev.setup.plan ?? null };
        const dec = fillBench(o, cfg, bars[i + 1].o, 0.0005);
        if (dec.kind !== 'fill') { trades.push({ i, drop: (dec as any).reason ?? dec.kind }); continue; }
        const t: BenchTrade = { status: 'open', strategyId: cfg.id, entry: dec.entry, shares: dec.shares, state: dec.st, partials: [] };
        let k = i + 1;
        for (; k < bars.length; k++) if (stepBench(t, bars[k], exitSignalAt(ctx, k, cfg), cfg, bars[k].d, 0.0005, k === i + 1)) break;
        busyUntil = k;
        trades.push({ i, entry: r6(t.entry), shares: t.shares, status: t.status, exitK: k, exit: r6(t.exit), reason: t.exitReason ?? null, pnl: r6(t.pnl), r: r6(t.r), partials: (t.partials ?? []).map((p) => [p.shares, r6(p.price)]) });
      }
      out.push({ seed, strategy: `${cfg.id}@${cfg.version}`, trades });
    }
  }
  return { ids, configs: cfgs.map((c) => JSON.parse(JSON.stringify(c))), trace: out };
}
