import { describe, expect, it } from 'vitest';
import { capBinds, capOfReason } from './capbinds';

describe('capBinds (how often the portfolio caps bind, display only)', () => {
  const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07'];
  it('reads the cap from a stored skip reason', () => {
    expect(capOfReason('open risk cap (4% of equity to stops)')).toBe('open risk cap');
    expect(capOfReason('sleeve full (20% of equity per strategy)')).toBe('sleeve full');
    expect(capOfReason('position cap (5% per trade) allows less than 1 share')).toBe('position cap');
    expect(capOfReason('risk budget allows less than 1 share')).toBeNull();
    expect(capOfReason(undefined)).toBeNull();
  });
  it('counts skips (blocked) and cut fills (trimmed) per cap over the last n sessions, open risk first', () => {
    const skipped = [
      { day: '2026-12-07', symbol: 'AAPL', statusReason: 'open risk cap (4% of equity to stops)' },
      { day: '2026-12-07', symbol: 'ICE', statusReason: 'sleeve full (20% of equity per strategy)' },
      { day: '2026-12-03', symbol: 'WM', statusReason: 'sleeve full (20% of equity per strategy)' },
      { day: '2026-11-30', symbol: 'OLD', statusReason: 'sleeve full (20% of equity per strategy)' },
    ];
    const positions = [
      { entryDate: '2026-12-07', symbol: 'DOCU', sizing: { binding: 'open risk cap' } },
      { entryDate: '2026-12-04 13:30', symbol: 'NVDA', sizing: { binding: 'position cap' } },
      { entryDate: '2026-12-04', symbol: 'GILD', sizing: { binding: 'risk per trade' } },
      { entryDate: '2026-12-04', symbol: 'X' },
    ];
    const c = capBinds(skipped, positions, days);
    expect(c).toMatchObject({ sessions: 5, from: '2026-12-01', to: '2026-12-07' });
    expect(c.rows.map((r) => [r.cap, r.blocked, r.trimmed])).toEqual([['open risk cap', 1, 1], ['sleeve full', 2, 0], ['position cap', 0, 1]]);
    expect(c.rows[0].names).toEqual(['AAPL skipped', 'DOCU trimmed']);
  });
  it('is empty and quiet with no sessions', () => {
    expect(capBinds([{ day: '2026-12-07', statusReason: 'sleeve full' }], [], [])).toEqual({ sessions: 0, from: null, to: null, rows: [] });
  });
});
