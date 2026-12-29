import { Bar } from './types';

/**
 * News layer v1 (news_v1@1.2.0) — transparent rules, no ML, locked. 1.1.0 (Dec 2026): holder share sales are insider lines, not offerings (docs/NEWS-CLASSIFIER-1.1.md).
 * 1.2.0 (LQ-9, Dec 2026): headlines must be about the exact company, and "diluted EPS" earnings lines are not dilution (docs/NEWS-CLASSIFIER-1.2.md).
 * A filter and recorded context, not a strategy. See docs/LQUID-MVP-PLAN.md.
 */
export const NEWS_RULES = Object.freeze({
  version: 'news_v1@1.2.0',
  windowSessions: 3, // "recent" = after the close 3 sessions before the signal, through the evaluation time
  normalSessions: 30, // trailing normal for news volume (≥ 20 covered sessions required)
  heavyVolumeRatio: 2, // news volume ≥ 2× its own 30-session normal = heavy
  heavySources: 2, // or a bad story carried by ≥ 2 distinct outlets
  absorptionMaxDropAtr: 1, // "small dip": move since the bad news no worse than −1 ATR
  bigMoveAtr: 2, // "big move": |day move| ≥ 2 ATR
  minorNewsRatio: 1.5, // "minor news": volume ratio < 1.5 and no bad story
  clusterJaccard: 0.5, // same story across outlets: title-token Jaccard ≥ 0.5 within 48h
  broadTickerLimit: 5, // market round-ups tagged with > 5 tickers are context only, not counted
});

export type Category =
  | 'institutional'
  | 'offering' | 'legal' | 'guidance_cut' | 'downgrade' | 'guidance_raise' | 'upgrade'
  | 'earnings' | 'mna' | 'product' | 'legal_solicitation' | 'insider' | 'other';
export const BAD: Category[] = ['offering', 'legal', 'guidance_cut', 'downgrade'];
/** Event categories: same category within 48h = one event, however the outlets word it. */
export const EVENT_CATS: Category[] = ['offering', 'legal', 'guidance_cut', 'downgrade', 'guidance_raise', 'upgrade', 'earnings'];
export const CATEGORY_LABEL: Record<Category, string> = {
  offering: 'Offering / dilution', legal: 'Legal / regulatory / SEC', guidance_cut: 'Guidance cut', downgrade: 'Analyst downgrade',
  guidance_raise: 'Guidance raise', upgrade: 'Analyst upgrade', earnings: 'Earnings', mna: 'M&A', product: 'Product / business',
  legal_solicitation: 'Law-firm solicitation', institutional: 'Fund position change', insider: 'Insider filing', other: 'Other',
};

