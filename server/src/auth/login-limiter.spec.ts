import { describe, expect, it } from 'vitest';
import { LoginLimiter } from './login-limiter';

describe('LoginLimiter', () => {
  it('locks a key after 5 failures in 15 minutes and unlocks when the oldest leaves the window', () => {
    let t = 0;
    const L = new LoginLimiter(5, 15 * 60_000, () => t);
    for (let i = 0; i < 4; i++) { L.fail(['ip:1', 'email:a']); t += 1000; }
    expect(L.retryAfter(['ip:1', 'email:a'])).toBe(0);
    L.fail(['ip:1', 'email:a']);
    expect(L.retryAfter(['ip:1'])).toBe(15 * 60_000 - 5000 + 1000);
    t = 15 * 60_000 + 1;
    expect(L.retryAfter(['ip:1', 'email:a'])).toBe(0);
  });
  it('a lock on one email does not lock another address or email; a success clears the email', () => {
    let t = 0;
    const L = new LoginLimiter(2, 60_000, () => t);
    L.fail(['ip:1', 'email:a']); L.fail(['ip:2', 'email:a']);
    expect(L.retryAfter(['ip:3', 'email:a'])).toBeGreaterThan(0);
    expect(L.retryAfter(['ip:3', 'email:b'])).toBe(0);
    L.succeed(['email:a']);
    expect(L.retryAfter(['ip:3', 'email:a'])).toBe(0);
  });
});
