import { categorize } from './news';

/**
 * Headline DIRECTION scorer — sentiment_dir@1.0.0. RECORD ONLY: nothing in strategies, signals, orders or the
 * portfolio reads it. Direction = what the headline implies for the stock's price (an upgrade, a beat, a probe),
 * which is not the same as tone (a "strong" word in a neutral story). Transparent keyword rules, no ML, no tuning:
 * the rules below are frozen for this version; a change is a new version and applies forward only.
 *
 * score = clamp(sum of the weights of the rules that match, −3..3) / 3, so it lies in [−1, 1].
 * label: bullish if the sum ≥ +1, bearish if ≤ −1, else neutral.
 * Neutral by rule (no direction read): questions ("Is X a buy?"), law-firm solicitations, fund-position write-ups.
 */
export const SENTIMENT_METHOD = 'sentiment_dir@1.0.0';
export type Label = 'bullish' | 'bearish' | 'neutral';

type Rule = [id: string, re: RegExp, w: number];
const R = (id: string, re: RegExp, w: number): Rule => [id, re, w];

export const STOCK_RULES: readonly Rule[] = Object.freeze([
  R('upgrade', /\bupgrade[sd]?\b|\braises? .{0,20}price target|price target (raised|hiked|boosted)|\binitiat\w+ .{0,30}(buy|outperform|overweight)|\bto (buy|outperform|overweight) from\b/i, 2),
  R('downgrade', /\bdowngrade[sd]?\b|\b(cuts?|lowers?|slash\w*) .{0,20}price target|price target (cut|lowered|slashed)|\bto (sell|underperform|underweight|neutral|hold) from\b/i, -2),
  R('guidance_up', /\b(raises?|raised|boosts?|lifts?|hikes?) .{0,25}(guidance|outlook|forecast)|\b(guidance|outlook|forecast) .{0,20}(above|raised)/i, 2),
  R('guidance_down', /\b(cuts?|lowers?|slash\w*|withdraws?|pulls?|trims?) .{0,25}(guidance|outlook|forecast)|\b(guidance|outlook|forecast) .{0,20}(below|cut|lowered|disappoint\w*)/i, -2),
  R('beat', /\b(beats?|tops|top[s]? estimates|crush\w*|smashe[sd]|exceeds? (expectations|estimates)|better[- ]than[- ]expected|record (revenue|sales|profit|earnings|quarter|high))\b/i, 2),
  R('miss', /\b(miss(es|ed)?|falls? short|below (expectations|estimates)|worse[- ]than[- ]expected|disappoint\w*)\b/i, -2),
  R('approval', /\b(fda (approves?|approval|clears?|grants?)|approved by|wins? (approval|clearance)|receives? (approval|clearance))\b/i, 2),
  R('rejection', /\b(fda (rejects?|warning)|complete response letter|trial (fails?|failed)|fails? to (meet|achieve)|clinical hold|halts? (trial|study))\b/i, -2),
  R('contract_win', /\b(wins?|awarded|secures?|lands?) .{0,25}(contract|deal|order|award)\b/i, 1),
  R('buyback_div', /\b(buyback|repurchase program|raises? (its )?dividend|dividend (hike|increase)|special dividend|increases? (its )?dividend)\b/i, 1),
  R('acquirer_target', /\b(to be acquired|takeover bid|buyout offer|agrees? to be (bought|acquired)|receives? (a )?(takeover|buyout))\b/i, 2),
  R('legal', /\b(lawsuit|sues|sued|subpoena|investigation|probe|indict\w*|antitrust|sec (charges|investigation|probe)|class action|recall)\b/i, -2),
  R('offering', /\b((public|secondary|follow-on|registered direct|stock|share|equity|common stock) offering|convertible (senior )?notes? offering|at[- ]the[- ]market (program|offering)|dilut\w+)\b/i, -2),
  R('distress', /\b(bankruptcy|chapter 11|going concern|delist\w*|default(s|ed)?|restat\w+|accounting (irregularit\w+|probe)|short report)\b/i, -3),
  R('layoffs', /\b(layoffs?|lays? off|job cuts|restructuring|plant clos\w+|writedown|write-down|impairment)\b/i, -1),
  R('exec_exit', /\b(ceo (resigns?|steps down|departs?|exits?)|cfo (resigns?|steps down|departs?|exits?)|abrupt(ly)? (resign\w+|depart\w+))\b/i, -1),
  R('move_up', /\b(surges?|soars?|jumps?|rall(y|ies)|spikes?|skyrockets?|climbs?|rockets?|pops?|gains?|rises?|hits? (a )?(new )?(all-time|record|52-week) high)\b/i, 1),
  R('move_down', /\b(plunges?|tumbles?|sinks?|slumps?|crashe[sd]|craters?|plummets?|drops?|falls?|slides?|sell-?off|tanks?|hits? (a )?(new )?52-week low)\b/i, -1),
]);

