import { describe, it, expect } from 'vitest';
import { FamilyInput, LIFECYCLE_V1, LTrade, renderReport, reviewLifecycle, shortFlagFor, statsOf } from './lifecycle';

const day = (n: number) => new Date(Date.UTC(2026, 11, 2) + n * 864e5).toISOString().slice(0, 10);
const trades = (rs: number[], source: 'portfolio' | 'bench' = 'portfolio', version = 'x@1.0.0', start = 0): LTrade[] => rs.map((r, i) => ({ r, exitDate: day(start + i), version, source }));
const fam = (o: Partial<FamilyInput> & { family: string }): FamilyInput => ({ tier: 'active', tierSince: '2026-12-02', lastChange: null, trades: [], entriesInTier: 10, versions: [`${o.family}@1.0.0`], managed: true, ...o });
const TODAY = '2027-03-05'; // 13 weeks after the portfolio started
const rep = (n: number, r: number) => Array.from({ length: n }, () => r);

describe('statsOf (shrinkage)', () => {
  it('a thin record sits near zero', () => {
    expect(statsOf(trades([-1, -1, -1, -1, -1])).shrunkR).toBeCloseTo(-5 / 20, 3);
    expect(statsOf(trades(rep(60, -0.5))).shrunkR).toBeCloseTo(-30 / 75, 3);
    expect(statsOf([]).shrunkR).toBe(0);
  });
  it('clips outliers to [-2, +3]', () => {
    expect(statsOf(trades([10, -10])).sumR).toBe(1);
  });
  it('counts losing blocks of 10 in exit order', () => {
    const s = statsOf(trades([...rep(10, -1), ...rep(10, -1), ...rep(10, 1)]));
    expect([s.blocks, s.negBlocks]).toEqual([3, 2]);
  });
});

describe('reviewLifecycle: nothing moves on thin data', () => {
  it('with ~5 closed trades and a young portfolio nothing moves', () => {
    const rows = [
      fam({ family: 'range_reversion', trades: trades([-1, -1, -1]), entriesInTier: 4 }),
      fam({ family: 'high52_momentum', trades: trades([-1]), entriesInTier: 1 }),
      fam({ family: 'pead', trades: [], entriesInTier: 0 }),
      fam({ family: 'base_breakout' }), fam({ family: 'pullback_rsi2' }),
    ];
    const rv = reviewLifecycle(rows, '2026-12-09');
    expect(rv.moves).toEqual([]);
    expect(rv.shortFlags).toEqual([]);
  });
  it('a strategy with no entries is not called rare before 8 weeks', () => {
    const rv = reviewLifecycle([fam({ family: 'pead', entriesInTier: 0 }), fam({ family: 'a' }), fam({ family: 'b' }), fam({ family: 'c' }), fam({ family: 'd' })], '2027-01-20');
    expect(rv.moves).toEqual([]);
  });
});

describe('demotion', () => {
  const base = [fam({ family: 'a' }), fam({ family: 'b' }), fam({ family: 'c' }), fam({ family: 'd' })];
  it('moves a strategy that rarely produces to the bench after 8 weeks', () => {
    const rv = reviewLifecycle([...base, fam({ family: 'pead', entriesInTier: 2 })], TODAY);
    expect(rv.moves).toHaveLength(1);
    expect(rv.moves[0]).toMatchObject({ family: 'pead', from: 'active', to: 'bench', kind: 'demote_rare' });
  });
  it('moves a strategy with a poor record over 30+ trades to the bench', () => {
    const rv = reviewLifecycle([...base, fam({ family: 'bad', trades: trades(rep(40, -0.6)) })], TODAY);
    expect(rv.moves[0]).toMatchObject({ family: 'bad', to: 'bench', kind: 'demote_perf' });
  });
  it('does not demote a poor record on 29 trades, or a mildly negative one on 40', () => {
    expect(reviewLifecycle([...base, fam({ family: 'x', trades: trades(rep(29, -1)) })], TODAY).moves).toEqual([]);
    expect(reviewLifecycle([...base, fam({ family: 'y', trades: trades(rep(40, -0.05)) })], TODAY).moves).toEqual([]);
  });
  it('keeps at least 4 active and at most 2 demotions per review', () => {
    const bads = ['x1', 'x2', 'x3'].map((family) => fam({ family, trades: trades(rep(40, -0.8)) }));
    const rv = reviewLifecycle([...base.slice(0, 1), ...bads], TODAY);
    expect(rv.moves).toEqual([]); // 4 active; none can leave
    const rv2 = reviewLifecycle([...base, ...bads], TODAY);
    expect(rv2.moves.filter((m) => m.from === 'active')).toHaveLength(2);
  });
  it('respects the cooldown after a recent change', () => {
    const rv = reviewLifecycle([...base, fam({ family: 'bad', trades: trades(rep(40, -0.6)), lastChange: '2027-02-20' })], TODAY);
    expect(rv.moves).toEqual([]);
  });
});

