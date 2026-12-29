import { describe, it, expect } from 'vitest';
import { categorize, sentiment, cluster, newsRead, closeUtc, NewsItem, relevant, otherCompany, classify, nameWord, googleName } from './news';
import { Bar } from './types';

describe('news categories (keyword rules)', () => {
  it.each([
    ['Astera Labs prices $500 million public offering of common stock', 'offering'],
    ['XYZ announces $1B at-the-market equity program', 'offering'],
    ['SEC opens investigation into XYZ accounting', 'legal'],
    ['Rosen Law Firm encourages ALAB investors to inquire about securities class action', 'legal_solicitation'],
    ['XYZ cuts full-year guidance as demand slows', 'guidance_cut'],
    ['Morgan Stanley downgrades XYZ to equal weight', 'downgrade'],
    ['XYZ raises full-year outlook after strong quarter', 'guidance_raise'],
    ['Goldman upgrades XYZ to buy', 'upgrade'],
    ['XYZ Q3 earnings beat estimates', 'earnings'],
    ['XYZ to acquire ABC in $2B deal', 'mna'],
    ['XYZ launches new PCIe 6 retimer', 'product'],
    ['CEO sells 50,000 shares of XYZ', 'insider'],
    ['Astera Labs shares drop 11% after disclosure of 150,000-share sale by board chairman', 'insider'],
    ['Caprock Group LLC Sells 10,351 Shares of Advanced Micro Devices', 'institutional'],
    ['Is XYZ a good stock to own?', 'other'],
    // news_classifier 1.1: holder sales are not offerings (real Dec 3-9, 2026 headlines that vetoed buys)
    ['Brady Brewer sells 2,229 Starbucks shares at $110.00 and hands me a ruler', 'insider'],
    ['Rep. Harriet M. Hageman Sells Shares of Union Pacific Corporation (NYSE:UNP)', 'insider'],
    ['CANADA LIFE ASSURANCE Co Sells 15,526 Shares of Xcel Energy Inc. $XEL', 'insider'],
    ['Boone Boone Sells 5,518 eBay Shares at $114.77', 'insider'],
    ["O'Reilly Automotive (NASDAQ:ORLY) SVP Sells 7,995 Shares of Company Stock", 'insider'],
    ['Dyckerhoff Sells 12,499 Astera Labs Shares on Dec. 2', 'insider'],
    // LQ-4 audit (Dec 10-16, 2026): more holder sales that blocked buys
    ['A 340,086-share sale by a Hewlett Packard Enterprise (HPE) officer is proposed for around $7.9 million', 'insider'],
    ['Gustavo Valle Plans to Sell 15,000 Mondelez Shares', 'insider'],
    ['Laura Fuentes Files to Sell 5,500 Hilton Shares', 'insider'],
    ['Apple General Counsel Newstead Sells 2,398 Shares', 'insider'],
    ['Mark Garrett Exercises Options, Sells 100,000 Snowflake Shares', 'insider'],
    // real offerings still veto
    ['Keurig Dr Pepper Commences $2B Stock Offering To Reduce Debt', 'offering'],
    ['KKR stock: BrightView prices secondary share sale', 'offering'],
    ['Xcel Energy Inc. Prices Upsized $2,200,000,000 Offering of 2.625% Convertible Senior Notes', 'offering'],
    ['XYZ files shelf registration for mixed securities', 'offering'],
  ])('%s → %s', (t, c) => expect(categorize(t)).toBe(c));
});

describe('lexicon sentiment', () => {
  it('scores (pos-neg)/(pos+neg)', () => {
    expect(sentiment('XYZ beats and raises, shares surge')).toBe(1);
    expect(sentiment('XYZ plunges after guidance cut')).toBe(-1);
    expect(sentiment('XYZ beats but shares fall')).toBe(0);
    expect(sentiment('XYZ to present at conference')).toBe(0);
  });
});

