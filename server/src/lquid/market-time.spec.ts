import { describe, it, expect } from 'vitest';
import { lastCompletedSessionDate, isAfterCloseWindow } from './market-time';

describe('market time (America/New_York)', () => {
  it('today counts only after 16:30 ET', () => {
    expect(lastCompletedSessionDate(new Date('2026-12-02T21:00:00Z'))).toBe('2026-12-01'); // 16:00 ET Wed
    expect(lastCompletedSessionDate(new Date('2026-12-02T21:31:00Z'))).toBe('2026-12-02'); // 16:31 ET Wed
  });
  it('weekends and Monday morning map to Friday', () => {
    expect(lastCompletedSessionDate(new Date('2026-12-05T18:00:00Z'))).toBe('2026-12-04'); // Sat
    expect(lastCompletedSessionDate(new Date('2026-12-06T18:00:00Z'))).toBe('2026-12-04'); // Sun
    expect(lastCompletedSessionDate(new Date('2026-12-07T14:00:00Z'))).toBe('2026-12-04'); // Mon 9:00 ET
  });
  it('job window is weekdays after 17:00 ET', () => {
    expect(isAfterCloseWindow(new Date('2026-12-02T22:05:00Z'))).toBe(true);
    expect(isAfterCloseWindow(new Date('2026-12-02T20:00:00Z'))).toBe(false);
    expect(isAfterCloseWindow(new Date('2026-12-05T23:00:00Z'))).toBe(false);
  });
});
