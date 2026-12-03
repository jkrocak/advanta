import { describe, it, expect } from 'vitest';
import { lockedTrace } from './locked-trace';
import { readFileSync } from 'fs';
import { join } from 'path';

const golden = JSON.parse(readFileSync(join(__dirname, 'locked-golden.json'), 'utf8'));

describe('locked v1.0.0 strategies are unchanged (golden trace recorded before the engine upgrade)', () => {
  const now = lockedTrace();
  it('configs are byte-for-byte the same', () => {
    expect(now.configs).toEqual(golden.configs);
  });
  it('signals, scores, buy zones, stops, targets, exit signals and position exits are identical', () => {
    expect(now.trace).toEqual(golden.trace);
  });
});
