import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { dailyOf, rollupOf, scoreHeadline, SENTIMENT_METHOD, Row } from './sentiment';

describe('sentiment_dir@1.0.0 scorer (direction, not tone)', () => {
  const cases: [string, 'bullish' | 'bearish' | 'neutral'][] = [
    ['Morgan Stanley upgrades Acme to Overweight', 'bullish'],
    ['Acme raises full-year guidance after record revenue', 'bullish'],
    ['Acme downgraded to Sell as margins shrink', 'bearish'],
    ['Acme cuts outlook, shares tumble', 'bearish'],
    ['Acme faces DOJ investigation and class action lawsuit', 'bearish'],
    ['Acme files for Chapter 11 bankruptcy', 'bearish'],
    ['Acme announces public offering of 5 million shares', 'bearish'],
    ['Acme to hold annual meeting on Tuesday', 'neutral'],
    ['Is Acme Stock a Buy After Surging 40%?', 'neutral'], // question → no direction read
    ['Rosen Law Firm encourages Acme investors to inquire about securities class action', 'neutral'],
    ['Strong Capital Management LLC buys 10,000 shares of Acme', 'neutral'], // fund write-up
  ];
  for (const [t, want] of cases) it(`${want}: ${t}`, () => expect(scoreHeadline(t).label).toBe(want));
  it('is deterministic, bounded and carries the rule ids that fired', () => {
    const a = scoreHeadline('Acme beats estimates, raises guidance, wins contract and surges');
    expect(a).toEqual(scoreHeadline('Acme beats estimates, raises guidance, wins contract and surges'));
    expect(a.score).toBeLessThanOrEqual(1); expect(a.score).toBeGreaterThan(0);
    expect(a.hits).toEqual(expect.arrayContaining(['beat', 'guidance_up', 'contract_win', 'move_up']));
    expect(SENTIMENT_METHOD).toBe('sentiment_dir@1.0.0');
  });
  it('market rules apply only to market headlines', () => {
    const t = 'Stocks rally as yields fall and inflation cools';
    expect(scoreHeadline(t, true).label).toBe('bullish');
    expect(scoreHeadline('Stocks sell-off deepens on recession fears', true).label).toBe('bearish');
  });
});

describe('daily roll-up and bullish streak', () => {
  const r = (day: string, label: Row['label'], headline = `${day} ${label} ${Math.random()}`): Row => ({ symbol: 'ACME', publishedAt: `${day}T15:00:00Z`, score: label === 'bullish' ? 0.67 : label === 'bearish' ? -0.67 : 0, label, headline });
  it('streak counts consecutive most-recent NEWS days with net > 0; days without headlines do not break it', () => {
    const rows = [r('2026-11-10', 'bearish'), r('2026-11-24', 'bullish'), r('2026-11-26', 'bullish'), r('2026-11-26', 'neutral'), r('2026-12-01', 'bullish')];
    const x = rollupOf('ACME', rows, '2026-12-02');
    expect(x.windows['28d'].streak).toBe(3);
    expect(x.windows['28d'].bullishDays).toBe(3);
    expect(x.windows['28d'].newsDays).toBe(4);
    expect(x.windows['14d'].newsDays).toBe(3); // 11-10 is outside the 14-day window
  });
  it('a bearish latest day resets the streak; later days are ignored by as-of', () => {
    const rows = [r('2026-11-24', 'bullish'), r('2026-11-30', 'bearish'), r('2026-12-05', 'bullish')];
    expect(rollupOf('ACME', rows, '2026-12-02').windows['28d'].streak).toBe(0);
    expect(rollupOf('ACME', rows, '2026-11-25').windows['28d'].streak).toBe(1);
  });
  it('the same story from two outlets counts once; broad round-ups are not counted', () => {
    const a = { ...r('2026-12-01', 'bullish', 'Acme Beats Estimates!') }, b = { ...r('2026-12-01', 'bullish', 'Acme beats estimates') };
    expect(dailyOf([a, b])[0].n).toBe(1);
    expect(dailyOf([{ ...a, broad: true }])).toHaveLength(0);
  });
});

describe('record only', () => {
  const dir = join(__dirname, '..');
  const src = (f: string) => readFileSync(join(dir, f), 'utf8');
  it('the sentiment service injects no paper / strategy / portfolio model and imports no trading code', () => {
    const s = src('sentiment.service.ts');
    expect(s).not.toMatch(/PaperService|PaperOrder|PaperPosition|PaperAccount|'Ledger'|core\/portfolio|core\/strategies|paper\.service/);
  });
  it('nothing in the trading path reads sentiment', () => {
    const users = readdirSync(dir).concat(readdirSync(join(dir, 'core')).map((f) => 'core/' + f))
      .filter((f) => f.endsWith('.ts') && !f.includes('.spec.') && /sentiment_dir|SentimentService|NewsSentiment|core\/sentiment|lq_news_sentiment/.test(src(f)) && !/^(core\/)?sentiment|^core\/news\.ts$|news\.service/.test(f));
    // the only non-sentiment files allowed to mention it: module wiring, scheduler hook, controller read endpoint, schemas,
    // and the AI read of the news (LQ-16, display only: it reads our stocks' headlines, nothing in trading reads it back)
    expect(users.sort()).toEqual(['lquid.controller.ts', 'lquid.module.ts', 'lquid.schemas.ts', 'news-breakdown.service.ts', 'scheduler.service.ts']);
    for (const f of ['paper.service.ts', 'core/strategies.ts', 'core/portfolio.ts', 'provisional.service.ts', 'analysis.service.ts', 'intraday.service.ts']) expect(src(f)).not.toMatch(/sentiment_dir|SentimentService|NewsSentiment|core\/sentiment/);
  });
});
