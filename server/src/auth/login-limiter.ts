/**
 * Failed-login limiter (Dec 14, backend review: the app login is public since the site gate was removed on Dec 13).
 * Counts failures per client address and per email in a sliding window; at `max` failures that key is locked until the
 * oldest failure leaves the window. A success clears the email's failures. In memory: a restart resets it (one API process).
 */
export class LoginLimiter {
  private fails = new Map<string, number[]>();
  constructor(private readonly max = 5, private readonly windowMs = 15 * 60_000, private readonly now: () => number = () => Date.now()) {}

  private recent(key: string): number[] {
    const t = this.now() - this.windowMs;
    const xs = (this.fails.get(key) ?? []).filter((x) => x > t);
    if (xs.length) this.fails.set(key, xs);
    else this.fails.delete(key);
    return xs;
  }

  /** Milliseconds until any of these keys may try again (0 = allowed now). */
  retryAfter(keys: string[]): number {
    let wait = 0;
    for (const k of keys) {
      const xs = this.recent(k);
      if (xs.length >= this.max) wait = Math.max(wait, xs[xs.length - this.max] + this.windowMs - this.now());
    }
    return Math.max(0, wait);
  }

  fail(keys: string[]) {
    if (this.fails.size > 20_000) for (const k of [...this.fails.keys()]) this.recent(k); // drop expired keys now and then
    for (const k of keys) this.fails.set(k, [...this.recent(k), this.now()]);
  }

  succeed(keys: string[]) {
    for (const k of keys) this.fails.delete(k);
  }
}
