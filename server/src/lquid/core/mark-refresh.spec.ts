import { describe, expect, it } from 'vitest';
import { isLastTick, isTickTime, markDecision, markRefreshEnabled, nextTickAt, nextTickMs, refreshSymbols } from './mark-refresh';
import { etInstant } from './open-fill';
import { Quote } from './provisional';

const iso = (t: number) => new Date(t).toISOString();
const q = (price: number, time: number, symbol = 'AAA'): Quote => ({ symbol, price, high: price, low: price, volume: 1, prevClose: null, time });

describe('nextTickAt: wall-clock 5-minute ET grid, 09:30..16:00 inclusive, weekdays', () => {
  it('EST date (Fri 2026-12-04): 12:22:10 ET -> 12:25 ET; on-grid instant -> the next one', () => {
    const now = etInstant('2026-12-04', 12, 22) + 10e3;
    expect(iso(nextTickAt(now))).toBe('2026-12-04T17:25:00.000Z');
    expect(nextTickMs(now)).toBe(2 * 60e3 + 50e3);
    expect(iso(nextTickAt(etInstant('2026-12-04', 12, 25)))).toBe('2026-12-04T17:30:00.000Z');
  });
  it('EDT date (Wed 2026-07-15): 11:20 CT = 12:20 ET -> 12:25 ET = 16:25Z', () => {
    expect(iso(nextTickAt(etInstant('2026-07-15', 12, 20)))).toBe('2026-07-15T16:25:00.000Z');
    expect(iso(nextTickAt(etInstant('2026-07-15', 6, 0)))).toBe('2026-07-15T13:30:00.000Z');
  });
  it('includes 16:00 ET, nothing from 16:01 to 09:29', () => {
    expect(iso(nextTickAt(etInstant('2026-12-04', 15, 57)))).toBe('2026-12-04T21:00:00.000Z');
    expect(isLastTick(etInstant('2026-12-04', 16, 0))).toBe(true);
    expect(isLastTick(etInstant('2026-12-04', 15, 55))).toBe(false);
    // Thursday after the close -> Friday 09:30 ET
    expect(iso(nextTickAt(etInstant('2026-12-03', 16, 0)))).toBe('2026-12-04T14:30:00.000Z');
    expect(iso(nextTickAt(etInstant('2026-12-03', 16, 1)))).toBe('2026-12-04T14:30:00.000Z');
    expect(iso(nextTickAt(etInstant('2026-12-04', 9, 29)))).toBe('2026-12-04T14:30:00.000Z');
    // every minute of a day: every slot is on the grid and inside the window
    const seen = new Set<number>();
    for (let t = etInstant('2026-12-04', 0, 0); t < etInstant('2026-12-04', 23, 59); t += 60e3) {
      const n = nextTickAt(t);
      expect(n % 300e3).toBe(0);
      expect(isTickTime(n)).toBe(true);
      expect(n).toBeGreaterThan(t);
      seen.add(n);
    }
    const day = [...seen].filter((n) => n < etInstant('2026-12-05', 0, 0));
    expect(day.length).toBe(79); // 09:30, 09:35, ... 16:00
    expect(iso(day[0])).toBe('2026-12-04T14:30:00.000Z');
    expect(iso(day[day.length - 1])).toBe('2026-12-04T21:00:00.000Z');
  });
  it('no slots on weekends: Friday after 16:00 and all of Saturday/Sunday -> Monday 09:30 ET', () => {
    expect(iso(nextTickAt(etInstant('2026-12-04', 16, 0)))).toBe('2026-12-07T14:30:00.000Z');
    expect(iso(nextTickAt(etInstant('2026-12-05', 12, 0)))).toBe('2026-12-07T14:30:00.000Z');
    expect(iso(nextTickAt(etInstant('2026-12-06', 23, 58)))).toBe('2026-12-07T14:30:00.000Z');
    expect(isTickTime(etInstant('2026-12-05', 12, 0))).toBe(false);
  });
  it('DST-safe across the March switch: Fri 16:00 EST -> Mon 09:30 EDT (13:30Z)', () => {
    expect(iso(nextTickAt(etInstant('2026-03-06', 16, 0)))).toBe('2026-03-09T13:30:00.000Z');
  });
  it('off-grid or out-of-window instants are not slots', () => {
    expect(isTickTime(etInstant('2026-12-04', 12, 21))).toBe(false);
    expect(isTickTime(etInstant('2026-12-04', 12, 20) + 1)).toBe(false);
    expect(isTickTime(etInstant('2026-12-04', 9, 25))).toBe(false);
    expect(isTickTime(etInstant('2026-12-04', 16, 5))).toBe(false);
    expect(isTickTime(etInstant('2026-12-04', 9, 30))).toBe(true);
  });
});

describe('markRefreshEnabled', () => {
  it('default on; off by LQUID_MARKREFRESH=off, NODE_ENV=test, LQUID_SCHEDULER=off', () => {
    expect(markRefreshEnabled({})).toBe(true);
    expect(markRefreshEnabled({ LQUID_MARKREFRESH: 'OFF' })).toBe(false);
    expect(markRefreshEnabled({ NODE_ENV: 'test' })).toBe(false);
    expect(markRefreshEnabled({ LQUID_SCHEDULER: 'off' })).toBe(false);
  });
});

