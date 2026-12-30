/**
 * LQ-15: market-wide news for the floor's news ribbon (display only). Free, public feeds: government and regulators
 * (Federal Reserve, SEC, White House, FTC), the economy (BLS), the market (MarketWatch top stories) and three Google
 * News searches limited to major outlets (policy, economy, big company moves). Alpaca's general news joins when its
 * paper keys are set. Pure helpers here (parsing, cleaning, the price-move filter, grouping the same story from
 * several outlets); fetching and storage live in market-news.service.ts. Nothing here feeds a trading decision.
 */
export type MarketNewsKind = 'policy' | 'economy' | 'company' | 'markets';
export interface MarketFeed { id: string; label: string; kind: MarketNewsKind; url: string; google?: boolean; sec?: boolean; gapMs: number }

/** business and policy outlets (general-news sites bring sport and weather into a search like these) */
const MAJOR = ['reuters.com', 'cnbc.com', 'bloomberg.com', 'wsj.com', 'ft.com', 'axios.com', 'politico.com', 'barrons.com'];
const gnews = (q: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} (${MAJOR.map((s) => `site:${s}`).join(' OR ')}) when:1d`)}&hl=en-US&gl=US&ceid=US:en`;
const HALF_HOUR = 30 * 60e3, HOUR = 60 * 60e3, GOOGLE_GAP = 90 * 60e3; // Google News is shared with the per-stock news: three searches every 90 minutes

export const MARKET_NEWS_FEEDS: MarketFeed[] = [
  { id: 'fed', label: 'Federal Reserve', kind: 'policy', url: 'https://www.federalreserve.gov/feeds/press_all.xml', gapMs: HALF_HOUR },
  { id: 'sec-press', label: 'SEC', kind: 'policy', url: 'https://www.sec.gov/news/pressreleases.rss', sec: true, gapMs: HALF_HOUR },
  { id: 'white-house', label: 'White House', kind: 'policy', url: 'https://www.whitehouse.gov/news/feed/', gapMs: HALF_HOUR },
  { id: 'ftc', label: 'FTC', kind: 'policy', url: 'https://www.ftc.gov/feeds/press-release.xml', gapMs: HOUR },
  { id: 'bls', label: 'Bureau of Labor Statistics', kind: 'economy', url: 'https://www.bls.gov/feed/bls_latest.rss', gapMs: HOUR },
  { id: 'marketwatch', label: 'MarketWatch', kind: 'markets', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', gapMs: HALF_HOUR },
  { id: 'g-policy', label: 'Government and policy', kind: 'policy', google: true, gapMs: GOOGLE_GAP, url: gnews('(Congress OR Senate OR "White House" OR lawmakers OR tariff OR tariffs OR regulators OR antitrust OR "executive order")') },
  { id: 'g-economy', label: 'Economy', kind: 'economy', google: true, gapMs: GOOGLE_GAP, url: gnews('("Federal Reserve" OR Fed OR inflation OR "jobs report" OR GDP OR "interest rates" OR economy OR recession)') },
  { id: 'g-company', label: 'Company moves', kind: 'company', google: true, gapMs: GOOGLE_GAP, url: gnews('(invest OR investment OR acquire OR acquisition OR merger OR partnership OR deal OR contract) billion') },
];
/** Alpaca's general news (Benzinga), only when the paper keys are set. */
export const ALPACA_FEED: MarketFeed = { id: 'alpaca', label: 'Alpaca news', kind: 'markets', url: 'https://data.alpaca.markets/v1beta1/news?limit=50', gapMs: HALF_HOUR };

/** Stories older than this are not news any more (a stale feed stores nothing). */
export const MARKET_NEWS_MAX_AGE_MS = 36 * 3600e3;

export interface RawStory { title: string; url?: string; publisher?: string; publishedAt: Date }

const unxml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x: string, t: string) => { const m = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? unxml(m[1]) : ''; };

