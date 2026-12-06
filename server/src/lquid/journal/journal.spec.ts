import { describe, expect, it } from 'vitest';
import { buildMarket, dayFromHourly, extremes, HOURLY_SRC, fieldFor, fngFor, idxAtOrBefore, JOURNAL_SYMBOLS, parseFng, renderMarkdown, Series } from './journal.core';

const sym = (id: string) => JOURNAL_SYMBOLS.find((s) => s.id === id)!;
const ser = (bars: [string, number][]): Series => ({ bars: bars.map(([d, c]) => ({ d, c })), src: 'test', at: '2026-12-05T23:00:00Z' });

describe('market journal core', () => {
  it('finds the last bar at or before a date', () => {
    const b = ser([['2026-12-01', 1], ['2026-12-02', 2], ['2026-12-04', 4]]).bars;
    expect(idxAtOrBefore(b, '2026-12-03')).toBe(1);
    expect(idxAtOrBefore(b, '2026-11-30')).toBe(-1);
    expect(idxAtOrBefore(b, '2026-12-09')).toBe(2);
  });
  it('a session day gets close and move; a weekend carries the Friday close as market-closed with no move', () => {
    const s = ser([['2026-12-03', 100], ['2026-12-04', 102]]);
    const fri = fieldFor(sym('SPX'), s, '2026-12-04', '2026-12-06');
    expect(fri).toMatchObject({ v: 102, prev: 100, asOf: '2026-12-04' });
    expect(fri.chg).toBeCloseTo(0.02);
    const sat = fieldFor(sym('SPX'), s, '2026-12-05', '2026-12-06');
    expect(sat).toMatchObject({ v: 102, chg: null, closed: true, asOf: '2026-12-04' });
  });
  it('crypto trades on weekends; a missing crypto day is null with a reason, the running UTC day is partial', () => {
    const s = ser([['2026-12-04', 90000], ['2026-12-05', 91000], ['2026-12-06', 91500]]);
    const done = fieldFor(sym('BTC'), s, '2026-12-05', '2026-12-06');
    expect(done.v).toBe(91000);
    expect(done.partial).toBeFalsy();
    expect(fieldFor(sym('BTC'), s, '2026-12-06', '2026-12-06')).toMatchObject({ v: 91500, partial: true });
    const gap = fieldFor(sym('BTC'), s, '2026-12-08', '2026-12-08');
    expect(gap.v).toBeNull();
    expect(gap.why).toMatch(/no Bitcoin bar/);
  });
  it('no data is null with the source error, never a made-up value', () => {
    const f = fieldFor(sym('DXY'), { bars: [], src: 'yahoo-chart', at: null, err: 'Yahoo HTTP 429' }, '2026-12-05', '2026-12-06');
    expect(f).toMatchObject({ v: null, why: 'Yahoo HTTP 429' });
    expect(fieldFor(sym('DXY'), undefined, '2026-12-05', '2026-12-06').v).toBeNull();
  });
  it('equityOpen follows the S&P 500 bar', () => {
    const series = new Map([['SPX', ser([['2026-12-04', 1]])]]);
    expect(buildMarket('2026-12-04', series, '2026-12-06').equityOpen).toBe(true);
    expect(buildMarket('2026-12-05', series, '2026-12-06').equityOpen).toBe(false);
  });
  it('Fear & Greed: parsed by UTC day; a missing day is null with a reason', () => {
    const m = parseFng({ data: [{ value: '12', value_classification: 'Extreme Fear', timestamp: String(Date.parse('2026-12-05T00:00:00Z') / 1000) }] });
    expect(fngFor(m, '2026-12-05', 'x')).toMatchObject({ v: 12, label: 'Extreme Fear' });
    expect(fngFor(m, '2026-12-04', 'x').v).toBeNull();
    expect(fngFor(null, '2026-12-05', 'x', 'alternative.me HTTP 503').why).toBe('alternative.me HTTP 503');
  });
  it('extremes pick the value and its date, skipping carried and partial fields', () => {
    const docs = [
      { date: '2026-12-01', fng: { v: 30 }, m: { SPX: { v: 100, chg: -0.03 }, VIX: { v: 30 } } },
      { date: '2026-12-02', fng: { v: 10 }, m: { SPX: { v: 103, chg: 0.03 }, VIX: { v: 20 } } },
      { date: '2026-12-05', fng: { v: 20 }, m: { SPX: { v: 103, chg: null, closed: true }, VIX: { v: 99, closed: true } } },
    ];
    const ex = Object.fromEntries(extremes(docs).map((x) => [x.id, x]));
    expect(ex.fng_min).toMatchObject({ v: 10, d: '2026-12-02' });
    expect(ex.spx_dn).toMatchObject({ v: -0.03, d: '2026-12-01' });
    expect(ex.vix_max).toMatchObject({ v: 30, d: '2026-12-01' });
    expect(ex.btc_lo.v).toBeNull();
  });
  it('markdown renders safely: no raw HTML, only http(s) links', () => {
    const h = renderMarkdown('# Title\n\nSome **bold** and *it* <script>alert(1)</script>\n\n- a [x](https://e.com/a)\n- [bad](javascript:alert(1))\n\n> quote');
    expect(h).toContain('<h2>Title</h2>');
    expect(h).toContain('<strong>bold</strong>');
    expect(h).toContain('&lt;script&gt;');
    expect(h).not.toContain('<script>');
    expect(h).toContain('<a href="https://e.com/a" target="_blank" rel="noopener noreferrer nofollow">x</a>');
    expect(h).not.toContain('href="javascript');
    expect(h).toContain('<blockquote>quote</blockquote>');
  });
});

describe('crypto day from hourly bars', () => {
  const p1 = Date.parse('2026-12-05T00:00:00Z') / 1000;
  const mk = (n: number) => ({
    timestamp: [...Array(n).keys()].map((i) => p1 + i * 3600).concat([p1 + 86400]),
    indicators: { quote: [{ open: [...Array(n).keys()].map((i) => 100 + i).concat([1]), high: [...Array(n).keys()].map((i) => 110 + i).concat([999]), low: [...Array(n).keys()].map((i) => 90 - i).concat([0]), close: [...Array(n).keys()].map((i) => 101 + i).concat([5]), volume: [...Array(n).keys()].map(() => 2).concat([7]) }] },
  });
  it('builds o/h/l/c from that UTC day only, labelled', () => {
    const b = dayFromHourly('2026-12-05', mk(24))!;
    expect(b).toEqual({ d: '2026-12-05', o: 100, h: 133, l: 67, c: 124, v: 48, src: HOURLY_SRC });
    const f = fieldFor(JOURNAL_SYMBOLS.find((s) => s.id === 'BTC')!, { bars: [{ d: '2026-12-04', c: 100 }, b], src: 'yahoo-chart', at: null }, '2026-12-05', '2026-12-06');
    expect(f).toMatchObject({ v: 124, src: HOURLY_SRC, asOf: '2026-12-05' });
    expect(f.chg).toBeCloseTo(0.24);
  });
  it('refuses a thin day instead of guessing', () => {
    expect(dayFromHourly('2026-12-05', mk(19))).toBeNull();
    expect(dayFromHourly('2026-12-05', null)).toBeNull();
  });
});
