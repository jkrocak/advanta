import { describe, expect, it } from 'vitest';
import {
  checkPoc, checkPressure, checkVwap, distancePct, dominant, flowSession, M1, M5_MS, obCounts, orderBlocks, pressure, profile, rthBars,
  rthCloseMs, rthOpenMs, sideScore, to5m, vwap, Zone, B5, hhmm, flatDir, stepBook, newBook,
} from './flow.core';
import { analyze } from './flow.snapshot';
import { adv20, buildUniverse, Candidate, SECTOR_ETF, SECTOR_ETFS } from './flow.universe';
import { D, PD, ET, m1, b5, series, walk1m, rng } from './flow.fixtures-spec';

/** Section 5 gate 1: deterministic fixtures for every locked formula, extended to the Section 6 guards. */

describe('session clock (market-time.ts holidays and early closes)', () => {
  it('pre-market, overnight, waiting, live, settle, post, closed, weekend, holiday, early close', () => {
    expect(flowSession(ET(D, 8, 0))).toMatchObject({ state: 'pre', showDate: PD, cut: rthCloseMs(PD), live: false });
    expect(flowSession(ET(D, 2, 0))).toMatchObject({ state: 'closed', showDate: PD });
    expect(flowSession(ET(D, 9, 32))).toMatchObject({ state: 'waiting', showDate: PD });
    expect(flowSession(ET(D, 9, 35, 10)).state).toBe('waiting'); // the first 5m bar settles 30 s
    expect(flowSession(ET(D, 9, 35, 30))).toMatchObject({ state: 'live', showDate: D, cut: ET(D, 9, 35) });
    expect(flowSession(ET(D, 11, 7))).toMatchObject({ state: 'live', cut: ET(D, 11, 5) });
    expect(flowSession(ET(D, 16, 0, 10))).toMatchObject({ state: 'live', cut: ET(D, 15, 55) }); // the last bar settles before the freeze
    expect(flowSession(ET(D, 16, 1))).toMatchObject({ state: 'post', showDate: D, cut: ET(D, 16, 0) });
    expect(flowSession(ET(D, 20, 30))).toMatchObject({ state: 'closed', showDate: D });
    expect(flowSession(ET('2026-12-19', 12, 0))).toMatchObject({ state: 'closed', showDate: '2026-12-18' }); // Saturday
    expect(flowSession(ET('2026-12-25', 12, 0))).toMatchObject({ state: 'closed', showDate: '2026-12-24' }); // Christmas
    expect(rthCloseMs('2026-12-24')).toBe(ET('2026-12-24', 13, 0));
    expect(flowSession(ET('2026-12-24', 13, 1))).toMatchObject({ state: 'post', cut: ET('2026-12-24', 13, 0) });
  });
});

describe('bars: RTH only, closed only, 09:30-aligned 5m, nothing invented', () => {
  it('drops pre-market, after-hours, the forming 1m bar and broken rows', () => {
    const bars: M1[] = [m1(D, 9, 29, 1, 1, 1, 1), m1(D, 9, 30, 10, 11, 9, 10.5), m1(D, 9, 31, 10.5, 11, 10, 10.8), m1(D, 16, 0, 1, 1, 1, 1), { t: ET(D, 9, 32), o: NaN, h: 1, l: 1, c: 1, v: 1 }];
    expect(rthBars(bars, D).map((b) => hhmm(b.t))).toEqual(['09:30', '09:31']);
    expect(rthBars(bars, D, ET(D, 9, 31, 59)).map((b) => hhmm(b.t))).toEqual(['09:30']); // 09:31 still forming
  });
  it('a missing 1m bar leaves a 5m bar from the minutes that exist; a fully missing slot is left out; a forming slot is not built', () => {
    const one = [0, 1, 3, 4].map((i) => m1(D, 9, 30 + i, 10 + i, 11 + i, 9 + i, 10.5 + i, 100)); // 09:32 missing
    const later = [m1(D, 9, 40, 20, 21, 19, 20, 100), m1(D, 9, 41, 20, 22, 19, 21, 100)]; // 09:35-09:39 slot empty
    const out = to5m([...one, ...later], D, ET(D, 9, 42));
    expect(out).toHaveLength(1); // 09:40 slot is still forming at 09:42
    expect(out[0]).toMatchObject({ t: ET(D, 9, 30), end: ET(D, 9, 35), o: 10, h: 15, l: 9, c: 14.5, v: 400, n: 4 });
    expect(to5m([...one, ...later], D, ET(D, 9, 45)).map((b) => hhmm(b.t))).toEqual(['09:30', '09:40']);
  });
});

