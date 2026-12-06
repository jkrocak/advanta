import { describe, expect, it } from 'vitest';
import { capShares, combineVerdicts, evaluateSkeptic, headlineClasses, SKEPTIC_RULES, skepticSizing, SkepticInput } from './skeptic';
import { LAccount, LadderRules, stepAccount } from './ladder-engine';
import { IBar } from './intraday';
import { decideDailyFill } from './open-fill';
import { STRATEGIES, COST_PER_SIDE } from '../lquid.config';
import { PORTFOLIO_ALLOC_V1 } from './portfolio';
import { Bar } from './types';

/* ---- fixtures ---- */
const ASOF = Date.parse('2026-12-04T22:00:00Z'); // Friday after the close
const hrs = (h: number) => new Date(ASOF - h * 3600e3).toISOString();
const days = (n: number, end = '2026-12-04') => { const out: string[] = []; const t = new Date(end + 'T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); } return out; };
/** 80 calm sessions (about 1% daily noise, deterministic), then optional shock on the last bar(s). */
function barsOf(o: { last?: number; last3?: number; vol?: number; px?: number } = {}): Bar[] {
  const D = days(80);
  let c = o.px ?? 100;
  const out: Bar[] = [];
  D.forEach((d, i) => {
    const prev = c;
    c = c * (1 + 0.01 * Math.sin(i * 1.7) * (o.vol ?? 1));
    if (i === D.length - 1 && o.last != null) c = prev * (1 + o.last);
    out.push({ d, o: i === D.length - 1 && o.last != null ? prev * (1 + o.last * 0.5) : prev, h: Math.max(prev, c) * 1.002, l: Math.min(prev, c) * 0.998, c, v: 2e6 });
  });
  return out;
}
const base = (over: Partial<SkepticInput> = {}): SkepticInput => ({
  symbol: 'ACME', stage: 'fill', asOfMs: ASOF, companyName: 'Acme Corp', headlines: [], storedStories14d: 30, feedAgeHours: 2, bars: barsOf(),
  earnings: { covered: true, rows: [] }, ...over,
});
const H = (title: string, hAgo = 10, extra: any = {}) => ({ title, publishedAt: hrs(hAgo), publisher: 'Wire', source: 'google', about: true, ...extra });

describe('skeptic: headline keywords', () => {
  const cls = (t: string, name = 'Acme Corp') => headlineClasses(t, name);
  it('classifies the event words', () => {
    expect(cls('Nvidia delays 10-Q filing, citing review')).toContain('filing_delay');
    expect(cls("Nvidia Is Reportedly Set To Miss Today's Deadline for a Key Financial Filing")).toContain('filing_delay');
    expect(cls('Acme files NT 10-Q late filing notice')).toContain('filing_delay');
    expect(cls('US DOJ sends subpoenas to Acme')).toContain('probe');
    expect(cls('Acme under SEC investigation')).toContain('probe');
    expect(cls('Acme cuts full-year guidance')).toContain('guidance_cut');
    expect(cls('Acme recalls 100,000 units')).toContain('recall');
    expect(cls('Acme CEO steps down abruptly')).toContain('ceo_exit');
    expect(cls('Acme fires CEO after review')).toContain('ceo_exit');
    expect(cls('Morgan downgrades Acme to Sell from Hold')).toContain('downgrade');
    expect(cls('Acme sued by shareholders')).toContain('lawsuit');
    expect(cls('Acme delays product launch')).toEqual(['delay']);
    expect(cls('Acme announces public offering of common stock')).toContain('offering');
  });
  it('a late filing is not also a generic delay; plain news is nothing', () => {
    expect(cls('Acme delays 10-Q')).toEqual(['filing_delay']);
    expect(cls("Jensen Huang's filings don't explain why")).toEqual([]);
    expect(cls('Acme beats estimates and raises guidance')).toEqual([]);
  });
  it('law-firm investor-alert solicitations are noise', () => {
    expect(cls('Rosen Law Firm encourages Acme investors to secure counsel before the class action deadline')).toEqual([]);
  });
  it('a downgrade "by" the company itself (it is the broker) is not about it', () => {
    expect(headlineClasses('Apple downgraded to Sell by Morgan Stanley', 'Morgan Stanley')).not.toContain('downgrade');
    expect(headlineClasses('Apple downgraded to Sell by Morgan Stanley', 'Apple Inc')).toContain('downgrade');
  });
});

describe('skeptic: rules', () => {
  it('PASS when nothing is wrong', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Acme opens new office'), H('Acme earnings preview')] }));
    expect(r.verdict).toBe('PASS');
    expect(r.mult).toBe(1);
    expect(r.evidence.news.count72h).toBe(2);
    expect(r.reasons[0]).toMatch(/no red flags/);
  });
  it('one serious headline, price calm: REDUCE to half', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Acme recalls its flagship product')] }));
    expect(r.verdict).toBe('REDUCE');
    expect(r.mult).toBe(SKEPTIC_RULES.reduceMult);
    expect(r.reasons.join(' ')).toMatch(/recall/);
  });
  it('serious headline and the price already falling: VETO', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Acme delays 10-Q filing')], bars: barsOf({ last: -0.07 }) }));
    expect(r.verdict).toBe('VETO');
    expect(r.mult).toBe(0);
    expect(r.reasons[0]).toMatch(/Bad news and a falling price/);
    expect(r.evidence.move.z1!).toBeLessThan(-2);
  });
  it('two different serious headlines: VETO', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Acme recalls product'), H('DOJ opens probe into Acme')] }));
    expect(r.verdict).toBe('VETO');
  });
  it('one moderate headline passes; two moderate headlines REDUCE', () => {
    expect(evaluateSkeptic(base({ headlines: [H('Acme sued by a supplier')] })).verdict).toBe('PASS');
    const r = evaluateSkeptic(base({ headlines: [H('Acme sued by a supplier'), H('Morgan downgrades Acme to sell from hold')] }));
    expect(r.verdict).toBe('REDUCE');
    expect(r.evidence.news.moderate.sort()).toEqual(['downgrade', 'lawsuit']);
  });
  it('a moderate headline with a falling price REDUCEs', () => {
    expect(evaluateSkeptic(base({ headlines: [H('Morgan downgrades Acme to sell from hold')], bars: barsOf({ last: -0.07 }) })).verdict).toBe('REDUCE');
  });
  it('a sharp unexplained drop REDUCEs', () => {
    const r = evaluateSkeptic(base({ bars: barsOf({ last: -0.12 }) }));
    expect(r.verdict).toBe('REDUCE');
    expect(r.reasons.join(' ')).toMatch(/unexplained/);
  });
  it('headlines older than 72 h or after the decision are not read', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Acme recalls product', 80), H('DOJ opens probe into Acme', -3)] }));
    expect(r.verdict).toBe('PASS');
    expect(r.evidence.news.count72h).toBe(0);
  });
  it('a headline that does not name the company is counted but never a hit; market round-ups are skipped', () => {
    const r = evaluateSkeptic(base({ headlines: [H('Chip makers recall inventory', 5, { about: false }), H('Stocks fall; recall fears', 5, { broad: true })] }));
    expect(r.verdict).toBe('PASS');
    expect(r.evidence.news.count72h).toBe(1);
  });
  it('earnings inside the window REDUCE; an earnings report already out this morning does not', () => {
    const r = evaluateSkeptic(base({ earnings: { covered: true, rows: [{ date: '2026-12-08', time: 'after-hours' }] } }));
    expect(r.verdict).toBe('REDUCE');
    expect(r.reasons.join(' ')).toMatch(/earnings 2026-12-08/);
    expect(evaluateSkeptic(base({ earnings: { covered: true, rows: [{ date: '2026-12-04', time: 'pre-market' }] } })).verdict).toBe('PASS');
    expect(evaluateSkeptic(base({ earnings: { covered: true, rows: [{ date: '2026-12-20' }] } })).verdict).toBe('PASS');
  });
  it('no earnings calendar coverage is said out loud', () => {
    const r = evaluateSkeptic(base({ earnings: { covered: false, rows: [] } }));
    expect(r.evidence.earnings.status).toBe('no earnings data');
    expect(r.reasons.join(' ')).toMatch(/no earnings data/);
  });
  it('liquidity: very thin VETOs, thin REDUCEs', () => {
    const thin = barsOf().map((b) => ({ ...b, v: 1e4 })); // ~$1M a day
    expect(evaluateSkeptic(base({ bars: thin })).verdict).toBe('VETO');
    const mid = barsOf().map((b) => ({ ...b, v: 1e5 })); // ~$10M a day
    expect(evaluateSkeptic(base({ bars: mid })).verdict).toBe('REDUCE');
  });
  it('a volatility spike against its own norm trims by a quarter', () => {
    const b = barsOf();
    for (let k = b.length - 10; k < b.length - 1; k++) { const s = k % 2 ? 1 : -1; b[k] = { ...b[k], c: b[k - 1].c * (1 + 0.04 * s) }; }
    const r = evaluateSkeptic(base({ bars: b }));
    expect(r.evidence.move.volRatio!).toBeGreaterThanOrEqual(SKEPTIC_RULES.volSpikeRatio);
    expect(r.mult).toBeLessThanOrEqual(SKEPTIC_RULES.volSpikeMult);
  });
  it('too little history: the checks are skipped, and it says so', () => {
    const r = evaluateSkeptic(base({ bars: barsOf().slice(-10) }));
    expect(r.evidence.move.status).toBe('not enough history');
    expect(r.reasons.join(' ')).toMatch(/not enough price history/);
  });
});

