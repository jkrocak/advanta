import { describe, it, expect, vi } from 'vitest';
import {
  parseRetryAfterMs,
  retryDelayMs,
  withBackoff,
  isRateLimited,
  formatSourceStatus,
  GOOGLE_BACKOFF_BASE_MS,
  GOOGLE_BACKOFF_MAX_MS,
  RETRY_AFTER_CAP_MS,
  pickStaleForTopup,
  GOOGLE_TOPUP_MIN_AGE_MS,
  SourcePause,
  YAHOO_TOPUP_PER_TICK,
  YAHOO_TOPUP_MIN_AGE_MS,
  YAHOO_NIGHTLY_FRESH_MS,
} from './news-backoff';

describe('parseRetryAfterMs', () => {
  it('reads delta-seconds', () => {
    expect(parseRetryAfterMs('5')).toBe(5000);
    expect(parseRetryAfterMs(7)).toBe(7000);
    expect(parseRetryAfterMs('1.5')).toBe(1500);
  });
  it('reads an HTTP-date relative to now', () => {
    const now = Date.parse('2026-12-05T13:00:00Z');
    expect(parseRetryAfterMs('Sat, 05 Dec 2026 13:00:12 GMT', now)).toBe(12000);
  });
  it('returns null for missing or invalid values', () => {
    expect(parseRetryAfterMs(null)).toBeNull();
    expect(parseRetryAfterMs(undefined)).toBeNull();
    expect(parseRetryAfterMs('')).toBeNull();
    expect(parseRetryAfterMs('nope')).toBeNull();
  });
});

describe('retryDelayMs', () => {
  const mid = () => 0.5; // 0.75 + 0.5*0.5 = 1, so delay == exp
  it('uses exponential backoff when Retry-After is absent', () => {
    expect(retryDelayMs({ attempt: 0, random: mid })).toBe(GOOGLE_BACKOFF_BASE_MS);
    expect(retryDelayMs({ attempt: 1, random: mid })).toBe(GOOGLE_BACKOFF_BASE_MS * 2);
    expect(retryDelayMs({ attempt: 2, random: mid })).toBe(GOOGLE_BACKOFF_BASE_MS * 4);
  });
  it('caps exponential delay at maxMs', () => {
    expect(retryDelayMs({ attempt: 10, random: mid })).toBe(GOOGLE_BACKOFF_MAX_MS);
  });
  it('applies jitter around the exponential value', () => {
    const low = retryDelayMs({ attempt: 0, random: () => 0 });
    const high = retryDelayMs({ attempt: 0, random: () => 1 });
    expect(low).toBe(Math.round(GOOGLE_BACKOFF_BASE_MS * 0.75));
    expect(high).toBe(Math.round(GOOGLE_BACKOFF_BASE_MS * 1.25));
  });
  it('honors Retry-After seconds over the exponential value', () => {
    expect(retryDelayMs({ attempt: 0, retryAfterHeader: '12', random: mid })).toBe(12000);
  });
  it('caps Retry-After', () => {
    expect(retryDelayMs({ attempt: 0, retryAfterHeader: '999' })).toBe(RETRY_AFTER_CAP_MS);
  });
  it('falls back to exponential when Retry-After is invalid', () => {
    expect(retryDelayMs({ attempt: 1, retryAfterHeader: 'nope', random: mid })).toBe(GOOGLE_BACKOFF_BASE_MS * 2);
  });
});

describe('isRateLimited', () => {
  it('is only HTTP 429', () => {
    expect(isRateLimited(429)).toBe(true);
    expect(isRateLimited(403)).toBe(false);
    expect(isRateLimited(401)).toBe(false);
    expect(isRateLimited(500)).toBe(false);
    expect(isRateLimited(undefined)).toBe(false);
  });
});

