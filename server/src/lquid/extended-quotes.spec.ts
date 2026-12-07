import { describe, it, expect } from 'vitest';
import { parseSpark } from './core/provisional';
import { displayQuote } from './extended-quotes';

describe('extended quotes (display only)', () => {
  const spark = {
    spark: {
      result: [{
        symbol: 'SPY',
        response: [{
          meta: {
            symbol: 'SPY',
            regularMarketPrice: 100,
            regularMarketDayHigh: 101,
            regularMarketDayLow: 99,
            regularMarketVolume: 1,
            chartPreviousClose: 98,
            regularMarketTime: 1765100000,
            preMarketPrice: 102,
            preMarketTime: 1765060000,
            postMarketPrice: 97,
            postMarketTime: 1765120000,
          },
        }],
      }],
    },
  };
  it('parseSpark keeps the regular price for fills/marks and attaches pre/post prints', () => {
    const [q] = parseSpark(spark);
    expect(q.price).toBe(100);
    expect(q.time).toBe(1765100000 * 1000);
    expect(q.prevClose).toBe(98);
    expect(q.prePrice).toBe(102);
    expect(q.preTime).toBe(1765060000 * 1000);
    expect(q.postPrice).toBe(97);
    expect(q.postTime).toBe(1765120000 * 1000);
  });
  it('displayQuote uses the extended print in pre/post/night and the regular print in core', () => {
    const [q] = parseSpark(spark);
    expect(displayQuote(q, 'core')?.price).toBe(100);
    expect(displayQuote(q, 'core')?.kind).toBe('regular');
    expect(displayQuote(q, 'pre')?.price).toBe(102);
    expect(displayQuote(q, 'pre')?.kind).toBe('pre');
    expect(displayQuote(q, 'post')?.price).toBe(97);
    expect(displayQuote(q, 'night')?.price).toBe(97);
    expect(displayQuote(q, 'pause')?.price).toBe(100);
  });
});
