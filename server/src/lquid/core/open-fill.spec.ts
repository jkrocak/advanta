import { describe, expect, it } from 'vitest';
import { etInstant, openFillDue, openFillEnabled, openFillPlan, parseFirstMinuteOpen, prevWeekday } from './open-fill';

/** Yahoo chart range=1d interval=1m fixture: bars at the given ET minutes of date d. */
function chart1m(symbol: string, d: string, bars: { hm: [number, number]; o: number | null }[], marketTimeMs?: number) {
  const ts = bars.map((b) => Math.floor(etInstant(d, b.hm[0], b.hm[1]) / 1000));
  return {
    chart: {
      result: [{
        meta: { symbol, regularMarketTime: Math.floor((marketTimeMs ?? etInstant(d, 11, 30)) / 1000), regularMarketPrice: 100 },
        timestamp: ts,
        indicators: { quote: [{ open: bars.map((b) => b.o), high: bars.map((b) => b.o), low: bars.map((b) => b.o), close: bars.map((b) => b.o), volume: bars.map(() => 1000) }] },
      }],
    },
  };
}

const D = '2026-12-04'; // Friday
const NOW = new Date('2026-12-04T16:40:00Z'); // 11:40 ET

describe('open-fill: the live open (first 1m bar at/after 09:30 ET)', () => {
  it('takes the 09:30 bar, never a pre-market bar or the current price', () => {
    const j = chart1m('AAA', D, [{ hm: [9, 29], o: 99 }, { hm: [9, 30], o: 101.5 }, { hm: [9, 31], o: 102 }, { hm: [11, 39], o: 110 }]);
    expect(parseFirstMinuteOpen(j, D, NOW)).toEqual({ ok: true, open: 101.5, t: etInstant(D, 9, 30) });
  });
  it('a missing 09:30 open falls to the next printed minute', () => {
    const j = chart1m('AAA', D, [{ hm: [9, 30], o: null }, { hm: [9, 31], o: 100.25 }]);
    expect(parseFirstMinuteOpen(j, D, NOW)).toMatchObject({ ok: true, open: 100.25 });
  });
  it('stale quote / holiday (quote not from today) gives no open', () => {
    const j = chart1m('AAA', '2026-12-03', [{ hm: [9, 30], o: 100 }], etInstant('2026-12-03', 16, 0));
    expect(parseFirstMinuteOpen(j, D, NOW)).toMatchObject({ ok: false, reason: expect.stringMatching(/not from today/) });
  });
  it('before the first regular-session bar: no open yet', () => {
    const j = chart1m('AAA', D, [{ hm: [9, 20], o: 100 }], etInstant(D, 9, 29));
    expect(parseFirstMinuteOpen(j, D, new Date(etInstant(D, 9, 29)))).toMatchObject({ ok: false, reason: expect.stringMatching(/no 1-minute bar/) });
  });
  it('a different session than now is refused; empty data is refused', () => {
    expect(parseFirstMinuteOpen(chart1m('AAA', D, [{ hm: [9, 30], o: 1 }]), '2026-12-03', NOW).ok).toBe(false);
    expect(parseFirstMinuteOpen({}, D, NOW)).toEqual({ ok: false, reason: 'no chart data' });
  });
  it('ET instants are DST-safe', () => {
    expect(new Date(etInstant(D, 9, 30)).toISOString()).toBe('2026-12-04T14:30:00.000Z');
    expect(new Date(etInstant('2026-07-01', 9, 30)).toISOString()).toBe('2026-07-01T13:30:00.000Z');
  });
});

describe('open-fill: schedule window and switch', () => {
  it('weekdays 09:32 to 10:29 ET only', () => {
    expect(openFillDue(new Date('2026-12-04T14:31:00Z'))).toBeNull(); // 09:31 ET
    expect(openFillDue(new Date('2026-12-04T14:32:00Z'))).toBe(D); // 09:32 ET = 8:32 CT
    expect(openFillDue(new Date('2026-12-04T15:29:00Z'))).toBe(D); // 10:29 ET
    expect(openFillDue(new Date('2026-12-04T15:30:00Z'))).toBeNull(); // 10:30 ET
    expect(openFillDue(new Date('2026-12-05T14:40:00Z'))).toBeNull(); // Saturday
  });
  it('LQUID_OPENFILL=off disables it; default on', () => {
    expect(openFillEnabled({})).toBe(true);
    expect(openFillEnabled({ LQUID_OPENFILL: 'on' })).toBe(true);
    expect(openFillEnabled({ LQUID_OPENFILL: 'off' })).toBe(false);
    expect(openFillEnabled({ LQUID_OPENFILL: 'OFF' })).toBe(false);
  });
});

describe('open-fill: which orders it may fill', () => {
  const ids = ['pullback_rsi2', 'base_breakout'];
  const o = (symbol: string, signalDate = '2026-12-03', extra: any = {}) => ({ symbol, signalDate, status: 'pending', side: 'buy', strategyId: 'pullback_rsi2', ...extra });
  const acct = { lastProcessedDate: '2026-12-03', cash: 9500 };
  it("last night's pending daily buys only", () => {
    const p = openFillPlan(D, acct, [o('A'), o('B', '2026-12-02'), o('C', '2026-12-03', { strategyId: 'range_reversion_1h' }), o('D', '2026-12-03', { status: 'filled' })], ids, 'paper');
    expect(p.ok && p.orders.map((x) => x.symbol)).toEqual(['A']);
  });
  it('refuses anything but paper', () => {
    expect(openFillPlan(D, acct, [o('A')], ids, 'live')).toMatchObject({ ok: false, reason: expect.stringMatching(/only paper/) });
  });
  it('leaves it to the nightly when the nightly is behind, already ran, or on a weekend', () => {
    expect(openFillPlan(D, { lastProcessedDate: '2026-12-02' }, [o('A', '2026-12-02')], ids, 'paper')).toMatchObject({ ok: false, reason: expect.stringMatching(/behind/) });
    expect(openFillPlan(D, { lastProcessedDate: D }, [o('A', D)], ids, 'paper')).toMatchObject({ ok: false, reason: expect.stringMatching(/already processed/) });
    expect(openFillPlan('2026-12-05', { lastProcessedDate: D }, [], ids, 'paper')).toMatchObject({ ok: false });
    expect(openFillPlan(D, acct, [], ids, 'paper')).toMatchObject({ ok: false, reason: expect.stringMatching(/no pending/) });
    expect(openFillPlan(D, null, [], ids, 'paper')).toMatchObject({ ok: false });
  });
  it('Monday fills Friday signals', () => {
    expect(prevWeekday('2026-12-07')).toBe('2026-12-04');
    expect(openFillPlan('2026-12-07', { lastProcessedDate: '2026-12-04' }, [o('A', '2026-12-04')], ids, 'paper').ok).toBe(true);
  });
});

describe("open-fill: session open clock", () => {
  it("09:30 ET on 2026-12-04 is 14:30 UTC (EST)", () => {
    expect(new Date(etInstant("2026-12-04", 9, 30)).toISOString()).toBe("2026-12-04T14:30:00.000Z");
  });
});
