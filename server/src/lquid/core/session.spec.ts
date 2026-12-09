import { describe, it, expect } from 'vitest';
import { ctEpoch, ctParts, readDay, SBar, SESSION_PARAMS, stepLong, windows } from './session';

const DATE = '2026-12-09'; // a Wednesday; CST (UTC-6)
const W = windows(DATE);
const Q = SESSION_PARAMS.barMs;
/** 15-minute bars from 18:00 CT the evening before to 15:00 CT; `px(t)` gives the bar's open, range ±0.5 around open/close. */
function day(px: (t: number, hm: string) => [number, number, number, number], from = W.asiaFrom, to = W.flat): SBar[] {
  const out: SBar[] = [];
  for (let t = from; t < to; t += Q) { const [o, h, l, c] = px(t, ctParts(t).hm); out.push({ t, o, h, l, c }); }
  return out;
}
const flat = (p: number): [number, number, number, number] => [p, p + 0.5, p - 0.5, p];

describe('session_model@1.0.0 clock (US Central, exact)', () => {
  it('windows are 18:00 / 01:00 / 08:30 / 11:00 / 15:00 CT', () => {
    expect(ctParts(W.asiaFrom)).toMatchObject({ date: '2026-12-08', hm: '18:00' });
    expect(ctParts(W.asiaTo).hm).toBe('01:00');
    expect(ctParts(W.lonFrom).hm).toBe('01:00');
    expect(ctParts(W.lonTo).hm).toBe('08:30');
    expect(ctParts(W.nyFrom).hm).toBe('08:30');
    expect(ctParts(W.triggerBy).hm).toBe('11:00');
    expect(ctParts(W.flat).hm).toBe('15:00');
    expect(W.nyFrom).toBe(Date.UTC(2026, 11, 9, 14, 30)); // CST: 08:30 CT = 14:30 UTC
    expect(ctEpoch('2026-07-01', '08:30')).toBe(Date.UTC(2026, 6, 1, 13, 30)); // CDT: UTC-5
  });
  it('rules are frozen as written', () => {
    expect(SESSION_PARAMS).toMatchObject({ instruments: ['ES=F', 'NQ=F'], minRewardRisk: 1, costPerSide: 0.0005, riskPerTrade: 0.005 });
    expect(Object.isFrozen(SESSION_PARAMS)).toBe(true);
  });
});