describe('dedupe across outlets', () => {
  it('clusters the same story and counts distinct publishers', () => {
    const t = '2026-12-01T15:00:00Z';
    const items: NewsItem[] = [
      { source: 'google', publisher: 'Reuters', title: 'Astera Labs prices $500 million stock offering', publishedAt: t },
      { source: 'google', publisher: 'Bloomberg', title: 'Astera Labs prices $500 million offering of stock - Bloomberg', publishedAt: '2026-12-01T16:00:00Z' },
      { source: 'nasdaq', publisher: 'Zacks', title: 'Why Astera Labs shares are trading lower today', publishedAt: t },
    ];
    const st = cluster(items);
    expect(st).toHaveLength(2);
    const off = st.find((s) => s.category === 'offering')!;
    expect(off.publishers.sort()).toEqual(['Bloomberg', 'Reuters']);
  });
});

describe('closeUtc', () => {
  it('handles DST', () => {
    expect(new Date(closeUtc('2026-07-01')).toISOString()).toBe('2026-07-01T20:00:00.000Z');
    expect(new Date(closeUtc('2026-12-02')).toISOString()).toBe('2026-12-02T21:00:00.000Z');
  });
});

describe('newsRead rules', () => {
  // 60 weekday sessions ending 2026-12-02, flat at 100 with ATR ~2
  const days: string[] = [];
  for (let t = Date.UTC(2026, 11, 2); days.length < 60; t -= 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) days.unshift(d.toISOString().slice(0, 10)); }
  const mk = (lastClose: number): Bar[] => days.map((d, k) => ({ d, o: 100, h: 101, l: 99, c: k === days.length - 1 ? lastClose : 100, v: 1e6 }));
  const atr = days.map(() => 2);
  const i = days.length - 1;
  const at = (d: string, h: number) => new Date(Date.parse(d + 'T00:00:00Z') + h * 3600e3).toISOString();
  const bg: NewsItem[] = days.slice(5, 55).map((d, k) => ({ source: 'google', publisher: 'P' + k, title: `Routine story number ${k} about widgets ${d}`, publishedAt: at(d, 15) }));
  const offer = (d: string, h: number, pubs: string[]): NewsItem[] => pubs.map((p) => ({ source: 'google', publisher: p, title: 'XYZ prices $300 million public offering of common stock', publishedAt: at(d, h) }));
  const end = closeUtc(days[i]) + 3600e3;

  it('vetoes on recent bad news that was not absorbed', () => {
    const r = newsRead([...bg, ...offer(days[i - 1], 15, ['A', 'B'])], mk(96), atr, i, end, {}, 5e9);
    expect(r.bad).toHaveLength(1);
    expect(r.heavyBad).toBe(true);
    expect(r.absorption).toBe(false); // −4% ≈ −2 ATR since
    expect(r.veto).toBe(true);
    expect(r.size.bucket).toBe('mid');
  });
  it('absorption: heavy bad news, small dip → no veto', () => {
    const r = newsRead([...bg, ...offer(days[i - 1], 15, ['A', 'B'])], mk(99.5), atr, i, end, {}, 5e9);
    expect(r.absorption).toBe(true);
    expect(r.veto).toBe(false);
  });
  it('after-close bad news cannot be absorbed yet', () => {
    const r = newsRead([...bg, ...offer(days[i], 22, ['A', 'B'])], mk(100), atr, i, end + 3 * 3600e3, {}, 5e9);
    expect(r.absorption).toBe(false);
    expect(r.veto).toBe(true);
  });
  it('a later after-close bad story blocks absorption even if an earlier one was absorbed', () => {
    const r = newsRead([...bg, ...offer(days[i - 1], 15, ['A', 'B']), { source: 'google', publisher: 'C', title: 'XYZ cuts full-year guidance', publishedAt: at(days[i], 22) }], mk(99.5), atr, i, end + 3 * 3600e3, {}, 5e9);
    expect(r.absorption).toBe(false);
    expect(r.veto).toBe(true);
  });
  it('flags a big drop on minor news and computes the volume ratio vs its own normal', () => {
    const r = newsRead(bg, mk(95), atr, i, end, {}, null);
    expect(r.bigDropMinorNews).toBe(true);
    expect(r.veto).toBe(false);
    expect(r.normalPerSession).not.toBeNull();
    expect(r.volumeRatio).not.toBeNull();
  });
});

