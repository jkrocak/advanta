import { describe, it, expect, vi } from 'vitest';
import 'reflect-metadata';
import { scorecard } from './core/scorecard';
import { AnalysisService } from './analysis.service';

describe('scorecard uses every closed trade, not a capped list', () => {
  it('counts 650 trades (more than the 500-row display cap)', () => {
    const closed = Array.from({ length: 650 }, (_, i) => ({ r: i % 2 ? 1 : -0.5, exitDate: `2026-01-${String((i % 28) + 1).padStart(2, '0')}` }));
    const s = scorecard(closed);
    expect(s.trades).toBe(650);
    expect(s.wins).toBe(325);
    expect(s.totalR).toBeCloseTo(325 * 1 - 325 * 0.5, 9);
  });
});

describe('company-facts overlay', () => {
  const mk = () => {
    const companies = vi.fn(async () => new Map([['AAA', { symbol: 'AAA', name: 'ALPHA INC', sector: 'Technology', industry: 'Software', marketCap: 5e11, marketCapAt: new Date('2026-12-01T12:00:00Z') }]]));
    const svc: any = Object.create(AnalysisService.prototype);
    svc.news = { companies };
    return { svc: svc as AnalysisService, companies };
  };
  it('is cached in memory for minutes and never calls the network fetchers', async () => {
    const { svc, companies } = mk();
    const scan = { rows: [{ symbol: 'AAA', name: null, sector: null }, { symbol: 'ZZZ', sector: null }] };
    const a = await svc.withCompanyFacts(scan);
    await svc.withCompanyFacts(scan);
    await svc.withCompanyFacts(scan);
    expect(companies).toHaveBeenCalledTimes(1);
    expect(a.rows[0]).toMatchObject({ name: 'Alpha Inc', sector: 'Technology', sizeBucket: 'mega' });
    expect(a.rows[1].sector).toBeNull(); // unknown symbol left alone
    expect(a.companyFactsAsOf).toBe('2026-12-01T12:00:00.000Z');
  });
  it('refreshes after the TTL', async () => {
    const { svc, companies } = mk();
    const t0 = 1_000_000;
    await svc.companyFacts(t0);
    await svc.companyFacts(t0 + AnalysisService.FACTS_TTL_MS - 1);
    expect(companies).toHaveBeenCalledTimes(1);
    await svc.companyFacts(t0 + AnalysisService.FACTS_TTL_MS + 1);
    expect(companies).toHaveBeenCalledTimes(2);
  });
});