describe('check 1: VWAP', () => {
  it('Σ(TP x V) / Σ V with TP = (H + L + C) / 3; a flat bar (H = L) has TP = its price', () => {
    const bars = [m1(D, 9, 30, 10, 12, 9, 11, 100), m1(D, 9, 31, 11, 11, 11, 11, 300)];
    expect(vwap(bars)).toBeCloseTo(((32 / 3) * 100 + 11 * 300) / 400, 12);
  });
  it('Σ V = 0 gives null, never NaN; the check reads "No volume"', () => {
    expect(vwap([m1(D, 9, 30, 10, 12, 9, 11, 0)])).toBeNull();
    expect(checkVwap(10, null)).toMatchObject({ dir: null, text: 'No volume' });
  });
  it('bullish above +0.05 %, bearish below -0.05 %, neutral between', () => {
    expect(checkVwap(100.04, 100).dir).toBe('neutral');
    expect(checkVwap(100.06, 100).dir).toBe('bull');
    expect(checkVwap(99.94, 100).dir).toBe('bear');
  });
});

describe('check 2: volume profile, POC and the 70 % value area', () => {
  const at = (p: number, v: number, k = 0) => ({ t: ET(D, 9, 30) + k * 60000, o: p, h: p, l: p, c: p, v });
  const frame = [at(100, 0, 0), at(102.8, 0, 1)]; // session 100-102.8: 28 rows of 0.10
  const rowMid = (r: number) => 100.05 + 0.1 * r;
  it('28 equal rows; each bar spreads its volume evenly over the rows it touches', () => {
    const pf = profile([...frame, { t: ET(D, 9, 32), o: 100.05, h: 100.35, l: 100.05, c: 100.35, v: 400 }], null)!;
    expect(pf.rows).toHaveLength(28);
    expect(pf.step).toBeCloseTo(0.1, 12);
    expect(pf.rows.slice(0, 4)).toEqual([100, 100, 100, 100]);
  });
  it('a flat bar (H = L) lands in exactly one row', () => {
    const pf = profile([...frame, at(rowMid(7), 500, 2)], null)!;
    expect(pf.rows.filter((v) => v > 0)).toEqual([500]);
    expect(pf.poc).toBe(7);
  });
  it('value area grows one row at a time from the POC, busier side first', () => {
    const vols: Record<number, number> = { 11: 300, 12: 200, 10: 100, 9: 200, 13: 50, 8: 150 };
    const pf = profile([...frame, ...Object.entries(vols).map(([r, v], i) => at(rowMid(+r), v, i + 2))], null)!;
    expect(pf.poc).toBe(11);
    expect(pf.pocPrice).toBeCloseTo(101.15, 9);
    expect([pf.vaLo, pf.vaHi]).toEqual([9, 12]); // 300 -> +12 (200 vs 100) -> +10 (100 vs 50) -> +9 (200 vs 50): 800 >= 700
    expect(pf.val).toBeCloseTo(100.9, 9);
    expect(pf.vah).toBeCloseTo(101.3, 9);
  });
  it('value-area ties: closer to the POC, then the upper row', () => {
    const vols: Record<number, number> = { 11: 300, 12: 100, 10: 100, 13: 100, 25: 157 };
    const pf = profile([...frame, ...Object.entries(vols).map(([r, v], i) => at(rowMid(+r), v, i + 2))], null)!;
    // 12 vs 10 tie at equal distance -> upper (12); 13 vs 10 tie -> closer (10); then 13 (100 vs 0): 600 >= 0.7 x 757
    expect([pf.vaLo, pf.vaHi]).toEqual([10, 13]);
  });
  it('POC tie: the row closer to VWAP, then the upper row', () => {
    const A = at(100.05, 500, 0), B = at(102.75, 500, 1);
    const pAB = profile([A, B], vwap([A, B]))!; // VWAP exactly between: equal distance -> upper
    expect(pAB.poc).toBe(27);
    const C = at(100.5, 100, 2);
    const pABC = profile([A, B, C], vwap([A, B, C]))!; // VWAP pulled down: row 0 is closer
    expect(pABC.poc).toBe(0);
  });
  it('flat session (high = low) collapses to one row, POC = VAH = VAL; Σ V = 0 gives null', () => {
    const flat = [at(50, 100, 0), at(50, 200, 1)];
    expect(profile(flat, 50)).toMatchObject({ rows: [300], pocPrice: 50, vah: 50, val: 50 });
    expect(profile([at(50, 0, 0), at(51, 0, 1)], null)).toBeNull();
    expect(checkPoc(50, null)).toMatchObject({ dir: null, text: 'No volume' });
  });
  it('the check: above the POC row bullish, below bearish, inside neutral; value area as context', () => {
    const pf = profile([...frame, at(rowMid(11), 300, 2)], null)!;
    expect(checkPoc(101.18, pf)).toMatchObject({ dir: 'neutral' });
    expect(checkPoc(101.25, pf).dir).toBe('bull');
    expect(checkPoc(101.0, pf).dir).toBe('bear');
    expect(checkPoc(102.5, pf).text).toContain('above value');
  });
});