describe('relevance and broker check', () => {
  it('needs the company word or an explicit ticker tag', () => {
    expect(relevant('Florida is being sued over its SNAP restrictions', 'SNAP', 'Snap Inc')).toBe(false);
    expect(relevant('Snap shares jump on ad growth', 'SNAP', 'Snap Inc')).toBe(true);
    expect(relevant('Why Is (SNAP) Down?', 'SNAP', 'Snap Inc')).toBe(true);
    expect(nameWord('FORD MOTOR CO')).toBe('FORD');
    expect(relevant('Gilead downgraded at Wells Fargo', 'GILD', 'GILEAD SCIENCES, INC.')).toBe(true);
    expect(relevant('Ford recalls 200,000 trucks', 'F', 'FORD MOTOR CO')).toBe(true);
  });
  it('analyst action by the company itself is not about it', () => {
    expect(classify('BWX Technologies price target lowered at JPMorgan Chase & Co.', 'JPM', 'JPMORGAN CHASE & CO')).toBe('other');
    expect(classify('Wells Fargo downgrades Gilead Sciences', 'GILD', 'GILEAD SCIENCES, INC.')).toBe('downgrade');
  });
  it('same-category event within 48h merges across wording', () => {
    const st = cluster([
      { source: 'google', publisher: 'A', title: 'Wells Fargo Downgrades Gilead Sciences (GILD) to Equal Weight', publishedAt: '2026-12-01T12:00:00Z' },
      { source: 'google', publisher: 'B', title: 'Gilead downgraded at Wells Fargo on limited upside potential', publishedAt: '2026-12-01T15:00:00Z' },
    ]);
    expect(st).toHaveLength(1);
    expect(st[0].publishers).toHaveLength(2);
  });
});

