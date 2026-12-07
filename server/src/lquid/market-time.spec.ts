import { describe, it, expect } from 'vitest';
import { lastCompletedSessionDate, isAfterCloseWindow, sessionOf, isSessionDay, healthExpectedSession } from './market-time';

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
  it('job window is session days after 17:00 ET, not weekends or holidays', () => {
    expect(isAfterCloseWindow(new Date('2026-12-02T22:05:00Z'))).toBe(true);
    expect(isAfterCloseWindow(new Date('2026-12-02T20:00:00Z'))).toBe(false);
    expect(isAfterCloseWindow(new Date('2026-12-05T23:00:00Z'))).toBe(false);
    expect(isAfterCloseWindow(new Date('2026-12-25T23:00:00Z'))).toBe(false); // Christmas
  });
  it('holidays walk back to the previous session day', () => {
    expect(isSessionDay('2026-12-25')).toBe(false);
    expect(isSessionDay('2026-12-24')).toBe(true);
    expect(lastCompletedSessionDate(new Date('2026-12-25T23:00:00Z'))).toBe('2026-12-24'); // Christmas 18:00 ET
    expect(healthExpectedSession(new Date('2026-12-25T23:00:00Z'))).toBe('2026-12-24');
  });
});

describe('23/5 session clock (display / scheduling; paper fills stay core)', () => {
  const at = (iso: string) => sessionOf(new Date(iso));
  it('names the four sessions, the 8-9 PM pause, weekends and holidays', () => {
    expect(at('2026-12-07T05:20:00Z').name).toBe('night'); // Mon 12:20 AM ET
    expect(at('2026-12-07T02:30:00Z').name).toBe('night'); // Sun 9:30 PM ET
    expect(at('2026-12-07T02:30:00Z').limitOnly).toBe(true);
    expect(at('2026-12-07T13:20:00Z').name).toBe('pre'); // Mon 8:20 AM ET
    expect(at('2026-12-07T15:00:00Z').name).toBe('core'); // Mon 10:00 AM ET
    expect(at('2026-12-07T15:00:00Z').isCore).toBe(true);
    expect(at('2026-12-07T22:00:00Z').name).toBe('post'); // Mon 5 PM ET
    expect(at('2026-12-08T01:30:00Z').name).toBe('pause'); // Mon 8:30 PM ET
    expect(at('2026-12-08T01:30:00Z').trading).toBe(false);
    expect(at('2026-12-05T17:00:00Z').name).toBe('closed'); // Saturday
    expect(at('2026-12-05T17:00:00Z').label).toBe('Weekend');
    expect(at('2026-12-05T01:30:00Z').name).toBe('pause'); // Fri Dec 4 8:30 PM ET (daily pause, then the week ends)
    expect(at('2026-12-05T02:30:00Z').name).toBe('closed'); // Fri Dec 4 9:30 PM ET, week over
    expect(at('2026-12-25T15:00:00Z').label).toBe('Market holiday');
    expect(at('2026-12-24T19:00:00Z').name).toBe('post'); // early close 1 PM, 2 PM ET
  });
});