describe('check 3: volume pressure (est. from 1m bars)', () => {
  it('polarity by close vs open; doji by the prior close, else the prior sign; the opening doji splits 50/50', () => {
    const bars = [
      m1(D, 9, 30, 10, 10.2, 9.9, 10, 100), // opening doji: 50/50, sign 0
      m1(D, 9, 31, 10, 10.5, 10, 10.4, 200), // up: buy
      m1(D, 9, 32, 10.5, 10.6, 10.4, 10.5, 100), // doji, close above the prior close: buy
      m1(D, 9, 33, 10.5, 10.6, 10.4, 10.5, 100), // doji, same close: the prior sign (buy)
      m1(D, 9, 34, 10.5, 10.5, 10.1, 10.2, 300), // down: sell
    ];
    const p = pressure(bars);
    expect(p).toMatchObject({ buy: 450, sell: 350, netDelta: 100 });
    expect(p.buyShare).toBeCloseTo(450 / 800, 12);
  });
  it('a doji opening bar alone: share exactly 50 %, delta 0 (no bias, no divide by zero)', () => {
    expect(pressure([m1(D, 9, 30, 10, 10.1, 9.9, 10, 500)])).toMatchObject({ buyShare: 0.5, netDelta: 0 });
  });
  it('Σ V = 0 gives nulls; thresholds 55 % / 45 % inclusive', () => {
    expect(pressure([m1(D, 9, 30, 10, 11, 9, 10.5, 0)])).toMatchObject({ buyShare: null, netDelta: null });
    expect(checkPressure({ buy: 55, sell: 45, buyShare: 0.55, netDelta: 10 }).dir).toBe('bull');
    expect(checkPressure({ buy: 45, sell: 55, buyShare: 0.45, netDelta: -10 }).dir).toBe('bear');
    expect(checkPressure({ buy: 50, sell: 50, buyShare: 0.5, netDelta: 0 }).dir).toBe('neutral');
  });
});

