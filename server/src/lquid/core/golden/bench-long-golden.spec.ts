import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { benchLongTrace } from './bench-long-trace';

const golden = JSON.parse(readFileSync(join(__dirname, 'bench-long-golden.json'), 'utf8'));

describe('long strategies on the bench mechanics are unchanged by the short side (golden recorded 2026-12-13, before it)', () => {
  const now = benchLongTrace(golden.ids);
  it('covers the same long strategy ids', () => {
    expect(now.ids).toEqual(golden.ids);
  });
  it('configs are byte-for-byte the same', () => {
    expect(JSON.stringify(now.configs)).toBe(JSON.stringify(golden.configs));
  });
  it('signals, fills, exits, P&L and R are byte-identical', () => {
    expect(JSON.stringify(now.trace)).toBe(JSON.stringify(golden.trace));
  });
});
