import { describe, it, expect } from 'vitest';
import { waveExitAt, dailyPieces, Wave } from './cipher';
import { CIPHER_V1, CIPHER_V1_1, strategyKey } from './strategies';
import { openManaged, stepManaged } from './position';

const W = (wt1: number[], wt2?: number[], mf?: number[]): Wave => ({ wt1, wt2: wt2 ?? wt1.map((x) => x), vwap: wt1.map(() => 0), mf: mf ?? wt1.map(() => -5) });

describe('cipher_confluence@1.1.0', () => {
  it('is a separate, frozen version; v1.0.0 is untouched', () => {
    expect(strategyKey(CIPHER_V1_1)).toBe('cipher_confluence@1.1.0');
    expect(strategyKey(CIPHER_V1)).toBe('cipher_confluence@1.0.0');
    expect(CIPHER_V1_1.id).not.toBe(CIPHER_V1.id); // own paper account
    expect(Object.isFrozen(CIPHER_V1_1.rules)).toBe(true);
    expect(CIPHER_V1_1.rules).toMatchObject({ firstDipMax: -60, shelfScored: true });
    expect(CIPHER_V1_1.exit).toMatchObject({ stopLossPct: 0.08, waveExitLevel: 60, timeStopBars: 60 });
    expect(CIPHER_V1_1.exit.cipherExit).toBeUndefined();
    expect((CIPHER_V1 as any).family).toBeUndefined();
    expect((CIPHER_V1.rules as any).firstDipMax).toBeUndefined();
  });

  it('wave exit: only after wt1 was ≥ +60 since entry, on the first close back under it', () => {
    const w = W([10, 30, 55, 59, 70, 65, 58, 40]);
    expect(waveExitAt(w, 0, 3, 60)).toBe(false); // never reached 60
    expect(waveExitAt(w, 0, 5, 60)).toBe(false); // above 60
    expect(waveExitAt(w, 0, 6, 60)).toBe(true); // 65 → 58
    expect(waveExitAt(w, 5, 6, 60)).toBe(true);
    expect(waveExitAt(w, 6, 7, 60)).toBe(false); // the ≥60 reading was before this entry
    expect(waveExitAt(w, 3, 3, 60)).toBe(false); // nothing on the entry bar itself
  });

  it('first dip: the earlier dot only counts if its leg took wt1 to −60 or lower', () => {
    // dot at 5 (wt1 crosses above wt2), leg low −50; second dot at 9
    const wt1 = [-20, -30, -40, -50, -45, -35, -38, -42, -40, -30];
    const wt2 = [-15, -25, -35, -45, -40, -38, -36, -39, -38, -33];
    const lows = [10, 9, 8, 7, 7.5, 8, 7.8, 6.9, 7, 7.5];
    const shallow = dailyPieces(lows, W(wt1, wt2), 9, 30, 10);
    expect(shallow.best?.a).toBe(5);
    expect(dailyPieces(lows, W(wt1, wt2), 9, 30, 10, -60).best).toBeNull();
    const deep = wt1.map((x, k) => (k === 3 ? -65 : x));
    expect(dailyPieces(lows, W(deep, wt2), 9, 30, 10, -60).best?.a).toBe(5);
  });

  it('managed position without a target: never partials; the wave exit fills at the next open; 60-session cap', () => {
    const st = openManaged(100, 10, { stop: 92, target: null, atr: 3, ...CIPHER_V1_1.exit.managed! });
    expect(st.target).toBeNull();
    expect(stepManaged(st, { d: 'a', o: 101, h: 140, l: 99, c: 130, v: 1 }, false)).toEqual([]);
    expect(st.stop).toBe(92); // no partial → no trail
    expect(stepManaged(st, { d: 'b', o: 130, h: 131, l: 120, c: 121, v: 1 }, true)).toEqual([]);
    expect(stepManaged(st, { d: 'c', o: 119, h: 120, l: 110, c: 111, v: 1 }, false)).toEqual([{ kind: 'exit', price: 119, shares: 10, reason: 'signal' }]);
    const t = openManaged(100, 10, { stop: 92, target: null, atr: 3, ...CIPHER_V1_1.exit.managed! });
    for (let k = 0; k < 60; k++) stepManaged(t, { d: 'x', o: 100, h: 101, l: 99, c: 100, v: 1 }, false);
    expect(t.pendingExit).toBe('time');
  });
});