/** A bullish OB setup: swing high 103 (k2, confirmed at k4); k5 bearish 100.0-101.0; k6-k7 leg up closing 103.4 > 103. */
const BASE: [number, number, number, number][] = [
  [100, 101, 99.5, 100.5], [100.5, 102, 100.2, 101.5], [101.5, 103, 101, 102], [102, 102.5, 101, 101.2], [101.2, 101.8, 100.4, 100.8],
  [100.8, 101.0, 100.0, 100.2], [100.2, 101.8, 100.1, 101.6], [101.6, 103.6, 101.5, 103.4],
];
const bull = (z: Zone[]) => z.filter((x) => x.side === 'bull');
const mirror = (rows: [number, number, number, number][]) => rows.map(([o, h, l, c]) => [200 - o, 200 - l, 200 - h, 200 - c] as [number, number, number, number]);

describe('closed-bar 5m order blocks (one-way states)', () => {
  it('forms on the last opposite candle before a >= 2x leg with a break of structure; confirmedAt = the confirming bar close', () => {
    const bars = series(D, BASE);
    const z = bull(orderBlocks(bars).zones);
    expect(z).toHaveLength(1);
    expect(z[0]).toMatchObject({ low: 100.0, high: 101.0, obT: bars[5].t, confirmedAt: bars[7].end, state: 'untested' });
  });
  it('untested -> held (range enters, close not past the far edge) -> broken (close strictly past); a wick alone never breaks', () => {
    const rows = [...BASE, [103.4, 103.8, 102.5, 103.0], [103.0, 103.1, 100.6, 101.4], [101.4, 101.6, 99.0, 100.3], [100.3, 100.4, 99.2, 99.8]] as [number, number, number, number][];
    const bars = series(D, rows);
    const states = rows.map((_, n) => bull(orderBlocks(bars.slice(0, n + 1)).zones)[0]?.state ?? '-');
    expect(states).toEqual(['-', '-', '-', '-', '-', '-', '-', 'untested', 'untested', 'held', 'held', 'broken']);
    const z = bull(orderBlocks(bars).zones)[0];
    expect([z.heldAt, z.brokenAt, z.direct]).toEqual([bars[9].end, bars[11].end, false]);
    expect(obCounts(orderBlocks(bars).zones, rthOpenMs(D), Infinity)).toEqual({ held: 1, broken: 1 });
  });
  it('a close exactly on the far edge is not a break (strictly past)', () => {
    const bars = series(D, [...BASE, [103.4, 103.5, 99.5, 100.0]]);
    expect(bull(orderBlocks(bars).zones)[0].state).toBe('held');
  });
  it('guard 4: untested -> broken in one step when the first touching bar closes past the far edge; held is not counted', () => {
    const bars = series(D, [...BASE, [103.0, 103.1, 99.0, 99.5]]);
    const zs = orderBlocks(bars).zones;
    expect(bull(zs)[0]).toMatchObject({ state: 'broken', heldAt: null, direct: true });
    expect(obCounts(zs, rthOpenMs(D), Infinity)).toEqual({ held: 0, broken: 1 });
  });
  it('a gap straight through the zone (no overlap) still breaks it', () => {
    const bars = series(D, [...BASE, [99, 99.5, 98.5, 99.2]]);
    expect(bull(orderBlocks(bars).zones)[0].state).toBe('broken');
  });
  it('guard 3: H = L and doji candles never become order blocks (a zero range never satisfies 2x)', () => {
    const doji = BASE.map((r, i) => (i === 5 ? [100.5, 100.5, 100.5, 100.5] : r)) as [number, number, number, number][];
    expect(bull(orderBlocks(series(D, doji)).zones).some((z) => z.obT === series(D, doji)[5].t)).toBe(false);
    const bk = newBook(); // malformed "bearish" bar with H = L (bad data) is skipped too
    const bad = series(D, BASE.map((r, i) => (i === 5 ? [101, 100.5, 100.5, 100] : r)) as [number, number, number, number][]);
    for (const b of bad) stepBook(bk, b);
    expect(bk.zones.filter((z) => z.obT === bad[5].t)).toHaveLength(0);
  });
  it('needs the full 2.0x displacement', () => {
    const wide = BASE.map((r, i) => (i === 5 ? [100.8, 101.8, 99.6, 100.2] : r)) as [number, number, number, number][]; // range 2.2: needs 4.4
    expect(bull(orderBlocks(series(D, wide)).zones)).toHaveLength(0);
  });
  it('needs a break of structure; the leg may take up to 3 bars, not more', () => {
    const noBos = [...BASE.slice(0, 7), [101.6, 103.0, 101.5, 102.9]] as [number, number, number, number][];
    expect(bull(orderBlocks(series(D, noBos)).zones)).toHaveLength(0);
    const third = [...noBos, [102.9, 103.6, 102.8, 103.5]] as [number, number, number, number][]; // bar k+3 closes past 103
    const z = bull(orderBlocks(series(D, third)).zones);
    expect(z).toHaveLength(1);
    expect(z[0].confirmedAt).toBe(series(D, third)[8].end);
    const fourth = [...noBos, [102.9, 103.0, 102.8, 102.95], [102.95, 103.6, 102.9, 103.5]] as [number, number, number, number][]; // k+4: too late
    expect(bull(orderBlocks(series(D, fourth)).zones)).toHaveLength(0);
  });
  it('the OB candle and the confirming bar are in the same session', () => {
    const prev = series(PD, BASE.slice(0, 6), 72); // ends with the bearish candle at 15:30-15:55 of the prior session
    const next = series(D, BASE.slice(6));
    expect(bull(orderBlocks([...prev, ...next]).zones)).toHaveLength(0);
  });
  it('bearish OBs mirror the rule', () => {
    const zs = orderBlocks(series(D, mirror(BASE))).zones;
    expect(zs.filter((z) => z.side === 'bear')).toEqual([expect.objectContaining({ low: 99.0, high: 100.0, state: 'untested' })]);
  });
  it('distance %: bullish (price - zoneHigh) / price, bearish (zoneLow - price) / price, 0 inside', () => {
    expect(distancePct({ side: 'bull', low: 99, high: 100 }, 101)).toBeCloseTo((1 / 101) * 100, 12);
    expect(distancePct({ side: 'bear', low: 102, high: 103 }, 101)).toBeCloseTo((1 / 101) * 100, 12);
    expect(distancePct({ side: 'bull', low: 99, high: 100 }, 99.5)).toBe(0);
  });
});

