import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { PaperService } from '../paper.service';

const LQ = join(__dirname, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const src = (f: string) => readFileSync(f, 'utf8');
const nonSpec = (fs: string[]) => fs.filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !f.endsWith('.worker-spec.ts'));

describe('crypto view is isolated from trading (static)', () => {
  const cryptoFiles = nonSpec(walk(__dirname));
  it('crypto code imports nothing from the paper engine, strategies, scheduler or job runners, and uses no paper models', () => {
    for (const f of cryptoFiles) {
      const t = src(f);
      expect(t, f).not.toMatch(/from '\.\.\/(paper\.service|intraday\.service|openfill\.service|scheduler\.service|markrefresh\.service|provisional\.service|phase\.service|core\/|lab\/)/);
      expect(t, f).not.toMatch(/InjectModel\('(Paper|Ledger|EquitySnapshot|Job|JobRun|DailyBars|Portfolio)/);
      if (!f.endsWith('crypto.seed.ts')) expect(t, f).not.toMatch(/lq_paper_|lq_ledger|lq_equity/);
    }
  });
  it('the seed audit only reads the stock collections (no write calls on them)', () => {
    const t = src(join(__dirname, 'crypto.seed.ts'));
    const stockLines = t.split('\n').filter((l) => /lq_paper_|lq_ledger|lq_equity|'portfolio'/.test(l));
    for (const l of stockLines) expect(l).not.toMatch(/insert|update|delete|replace|drop|\.bulkWrite|findOneAnd/i);
  });
  it('no trading code references crypto holdings or imports the crypto module', () => {
    const trading = nonSpec(walk(LQ)).filter((f) => !f.includes('/crypto/') && !f.includes('/journal/') && !f.endsWith('lquid.module.ts'));
    for (const f of trading) {
      const t = src(f);
      expect(t, f).not.toMatch(/lq_crypto|CryptoHolding|CryptoService|from '\.\/crypto|from '\.\.\/crypto/);
    }
  });
});

describe('crypto P/L stays out of the paper stock portfolio equity', () => {
  // PaperService.portfolioEquity run on fakes: equity is cash + open stock positions, whatever the crypto store holds
  const equityWith = async (cryptoRows: any[]) => {
    const p: any = Object.create(PaperService.prototype);
    const pf = { cash: 4438.33739095298 };
    p.accounts = { findOne: () => ({ lean: async () => pf }) };
    p.positions = { find: (q: any) => ({ lean: async () => (q.account === 'portfolio' && q.status === 'open' ? [{ shares: 10, mark: 100, lastClose: 99 }, { shares: 5, mark: undefined, lastClose: 50 }] : []) }) };
    p.cryptoStore = cryptoRows; // present, must be ignored
    return p.portfolioEquity();
  };
  it('equity is identical with no crypto, a profitable holding or a losing one', async () => {
    const base = await equityWith([]);
    expect(base).toBeCloseTo(4438.33739095298 + 1000 + 250, 8);
    expect(await equityWith([{ asset: 'BTC', qty: 0.1, buyPrice: 49250, price: 100000 }])).toBe(base);
    expect(await equityWith([{ asset: 'BTC', qty: 5, buyPrice: 100000, price: 1 }])).toBe(base);
  });
  it('the portfolio, equity and stock-total code paths never mention crypto', () => {
    for (const f of ['paper.service.ts', 'core/portfolio.ts', 'health.controller.ts', 'intraday.service.ts', 'openfill.service.ts', 'scheduler.service.ts', 'lquid.controller.ts']) expect(src(join(LQ, f)), f).not.toMatch(/crypto/i);
  });
});
