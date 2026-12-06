/**
 * Market journal (docs/market-journal/README.md): pure helpers. RECORD ONLY: nothing here feeds a strategy, signal or size.
 * One document per ET calendar date in lq_market_journal. Every market field carries its source and fetch time, and a
 * field with no real value is null with a reason (never invented).
 */

export interface JBar { d: string; o?: number; h?: number; l?: number; c: number; v?: number; src?: string }

export type Group = 'index' | 'vol' | 'rates' | 'fx' | 'sector' | 'ai' | 'crypto';
export interface JSym { id: string; yahoo: string; label: string; group: Group; crypto?: boolean; stored?: boolean }

/** `stored`: already in lq_daily_bars (the nightly fills it), so the journal reads it and makes no Yahoo call. */
export const JOURNAL_SYMBOLS: JSym[] = [
  { id: 'SPX', yahoo: '^GSPC', label: 'S&P 500', group: 'index' },
  { id: 'NDX', yahoo: '^NDX', label: 'Nasdaq-100', group: 'index' },
  { id: 'DJI', yahoo: '^DJI', label: 'Dow', group: 'index', stored: true },
  { id: 'RUT', yahoo: '^RUT', label: 'Russell 2000', group: 'index' },
  { id: 'VIX', yahoo: '^VIX', label: 'VIX', group: 'vol', stored: true },
  { id: 'TNX', yahoo: '^TNX', label: '10y yield %', group: 'rates' },
  { id: 'DXY', yahoo: 'DX-Y.NYB', label: 'Dollar index', group: 'fx' },
  ...(['XLK', 'XLF', 'XLE', 'XLV', 'XLI', 'XLY', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC'].map((s) => ({ id: s, yahoo: s, label: s, group: 'sector' as Group }))),
  ...(['NVDA', 'MSFT', 'GOOGL', 'META', 'AMZN', 'AVGO', 'AMD', 'TSM'].map((s) => ({ id: s, yahoo: s, label: s, group: 'ai' as Group, stored: true }))),
  { id: 'SMH', yahoo: 'SMH', label: 'SMH', group: 'ai' },
  { id: 'SOXX', yahoo: 'SOXX', label: 'SOXX', group: 'ai' },
  { id: 'BTC', yahoo: 'BTC-USD', label: 'Bitcoin', group: 'crypto', crypto: true },
  { id: 'ETH', yahoo: 'ETH-USD', label: 'Ether', group: 'crypto', crypto: true },
];

export const JOURNAL_VERSION = 'journal_v1';
export const BACKFILL_FROM = '2018-02-01'; // first day of alternative.me's crypto Fear & Greed history

export interface JField {
  v: number | null; // close (price, index level, yield %)
  chg: number | null; // fraction vs the previous close (0.012 = +1.2%)
  prev: number | null;
  asOf: string | null; // date of the bar used (ET session date; UTC date for crypto)
  src: string;
  at: string | null; // fetched-at (ISO) of the series
  closed?: boolean; // equities: no session this date, last close carried
  partial?: boolean; // crypto: the UTC day is still running, value = price at fetch time
  why?: string; // reason when v is null
}

export interface Series { bars: JBar[]; src: string; at: string | null; err?: string }

export const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const isWeekend = (d: string) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; };

/** Index of the last bar with date <= d (bars oldest first), or -1. */
export function idxAtOrBefore(bars: JBar[], d: string): number {
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].d <= d) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

/** One field for date d. `todayUtc`: the running UTC day (crypto bars of that day are partial). */
export function fieldFor(sym: JSym, s: Series | undefined, d: string, todayUtc: string): JField {
  const src = s?.src ?? 'yahoo-chart';
  if (!s || !s.bars.length) return { v: null, chg: null, prev: null, asOf: null, src, at: s?.at ?? null, why: s?.err ?? 'no data from the source' };
  const i = idxAtOrBefore(s.bars, d);
  if (i < 0) return { v: null, chg: null, prev: null, asOf: null, src, at: s.at, why: 'before the start of the available history' };
  const b = s.bars[i];
  const out: JField = { v: b.c, chg: null, prev: null, asOf: b.d, src: b.src ?? src, at: s.at };
  if (!sym.crypto && b.d < d) {
    // no session on d (weekend, holiday, or not yet): carry the last close, no move
    out.closed = true;
    if (!isWeekend(d) && d >= todayUtc) out.why = 'session not final yet: last close carried';
    return out;
  }
  if (sym.crypto && b.d < d) { out.v = null; out.why = `no ${sym.label} bar for ${d} (latest ${b.d})`; return out; }
  if (i > 0) { out.prev = s.bars[i - 1].c; out.chg = out.prev ? b.c / out.prev - 1 : null; }
  if (sym.crypto && b.d >= todayUtc) out.partial = true;
  return out;
}

export const HOURLY_SRC = 'yahoo-chart 1h (Yahoo daily bar was empty)';
/** One UTC day's bar from Yahoo hourly rows of that day, for when Yahoo's own daily crypto bar is null.
 *  Needs at least 20 of the 24 hourly closes, else null (we do not guess). */
export function dayFromHourly(day: string, r: any): JBar | null {
  const ts: number[] = r?.timestamp ?? [];
  const q = r?.indicators?.quote?.[0] ?? {};
  const rows = ts.map((t, i) => ({ d: new Date(t * 1000).toISOString().slice(0, 10), o: q.open?.[i], h: q.high?.[i], l: q.low?.[i], c: q.close?.[i], v: q.volume?.[i] }))
    .filter((x) => x.d === day && [x.o, x.h, x.l, x.c].every((y) => typeof y === 'number' && isFinite(y)));
  if (rows.length < 20) return null;
  return { d: day, o: rows[0].o, h: Math.max(...rows.map((x) => x.h)), l: Math.min(...rows.map((x) => x.l)), c: rows[rows.length - 1].c, v: rows.reduce((t, x) => t + (x.v || 0), 0), src: HOURLY_SRC };
}