describe('skeptic: no news evidence is never a silent pass', () => {
  it('no stored headline for the ticker in 14 days: REDUCE by a quarter, reason first', () => {
    const r = evaluateSkeptic(base({ storedStories14d: 0 }));
    expect(r.evidence.news.status).toBe('no news evidence');
    expect(r.verdict).toBe('REDUCE');
    expect(r.mult).toBe(SKEPTIC_RULES.noEvidenceMult);
    expect(r.reasons[0]).toMatch(/^no news evidence: no stored headline/);
  });
  it('a stale feed counts the same', () => {
    const r = evaluateSkeptic(base({ feedAgeHours: 50 }));
    expect(r.verdict).toBe('REDUCE');
    expect(r.reasons[0]).toMatch(/^no news evidence: the news feed is stale/);
  });
  it('it never VETOes by itself, and it never un-vetoes', () => {
    expect(evaluateSkeptic(base({ storedStories14d: 0 })).verdict).not.toBe('VETO');
    const r = evaluateSkeptic(base({ storedStories14d: 0, headlines: [H('Acme recalls product'), H('DOJ opens probe into Acme')] }));
    expect(r.verdict).toBe('VETO');
    expect(r.reasons.join(' ')).toMatch(/no news evidence/);
  });
  it('a fresh feed with stories is not flagged', () => {
    expect(evaluateSkeptic(base({ storedStories14d: 3, feedAgeHours: 35 })).evidence.news.status).toBe('ok');
  });
});