/** RSS items (title, link, date, Google's <source> publisher). Items without a title or a readable date are dropped. */
export function parseRss(xml: string): RawStory[] {
  const out: RawStory[] = [];
  for (const x of String(xml).match(/<item[\s>][\s\S]*?<\/item>/g) || []) {
    const title = tag(x, 'title'), at = new Date(tag(x, 'pubDate') || tag(x, 'dc:date'));
    if (!title || !isFinite(+at)) continue;
    out.push({ title, url: tag(x, 'link') || undefined, publisher: tag(x, 'source') || undefined, publishedAt: at });
  }
  return out;
}

/** Google News titles end in " - Publisher": take that off (the publisher is shown on its own). */
export function cleanTitle(title: string, publisher?: string): string {
  let t = title.replace(/\s+/g, ' ').trim();
  if (publisher) { const suf = ` - ${publisher}`; if (t.endsWith(suf)) t = t.slice(0, -suf.length).trim(); }
  t = t.replace(/^opinion\s*\|\s*/i, '');
  return t;
}

const MOVE = '(dip|dips|dipped|slip|slips|slipped|rise|rises|rose|rising|fall|falls|fell|falling|jump|jumps|jumped|slide|slides|slid|drop|drops|dropped|climb|climbs|climbed|surge|surges|surged|sink|sinks|sank|tumble|tumbles|tumbled|plunge|plunges|plunged|soar|soars|soared|gain|gains|gained|lose|loses|lost|edge|edges|edged|rally|rallies|rallied|slump|slumps|slumped|sell-?off|rebound|rebounds|rebounded|up|down|higher|lower)';
/** a number move only counts as a price story when it is about stocks or an index ("inflation rose 2.7%" is news) */
const SUBJECT = /\b(stocks?|shares|dow|s&p|nasdaq|russell|index|indexes|indices|futures|etfs?)\b/i;
const NUM_MOVE: RegExp[] = [
  new RegExp(`\\b${MOVE}\\b[^.]*?\\d+(\\.\\d+)?\\s?(%|percent|points?|pts)`, 'i'),
  new RegExp(`\\d+(\\.\\d+)?\\s?(%|percent|points?|pts)\\b[^.]*?\\b${MOVE}\\b`, 'i'),
];
const PRICE_RES: RegExp[] = [
  /^(stock market today|stocks? (today|to watch)|stocks making the biggest moves|(pre-?market|after-?hours|midday|mid-day) (stock )?movers|biggest (stock )?movers|top (stock )?(gainers|losers)|markets? (wrap|close|open)|stock futures|dow futures|s&p 500 futures|nasdaq futures)\b/i,
  // a market wrap: the market itself is the subject and the headline says which way it went ("US stock futures dip amid…")
  new RegExp(`^(the\\s+)?(us\\s+|u\\.s\\.\\s+)?(stocks?|stock futures|equities|dow|s&p 500|s&p|nasdaq|wall street)\\b.{0,40}?\\b(${MOVE.slice(1, -1)}|losing ground|gaining ground|mixed|flat|steady)\\b`, 'i'),
  /\bwhy\b.*\b(stock|shares)\b.*\b(is|are)\b.*\b(up|down|rising|falling|soaring|sinking|jumping|tumbling|plunging|surging|higher|lower)\b/i,
  /\b(stock|shares)\s+(is|are)\s+(trading\s+)?(up|down|higher|lower)\b.*\btoday\b/i,
  /\b(stocks?|shares|dow|s&p|nasdaq|bitcoin)\b.*\b(\w+ (straight|consecutive)|winning|losing)\s+(daily\s+|weekly\s+|monthly\s+)?(day|days|session|sessions|week|weeks|loss|losses|decline|declines|drop|drops|gain|gains|streak)\b/i, // a run of up or down days
  /\b(hits?|hit|reaches|reached|at)\s+(a\s+)?(new\s+|fresh\s+)?(record|52-week|all-time)\s+(high|low)s?\b/i,
];
/**
 * A story that only reports a price move ("Nvidia stock falls 10%", "Stock market today: Dow rises 300 points",
 * "Premarket movers"): the rest of the floor already shows prices, so the ribbon leaves these out.
 */