describe('session_model@1.0.0 signal', () => {
  // Asia range 4990–5010 (hi/lo from bar extremes); London dips to 4985 (sweeps the Asia low) and comes back; NY reclaims then rises
  const asia = (t: number): [number, number, number, number] => (t === W.asiaFrom + 4 * Q ? [5009.5, 5010, 5009, 5009.5] : t === W.asiaFrom + 8 * Q ? [4991, 4991.5, 4990, 4991] : flat(5000));
  const base = (ny: (t: number) => [number, number, number, number], lon?: (t: number) => [number, number, number, number]) =>
    day((t) => {
      if (t < W.asiaTo) return asia(t);
      if (t < W.lonTo) return lon ? lon(t) : t === W.lonFrom + 6 * Q ? [4986, 4987, 4985, 4986] : flat(4988);
      return ny(t);
    });
  // two bars still under 4990, then the 09:00 bar closes at 4993 (back inside the range), then drifts up
  const nyUp = (t: number): [number, number, number, number] => (t < W.nyFrom + 2 * Q ? flat(4988) : t === W.nyFrom + 2 * Q ? [4988, 4994, 4988, 4993] : flat(4992));
  it('long: London sweeps the Asia low, NY closes back above it → entry at the next open, stop = sweep low, target = Asia high', () => {
    const bars = base(nyUp);
    const r = readDay(bars, DATE, W.flat);
    expect(r.asia).toMatchObject({ hi: 5010, lo: 4990 });
    expect(r.london).toMatchObject({ lo: 4985 });
    expect(r.sweep).toBe('low');
    expect(r.status).toBe('signal');
    expect(r.side).toBe('long');
    expect(r.reclaim).toBe(4990);
    expect(ctParts(r.triggerT!).hm).toBe('09:00');
    expect(ctParts(r.entryT!).hm).toBe('09:15');
    expect(r.entry).toBeCloseTo(4992 * 1.0005, 6);
    expect(r.stop).toBe(4985);
    expect(r.target).toBe(5010);
    expect(r.rewardRisk).toBeCloseTo((5010 - r.entry!) / (r.entry! - 4985), 6);
    expect(r.rewardRisk!).toBeGreaterThan(1);
  });
  it('does not use bars that had not closed yet (no look-ahead)', () => {
    const bars = base(nyUp);
    expect(readDay(bars, DATE, W.nyFrom - 1).status).toBe('waiting');
    expect(readDay(bars, DATE, W.nyFrom + 2 * Q + 60e3).status).toBe('watching'); // the 09:00 bar has not closed
    // the 09:00 bar closed but the 09:15 bar is not in the data yet: no entry price, nothing invented
    const cut = bars.filter((b) => b.t <= W.nyFrom + 2 * Q);
    expect(readDay(cut, DATE, W.nyFrom + 3 * Q).status).toBe('entry-pending');
    expect(readDay(bars, DATE, W.nyFrom + 3 * Q).status).toBe('signal');
  });
  it('mirror short: London sweeps the Asia high, NY closes back below it → recorded with side short', () => {
    const bars = day((t) => {
      if (t < W.asiaTo) return asia(t);
      if (t < W.lonTo) return t === W.lonFrom + 6 * Q ? [5014, 5015, 5013, 5014] : flat(5012);
      return t < W.nyFrom + 2 * Q ? flat(5012) : t === W.nyFrom + 2 * Q ? [5012, 5012, 5006, 5007] : flat(5008);
    });
    const r = readDay(bars, DATE, W.flat);
    expect(r).toMatchObject({ status: 'signal', side: 'short', sweep: 'high', stop: 5015, target: 4990, reclaim: 5010 });
  });
  it('no trade: no sweep, both sides swept, invalidated, no trigger, 11:00 cut-off, bad reward, thin data', () => {
    expect(readDay(base(nyUp, () => flat(5000)), DATE, W.flat).status).toBe('no-sweep');
    expect(readDay(base(nyUp, (t) => (t === W.lonFrom + 2 * Q ? [5012, 5013, 5011, 5012] : t === W.lonFrom + 6 * Q ? [4986, 4987, 4985, 4986] : flat(4988))), DATE, W.flat).status).toBe('both-swept');
    expect(readDay(base((t) => (t === W.nyFrom ? [4988, 4989, 4984, 4985] : flat(4985))), DATE, W.flat).status).toBe('invalidated'); // trades under the sweep low first
    expect(readDay(base(() => flat(4988)), DATE, W.flat).status).toBe('no-trigger'); // never closes back above the Asia low
    // the reclaim bar must also CLOSE by 11:00 CT: a bar starting 10:45 is the last allowed; one starting 11:00 is too late
    expect(readDay(base((t) => (t < W.triggerBy ? flat(4988) : [4988, 4995, 4988, 4994])), DATE, W.flat).status).toBe('no-trigger');
    expect(readDay(base((t) => (t < W.triggerBy - Q ? flat(4988) : t === W.triggerBy - Q ? [4988, 4995, 4988, 4994] : flat(4992))), DATE, W.flat).status).toBe('signal');
    // reclaim, but the next open is already above the target: no reward left
    expect(readDay(base((t) => (t < W.nyFrom + 2 * Q ? flat(4988) : t === W.nyFrom + 2 * Q ? [4988, 4994, 4988, 4993] : flat(5011))), DATE, W.flat).status).toBe('bad-reward');
    // reclaim, but the sweep went so deep that reward to risk is under 1:1 (stop 4960, entry ~4993, target 5010)
    expect(readDay(base(nyUp, (t) => (t === W.lonFrom + 6 * Q ? [4962, 4963, 4960, 4962] : flat(4988))), DATE, W.flat).status).toBe('bad-reward');
    expect(readDay(day(() => flat(5000), W.lonFrom + 10 * Q), DATE, W.flat).status).toBe('no-data');
  });
});