export interface Fng { v: number | null; label: string | null; asOf: string | null; src: string; at: string | null; why?: string }
export const FNG_SRC = 'alternative.me crypto fear & greed';

/** alternative.me rows -> map UTC date -> {value, label}. */
export function parseFng(data: any): Map<string, { v: number; label: string }> {
  const m = new Map<string, { v: number; label: string }>();
  for (const r of data?.data ?? []) {
    const t = Number(r.timestamp) * 1000;
    const v = Number(r.value);
    if (!isFinite(t) || !isFinite(v)) continue;
    m.set(new Date(t).toISOString().slice(0, 10), { v, label: String(r.value_classification ?? '') });
  }
  return m;
}

export function fngFor(m: Map<string, { v: number; label: string }> | null, d: string, at: string | null, err?: string): Fng {
  if (!m) return { v: null, label: null, asOf: null, src: FNG_SRC, at, why: err ?? 'source unavailable' };
  const r = m.get(d);
  return r ? { v: r.v, label: r.label, asOf: d, src: FNG_SRC, at } : { v: null, label: null, asOf: null, src: FNG_SRC, at, why: `no reading published for ${d}` };
}

export function buildMarket(d: string, series: Map<string, Series>, todayUtc: string) {
  const m: Record<string, JField> = {};
  for (const s of JOURNAL_SYMBOLS) m[s.id] = fieldFor(s, series.get(s.id), d, todayUtc);
  const spx = series.get('SPX');
  const equityOpen = !!spx?.bars.length && spx.bars[idxAtOrBefore(spx.bars, d)]?.d === d;
  return { m, equityOpen };
}

/* ---------- extremes (computed on read from all docs) ---------- */

export interface ExtremeRow { id: string; label: string; v: number | null; d: string | null; note?: string }

export function extremes(docs: any[]): ExtremeRow[] {
  const rows: ExtremeRow[] = [];
  const pick = (id: string, label: string, val: (x: any) => number | null | undefined, dir: 'min' | 'max') => {
    let best: { v: number; d: string } | null = null;
    for (const x of docs) {
      const v = val(x);
      if (v == null || !isFinite(v)) continue;
      if (!best || (dir === 'max' ? v > best.v : v < best.v)) best = { v, d: x.date };
    }
    rows.push({ id, label, v: best?.v ?? null, d: best?.d ?? null });
  };
  const live = (f: any) => (f && !f.closed && !f.partial ? f : null);
  pick('fng_min', 'Lowest crypto Fear & Greed', (x) => x.fng?.v, 'min');
  pick('fng_max', 'Highest crypto Fear & Greed', (x) => x.fng?.v, 'max');
  pick('vix_max', 'Highest VIX close', (x) => live(x.m?.VIX)?.v, 'max');
  pick('vix_min', 'Lowest VIX close', (x) => live(x.m?.VIX)?.v, 'min');
  pick('spx_up', 'Biggest S&P 500 up day', (x) => live(x.m?.SPX)?.chg, 'max');
  pick('spx_dn', 'Biggest S&P 500 down day', (x) => live(x.m?.SPX)?.chg, 'min');
  pick('spx_hi', 'S&P 500 record close', (x) => live(x.m?.SPX)?.v, 'max');
  pick('ndx_up', 'Biggest Nasdaq-100 up day', (x) => live(x.m?.NDX)?.chg, 'max');
  pick('ndx_dn', 'Biggest Nasdaq-100 down day', (x) => live(x.m?.NDX)?.chg, 'min');
  pick('nvda_up', 'Biggest NVDA up day', (x) => live(x.m?.NVDA)?.chg, 'max');
  pick('nvda_dn', 'Biggest NVDA down day', (x) => live(x.m?.NVDA)?.chg, 'min');
  pick('nvda_hi', 'NVDA highest close', (x) => live(x.m?.NVDA)?.v, 'max');
  pick('btc_lo', 'BTC lowest close', (x) => live(x.m?.BTC)?.v, 'min');
  pick('btc_hi', 'BTC highest close', (x) => live(x.m?.BTC)?.v, 'max');
  pick('btc_up', 'Biggest BTC up day', (x) => live(x.m?.BTC)?.chg, 'max');
  pick('btc_dn', 'Biggest BTC down day', (x) => live(x.m?.BTC)?.chg, 'min');
  pick('tnx_hi', 'Highest 10y yield', (x) => live(x.m?.TNX)?.v, 'max');
  pick('tnx_lo', 'Lowest 10y yield', (x) => live(x.m?.TNX)?.v, 'min');
  pick('dxy_hi', 'Highest dollar index', (x) => live(x.m?.DXY)?.v, 'max');
  pick('dxy_lo', 'Lowest dollar index', (x) => live(x.m?.DXY)?.v, 'min');
  return rows;
}

/* ---------- narrative markdown, rendered safely (escape first, then a small subset) ---------- */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function inline(s: string): string {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  // links: only http(s); text and url are already escaped
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>');
  return t;
}

/** Headings (#..###), paragraphs, bullet and numbered lists, block quotes, bold, italics, code, http(s) links. No raw HTML. */
export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flushPara(); closeList(); const n = m[1].length + 1; out.push(`<h${n}>${inline(m[2])}</h${n}>`); continue; }
    if ((m = line.match(/^\s*[-*]\s+(.*)$/))) { flushPara(); if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    closeList();
    para.push(line.trim());
  }
  flushPara(); closeList();
  return out.join('\n');
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
