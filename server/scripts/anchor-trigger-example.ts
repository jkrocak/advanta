/**
 * Worked-example reader for docs/ANCHOR-TRIGGER-SPEC.md. Applies the spec's rules exactly as written to ONE stock's stored
 * daily bars and prints each anchor and what happened. Illustration only: no parameter was chosen or changed after
 * looking at its output, nothing is traded or stored. usage: ts-node scripts/anchor-trigger-example.ts bars.json
 */
import { readFileSync } from 'fs';
import { wave, greenDot, redDot, periodBars } from '../src/lquid/core/cipher';

export const AT = Object.freeze({ dipLookbackWeeks: 8, anchorWt: -53, windowWeeks: 21, sessionsPerWeek: 5, mfConfirmWeeks: 4 });
const bars = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const wk = periodBars(bars, 'week'), ww = wave(wk), w = wave(bars);
const idx = new Map<string, number>(bars.map((b: any, i: number) => [b.d, i]));
const f = (x: number) => x.toFixed(1);
/** Kaufman efficiency ratio of a leg of wt1: |net move| / sum of |bar-to-bar moves|; legs under 3 bars count as smooth (1). */
const er = (a: number[], from: number, to: number) => { if (to - from < 3) return 1; let p = 0; for (let t = from + 1; t <= to; t++) p += Math.abs(a[t] - a[t - 1]); return p ? Math.abs(a[to] - a[from]) / p : 1; };
const legs = (a: number[], from: number, to: number) => { let m = from; for (let t = from; t <= to; t++) if (a[t] < a[m]) m = t; return [er(a, from, m), er(a, m, to)]; };
let lastAnchorEnd = -1;
for (let d = AT.dipLookbackWeeks; d < wk.length; d++) {
  // anchor dot: weekly green dot while wt1 < 0 and the wave dipped to the lower band within the last 8 weeks
  const dip = Math.min(...ww.wt1.slice(d - AT.dipLookbackWeeks + 1, d + 1));
  if (!(greenDot(ww, d) && ww.wt1[d] < 0 && dip <= AT.anchorWt)) continue;
  // money flow turning up: first week from the dot through 4 weeks later (the wt2 length) where it is above the prior week and wt1 is still above wt2
  let k = -1;
  for (let j = d; j <= Math.min(wk.length - 1, d + AT.mfConfirmWeeks); j++) if (ww.mf[j] > ww.mf[j - 1] && ww.wt1[j] > ww.wt2[j]) { k = j; break; }
  if (k < 0) { console.log(`DOT week ending ${wk[d].d}: weekly wt1 dip ${f(dip)} but money flow did not turn up within ${AT.mfConfirmWeeks} weeks -> no anchor`); continue; }
  const ia = idx.get(wk[k].d)!;
  if (ia <= lastAnchorEnd) continue;
  const anchorLow = Math.min(...wk.slice(d - AT.dipLookbackWeeks + 1, k + 1).map((b: any) => b.l));
  const wl = legs(ww.wt1, d - AT.dipLookbackWeeks + 1, k);
  let sawRed = false, redAt = -1, out = 'open (window still running)', end = bars.length - 1;
  const limit = ia + AT.windowWeeks * AT.sessionsPerWeek;
  for (let i = ia + 1; i < bars.length; i++) {
    if (bars[i].l < anchorLow) { out = `REJECTED: lower low ${f(bars[i].l)} < anchor low ${f(anchorLow)}`; end = i; break; }
    if (i > limit) { out = 'EXPIRED: no trigger in 21 weeks'; end = i; break; }
    if (redDot(w, i)) { sawRed = true; redAt = i; }
    if (sawRed && w.wt1[i] <= AT.anchorWt) { out = `REJECTED: next wave not smaller (daily wt1 ${f(w.wt1[i])} <= -53)`; end = i; break; }
    if (sawRed && greenDot(w, i) && w.wt1[i] < 0 && w.mf[i] > w.mf[i - 1]) {
      const entry = bars[i + 1]?.o;
      const dl = legs(w.wt1, redAt, i);
      out = `TRIGGER on ${bars[i].d} (daily wt1 ${f(w.wt1[i])}; daily smoothness down ${dl[0].toFixed(2)} / up ${dl[1].toFixed(2)}); next open ${entry ? f(entry) : 'n/a'}; high in the next 250 sessions ${f(Math.max(...bars.slice(i + 1, i + 251).map((b: any) => b.h)))}`;
      end = i; break;
    }
  }
  lastAnchorEnd = end;
  console.log(`ANCHOR confirmed week ending ${wk[k].d} (dot ${wk[d].d}): weekly wt1 dip ${f(dip)}, wt1 ${f(ww.wt1[k])} > wt2 ${f(ww.wt2[k])}, mf ${f(ww.mf[k - 1])}->${f(ww.mf[k])}, anchor low ${f(anchorLow)}, close ${f(bars[ia].c)}, weekly smoothness down ${wl[0].toFixed(2)} / up ${wl[1].toFixed(2)}\n   -> ${out}${end < bars.length ? ` (${bars[end].d})` : ''}`);
}