describe('session_model@1.0.0 exits', () => {
  const pos = { entryT: W.nyFrom + 3 * Q, stop: 4985, target: 5010 };
  const mk = (f: (k: number) => [number, number, number, number]) => day((t) => f((t - pos.entryT) / Q), pos.entryT);
  it('target, stop (stop wins a both-touch), gap fills at the open, and flat at 15:00 CT', () => {
    expect(stepLong(pos, mk((k) => (k === 2 ? [5006, 5011, 5005, 5009] : flat(5005))), DATE)).toMatchObject({ reason: 'target', price: 5010 * 0.9995 });
    expect(stepLong(pos, mk((k) => (k === 3 ? [5006, 5012, 4980, 5000] : flat(5005))), DATE)).toMatchObject({ reason: 'stop', price: 4985 * 0.9995 });
    expect(stepLong(pos, mk((k) => (k === 1 ? [4980, 4982, 4978, 4981] : flat(5005))), DATE)).toMatchObject({ reason: 'stop', price: 4980 * 0.9995 }); // gapped through the stop
    expect(stepLong(pos, mk((k) => (k === 1 ? [5015, 5016, 5014, 5015] : flat(5005))), DATE)).toMatchObject({ reason: 'target', price: 5015 * 0.9995 });
    const f = stepLong(pos, mk(() => flat(5005)), DATE)!;
    expect(f.reason).toBe('flat');
    expect(ctParts(f.t).hm).toBe('14:45');
    expect(f.price).toBeCloseTo(5005 * 0.9995, 6);
    // incremental: bars up to and including afterT are skipped
    const bars = mk((k) => (k === 5 ? [5006, 5011, 5005, 5009] : flat(5005)));
    expect(stepLong(pos, bars, DATE, pos.entryT + 5 * Q)).toMatchObject({ reason: 'flat' }); // the target bar was already processed: not hit again
    expect(stepLong(pos, bars.slice(0, 4), DATE)).toBeNull(); // not enough bars yet: still open
  });
});

import { sizeSession, SESSION_V1 } from './session-config';
import { Holding } from './portfolio';
describe('session_model@1.0.0 sizing through the shared portfolio caps', () => {
  const book = (holdings: Holding[] = [], cash = 10000) => ({ equity: cash + holdings.reduce((a, h) => a + h.value, 0), cash, holdings, paused: false });
  it('5% per trade binds on a clean book: $500 of ES as a fraction of a unit', () => {
    const z = sizeSession(book(), 'ES=F', 7000, 6980);
    expect(z.binding).toBe('position cap');
    expect(z.dollars).toBeGreaterThan(499);
    expect(z.dollars).toBeLessThanOrEqual(500);
    expect(z.units).toBeCloseTo(500 / 7000, 3);
  });
  it('20% per strategy: a full sleeve leaves no room; a paused book trades nothing', () => {
    const full: Holding[] = [1, 2, 3, 4].map((k) => ({ sleeve: 'session_model', symbol: 'X' + k, cost: 500, value: 500, risk: 5, intraday: false }));
    expect(sizeSession(book(full, 8000), 'ES=F', 7000, 6980).skip).toMatch(/sleeve full/);
    expect(sizeSession({ ...book(), paused: true }, 'ES=F', 7000, 6980).skip).toMatch(/paused/);
  });
  it('config is frozen and says it is long-only paper', () => {
    expect(Object.isFrozen(SESSION_V1)).toBe(true);
    expect(SESSION_V1.version).toBe('1.0.0');
    expect(SESSION_V1.rulesText.entry.join(' ')).toMatch(/18:00/);
  });
});
