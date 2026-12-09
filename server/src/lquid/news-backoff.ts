/**
 * Google News rate-limit handling for the nightly news pass (plus a pause rule for the other sources, below).
 * Fetching only: no change to vetoes or scoring.
 *
 * Target: 250 symbols in a typical nightly window (~25 min baseline,
 * hard 40 min Google budget so the rest of the daily job still fits
 * inside the 60 min health limit). Concurrency is 1 (sequential).
 */

export const GOOGLE_GAP_MS = 4000;
export const GOOGLE_BATCH_SIZE = 10;
export const GOOGLE_BATCH_PAUSE_MS = 8000;
export const GOOGLE_MAX_RETRIES = 5;
export const GOOGLE_BACKOFF_BASE_MS = 2000;
export const GOOGLE_BACKOFF_MAX_MS = 60_000;
export const RETRY_AFTER_CAP_MS = 120_000;
/** Stop further Google calls (other sources still run) if the Google portion exceeds this. */
export const GOOGLE_BUDGET_MS = 40 * 60_000;
export const CONSECUTIVE_EXHAUST_COOLDOWN_AFTER = 5;
export const CONSECUTIVE_EXHAUST_COOLDOWN_MS = 60_000;

export function isRateLimited(status?: number): boolean {
  return status === 429;
}

/** Parse Retry-After (delta-seconds or HTTP-date). Null if missing or invalid. */
export function parseRetryAfterMs(header: string | number | undefined | null, now = Date.now()): number | null {
  if (header == null || header === '') return null;
  if (typeof header === 'number' && isFinite(header) && header >= 0) return Math.round(header * 1000);
  const s = String(header).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 1000);
  const at = Date.parse(s);
  if (!isFinite(at)) return null;
  return Math.max(0, at - now);
}

/**
 * Delay before a retry. attempt is 0-based (0 = first retry after the initial failure).
 * If Retry-After is present and valid, it is honored (capped). Otherwise exponential
 * backoff with jitter: base * 2^attempt, capped, then multiplied by 0.75–1.25.
 */
export function retryDelayMs(opts: {
  attempt: number;
  retryAfterHeader?: string | number | null;
  baseMs?: number;
  maxMs?: number;
  capMs?: number;
  now?: number;
  random?: () => number;
}): number {
  const cap = opts.capMs ?? RETRY_AFTER_CAP_MS;
  const parsed = parseRetryAfterMs(opts.retryAfterHeader, opts.now);
  if (parsed != null) return Math.min(cap, parsed);
  const base = opts.baseMs ?? GOOGLE_BACKOFF_BASE_MS;
  const max = opts.maxMs ?? GOOGLE_BACKOFF_MAX_MS;
  const exp = Math.min(max, base * 2 ** Math.max(0, opts.attempt));
  const r = opts.random ? opts.random() : Math.random();
  return Math.round(exp * (0.75 + r * 0.5));
}

export function retryAfterHeaderOf(err: any): string | number | null {
  const h = err?.response?.headers;
  if (!h) return null;
  return h['retry-after'] ?? h['Retry-After'] ?? null;
}

export function httpStatusOf(err: any): number | undefined {
  return err?.response?.status;
}

