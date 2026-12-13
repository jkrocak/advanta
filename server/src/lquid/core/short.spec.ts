import { describe, it, expect } from 'vitest';
import { BORROW_FEE_ANNUAL, calendarDays, fillShort, isShort, shortResult, stepBenchShort, stepShort, ShortState, BenchShortTrade } from './short';
import { reviewLifecycle, FamilyInput } from './lifecycle';
import { VALUE_RETURN_SHORT_V1, TWO_SHELF_SHORT_V1, TWO_SHELF_LONG_V1, VALUE_RETURN_V1, CANDIDATE_FROM } from './strategies';
import { Bar } from './types';

const cfg = VALUE_RETURN_SHORT_V1;
const bar = (d: string, o: number, h: number, l: number, c: number): Bar => ({ d, o, h, l, c, v: 1e6 });
const st = (o: Partial<ShortState> = {}): ShortState => ({ side: 'short', entry: 100, stop: 104, initialStop: 104, target: 92, barsHeld: 0, pendingExit: null, timeStopBars: 10, ...o });

describe('short side on the bench (short_side@1.0.0)', () => {
  it('only the short configs carry side short', () => {
    expect([VALUE_RETURN_SHORT_V1, TWO_SHELF_SHORT_V1].every(isShort)).toBe(true);
    expect([VALUE_RETURN_V1, TWO_SHELF_LONG_V1].some(isShort)).toBe(false);
    expect(CANDIDATE_FROM).toMatchObject({ value_return_short: '2026-12-14', two_shelf_short: '2026-12-14', two_shelf_long: '2026-12-14' });
  });

  it('fill: cancels an open at or above the stop or at or below the target; sizes by risk and the 5% cap', () => {
    const plan = { stop: 104, target: 92 };
    expect(fillShort({ plan }, cfg, 104, 0).kind).toBe('drop');
    expect(fillShort({ plan }, cfg, 106, 0).kind).toBe('drop'); // gapped up through the stop
    expect(fillShort({ plan }, cfg, 92, 0).kind).toBe('drop');
    expect(fillShort({ plan: { stop: 0, target: 92 } }, cfg, 100, 0).kind).toBe('drop');
    const f = fillShort({ plan }, cfg, 100, 0.0005) as any;
    expect(f.kind).toBe('fill');
    expect(f.entry).toBeCloseTo(100 * (1 - 0.0005), 9); // the cost lowers what the short receives
    // risk: 50 / (104 - 99.95) = 12.3 -> 12; cap: 500 / 99.95 = 5.0 -> 5 shares
    expect(f.shares).toBe(5);
    expect(f.st).toMatchObject({ side: 'short', stop: 104, initialStop: 104, target: 92, timeStopBars: 10 });
    const wide = fillShort({ plan: { stop: 140, target: 50 } }, cfg, 100, 0) as any; // risk binds: 50 / 40 = 1 share
    expect(wide.shares).toBe(1);
  });

  it('stop: a gap up through it fills at the OPEN (worse than the stop); otherwise at the stop', () => {
    expect(stepShort(st(), bar('x', 106, 107, 105, 106))).toEqual({ price: 106, reason: 'stop' });
    expect(stepShort(st(), bar('x', 101, 104.5, 100, 103))).toEqual({ price: 104, reason: 'stop' });
  });

  it('the stop wins a bar that touches both stop and target', () => {
    expect(stepShort(st(), bar('x', 100, 105, 90, 95))).toEqual({ price: 104, reason: 'stop' });
  });

  it('target: covers at the target, or at the open on a gap down past it', () => {
    expect(stepShort(st(), bar('x', 99, 99.5, 91, 93))).toEqual({ price: 92, reason: 'target' });
    expect(stepShort(st(), bar('x', 90, 91, 88, 89))).toEqual({ price: 90, reason: 'target' });
  });

  it('time stop: after 10 sessions held, covers at the next open', () => {
    const s = st();
    for (let k = 0; k < 10; k++) expect(stepShort(s, bar('x', 100, 101, 99, 100), k === 0)).toBeNull();
    expect(s.pendingExit).toBe('time');
    expect(stepShort(s, bar('x', 99.5, 101, 99, 100))).toEqual({ price: 99.5, reason: 'time' });
  });

  it('R and P&L have the short sign; the borrow fee is charged per calendar day and stored', () => {
    const s = st();
    const win = shortResult(s, 10, 92, 0, '2026-12-14', '2026-12-21');
    const fee = (100 * 10 * BORROW_FEE_ANNUAL * 7) / 365;
    expect(win.borrowFee).toBeCloseTo(fee, 12);
    expect(win.pnl).toBeCloseTo(10 * (100 - 92) - fee, 9);
    expect(win.r).toBeCloseTo((80 - fee) / 40, 9);
    expect(win.r).toBeGreaterThan(0);
    const loss = shortResult(s, 10, 104, 0, '2026-12-14', '2026-12-14');
    expect(loss.borrowFee).toBe(0); // same day: no night held
    expect(loss.r).toBeCloseTo(-1, 9);
    expect(calendarDays('2026-12-11', '2026-12-14')).toBe(3);
    const t: BenchShortTrade = { status: 'open', side: 'short', entry: 100, shares: 10, state: st(), entryDate: '2026-12-14' };
    expect(stepBenchShort(t, bar('2026-12-16', 95, 96, 91, 92), '2026-12-16', 0.0005)).toBe(true);
    expect(t).toMatchObject({ status: 'closed', exitReason: 'target', exitDate: '2026-12-16' });
    expect(t.exit).toBeCloseTo(92 * 1.0005, 9);
    expect(t.borrowFee).toBeCloseTo((100 * 10 * 0.01 * 2) / 365, 12);
    expect(t.r!).toBeGreaterThan(1.9);
  });
});