/** Market-wide headlines (symbol MARKET) use the same rules plus these. */
export const MARKET_RULES: readonly Rule[] = Object.freeze([
  R('mkt_up', /\b(stocks?|markets?|wall street|dow|s&p 500|nasdaq|equities|futures) .{0,30}(rall(y|ies)|rise[sn]?|jump[s]?|gain[s]?|climb[s]?|surge[s]?|record high|higher)\b|\brecord high\b|\bbull market\b/i, 2),
  R('mkt_down', /\b(stocks?|markets?|wall street|dow|s&p 500|nasdaq|equities|futures) .{0,30}(fall[s]?|drop[s]?|slide[s]?|sink[s]?|tumble[s]?|plunge[s]?|slump[s]?|sell-?off|lower)\b|\bsell-?off\b|\bbear market\b|\bcorrection territory\b/i, -2),
  R('rates_easing', /\b(rate cuts?|cuts? rates?|dovish|yields? (fall|drop|slip|ease)s?|inflation (cools|eases|slows|falls))\b/i, 1),
  R('rates_tight', /\b(rate hikes?|hikes? rates?|hawkish|yields? (jump|surge|climb|spike|rise)s?|inflation (accelerates|heats|rises|jumps|surges))\b/i, -1),
  R('macro_fear', /\b(recession (fears?|risk|worries)|shutdown|tariffs?|default risk|credit crunch|bank run|geopolitical|war\b)/i, -1),
  R('macro_good', /\b(jobless claims (fall|drop|decline)s?|strong (jobs|hiring|retail sales)|soft landing|trade deal|ceasefire)\b/i, 1),
]);

export interface Scored { score: number; label: Label; sum: number; hits: string[]; neutralBy?: string }

/** Pure and deterministic. */
export function scoreHeadline(title: string, market = false): Scored {
  const t = title.replace(/\s+/g, ' ').trim();
  const cat = categorize(t);
  if (/\?\s*$/.test(t)) return { score: 0, label: 'neutral', sum: 0, hits: [], neutralBy: 'question' };
  if (cat === 'legal_solicitation' || cat === 'institutional') return { score: 0, label: 'neutral', sum: 0, hits: [], neutralBy: cat };
  const rules = market ? [...STOCK_RULES, ...MARKET_RULES] : STOCK_RULES;
  let sum = 0;
  const hits: string[] = [];
  for (const [id, re, w] of rules) if (re.test(t)) { sum += w; hits.push(id); }
  const c = Math.max(-3, Math.min(3, sum));
  return { score: Math.round((c / 3) * 1000) / 1000, label: c >= 1 ? 'bullish' : c <= -1 ? 'bearish' : 'neutral', sum, hits };
}

// ---------------- daily roll-up + trailing bullish-streak (pure) ----------------
export const ROLLUP = Object.freeze({ id: 'sentiment_rollup', version: '1.0.0', windowsDays: Object.freeze([14, 28]) as unknown as number[] });
export interface Row { symbol: string; publishedAt: Date | string; score: number; label: Label; broad?: boolean; headline?: string }
/** Same story from two outlets (Nasdaq + Google) counts once per symbol and day. */
export const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export interface Day { day: string; n: number; bull: number; bear: number; neutral: number; mean: number; net: number }
export interface WindowStat {
  days: number;
  headlines: number;
  newsDays: number; // days in the window with at least one counted headline
  bullishDays: number; // news days whose net (bull − bear)/n > 0
  bullishShare: number | null; // bullish headlines / counted headlines
  mean: number | null; // mean headline score
  streak: number; // consecutive most-recent NEWS days with net > 0 (days with no headlines are skipped, not broken)
}
export interface Rollup { symbol: string; asOf: string; daily: Day[]; windows: Record<string, WindowStat> }

export const utcDay = (x: Date | string) => new Date(x).toISOString().slice(0, 10);

/** Daily rows (UTC day of publishedAt) for one symbol; broad round-ups are not counted. */
export function dailyOf(rows: Row[]): Day[] {
  const by = new Map<string, Row[]>();
  const seen = new Set<string>();
  for (const r of rows) if (!r.broad) {
    if (r.headline) { const k = `${utcDay(r.publishedAt)}|${normTitle(r.headline)}`; if (seen.has(k)) continue; seen.add(k); } const d = utcDay(r.publishedAt); (by.get(d) ?? by.set(d, []).get(d)!).push(r);
  }
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, xs]) => {
    const bull = xs.filter((x) => x.label === 'bullish').length, bear = xs.filter((x) => x.label === 'bearish').length;
    return { day, n: xs.length, bull, bear, neutral: xs.length - bull - bear, mean: xs.reduce((a, x) => a + x.score, 0) / xs.length, net: (bull - bear) / xs.length };
  });
}

export function rollupOf(symbol: string, rows: Row[], asOf: string): Rollup {
  const all = dailyOf(rows.filter((r) => r.symbol === symbol)).filter((d) => d.day <= asOf);
  const windows: Record<string, WindowStat> = {};
  for (const w of ROLLUP.windowsDays) {
    const from = new Date(Date.parse(asOf + 'T00:00:00Z') - (w - 1) * 864e5).toISOString().slice(0, 10);
    const ds = all.filter((d) => d.day >= from);
    const n = ds.reduce((a, d) => a + d.n, 0);
    let streak = 0;
    for (let k = ds.length - 1; k >= 0 && ds[k].net > 0; k--) streak++;
    windows[`${w}d`] = {
      days: w, headlines: n, newsDays: ds.length, bullishDays: ds.filter((d) => d.net > 0).length,
      bullishShare: n ? ds.reduce((a, d) => a + d.bull, 0) / n : null,
      mean: n ? ds.reduce((a, d) => a + d.mean * d.n, 0) / n : null,
      streak,
    };
  }
  return { symbol, asOf, daily: all.filter((d) => d.day >= new Date(Date.parse(asOf + 'T00:00:00Z') - 27 * 864e5).toISOString().slice(0, 10)), windows };
}