describe('descriptive score (not a signal) and guard 6', () => {
  const zone = (side: 'bull' | 'bear', low: number, high: number, state: Zone['state'] = 'untested'): Zone => ({ id: `${side}-${low}`, side, low, high, obT: 0, obSession: D, confirmedAt: 0, state, heldAt: null, brokenAt: null, direct: false });
  const chk = (dir: any) => [checkVwap(100, 100), checkVwap(100, 100), checkVwap(100, 100)].map((c) => ({ ...c, dir }));
  it('25 per aligned check + 15 for an untested / held OB + up to 10 scaled over 0-1.5 %', () => {
    expect(sideScore('bull', chk('bull'), [zone('bull', 99, 100.75)], 100.75).total).toBeCloseTo(100, 12);
    const s = sideScore('bull', chk('bull'), [zone('bull', 99, 100, 'held')], 100.75);
    expect(s.proximity).toBeCloseTo(10 * (1 - ((0.75 / 100.75) * 100) / 1.5), 12);
    expect(s.total).toBeCloseTo(90 + s.proximity, 12);
    expect(sideScore('bull', chk('bull'), [zone('bull', 90, 95)], 100).total).toBe(90); // over 1.5 % away: no proximity points
    expect(sideScore('bull', chk('bull'), [zone('bull', 99, 100, 'broken')], 100.5).total).toBe(75); // broken zones score nothing
    expect(sideScore('bear', chk('bull'), [], 100).total).toBe(0);
  });
  it('only the strictly dominant side ranks; a tie is on neither list', () => {
    const a = sideScore('bull', chk('bull'), [], 100), b = sideScore('bear', chk('bear'), [], 100);
    expect(dominant(a, b)).toBeNull();
    expect(dominant(sideScore('bull', chk('bull'), [zone('bull', 99, 100)], 100.2), b)).toBe('bull');
  });
  it('breadth flat band ±0.10 %', () => {
    expect([flatDir(0.0011), flatDir(0.001), flatDir(-0.0011), flatDir(null)]).toEqual(['up', 'flat', 'down', null]);
  });
});