describe('lifecycle for bench-only shorts', () => {
  const trades = Array.from({ length: 40 }, (_, k) => ({ r: 1, exitDate: `2027-01-${String((k % 28) + 1).padStart(2, '0')}`, version: 'value_return_short@1.0.0', source: 'bench' as const }));
  const fam = (o: Partial<FamilyInput>): FamilyInput => ({ family: 'value_return_short', tier: 'bench', tierSince: '2026-12-14', lastChange: null, trades: [], entriesInTier: 0, versions: ['value_return_short@1.0.0'], managed: true, noPromote: true, ...o });

  it('a short that would qualify on its record is never promoted; the review notes why', () => {
    const rv = reviewLifecycle([fam({ trades, entriesInTier: 40 })], '2027-03-01');
    expect(rv.moves.filter((m) => m.kind === 'promote')).toHaveLength(0);
    expect(rv.notes.join(' ')).toMatch(/bench-only short and cannot be promoted/);
    // the same record without the block would be promoted (so the block is what stops it)
    const open = reviewLifecycle([fam({ trades, entriesInTier: 40, noPromote: false })], '2027-03-01');
    expect(open.moves.some((m) => m.kind === 'promote')).toBe(true);
  });

  it("a new bench family's 12-week too-rare clock starts at its CANDIDATE_FROM date: no retirement on day one", () => {
    for (const today of ['2026-12-14', '2026-12-18', '2027-02-28']) {
      const rv = reviewLifecycle([fam({ family: 'two_shelf_long', noPromote: false, versions: ['two_shelf_long@1.0.0'] })], today);
      expect(rv.moves).toHaveLength(0);
    }
    const late = reviewLifecycle([fam({ family: 'two_shelf_long', noPromote: false, versions: ['two_shelf_long@1.0.0'] })], '2027-03-15');
    expect(late.moves.map((m) => m.kind)).toEqual(['retire_rare']); // 13 weeks, 0 entries: the lifecycle decides
  });
});
