import { Bar } from './types';
import { IndicatorSet } from './indicators';
import { alignment, breadthArrow, phaseMixArrow, phaseModel, trendArrow, vixArrow } from './phase-model';
import { volumeShelf } from './shelf';

/**
 * Record-only context attached to every signal, order and trade (ctx_v1): the stock's phase read,
 * its volume-shelf position and swing channel, and the market "arrows", all as of the decision bar.
 * Nothing reads these to decide a trade (gating is off); they exist so results can later be split by context.
 */
export const CONTEXT_SNAPSHOT_VERSION = 'ctx_v1';

const r2 = (x: number | null | undefined) => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);

export function stockSnapshot(bars: Bar[], ind: IndicatorSet, i: number) {
  if (i < 0 || i >= bars.length) return null;
  const pm = phaseModel(bars, ind, i);
  const sh = volumeShelf(bars, i, ind.atr14[i]);
  const z = sh.zones.lookback;
  return {
    date: bars[i].d,
    close: r2(bars[i].c),
    atrPct: r2((ind.atr14[i] / bars[i].c) * 100),
    phase: pm.phase,
    checks: Object.fromEntries(Object.values(pm.checks).map((c) => [c.id, c.pass])),
    channel: pm.channel ? { slope: pm.channel.slope, upper: r2(pm.channel.upper.atI), lower: r2(pm.channel.lower.atI) } : null,
    shelf: z
      ? {
          anchor: z.label,
          lookbackYears: r2(z.lookbackYears),
          confident: z.confident,
          position: z.position,
          top: r2(z.ref?.top),
          bottom: r2(z.ref?.bottom),
          poc: r2(z.ref?.poc),
          shareOfVolume: r2(z.ref?.shareOfVolume),
          onZone: z.onZone,
          resistanceFromAbove: z.resistanceFromAbove,
          thinAbove: z.thinAbove?.thin ?? null,
        }
      : null,
  };
}

/** Bars up to and including date d (the series are sorted ascending). */
export function upTo(bars: Bar[], d: string): Bar[] {
  let n = bars.length;
  while (n > 0 && bars[n - 1].d > d) n--;
  return n === bars.length ? bars : bars.slice(0, n);
}

export interface BreadthRow { aboveSma200: boolean | null; stage: string | null }

export function marketSnapshot(d: string, spy: Bar[], qqq: Bar[], vix: Bar[], rows: BreadthRow[]) {
  const a = { spy: trendArrow(upTo(spy, d)), qqq: trendArrow(upTo(qqq, d)), vix: vixArrow(upTo(vix, d)) };
  const br = breadthArrow(rows.filter((r) => typeof r.aboveSma200 === 'boolean'));
  const mix = phaseMixArrow(rows);
  const al = alignment([a.spy.arrow, a.qqq.arrow, br.arrow, mix.arrow, a.vix.arrow]);
  return {
    date: d,
    arrows: { spy: a.spy.arrow, qqq: a.qqq.arrow, breadth: br.arrow, phaseMix: mix.arrow, vix: a.vix.arrow },
    above200: br.above200 == null ? null : r2(br.above200 * 100),
    phaseMix: mix.mix,
    alignment: al.verdict,
  };
}

export function contextSnapshot(stock: ReturnType<typeof stockSnapshot>, market: ReturnType<typeof marketSnapshot> | null, extra: Record<string, unknown> = {}) {
  return { v: CONTEXT_SNAPSHOT_VERSION, stock, market, ...extra };
}
