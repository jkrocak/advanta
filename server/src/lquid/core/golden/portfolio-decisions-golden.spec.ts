import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { portfolioDecisionsTrace } from './portfolio-decisions-trace';

const golden = JSON.parse(readFileSync(join(__dirname, 'portfolio-decisions-golden.json'), 'utf8'));

describe('portfolio decisions are unchanged by the intraday _live build (golden recorded 2026-12-13, before it)', () => {
  it('the portfolio strategy list, configs, check results, setups and fill decisions are byte-identical', () => {
    expect(JSON.stringify(portfolioDecisionsTrace())).toBe(JSON.stringify(golden));
  });
});