describe('skeptic: can only shrink or block (enforced in code)', () => {
  it('capShares is within [0, shares] for any multiplier, including broken ones', () => {
    const mults: any[] = [-5, -0.1, 0, 0.2, 0.5, 0.75, 0.999, 1, 1.0001, 1.5, 10, Infinity, -Infinity, NaN, undefined, null, '2', {}];
    for (let shares = 0; shares <= 250; shares++) {
      for (const mult of mults) {
        const out = capShares(shares, { mult });
        expect(out).toBeGreaterThanOrEqual(0);
        expect(out).toBeLessThanOrEqual(shares);
        expect(Number.isInteger(out)).toBe(true);
      }
      expect(capShares(shares, null)).toBe(shares);
      expect(capShares(shares, undefined)).toBe(shares);
    }
    expect(capShares(10, { mult: 0.5 })).toBe(5);
    expect(capShares(3, { mult: 0.5 })).toBe(1);
    expect(capShares(1, { mult: 0.5 })).toBe(0);
    expect(capShares(10, { mult: 0 })).toBe(0);
  });
  it('every verdict has mult in [0, 1]; VETO is 0; PASS is 1; it never touches the ticker (fuzz)', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const titles = ['Acme recalls product', 'DOJ opens probe into Acme', 'Acme sued', 'Morgan downgrades Acme to sell from hold', 'Acme delays 10-Q', 'Acme cuts guidance', 'Acme CEO resigns', 'Acme opens office', 'Acme offering of common stock'];
    for (let n = 0; n < 400; n++) {
      const hs = titles.filter(() => rnd() < 0.3).map((t) => H(t, rnd() * 90));
      const inp = base({
        headlines: hs, storedStories14d: rnd() < 0.2 ? 0 : 20, feedAgeHours: rnd() < 0.2 ? 60 : 3,
        bars: barsOf({ last: (rnd() - 0.6) * 0.2, vol: 0.5 + rnd() * 2 }).map((b) => ({ ...b, v: rnd() < 0.1 ? 5e3 : 2e6 })),
        earnings: { covered: rnd() < 0.8, rows: rnd() < 0.3 ? [{ date: '2026-12-07' }] : [] },
      });
      const r = evaluateSkeptic(inp);
      expect(r.mult).toBeGreaterThanOrEqual(0);
      expect(r.mult).toBeLessThanOrEqual(1);
      expect(r.symbol).toBe('ACME');
      if (r.verdict === 'VETO') expect(r.mult).toBe(0);
      if (r.verdict === 'PASS') expect(r.mult).toBe(1);
      if (r.verdict === 'REDUCE') expect(r.mult).toBeLessThan(1);
      expect(r.reasons.length).toBeGreaterThan(0);
    }
  });
  it('it does not change its input, and the same input gives the same verdict', () => {
    const inp = base({ headlines: [H('Acme recalls product')] });
    const frozen = JSON.stringify(inp);
    const a = evaluateSkeptic(inp);
    expect(JSON.stringify(inp)).toBe(frozen);
    expect(evaluateSkeptic(inp)).toEqual(a);
  });
  it('combining the queue and the open stage keeps the stricter verdict and the smaller size', () => {
    const q = { verdict: 'REDUCE' as const, mult: 0.5, reasons: ['a'] };
    expect(combineVerdicts(q, { verdict: 'PASS', mult: 1, reasons: ['b'] })).toMatchObject({ verdict: 'REDUCE', mult: 0.5 });
    expect(combineVerdicts(q, { verdict: 'REDUCE', mult: 0.75, reasons: ['b'] })).toMatchObject({ verdict: 'REDUCE', mult: 0.5 });
    expect(combineVerdicts(q, { verdict: 'VETO', mult: 0, reasons: ['b'] })).toMatchObject({ verdict: 'VETO', mult: 0 });
    expect(combineVerdicts(null, { verdict: 'PASS', mult: 1, reasons: [] })).toMatchObject({ verdict: 'PASS', mult: 1 });
    // a stage can never raise what the other one cut, even with a broken multiplier
    expect(combineVerdicts(q, { verdict: 'PASS', mult: 7 as any, reasons: [] }).mult).toBeLessThanOrEqual(0.5);
  });
});