describe('news_v1 1.2 (LQ-9): exact company, and diluted EPS is earnings', () => {
  // real headlines from the LQ-4 audit of Dec 3-16, 2026 blocks
  const CSX = ['CSX', 'CSX CORP'] as const, KO = ['KO', 'COCA COLA CO'] as const, WMT = ['WMT', 'Walmart Inc.'] as const;
  it('CSX: Clean Seed Capital (CSX on another exchange) is not news for our CSX', () => {
    const t = 'Clean Seed Capital Group Ltd. (CSX) Closes $1.2M Financing';
    expect(relevant(t, ...CSX)).toBe(false);
    expect(otherCompany(t, ...CSX)).toBe(true);
    expect(relevant('Clean Seed Capital Group Ltd. (TSXV:CSX) Closes $1.2M Financing', ...CSX)).toBe(false);
    // the real CSX news that day still counts
    const dg = 'Jefferies downgrades CSX to hold';
    expect(relevant(dg, ...CSX)).toBe(true);
    expect(classify(dg, ...CSX)).toBe('downgrade');
    expect(relevant('CSX Corp. (NASDAQ:CSX) price target cut at Jefferies', ...CSX)).toBe(true);
    expect(relevant('CSX Corporation (CSX) Q4 earnings preview', ...CSX)).toBe(true);
    expect(otherCompany(dg, ...CSX)).toBe(false);
  });
  it('KO: Coca-Cola Consolidated (COKE) is not news for Coca-Cola', () => {
    for (const t of [
      'Coca-Cola Consolidated files shelf registration',
      'Coca-Cola Consolidated, Inc. (NASDAQ:COKE) Files Automatic Shelf Registration',
      'Coca-Cola Consolidated shelf registration statement filed with SEC',
    ]) {
      expect(categorize(t)).toBe('offering');
      expect(relevant(t, ...KO)).toBe(false);
      expect(otherCompany(t, ...KO)).toBe(true);
    }
    expect(relevant('Coca-Cola Europacific Partners prices bond offering', ...KO)).toBe(false);
    // Coca-Cola's own news still counts, also when a sister company is named too
    expect(relevant('Coca-Cola raises dividend for 64th year', ...KO)).toBe(true);
    expect(relevant('The Coca-Cola Company (NYSE:KO) shares fall on weak volumes', ...KO)).toBe(true);
    expect(relevant('Coca-Cola and Coca-Cola Consolidated extend bottling deal', ...KO)).toBe(true);
    expect(otherCompany('Coca-Cola beats estimates', ...KO)).toBe(false);
  });
  it('WMT: "diluted earnings per share fell" is earnings, not an offering', () => {
    for (const t of [
      "Walmart's diluted earnings per share fell as investment losses weighed",
      'Walmart diluted EPS falls 5% on equity investment loss',
      'Walmart Q3 adjusted EPS $0.62; diluted EPS $0.58',
      'Walmart earns $1.53 per diluted share in the quarter',
      'Walmart diluted net income per share declines',
    ]) expect(categorize(t)).not.toBe('offering');
    expect(categorize("Walmart's diluted earnings per share fell as investment losses weighed")).toBe('earnings');
  });
  it('real offerings and dilution still block', () => {
    for (const t of [
      'XYZ shares fall on dilution fears after stock offering',
      'Shareholders face dilution as XYZ issues new shares',
      'XYZ announces dilutive equity raise',
      'Keurig Dr Pepper Commences $2B Stock Offering To Reduce Debt',
      'Astera Labs prices $500 million public offering of common stock',
    ]) expect(categorize(t)).toBe('offering');
    expect(relevant('Astera Labs (NASDAQ:ALAB) prices $500 million public offering', 'ALAB', 'Astera Labs, Inc.')).toBe(true);
  });
  it('the news check vetoes on our own offering, not on a sister company\'s', () => {
    const days: string[] = [];
    for (let t = Date.UTC(2026, 11, 14); days.length < 60; t -= 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) days.unshift(d.toISOString().slice(0, 10)); }
    const bars: Bar[] = days.map((d, k) => ({ d, o: 100, h: 101, l: 99, c: k === days.length - 1 ? 96 : 100, v: 1e6 }));
    const atr = days.map(() => 2), i = days.length - 1, end = closeUtc(days[i]) + 3600e3;
    const at = (h: number) => new Date(Date.parse(days[i - 1] + 'T00:00:00Z') + h * 3600e3).toISOString();
    const raw = [
      { source: 'google', publisher: 'A', title: 'Coca-Cola Consolidated files shelf registration', publishedAt: at(15) },
      { source: 'nasdaq', publisher: 'B', title: 'Coca-Cola Consolidated, Inc. (NASDAQ:COKE) Files Automatic Shelf Registration', publishedAt: at(16) },
      { source: 'google', publisher: 'C', title: "Coca-Cola's diluted earnings per share fell in the quarter", publishedAt: at(17) },
    ];
    // the same read-time filter as news.service read()
    const keep = (x: any) => (x.source === 'nasdaq' ? !otherCompany(x.title, ...KO) : relevant(x.title, ...KO));
    const items: NewsItem[] = raw.filter(keep).map((x) => ({ ...x, category: classify(x.title, ...KO) }));
    expect(newsRead(items, bars, atr, i, end, {}, 3e11).veto).toBe(false);
    const own: NewsItem = { source: 'google', publisher: 'D', title: 'Coca-Cola prices $3 billion stock offering', publishedAt: at(18) };
    expect(newsRead([...items, { ...own, category: classify(own.title, ...KO) }], bars, atr, i, end, {}, 3e11).veto).toBe(true);
  });
});

describe('googleName (Google News query name)', () => {
  it('drops SEC state suffixes with or without spaces', () => {
    expect(googleName('Rivian Automotive, Inc. / DE')).toBe('Rivian Automotive');
    expect(googleName('VERTEX PHARMACEUTICALS INC / MA')).toBe('VERTEX PHARMACEUTICALS');
    expect(googleName('Foo Corp /DE/')).toBe('Foo');
  });
  it('keeps ordinary names as before', () => {
    expect(googleName('Apple Inc.')).toBe('Apple');
    expect(googleName('NVIDIA CORP')).toBe('NVIDIA');
    expect(googleName('AT&T Inc.')).toBe('AT&T');
  });
});