/** Keyword rules, checked in this order; first match is the category. */
export const CATEGORY_RULES: [Category, RegExp][] = [
  ['legal_solicitation', /\b(rosen law|pomerantz|levi & korsinsky|bronstein|glancy|faruqi|robbins geller|kessler topaz|bragar|schall law|gross law|portnoy|kirby mcinerney|holzer|frank r\. cruz|shareholder alert|investor alert|investors? who (lost|purchased)|class action (lawsuit )?(filed|reminder|deadline)|lead plaintiff deadline|encourages? .{0,40}investors?)\b/i],
  ['institutional', /\b(llc|l\.?p\.?|management|advisors?|advisory|capital|partners|wealth|investments?|asset|trust co\w*|bank)\b.{0,40}\b(sells?|buys?|acquires?|purchases?|trims?|boosts?|raises?|lowers?|reduces?|cuts?|increases?|decreases?|grows?|has|holds?)\b.{0,40}\b(shares|stake|position|holdings)\b/i],
  ['insider', /\b((insider|director|ceo|cfo|coo|officer|executive|chairman|founder|president)('s)?\b.{0,40}\b(sells?|sold|sale|buys?|bought|selling|buying|unloads?|dumps?)\b|\b(sale|sales|selling|purchase) (of [\d,.]+[- ]shares )?by .{0,50}\b(chairman|ceo|cfo|director|insider|founder|executive|officer)\b|form 144|form 4\b)/i],
  // news_v1 1.2 (LQ-9): "dilut..." is dilution, but not in earnings lines ("diluted earnings per share fell", "$1.10 per diluted share").
  ['offering', /\b((public|secondary|follow-on|registered direct|stock|share|equity|common stock|convertible( senior)? notes?) offering|at[- ]the[- ]market|atm (program|offering)|prices? .{0,30}offering|share sale|(?<!per )dilut\w*(?! (earnings|eps|net|loss|losses|income|profit|share\b|shares? outstanding|per share))|shelf registration|private placement)\b/i],
  // news_classifier 1.1 (Dec 9, 2026): a holder selling shares it already owns ("Brady Brewer sells 2,229 Starbucks shares",
  // "Rep. X Sells Shares of Union Pacific", "SVP Sells 7,995 Shares") is not a company offering and is not dilution.
  // Before 1.1 the offering rule matched any "sells ... shares" and vetoed buys on it. Explicit offering wording above still wins.
  ['insider', /\b(sells?|sold|unloads?|trims?|dumps?) ([\d,.]+(k| thousand| million)? )?(\S+ ){0,3}shares\b|\b(evp|svp|vp|rep\.|representative|senator)\b.{0,40}\b(sells?|sold|buys?|bought)\b/i],
  ['legal', /\b(lawsuit|sues|sued|subpoena|investigation|probe|indict\w*|charged|antitrust|doj|ftc|sec (charges|investigation|probe|settlement)|recall|fda (warning|rejects?)|complete response letter|warning letter|fined|fines|penalt\w+|settle(s|d|ment)?|securities fraud|delist\w*|non-?compliance|restate\w*|material weakness|bankrupt\w*|chapter 11)\b/i],
  ['guidance_cut', /\b((cuts?|lowers?|slash\w*|reduces?|trims?|withdraws?|pulls?) .{0,25}(guidance|outlook|forecast)|(guidance|outlook|forecast) .{0,20}(below|misses|disappoint\w*|cut|lowered)|weak(er)? (guidance|outlook|forecast)|profit warning)\b/i],
  ['downgrade', /\b(downgrade[sd]?|cuts? .{0,20}(price )?target|lowers? .{0,20}price target|price target (cut|lowered|slashed)|to (sell|underperform|underweight) from)\b/i],
  ['guidance_raise', /\b((raises?|raised|boosts?|lifts?|ups|hikes?) .{0,25}(guidance|outlook|forecast)|(guidance|outlook|forecast) .{0,20}(above|tops|beats|raised)|strong(er)? (guidance|outlook|forecast))\b/i],
  ['upgrade', /\b(upgrade[sd]?|raises? .{0,20}(price )?target|price target (raised|hiked|boosted)|initiat\w+ .{0,30}(buy|outperform|overweight)|to (buy|outperform|overweight) from)\b/i],
  ['earnings', /\b(earnings|eps|quarterly results|q[1-4] (results|revenue|sales)|(first|second|third|fourth)[- ]quarter|fiscal (q[1-4]|quarter|year) results|revenue (beat|miss)|beats? estimates|miss(es)? estimates|8-K 2\.02)\b/i],
  ['mna', /\b(acquires?|acquisition|merger|merge|to buy|takeover|buyout|tender offer|agrees? to (sell|buy)|divest\w*|spin-?off)\b/i],
  ['product', /\b(launch\w*|unveil\w*|introduc\w*|partnership|partners with|collaborat\w*|contract|wins? .{0,20}(deal|order|award)|orders?|ships?|shipping|release[sd]?|expands?|customer|design win)\b/i],
];
export const categorize = (text: string): Category => CATEGORY_RULES.find(([, re]) => re.test(text))?.[0] ?? 'other';

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Company word used for relevance: first word of the filing name. All-caps filing names match case-insensitively. */
export function nameWord(name: string | null | undefined): string | null {
  if (!name) return null;
  return name.replace(/[,.]/g, ' ').split(/\s+/).find((x) => x.length >= 2 && !/^(the|inc|corp)$/i.test(x)) ?? null;
}
const nameRe = (name: string | null, prefix = '(^|[^A-Za-z])') => {
  const w = nameWord(name);
  if (!w) return null;
  const ci = name === name!.toUpperCase();
  return new RegExp(`${prefix}${esc(w)}([^A-Za-z]|$)`, ci ? 'i' : '');
};
/**
 * news_v1 1.2 (LQ-9): other companies whose names start like ours. A headline that names only one of
 * these is about that company, not our stock (Coca-Cola Consolidated's shelf filing blocked KO 3 times).
 */
export const LOOKALIKES: Record<string, RegExp> = {
  KO: /\bCoca[- ]?Cola[- ](Consolidated|Europacific|FEMSA|HBC|Hellenic|Bottling|Icecek|İçecek|Amatil|Beverages)\b/gi,
};
/** Exchanges outside the US: our ticker tagged with one of these is another company's listing ("TSXV:CSX"). */
const FOREIGN_EXCHANGE = /^(TSXV?|TSX-V|CVE|CSE|CNSX|NEO|ASX|LSE|LON|AIM|HKEX|HKG|SGX|NSE|BSE|TYO|JPX|KRX|FWB|FRA|ETR|XETRA|SIX|EPA|BIT|STO|OSL|CPH|HEL|JSE|BMV|TASE)$/i;
/** A company name's legal ending: "Clean Seed Capital Group Ltd. (CSX)" names that company as the tag's owner. */
const CORP_END = /\b(inc|corp|corporation|co|company|ltd|limited|plc|group|holdings?|ag|sa|nv|se|llc|lp)\.?,?\s*$/i;
/** Any ticker tag: "(CSX)", "(NYSE:CSX)", "$CSX", "NASDAQ: ALAB" (bare exchange tags only for named exchanges). */
const ANY_TAG = new RegExp(`\\((?:[A-Za-z-]+:\\s?)?[A-Z][A-Z0-9.-]{0,6}\\)|\\$[A-Z][A-Z0-9.]{0,6}\\b|\\b(?:NYSE|NASDAQ|Nasdaq|NYSEARCA|NYSEAMERICAN|AMEX|OTC|OTCMKTS|${FOREIGN_EXCHANGE.source.slice(2, -2)}):\\s?[A-Z][A-Z0-9.]{0,6}\\b`, 'g');
const unLookalike = (title: string, symbol: string) => (LOOKALIKES[symbol] ? title.replace(LOOKALIKES[symbol], ' ') : title);
/** Our ticker tags in the headline, each with whether it is really ours (a US listing of our company). */
function ourTags(title: string, symbol: string, name: string | null): boolean[] {
  const nre = nameRe(name);
  const tre = new RegExp(`(?:([A-Za-z-]+):\\s?|\\(|\\$)${esc(symbol)}\\b`, 'g');
  return [...title.matchAll(tre)].map((m) => {
    if (m[1] && FOREIGN_EXCHANGE.test(m[1])) return false; // another exchange's listing
    // the company named right before the tag owns it: a different company name ("... Group Ltd. (CSX)") means it isn't ours
    const before = title.slice(0, m.index).replace(/\($/, '').trimEnd().split(/\s+/).slice(-6).join(' ');
    if (CORP_END.test(before) && !(nre?.test(before) || new RegExp(`\\b${esc(symbol)}\\b`).test(before))) return false;
    return true;
  });
}
/**
 * Relevance: the headline names the company (first word of its SEC name, e.g. "Astera", "Ford", "AT&T";
 * case-sensitive unless the SEC name is all caps) or tags the ticker explicitly ("(ALAB)", "$ALAB",
 * "NASDAQ:ALAB"). A bare upper-case word is not enough (SNAP the program vs. Snap Inc.).
 * 1.2 (LQ-9): the exact company only. A look-alike company's name ("Coca-Cola Consolidated" for KO) does not
 * count; a ticker inside a tag is not a name mention; and our ticker tagged on a foreign exchange or right after
 * another company's name ("Clean Seed Capital Group Ltd. (CSX)") is that company's, not ours.
 */
export function relevant(title: string, symbol: string, name: string | null): boolean {
  const t = unLookalike(title, symbol);
  const re = nameRe(name);
  if (re && re.test(t.replace(ANY_TAG, ' '))) return true;
  return ourTags(t, symbol, name).some(Boolean);
}
/**
 * For feeds already tagged to our ticker (Nasdaq, Alpaca), which skip the name check: true when the headline is
 * plainly about another company that only looks like ours (a look-alike name or our ticker on another listing)
 * and doesn't name us as well.
 */
export function otherCompany(title: string, symbol: string, name: string | null): boolean {
  const lookalike = unLookalike(title, symbol) !== title;
  const tags = ourTags(title, symbol, name);
  if (!lookalike && !(tags.length && !tags.some(Boolean))) return false;
  return !relevant(title, symbol, name);
}
/** Category for this stock: analyst headlines where the company is the broker ("… cut by JPMorgan") are not about it. */
export function classify(title: string, symbol: string, name: string | null): Category {
  const c = categorize(title);
  const re = nameRe(name, '\\b(by|at|from)\\s+');
  if ((c === 'downgrade' || c === 'upgrade') && re && re.test(title)) return 'other';
  return c;
}

/** Small finance lexicon (inspired by Loughran & McDonald 2011 word lists, trimmed to headline language). */
export const POS_WORDS = ['beat', 'beats', 'tops', 'surge', 'surges', 'soar', 'soars', 'jump', 'jumps', 'rally', 'rallies', 'gain', 'gains', 'record', 'strong', 'stronger', 'growth', 'raise', 'raises', 'raised', 'upgrade', 'upgraded', 'outperform', 'buy', 'bullish', 'win', 'wins', 'award', 'approval', 'approved', 'profit', 'profitable', 'exceeds', 'exceeded', 'boost', 'boosts', 'rebound', 'rebounds', 'higher', 'climbs', 'rises', 'positive', 'upbeat', 'optimistic', 'momentum', 'expands', 'accelerat'];
export const NEG_WORDS = ['miss', 'misses', 'missed', 'falls', 'fall', 'drop', 'drops', 'plunge', 'plunges', 'sink', 'sinks', 'slump', 'slumps', 'tumble', 'tumbles', 'crash', 'weak', 'weaker', 'cut', 'cuts', 'lower', 'lowers', 'downgrade', 'downgraded', 'underperform', 'sell', 'bearish', 'loss', 'losses', 'lawsuit', 'probe', 'investigation', 'warning', 'warns', 'decline', 'declines', 'slides', 'concern', 'concerns', 'risk', 'risks', 'offering', 'dilution', 'recall', 'fraud', 'delay', 'delays', 'layoffs', 'negative', 'disappoint', 'worst', 'sell-off', 'selloff', 'pressure', 'pressured', 'fears', 'short'];
const POS = new Set(POS_WORDS), NEG = new Set(NEG_WORDS);
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9\- ]/g, ' ').split(/\s+/).filter(Boolean);
/** (pos − neg) / (pos + neg), 0 when neither; words with prefix 'accelerat' match by prefix. */
export function sentiment(text: string): number {
  let p = 0, n = 0;
  for (const w of words(text)) {
    if (POS.has(w) || w.startsWith('accelerat')) p++;
    else if (NEG.has(w)) n++;
  }
  return p + n ? (p - n) / (p + n) : 0;
}

export interface NewsItem {
  source: string; // nasdaq | google | sec | yahoo | alpaca
  publisher: string;
  title: string;
  url?: string;
  publishedAt: string; // ISO UTC
  broad?: boolean; // market round-up, context only
  category?: Category;
  sentiment?: number;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'is', 'are', 'as', 'at', 'by', 'with', 'from', 'its', 'it', 's', 'this', 'that', 'after', 'stock', 'stocks', 'shares', 'inc', 'corp']);
const tokens = (t: string) => new Set(words(t.replace(/ - [^-]+$/, '')).filter((w) => !STOP.has(w) && w.length > 1));
const jaccard = (a: Set<string>, b: Set<string>) => { let i = 0; a.forEach((x) => b.has(x) && i++); return i / Math.max(1, a.size + b.size - i); };

export interface Story { title: string; publishedAt: string; category: Category; sentiment: number; sources: string[]; publishers: string[]; items: number; url?: string }

/** Same story across outlets → one cluster; distinct publishers = outlets agreeing. */
export function cluster(items: NewsItem[]): Story[] {
  const sorted = [...items].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const cl: { tok: Set<string>; t0: number; its: NewsItem[] }[] = [];
  for (const it of sorted) {
    const tok = tokens(it.title);
    const t = Date.parse(it.publishedAt);
    const cat = it.category ?? categorize(it.title);
    const hit = it.source === 'sec' ? null : cl.find((c) => c.its[0].source !== 'sec' && Math.abs(t - c.t0) <= 48 * 3600e3 && (jaccard(tok, c.tok) >= NEWS_RULES.clusterJaccard || (EVENT_CATS.includes(cat) && (c.its[0].category ?? categorize(c.its[0].title)) === cat)));
    if (hit) hit.its.push(it);
    else cl.push({ tok, t0: t, its: [it] });
  }
  return cl.map((c) => {
    const cats = c.its.map((x) => x.category ?? categorize(x.title));
    const bad = cats.find((x) => BAD.includes(x));
    const cat = bad ?? cats.find((x) => x !== 'other') ?? 'other';
    const sent = c.its.reduce((a, x) => a + (x.sentiment ?? sentiment(x.title)), 0) / c.its.length;
    return { title: c.its[0].title, url: c.its[0].url, publishedAt: c.its[0].publishedAt, category: cat, sentiment: sent, sources: [...new Set(c.its.map((x) => x.source))], publishers: [...new Set(c.its.map((x) => x.publisher || x.source))], items: c.its.length };
  });
}

/** Session close in UTC ms (16:00 America/New_York; DST from the US rule). */
export function closeUtc(d: string): number {
  const [y, m, day] = d.split('-').map(Number);
  const nth = (month: number, n: number) => { const f = new Date(Date.UTC(y, month, 1)).getUTCDay(); return 1 + ((7 - f) % 7) + 7 * (n - 1); };
  const dstStart = Date.UTC(y, 2, nth(2, 2)), dstEnd = Date.UTC(y, 10, nth(10, 1));
  const t = Date.UTC(y, m - 1, day);
  return t + ((t >= dstStart && t < dstEnd ? 20 : 21) * 3600e3);
}

export interface NewsRead {
  version: string;
  asOf: string; // session date
  through: string; // ISO time of the latest news considered
  sources: Record<string, string>; // per source: ok / failed reason / not configured
  storiesRecent: number;
  storiesToday: number;
  normalPerSession: number | null;
  volumeRatio: number | null;
  distinctPublishersRecent: number;
  sentiment: number | null;
  categories: Record<string, number>;
  bad: { title: string; category: Category; publishers: number; publishedAt: string }[];
  dayMovePct: number;
  gapPct: number;
  dayMoveAtr: number;
  moveSinceBadAtr: number | null;
  heavyBad: boolean;
  absorption: boolean;
  bigDropMinorNews: boolean;
  bigMoveOnNews: boolean;
  veto: boolean;
  vetoReason: string;
  positiveConfirm: boolean; // for PEAD: positive news in the window
  size: { marketCap: number | null; bucket: string; avgDollarVolume: number | null };
  stories: Story[];
}

export function sizeBucket(mc: number | null) {
  if (mc == null) return 'unknown';
  return mc >= 200e9 ? 'mega' : mc >= 10e9 ? 'large' : mc >= 2e9 ? 'mid' : mc >= 300e6 ? 'small' : 'micro';
}

/**
 * News read for session i. Recent window = (close of session i−3, endMs]. endMs is the evaluation
 * time (live: now; it includes after-close news on day i, which matters for a next-open buy).
 * Volume normal = average distinct stories per session over the 30 sessions before the window.
 */
export function newsRead(items: NewsItem[], bars: Bar[], atr14: number[], i: number, endMs: number, sources: Record<string, string>, marketCap: number | null): NewsRead {
  const R = NEWS_RULES;
  const counted = items.filter((x) => !x.broad);
  const stories = cluster(counted).filter((s) => Date.parse(s.publishedAt) <= endMs);
  const wStart = i - R.windowSessions >= 0 ? closeUtc(bars[i - R.windowSessions].d) : -Infinity;
  const recent = stories.filter((s) => Date.parse(s.publishedAt) > wStart);
  const today = stories.filter((s) => Date.parse(s.publishedAt) > (i > 0 ? closeUtc(bars[i - 1].d) : -Infinity) && Date.parse(s.publishedAt) <= endMs);
  const nStart = i - R.windowSessions - R.normalSessions;
  let normal: number | null = null;
  if (nStart >= 0 && stories.length) {
    // average over the sessions our stored history actually covers (≥ 20 of the 30 required)
    const oldest = Date.parse(stories[0].publishedAt);
    let first = nStart;
    while (first < i - R.windowSessions && closeUtc(bars[first].d) < oldest) first++;
    const covered = i - R.windowSessions - first;
    if (covered >= 20) {
      const a = closeUtc(bars[first].d);
      normal = stories.filter((s) => { const t = Date.parse(s.publishedAt); return t > a && t <= wStart; }).length / covered;
    }
  }
  const perSessionRecent = recent.length / R.windowSessions;
  const volumeRatio = normal != null ? perSessionRecent / Math.max(normal, 1 / R.normalSessions) : null;
  const cats: Record<string, number> = {};
  recent.forEach((s) => (cats[s.category] = (cats[s.category] || 0) + 1));
  const badStories = recent.filter((s) => BAD.includes(s.category));
  const b = bars[i], pc = i > 0 ? bars[i - 1].c : NaN;
  const atrPct = atr14[i - 1] / pc;
  const dayMovePct = b.c / pc - 1;
  const gapPct = b.o / pc - 1;
  const dayMoveAtr = dayMovePct / atrPct;
  let moveSinceBadAtr: number | null = null;
  if (badStories.length) {
    const t0 = Math.min(...badStories.map((s) => Date.parse(s.publishedAt)));
    // reference = last close at or before the first bad story
    let k = i;
    while (k > 0 && closeUtc(bars[k].d) > t0) k--;
    moveSinceBadAtr = (b.c / bars[k].c - 1) / (atr14[k] / bars[k].c);
  }
  const heavyBad = badStories.length > 0 && (badStories.some((s) => s.publishers.length >= R.heavySources) || (volumeRatio != null && volumeRatio >= R.heavyVolumeRatio));
  // absorption needs at least one session traded after every bad story (latest one included)
  const lastBad = badStories.length ? Math.max(...badStories.map((s) => Date.parse(s.publishedAt))) : Infinity;
  const tradedSince = lastBad <= closeUtc(b.d);
  const absorption = heavyBad && tradedSince && moveSinceBadAtr != null && moveSinceBadAtr > -R.absorptionMaxDropAtr;
  const bigDropMinorNews = dayMoveAtr <= -R.bigMoveAtr && badStories.length === 0 && (volumeRatio == null || volumeRatio < R.minorNewsRatio);
  const bigMoveOnNews = Math.abs(dayMoveAtr) >= R.bigMoveAtr && (badStories.length > 0 || (volumeRatio != null && volumeRatio >= R.heavyVolumeRatio));
  const veto = badStories.length > 0 && !absorption;
  const sent = recent.length ? recent.reduce((a, s) => a + s.sentiment, 0) / recent.length : null;
  const vetoReason = badStories.length
    ? absorption
      ? `bad news (${badStories.map((s) => s.category).join(', ')}) absorbed: ${moveSinceBadAtr!.toFixed(1)} ATR since → no veto`
      : `bad news in last ${R.windowSessions} sessions: ${badStories.map((s) => s.category).join(', ')}${moveSinceBadAtr != null ? ` (${moveSinceBadAtr.toFixed(1)} ATR since)` : ''}${heavyBad ? '' : ' (not heavy)'}${tradedSince ? '' : ' (no session traded since)'}`
    : 'no bad-category news in window';
  const adv = (() => { let s = 0, n = 0; for (let k = Math.max(0, i - 49); k <= i; k++) { s += bars[k].c * bars[k].v; n++; } return n ? s / n : null; })();
  return {
    version: R.version,
    asOf: b.d,
    through: new Date(endMs).toISOString(),
    sources,
    storiesRecent: recent.length,
    storiesToday: today.length,
    normalPerSession: normal,
    volumeRatio,
    distinctPublishersRecent: new Set(recent.flatMap((s) => s.publishers)).size,
    sentiment: sent,
    categories: cats,
    bad: badStories.map((s) => ({ title: s.title, category: s.category, publishers: s.publishers.length, publishedAt: s.publishedAt })),
    dayMovePct, gapPct, dayMoveAtr, moveSinceBadAtr,
    heavyBad, absorption, bigDropMinorNews, bigMoveOnNews, veto, vetoReason,
    positiveConfirm: sent != null && sent > 0 && badStories.length === 0,
    size: { marketCap, bucket: sizeBucket(marketCap), avgDollarVolume: adv },
    stories: recent.sort((a, c) => c.publishedAt.localeCompare(a.publishedAt)).slice(0, 40),
  };
}

/**
 * Company name for the Google News query. SEC names carry a state suffix, with or without spaces
 * ("Rivian Automotive, Inc. / DE", "VERTEX PHARMACEUTICALS INC / MA", "Foo Corp /DE/"); a quoted
 * phrase that keeps it matches nothing, which left RIVN and VRTX with no Google history (Dec 7, 2026).
 */
export function googleName(name: string): string {
  return name
    .replace(/\s*\/\s*[A-Za-z]{2,3}\b\s*\/?/g, ' ')
    .replace(/[,.]/g, ' ')
    .replace(/\b(inc|corp|corporation|co|company|holdings?|ltd|plc|group|n\.?v|s\.?a|class [a-z]|\/de|\/md|the)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