describe('skeptic: the fill decision with a skeptic multiplier', () => {
  const cfg = STRATEGIES.find((s) => s.id === 'pullback_rsi2')!;
  const book = (cash = 9000) => ({ equity: 10000, cash, holdings: [], paused: false, held: () => false });
  const ord = (reserved = 20) => ({ symbol: 'ACME', strategyId: cfg.id, maxEntry: null, plan: null, reserved: { shares: reserved, cost: reserved * 50, risk: 10 } });
  const fill = (sk?: { mult: number } | null, reserved = 20) => decideDailyFill(ord(reserved), cfg, 50, book(), PORTFOLIO_ALLOC_V1, COST_PER_SIDE, 'wait', sk);
  it('no skeptic: unchanged', () => {
    const d = fill(undefined);
    expect(d.kind).toBe('fill');
  });
  it('REDUCE only shrinks; the binding says why; ticker and price are untouched', () => {
    const full = fill(null) as any;
    const half = fill({ mult: 0.5 }) as any;
    expect(half.kind).toBe('fill');
    expect(half.shares).toBe(Math.floor(full.shares * 0.5));
    expect(half.shares).toBeLessThan(full.shares);
    expect(half.binding).toBe('skeptic reduce');
    expect(half.entry).toBe(full.entry);
    expect(half.st.managed ? half.st.sharesOpen : half.shares).toBe(half.shares);
  });
  it('a multiplier above 1 (or broken) never enlarges the order', () => {
    const full = fill(null) as any;
    for (const mult of [1, 1.5, 100, NaN, Infinity]) expect((fill({ mult }) as any).shares).toBeLessThanOrEqual(full.shares);
  });
  it('REDUCE that leaves less than one share is a recorded skip, not a one-share buy', () => {
    const d = fill({ mult: 0.1 }, 3) as any;
    expect(d.kind).toBe('drop');
    expect(d.status).toBe('skipped');
    expect(d.reason).toMatch(/skeptic REDUCE/);
  });
});