describe('retirement', () => {
  const act = [fam({ family: 'a' }), fam({ family: 'b' }), fam({ family: 'c' }), fam({ family: 'd' })];
  const benchPoor = (versions: string[], lastVersionN = 35) => fam({
    family: 'z', tier: 'bench', tierSince: '2027-01-01', versions, entriesInTier: 60,
    trades: [...trades(rep(30, -0.3), 'bench', 'z@1.0.0', 0), ...trades(rep(lastVersionN, -0.2), 'bench', 'z@1.1.0', 40)],
  });
  it('retires only after an adjusted version also stays poor', () => {
    const one = reviewLifecycle([...act, benchPoor(['z@1.0.0'])], TODAY);
    expect(one.moves).toEqual([]);
    const two = reviewLifecycle([...act, benchPoor(['z@1.0.0', 'z@1.1.0'])], TODAY);
    expect(two.moves[0]).toMatchObject({ family: 'z', from: 'bench', to: 'retired', kind: 'retire' });
  });
  it('does not retire when the newest version has too few trades', () => {
    expect(reviewLifecycle([...act, benchPoor(['z@1.0.0', 'z@1.1.0'], 10)], TODAY).moves).toEqual([]);
  });
  it('retires a bench strategy that never produces', () => {
    const rv = reviewLifecycle([...act, fam({ family: 'z', tier: 'bench', tierSince: '2026-12-09', entriesInTier: 0 })], TODAY);
    expect(rv.moves[0]).toMatchObject({ family: 'z', to: 'retired', kind: 'retire_rare' });
  });
});

describe('promotion', () => {
  const winner = (n = 35, r = 0.5) => fam({ family: 'w', tier: 'bench', tierSince: '2026-12-09', trades: trades(rep(n, r), 'bench', 'w@1.0.0', 10) });
  it('fills a free desk from the bench once a candidate qualifies', () => {
    const rv = reviewLifecycle([fam({ family: 'a' }), fam({ family: 'b' }), winner()], TODAY);
    expect(rv.moves).toHaveLength(1);
    expect(rv.moves[0]).toMatchObject({ family: 'w', from: 'bench', to: 'active', kind: 'promote' });
    expect(rv.freeSlots).toBe(LIFECYCLE_V1.deskSlots - 3);
  });
  it('needs 30 trades and +0.10 shrunk R', () => {
    expect(reviewLifecycle([fam({ family: 'a' }), winner(25)], TODAY).moves).toEqual([]);
    expect(reviewLifecycle([fam({ family: 'a' }), winner(35, 0.08)], TODAY).moves).toEqual([]);
  });
  it('with no free desk, swaps with the weakest active only when it leads by 0.10R on enough trades', () => {
    const full = Array.from({ length: LIFECYCLE_V1.deskSlots }, (_, i) => fam({ family: `f${i}`, trades: trades(rep(22, i === 0 ? -0.05 : 0.2)) }));
    const rv = reviewLifecycle([...full, winner(40, 0.6)], TODAY);
    expect(rv.moves.map((m) => [m.family, m.kind])).toEqual([['f0', 'swap_out'], ['w', 'promote']]);
    // weakest has too few trades: no swap
    const thin = Array.from({ length: LIFECYCLE_V1.deskSlots }, (_, i) => fam({ family: `f${i}`, trades: trades(rep(10, 0.1)) }));
    expect(reviewLifecycle([...thin, winner(40, 0.6)], TODAY).moves).toEqual([]);
  });
  it('a short-flagged bench strategy is never promoted', () => {
    const bad = fam({ family: 'w', tier: 'bench', tierSince: '2026-12-09', trades: trades(rep(40, 0.0), 'bench', 'w@1.0.0', 10) });
    expect(reviewLifecycle([fam({ family: 'a' }), bad], TODAY).moves).toEqual([]);
  });
});

describe('short flag', () => {
  it('flags only a consistent loser on 30+ trades', () => {
    const lose = statsOf(trades(rep(40, -0.7)));
    expect(shortFlagFor(lose).flag).toBe(true);
    expect(shortFlagFor(statsOf(trades(rep(20, -0.9)))).flag).toBe(false);
    const mixed = statsOf(trades([...rep(20, -1), ...rep(20, 1)]));
    expect(shortFlagFor(mixed).flag).toBe(false);
    const rv = reviewLifecycle([fam({ family: 'l', tier: 'retired', trades: trades(rep(40, -0.7)) })], TODAY);
    expect(rv.shortFlags[0]).toMatchObject({ family: 'l' });
  });
});

describe('renderReport', () => {
  it('renders the sections and says nothing moved', () => {
    const rv = reviewLifecycle([fam({ family: 'a' }), fam({ family: 'b', tier: 'bench', tierSince: '2026-12-09' })], '2026-12-11');
    const md = renderReport(rv, { scouted: [{ family: 'b', at: '2026-12-09', note: 'scouted' }], prevDate: null, names: { a: 'A', b: 'B' }, codes: { a: 'AAAA', b: 'BBBB' } });
    expect(md).toContain('# Strategy lifecycle review, 2026-12-11');
    expect(md).toContain('None. Nothing met a rule');
    expect(md).toContain('## Bench leaders');
    expect(md).toContain('BBBB (B)');
    expect(md).toContain('no short is built or placed');
  });
});