describe('prior close: split-adjusted daily bar first', () => {
  const t = { symbol: 'XYZ', kind: 'stock' as const, etf: 'XLK', adv: 1, rank: 1 };
  const s = flowSession(ET(D, 16, 5));
  const bars = [...walk1m(PD, 400, 1), ...walk1m(D, 101, 2)]; // the prior session's 1m closes are pre-split (~4x)
  it('the gap uses the split-adjusted daily close from lq_daily_bars, not the raw last 1m close', () => {
    const a = analyze(t, { bars, ok: true }, s, 100);
    expect(a.prevCloseSource).toBe('daily bar');
    expect(a.gapPct).toBeCloseTo((101 - 100) / 100, 12);
  });
  it('without a daily bar it falls back to the last 1m close, labelled approx.', () => {
    const a = analyze(t, { bars, ok: true }, s, undefined);
    expect(a.prevCloseSource).toBe('last 1m bar (approx.)');
  });
});

describe('guard 2: the frozen 50-symbol list', () => {
  const sectors = Object.keys(SECTOR_ETF);
  const mk = (seed: number): Candidate[] => {
    const r = rng(seed);
    const out: Candidate[] = [];
    sectors.forEach((sec, si) => {
      for (let i = 0; i < 6; i++) {
        const dv = 1e6 * (100 - si * 3 - i * 10 + r()); // distinct dollar volumes
        const bars = Array.from({ length: 30 }, (_, k) => ({ d: `2026-11-${String(k + 1).padStart(2, '0')}`, c: 100, v: dv / 100 }));
        bars.push({ d: '2026-12-21', c: 100, v: 1e12 }); // after the anchor date: ignored
        out.push({ symbol: `${SECTOR_ETF[sec]}_${i}`, sector: sec, bars });
      }
    });
    out.push({ symbol: 'NOSEC', sector: null, bars: out[0].bars }, { symbol: 'MISC', sector: 'Miscellaneous', bars: out[0].bars });
    out.push({ symbol: 'SHORT', sector: 'Technology', bars: out[0].bars.slice(0, 10) });
    return out;
  };
  it('11 sector ETFs + SPY + QQQ + 37 leaders = exactly 50; 3 per sector, then the 4 best 4th-placed', () => {
    const u = buildUniverse(mk(7));
    expect(u.size).toBe(50);
    expect(u.symbols.slice(0, 13).map((s) => s.symbol)).toEqual([...SECTOR_ETFS, 'SPY', 'QQQ']);
    const stocks = u.symbols.filter((s) => s.kind === 'stock');
    expect(stocks).toHaveLength(37);
    const per = SECTOR_ETFS.map((e) => stocks.filter((s) => s.etf === e).length);
    expect(per.every((n) => n === 3 || n === 4)).toBe(true);
    expect(per.filter((n) => n === 4)).toHaveLength(4);
    expect(per.slice(0, 4)).toEqual([4, 4, 4, 4]); // the highest 4th-placed dollar volumes
    expect(stocks.map((s) => s.symbol)).not.toContain('NOSEC');
    expect(stocks.map((s) => s.symbol)).not.toContain('SHORT');
  });
  it('deterministic: input order never changes the list; bars after the anchor date never count', () => {
    const a = buildUniverse(mk(7)).symbols.map((s) => s.symbol);
    const shuffled = mk(7).reverse();
    expect(buildUniverse(shuffled).symbols.map((s) => s.symbol)).toEqual(a);
    expect(adv20([{ d: '2026-12-21', c: 1, v: 1 }], '2026-12-18')).toBeNull();
  });
});

describe('5m helpers', () => {
  it('b5 fixture is 09:30-aligned', () => {
    const x: B5 = b5(D, 2, 1, 1, 1, 1);
    expect(hhmm(x.t)).toBe('09:40');
    expect(x.end - x.t).toBe(M5_MS);
  });
});