describe('skeptic: intraday range sleeves (the hook the 1h / 4h engine uses)', () => {
  const T0 = Date.UTC(2026, 11, 1, 14, 30), H = 3600e3;
  const R: LadderRules = { startingEquity: 10000, riskPerTrade: 0.0025, maxPositionPct: 0.15, minCashReserve: 0.2, maxOpenRisk: 0.04, maxEntriesPerDay: 10, maxEntriesPerStockPerDay: 2, drawdownPause: 0.1, costPerSide: 0.0005, staleMs: 4 * 24 * H };
  const plan = { partialFrac: 0.5, trailAtrMult: 3, timeStopBars: 15, maxBars: 40 };
  const bar = (t: number): IBar => ({ d: '2026-12-01 10:30', s: '2026-12-01', t, o: 100, h: 101, l: 99, c: 100, v: 100 });
  const run = (sk: any) => {
    const a: LAccount = { name: 't', cash: 10000, hwm: 10000, paused: false, lastT: 0, lastDate: '', positions: [], orders: [], entries: {}, ledger: [], equity: {}, log: [] };
    a.orders.push({ symbol: 'X', signalDate: 'x', signalT: T0, refPrice: 100, maxEntry: null, score: 1, plan: { stop: 95, target: 110, atr: 2, rewardRisk: 2 }, notes: [], status: 'pending', skeptic: sk });
    stepAccount(a, T0 + H, new Map([['X', { bar: bar(T0 + H), i: 0 }]]), R, plan, null, { size: (o) => { const r = skepticSizing({ shares: 10, binding: 'position cap' }, o.skeptic); return { shares: r.shares, binding: r.binding, skip: r.skip }; } });
    return a;
  };
  it('no verdict or a PASS: the portfolio size; an enforced REDUCE: fewer shares, never more', () => {
    expect(run(undefined).positions[0].shares).toBe(10);
    expect(run({ enforced: true, verdict: 'PASS', mult: 1 }).positions[0].shares).toBe(10);
    expect(run({ enforced: true, verdict: 'REDUCE', mult: 0.5 }).positions[0].shares).toBe(5);
    expect(run({ enforced: true, verdict: 'REDUCE', mult: 3 }).positions[0].shares).toBe(10); // a broken multiplier cannot enlarge
    expect(run({ enforced: false, verdict: 'REDUCE', mult: 0.5 }).positions[0].shares).toBe(10); // shadow: shown, not applied
  });
  it('a REDUCE that leaves under one share is a recorded skip', () => {
    const a = run({ enforced: true, verdict: 'REDUCE', mult: 0.05 });
    expect(a.positions).toHaveLength(0);
    expect(a.orders[0]).toMatchObject({ status: 'skipped', statusReason: expect.stringMatching(/skeptic REDUCE/) });
  });
});