describe('refreshSymbols', () => {
  it('distinct, upper-case', () => expect(refreshSymbols([{ symbol: 'adp' }, { symbol: 'AAA' }, { symbol: 'ADP' }])).toEqual(['AAA', 'ADP']));
});

describe('markDecision', () => {
  const now = etInstant('2026-12-04', 12, 25);
  const fresh = q(101, now - 5e3);
  it('writes mark, markAt (ET date) and markAtTs (quote time) only', () => {
    const d = markDecision({ entryDate: '2026-12-01', markAt: '2026-12-04 10:30' }, fresh, now);
    expect(d).toEqual({ ok: true, set: { mark: 101, markAt: '2026-12-04', markAtTs: new Date(fresh.time) } });
  });
  it('ignores stale (yesterday / holiday) and pre-open quotes', () => {
    expect(markDecision({}, q(101, etInstant('2026-12-03', 16, 0)), now)).toEqual({ ok: false, reason: 'stale quote' });
    expect(markDecision({}, q(101, etInstant('2026-12-04', 9, 29)), now)).toEqual({ ok: false, reason: 'pre-open quote' });
    expect(markDecision({}, q(101, 0), now).ok).toBe(false);
  });
  it('ignores non-finite or non-positive prices and missing quotes', () => {
    for (const px of [NaN, Infinity, 0, -1]) expect(markDecision({}, q(px, fresh.time), now)).toEqual({ ok: false, reason: 'bad price' });
    expect(markDecision({}, undefined, now)).toEqual({ ok: false, reason: 'no quote' });
  });
  it('never regresses a newer markAtTs, a newer hourly mark, or a later daily mark', () => {
    expect(markDecision({ markAtTs: new Date(now) }, fresh, now)).toEqual({ ok: false, reason: 'newer markAtTs' });
    // hourly 11:30 bar ends 12:30 > quote 12:24:55
    expect(markDecision({ markAt: '2026-12-04 11:30' }, fresh, now)).toEqual({ ok: false, reason: 'newer mark' });
    // hourly 10:30 bar ended 11:30 < quote
    expect(markDecision({ markAt: '2026-12-04 10:30' }, fresh, now).ok).toBe(true);
    expect(markDecision({ markAt: '2026-12-05' }, fresh, now)).toEqual({ ok: false, reason: 'newer mark' });
    // same-day date-only (morning open fill / our own earlier refresh) is older
    expect(markDecision({ markAt: '2026-12-04', markAtTs: new Date(now - 300e3) }, fresh, now).ok).toBe(true);
    // a stale markAtTs (the hourly pass overwrote markAt since) still defers to the newer hourly label
    expect(markDecision({ markAt: '2026-12-04 11:30', markAtTs: new Date(now - 3600e3) }, fresh, now).ok).toBe(false);
  });
  it('the 15:30 bar ends at 16:00, so a 16:00 quote is not newer than it but a 15:59 one is not regressed by 14:30', () => {
    const t16 = etInstant('2026-12-04', 16, 0);
    expect(markDecision({ markAt: '2026-12-04 15:30' }, q(1, t16), t16).ok).toBe(true);
    expect(markDecision({ markAt: '2026-12-04 15:30' }, q(1, t16 - 60e3), t16).ok).toBe(false);
  });
  it('skips a position entered after the quote', () => {
    expect(markDecision({ entryDate: '2026-12-04 12:30' }, fresh, now)).toEqual({ ok: false, reason: 'entered after quote' });
    expect(markDecision({ entryDate: '2026-12-05' }, fresh, now).ok).toBe(false);
  });
  it('rejects a quote more than 25% away from the current mark (else lastClose); 25% exact is allowed', () => {
    expect(markDecision({ mark: 100 }, q(126, fresh.time), now)).toEqual({ ok: false, reason: 'outlier quote' });
    expect(markDecision({ mark: 100 }, q(74, fresh.time), now)).toEqual({ ok: false, reason: 'outlier quote' });
    expect(markDecision({ mark: 100 }, q(125, fresh.time), now).ok).toBe(true);
    expect(markDecision({ mark: 100 }, q(75, fresh.time), now).ok).toBe(true);
    // lastClose when mark is missing; mark wins over a stale lastClose
    expect(markDecision({ lastClose: 100 }, q(140, fresh.time), now)).toEqual({ ok: false, reason: 'outlier quote' });
    expect(markDecision({ mark: 100, lastClose: 200 }, q(110, fresh.time), now).ok).toBe(true);
    expect(markDecision({ mark: 0, lastClose: 100 }, q(140, fresh.time), now).ok).toBe(false);
    // no reference: cannot detect a bad print, so the quote is allowed
    expect(markDecision({}, q(1000, fresh.time), now).ok).toBe(true);
  });
});