export function isPriceMove(title: string): boolean {
  return (SUBJECT.test(title) && NUM_MOVE.some((re) => re.test(title))) || PRICE_RES.some((re) => re.test(title));
}

/** what a broad market price move is about: crypto, commodities, currencies, rates (not one company, not the indexes' daily wrap) */
const BROAD_ASSET = /\b(bitcoin|btc|crypto\w*|ether(eum)?|oil|crude|brent|wti|gold|silver|copper|natural gas|gasoline|diesel|dollar|yen|euro|yuan|treasur\w*|yields?|bonds?|mortgage rates?)\b/i;
/**
 * LQ-16: a price-move story about a broad asset ("Bitcoin plunges 25%", "Oil jumps on supply fears"). The ribbon leaves it
 * out like every price move; the AI read is given it, because such a move has consequences for companies.
 */
export function isBroadMove(title: string): boolean {
  return isPriceMove(title) && BROAD_ASSET.test(title);
}

/** a personal-finance advice column ("Should I dip into my 401(k)…", MarketWatch's Moneyist): not market news */
const ADVICE: RegExp[] = [/\bmoneyist\b/i, /^(should|can|could|do|how (do|can|should)|what (should|do)|where should)\s+(i|we)\b/i, /\bmy (401\(k\)|ira|husband|wife|mother|mom|father|dad|son|daughter|kids|retirement|pension|savings|inheritance|sister|brother|parents)\b/i];
export function isAdvice(title: string): boolean {
  return ADVICE.some((re) => re.test(title));
}

const STOP = new Set('the a an and or of to in on for with as at by from is are was were be its it this that after over into amid says said say will new us u.s'.split(' '));
/** the meaningful words of a headline, for telling the same story apart from a different one */
export function words(title: string): Set<string> {
  return new Set(title.toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9$]+/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w)));
}
/** words that say nothing about which story it is (amounts, "billion", "deal"): two stories sharing only these differ */
const GENERIC = /^(\$?\d[\d.,]*[kmb]?|billion|million|trillion|invest|invests|investment|investments|deal|deals|stock|stocks|shares|market|markets|company|companies|plan|plans|year|next|week|today|report|reports|news|first|more|than|could|would|amid)$/;
/**
 * The same story: most words shared (at least 4, and 60% of the shorter headline's), or 3 shared covering half of the
 * shorter one when one of them names something (a company, a place, a law: not just an amount or "billion").
 */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  let n = 0, named = false;
  for (const w of a) if (b.has(w)) { n++; if (!GENERIC.test(w)) named = true; }
  const small = Math.min(a.size, b.size);
  if (!small || !named) return false;
  return (n >= 4 && n / small >= 0.6) || (n >= 3 && n / small >= 0.5) || (n === small && small >= 2);
}

export interface Story { id: string; headline: string; url?: string; source: string; publishedAt: string; kind: MarketNewsKind; feed: string; also: string[] }
/**
 * One row per story: the same story from several outlets collapses into its first (newest) telling, the other outlets
 * listed in `also`. Input newest first.
 */
export function groupStories(rows: Story[]): Story[] {
  const out: { s: Story; w: Set<string> }[] = [];
  for (const r of rows) {
    const w = words(r.headline);
    const hit = out.find((o) => sameStory(o.w, w));
    if (hit) { if (r.source && r.source !== hit.s.source && !hit.s.also.includes(r.source)) hit.s.also.push(r.source); continue; }
    out.push({ s: { ...r, also: [...r.also] }, w });
  }
  return out.map((o) => o.s);
}