describe('withBackoff', () => {
  const err = (status: number, retryAfter?: string) => {
    const e: any = new Error(`HTTP ${status}`);
    e.response = { status, headers: retryAfter != null ? { 'retry-after': retryAfter } : {} };
    return e;
  };

  it('returns on the first success and reports zero retries', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    const sleep = vi.fn();
    const r = await withBackoff(fn, { sleep });
    expect(r).toEqual({ value: 'ok', retries: 0 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries 429 with exponential delay, then returns', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(err(429))
      .mockRejectedValueOnce(err(429))
      .mockResolvedValueOnce(['item']);
    const slept: number[] = [];
    const r = await withBackoff(fn, { sleep: async (ms) => { slept.push(ms); }, random: () => 0.5 });
    expect(r).toEqual({ value: ['item'], retries: 2 });
    expect(fn).toHaveBeenCalledTimes(3);
    expect(slept).toEqual([GOOGLE_BACKOFF_BASE_MS, GOOGLE_BACKOFF_BASE_MS * 2]);
  });

  it('honors Retry-After on a 429', async () => {
    const fn = vi.fn().mockRejectedValueOnce(err(429, '3')).mockResolvedValueOnce('ok');
    const slept: number[] = [];
    await withBackoff(fn, { sleep: async (ms) => { slept.push(ms); } });
    expect(slept).toEqual([3000]);
  });

  it('does not retry a non-429 error', async () => {
    const fn = vi.fn().mockRejectedValue(err(403));
    const sleep = vi.fn();
    await expect(withBackoff(fn, { sleep })).rejects.toThrow('HTTP 403');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('gives up after maxRetries and throws the last 429', async () => {
    const fn = vi.fn().mockRejectedValue(err(429));
    const sleep = vi.fn(async () => {});
    await expect(withBackoff(fn, { maxRetries: 2, sleep, random: () => 0.5 })).rejects.toThrow('HTTP 429');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});

describe('formatSourceStatus', () => {
  it('includes retried-after-429 and fallback counts when present', () => {
    const s = formatSourceStatus({
      status: 'partial',
      at: '2026-12-05T22:10:00.000Z',
      ok: 240,
      failed: 10,
      retried429: 8,
      fallbackUsed: 10,
      lastError: 'HTTP 429',
    });
    expect(s).toBe('partial (2026-12-05T22:10Z: 240 ok, 8 retried after 429, 10 failed, 10 fallback used; last error HTTP 429)');
  });
  it('omits the optional counts when they are zero', () => {
    const s = formatSourceStatus({ status: 'ok', at: '2026-12-05T22:10:00.000Z', ok: 250, failed: 0 });
    expect(s).toBe('ok (2026-12-05T22:10Z: 250 ok, 0 failed)');
  });
});

describe('pickStaleForTopup', () => {
  const now = Date.parse('2026-12-06T17:00:00Z');
  const h = 3600e3;
  it('picks only stocks with Google history, oldest first, up to n', () => {
    const last = new Map([['A', now - 10 * h], ['B', now - 20 * h], ['C', now - 1 * h]]);
    const has = new Set(['A', 'B', 'C', 'D']);
    expect(pickStaleForTopup(['A', 'B', 'C', 'D', 'E'], last, has, now, 2)).toEqual(['D', 'B']);
  });
  it('skips stocks fetched within the minimum age', () => {
    const last = new Map([['A', now - GOOGLE_TOPUP_MIN_AGE_MS + 1], ['B', now - GOOGLE_TOPUP_MIN_AGE_MS]]);
    expect(pickStaleForTopup(['A', 'B'], last, new Set(['A', 'B']), now, 3)).toEqual(['B']);
  });
  it('keeps universe order for ties and handles n <= 0', () => {
    const has = new Set(['X', 'Y', 'Z']);
    expect(pickStaleForTopup(['Z', 'X', 'Y'], new Map(), has, now, 3)).toEqual(['Z', 'X', 'Y']);
    expect(pickStaleForTopup(['Z'], new Map(), has, now, 0)).toEqual([]);
  });
});

describe('SourcePause', () => {
  it('pauses for the next n stocks after an exhausted 429, then probes again', () => {
    const p = new SourcePause(3, 2);
    expect(p.skip(0)).toBe(false);
    expect(p.exhausted(0)).toBe(false);
    expect([1, 2, 3].map((i) => p.skip(i))).toEqual([true, true, true]);
    expect(p.skip(4)).toBe(false);
  });
  it('stops for the rest of the run after more than maxPauses pauses', () => {
    const p = new SourcePause(1, 2);
    p.exhausted(0);
    p.exhausted(2);
    expect(p.stopped).toBe(false);
    expect(p.exhausted(4)).toBe(true);
    expect(p.skip(100)).toBe(true);
  });
  it('a single 429 no longer costs the whole run', () => {
    const p = new SourcePause();
    p.exhausted(0);
    const called = Array.from({ length: 250 }, (_, i) => i).filter((i) => i > 0 && !p.skip(i)).length;
    expect(called).toBe(250 - 1 - 25);
  });
});

describe('Yahoo top-up', () => {
  it('covers the whole universe within a day at 4 per 10-minute tick and stays gentle', () => {
    const perHour = YAHOO_TOPUP_PER_TICK * 6;
    expect(perHour).toBeLessThanOrEqual(30);
    expect(250 / perHour).toBeLessThan(24 - YAHOO_TOPUP_MIN_AGE_MS / 3600e3);
  });
  it('a stock fetched by the top-up is skipped by the nightly until it is stale again', () => {
    expect(YAHOO_NIGHTLY_FRESH_MS).toBeLessThanOrEqual(YAHOO_TOPUP_MIN_AGE_MS);
  });
  it('picks never-fetched stocks first, then the stalest, for any stock (no history needed)', () => {
    const u = ['A', 'B', 'C', 'D'];
    const now = 100 * 3600e3;
    const last = new Map([['A', now - 7 * 3600e3], ['B', now - 1 * 3600e3], ['D', now - 20 * 3600e3]]);
    expect(pickStaleForTopup(u, last, new Set(u), now, 3, YAHOO_TOPUP_MIN_AGE_MS)).toEqual(['C', 'D', 'A']);
  });
});
