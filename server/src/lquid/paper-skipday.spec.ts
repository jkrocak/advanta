import { describe, expect, it } from 'vitest';
import { PaperService } from './paper.service';

describe('PaperService.skipDay (what happened today)', () => {
  it('uses fillDate when present', () => {
    expect(PaperService.skipDay({ signalDate: '2026-12-03', fillDate: '2026-12-04', updatedAt: '2026-12-07T14:32:04Z' })).toBe('2026-12-04');
  });
  it("a Friday signal skipped at Monday's open counts on Monday (ET date of the settle)", () => {
    expect(PaperService.skipDay({ signalDate: '2026-12-04', updatedAt: new Date('2026-12-07T14:32:04Z') })).toBe('2026-12-07');
  });
  it('uses the ET date, not UTC (late evening ET)', () => {
    expect(PaperService.skipDay({ signalDate: '2026-12-04', updatedAt: '2026-12-08T01:30:00Z' })).toBe('2026-12-07');
  });
  it('a skip at the nightly on the signal day stays on the signal day', () => {
    expect(PaperService.skipDay({ signalDate: '2026-12-04', updatedAt: '2026-12-04T22:24:02Z' })).toBe('2026-12-04');
  });
  it('falls back to the signal date with no updatedAt', () => {
    expect(PaperService.skipDay({ signalDate: '2026-12-04 13:30' })).toBe('2026-12-04');
  });
});