export async function withBackoff<T>(
  fn: () => Promise<T>,
  opts: {
    maxRetries?: number;
    sleep?: (ms: number) => Promise<void>;
    isRetryable?: (err: any) => boolean;
    headerOf?: (err: any) => string | number | null;
    onRetry?: (info: { attempt: number; waitMs: number; error: any }) => void;
    random?: () => number;
    now?: () => number;
  } = {},
): Promise<{ value: T; retries: number }> {
  const maxRetries = opts.maxRetries ?? GOOGLE_MAX_RETRIES;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const isRetryable = opts.isRetryable ?? ((err: any) => isRateLimited(httpStatusOf(err)));
  const headerOf = opts.headerOf ?? retryAfterHeaderOf;
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const value = await fn();
      return { value, retries: attempt };
    } catch (err) {
      lastErr = err;
      if (!isRetryable(err) || attempt === maxRetries) throw err;
      const waitMs = retryDelayMs({
        attempt,
        retryAfterHeader: headerOf(err),
        random: opts.random,
        now: opts.now ? opts.now() : Date.now(),
      });
      opts.onRetry?.({ attempt, waitMs, error: err });
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

/** One-line per-source status for logs and the API. */
export function formatSourceStatus(r: {
  status: string;
  at: Date | string;
  ok: number;
  failed: number;
  retried429?: number;
  fallbackUsed?: number;
  lastError?: string | null;
}): string {
  const at = new Date(r.at).toISOString().slice(0, 16) + 'Z';
  const bits = [`${r.ok} ok`];
  if (r.retried429) bits.push(`${r.retried429} retried after 429`);
  bits.push(`${r.failed} failed`);
  if (r.fallbackUsed) bits.push(`${r.fallbackUsed} fallback used`);
  return `${r.status} (${at}: ${bits.join(', ')}${r.lastError ? `; last error ${r.lastError}` : ''})`;
}

/** Rolling Google top-up (scheduler ticks): refresh a few stocks per tick so the nightly pass is not one 250-call burst. */
export const GOOGLE_TOPUP_PER_TICK = 3;
/** A stock is topped up again only after this long. */
export const GOOGLE_TOPUP_MIN_AGE_MS = 6 * 3600e3;
/** The nightly pass skips Google for a stock topped up within this window (its 3-day query would repeat it). */
export const GOOGLE_NIGHTLY_FRESH_MS = 3 * 3600e3;

/**
 * Pick up to n stocks for a Google top-up: only those with Google history (hasGoogle),
 * last fetched at least minAgeMs ago (never fetched = oldest), oldest first, universe order breaks ties.
 */
export function pickStaleForTopup(
  universe: string[],
  lastAt: Map<string, number>,
  hasGoogle: Set<string>,
  now: number,
  n: number,
  minAgeMs = GOOGLE_TOPUP_MIN_AGE_MS,
): string[] {
  return universe
    .map((s, i) => ({ s, i, t: lastAt.get(s) ?? 0 }))
    .filter((x) => hasGoogle.has(x.s) && now - x.t >= minAgeMs)
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .slice(0, Math.max(0, n))
    .map((x) => x.s);
}

/**
 * Non-Google sources (Nasdaq, SEC, Yahoo, Alpaca) on HTTP 429: retry a couple of times with backoff,
 * then pause that source for the next OTHER_PAUSE_SYMBOLS stocks and probe again, instead of
 * stopping it for the whole run on the first 429 (Dec 7 nightly: one Yahoo 429 on the first stock
 * cost all 250 Yahoo calls). After OTHER_MAX_PAUSES pauses it stops for the rest of the run.
 * Fetching only: no change to vetoes or scoring.
 */
export const OTHER_MAX_RETRIES = 2;
export const OTHER_PAUSE_SYMBOLS = 25;
export const OTHER_MAX_PAUSES = 3;

export class SourcePause {
  private resumeAt = -1;
  pauses = 0;
  stopped = false;
  constructor(private readonly pauseSymbols = OTHER_PAUSE_SYMBOLS, private readonly maxPauses = OTHER_MAX_PAUSES) {}
  /** True if the stock at universe index i should not be called for this source. */
  skip(i: number): boolean {
    return this.stopped || i < this.resumeAt;
  }
  /** Call after a 429 that survived the retries, at universe index i. Returns true if the source is now stopped. */
  exhausted(i: number): boolean {
    this.pauses++;
    if (this.pauses > this.maxPauses) this.stopped = true;
    else this.resumeAt = i + 1 + this.pauseSymbols;
    return this.stopped;
  }
}

/**
 * Rolling Yahoo news top-up (scheduler ticks), Dec 8, 2026. Yahoo news had stored 0 headlines ever: its
 * search endpoint 429s a Chrome-style User-Agent (fixed with YAHOO_UA in news.service.ts). On top of that,
 * Yahoo news is fetched a few stocks per 10-minute tick (about 24 an hour, all 250 in roughly 10.5 hours) so
 * headlines stay fresh during the day and the nightly pass skips Yahoo for a stock fetched within
 * YAHOO_NIGHTLY_FRESH_MS (smaller burst). Fetching only: same query and store; vetoes and scoring unchanged.
 */
export const YAHOO_TOPUP_PER_TICK = 4;
export const YAHOO_TOPUP_MIN_AGE_MS = 6 * 3600e3;
export const YAHOO_NIGHTLY_FRESH_MS = 6 * 3600e3;
/** After a 429 in a top-up tick, Yahoo top-ups wait this long. */
export const YAHOO_TOPUP_COOLDOWN_MS = 30 * 60_000;
