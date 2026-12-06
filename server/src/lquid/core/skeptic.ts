/**
 * SKEPTIC pre-trade check (skeptic_v1@1.0.0). docs/SKEPTIC.md has the reason, goal, exit and review point.
 *
 * Before a NEW buy is queued (and again just before it fills), the skeptic reads the last 72 h of stored headlines for
 * the ticker, the earnings calendar, the recent move against the ticker's own normal, and liquidity. It answers
 * PASS, REDUCE (a smaller size) or VETO, with plain-English reasons.
 *
 * It can only shrink or block. This file enforces that: the only thing a verdict ever does to an order is
 * `capShares(shares, verdict)`, which returns a number in [0, shares]. It never sees or changes the side or the ticker.
 * Pure functions, no I/O, no randomness: the same inputs always give the same verdict.
 */
import { Bar } from './types';
import { categorize } from './news';

export const SKEPTIC_RULES = Object.freeze({
  version: 'skeptic_v1@1.0.0',
  newsWindowHours: 72, // headlines newer than this count
  recentWindowHours: 48, // reported separately (count only)
  staleFeedHours: 36, // newest stored story anywhere older than this at the evaluation time: the feed is stale
  noCoverageDays: 14, // no stored story for the ticker in this many days: no news evidence
  volNormSessions: 60, // the ticker's own normal: robust sigma (1.4826 x median absolute deviation, so one data glitch cannot inflate it) of daily returns over this many sessions before the last 3
  volMinSessions: 20,
  shockHardZ: -3, // a 1-3 day move or gap this many sigmas down is a sharp drop
  shockSoftZ: -2, // a notable drop
  volSpikeRatio: 2, // robust sigma of the last 10 returns vs the 60-session normal
  fallingDay1: -0.05, // price "already falling" also when the move since the last close is this far down in a day,
  fallingDay3: -0.08, // or this far down over 3 days (absolute floors for when the sigma test is too forgiving)
  earningsHorizonDays: 4, // an earnings report within this many calendar days after the last completed session
  advSessions: 50,
  advMinSessions: 20,
  advVetoUsd: 2e6, // average dollar volume below this: too thin to trade
  advReduceUsd: 25e6,
  reduceMult: 0.5,
  noEvidenceMult: 0.75, // no news evidence alone trims by a quarter; it never vetoes
  volSpikeMult: 0.75,
});

export type SkepticVerdictName = 'PASS' | 'REDUCE' | 'VETO';
export type NewsClassKey = 'filing_delay' | 'restatement' | 'bankruptcy' | 'probe' | 'guidance_cut' | 'recall' | 'ceo_exit' | 'lawsuit' | 'downgrade' | 'offering' | 'delay';
export const NEWS_CLASS: Record<NewsClassKey, { sev: 'severe' | 'moderate'; label: string; re: RegExp[] }> = {
  filing_delay: {
    sev: 'severe', label: 'late filing / 10-Q delay',
    re: [
      /\b(10-?Q|10-?K|annual report|quarterly report|(financial|SEC|key|regulatory) filings?|filings?)\b[^.]{0,60}\b(delay\w*|late|postpon\w*|miss(es|ed|ing)?|overdue|extension)\b/i,
      /\b(delay\w*|late|postpon\w*|miss(es|ed|ing)?|overdue|unable to (timely )?file)\b[^.]{0,60}\b(10-?Q|10-?K|annual report|quarterly report|filings?)\b/i,
      /\bNT 10-?[QK]\b/i,
      /\bdeadline\b[^.]{0,40}\bfilings?\b|\bfilings?\b[^.]{0,40}\bdeadline\b/i,
    ],
  },
  restatement: { sev: 'severe', label: 'restatement / accounting problem', re: [/\b(restat\w+|material weakness|going concern|non-?reliance|accounting (irregularit\w+|fraud|scandal)|auditor (resign\w*|quits?|dismiss\w*)|prior financials no longer reliable)\b/i] },
  bankruptcy: { sev: 'severe', label: 'bankruptcy / delisting', re: [/\b(bankrupt\w*|chapter 11|insolven\w+|delist\w*)\b/i] },
  probe: { sev: 'severe', label: 'probe / subpoena / investigation', re: [/\b(subpoena\w*|investigat\w+|probes?|probed|indict\w*|criminal charges|SEC (charges|inquiry|settlement)|Justice Department|DOJ|antitrust (suit|probe|case)|raided)\b/i] },
  guidance_cut: { sev: 'severe', label: 'guidance cut', re: [/\b(cuts?|lowers?|slash\w*|reduces?|trims?|withdraws?|pulls?|suspends?)\W+(\w+\W+){0,3}(guidance|outlook|forecasts?)\b/i, /\bprofit warning\b/i, /\bwarns? (of|on) (profit|revenue|sales)\b/i] },
  recall: { sev: 'severe', label: 'recall', re: [/\brecall(s|ed|ing)?\b/i] },
  ceo_exit: {
    sev: 'severe', label: 'CEO / CFO departure',
    re: [
      /\b(CEO|chief executive|CFO|chief financial officer)\b[^.]{0,50}\b(resign\w*|steps? down|stepping down|depart\w*|exits?|ousted|fired|abrupt\w*|leaves|leaving|retire\w*|replaced|out as)\b/i,
      /\b(resign\w*|ousts?|ousted|fires|fired|replaces?)\b[^.]{0,40}\b(CEO|chief executive|CFO|chief financial officer)\b/i,
    ],
  },
  lawsuit: { sev: 'moderate', label: 'lawsuit / litigation', re: [/\b(lawsuits?|sues|sued|suing|litigation|class[- ]action)\b/i] },
  downgrade: { sev: 'moderate', label: 'analyst downgrade / target cut', re: [/\b(downgrade[sd]?|cuts? [^.]{0,20}price target|lowers? [^.]{0,20}price target|price target (cut|lowered|slashed)|to (sell|underperform|underweight) from)\b/i] },
  offering: { sev: 'moderate', label: 'stock offering / dilution', re: [/\b((public|secondary|follow-on|registered direct|stock|share|equity|common stock|convertible( senior)? notes?) offering|at[- ]the[- ]market|dilut\w*|share sale)\b/i] },
  delay: { sev: 'moderate', label: 'delay', re: [/\bdelay(s|ed)?\b/i] },
};
const CLASS_ORDER = Object.keys(NEWS_CLASS) as NewsClassKey[];

export interface Headline { title: string; publishedAt: string; source?: string; publisher?: string; broad?: boolean; /** false = the headline does not name this company (counted, but never a hit) */ about?: boolean }
export interface Hit { cls: NewsClassKey; sev: 'severe' | 'moderate'; label: string; title: string; publisher: string; publishedAt: string; outlets: number }

/** Classes a headline falls into (law-firm "investor alert" solicitations are noise and never count). */
export function headlineClasses(title: string, companyName?: string | null): NewsClassKey[] {
  if (categorize(title) === 'legal_solicitation') return [];
  const out: NewsClassKey[] = [];
  for (const k of CLASS_ORDER) {
    if (!NEWS_CLASS[k].re.some((re) => re.test(title))) continue;
    // "Price target cut by <this company>" is the company acting as a broker, not about itself
    if (k === 'downgrade' && companyName) {
      const w = companyName.replace(/[,.]/g, ' ').split(/\s+/).find((x) => x.length >= 2 && !/^(the|inc|corp)$/i.test(x));
      if (w && new RegExp(`\\b(by|at|from)\\s+${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(title)) continue;
    }
    out.push(k);
  }
  // a late filing is a filing delay, not also a generic "delay"
  return out.includes('filing_delay') ? out.filter((k) => k !== 'delay') : out;
}

export interface EarningsRow { date: string; time?: string | null }
export interface SkepticInput {
  symbol: string;
  stage: 'queue' | 'fill' | 'review';
  /** the instant the decision is made; nothing after it is read */
  asOfMs: number;
  companyName?: string | null;
  /** stored headlines for the ticker up to asOfMs (the service already applied relevance); order does not matter */
  headlines: Headline[];
  /** news evidence: stored stories for the ticker in the last 14 days, and the age of the newest stored story anywhere (null = unknown) */
  storedStories14d: number;
  feedAgeHours: number | null;
  /** completed daily bars up to asOfMs, oldest first */
  bars: Bar[];
  /** the price at the decision (intraday signal price, or the live open at the morning fill); null = none beyond the bars */
  livePrice?: number | null;
  /** earnings calendar: whether it covers this period at all, and the ticker's rows */
  earnings: { covered: boolean; rows: EarningsRow[] };
}

export interface SkepticEvidence {
  news: { status: 'ok' | 'no news evidence'; why?: string; count48h: number; count72h: number; hits: Hit[]; severe: NewsClassKey[]; moderate: NewsClassKey[]; noise: number; storedStories14d: number; feedAgeHours: number | null };
  earnings: { status: 'ok' | 'no earnings data'; next?: { date: string; time?: string | null }; note: string };
  move: { status: 'ok' | 'not enough history'; lastBar?: string; z1?: number; z3?: number; gapZ?: number; sigmaPct?: number; volRatio?: number; ret1Pct?: number; ret3Pct?: number; liveRetPct?: number; liveZ?: number; worstRet1Pct?: number; worstRet3Pct?: number };
  liquidity: { status: 'ok' | 'not enough history'; advUsd?: number };
}
export interface SkepticResult {
  v: string;
  stage: SkepticInput['stage'];
  symbol: string;
  verdict: SkepticVerdictName;
  mult: number; // 1 = full size, 0 = blocked; never above 1
  reasons: string[];
  asOf: string;
  evidence: SkepticEvidence;
}

const fmtZ = (z: number) => `${z.toFixed(1)}σ`;
const fmtDown = (z: number) => `${Math.abs(z).toFixed(1)}σ`; // a drop, written without a minus sign
const dayOf = (iso: string) => iso.slice(0, 10);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); const n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
/** robust sigma: 1.4826 x the median absolute deviation (one bad print or glitch does not move it) */
const robustSigma = (a: number[]) => { const m = median(a); return 1.4826 * median(a.map((x) => Math.abs(x - m))); };
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** The only way a verdict touches an order: a smaller (or equal) whole number of shares, never more, never below 0. */
export function capShares(shares: number, v: { mult?: number | null } | null | undefined): number {
  if (!(shares > 0)) return 0;
  const m = v && typeof v.mult === 'number' && isFinite(v.mult) ? Math.min(1, Math.max(0, v.mult)) : 1; // a missing or broken multiplier means "no change", never an increase
  return Math.max(0, Math.min(shares, Math.floor(shares * m + 1e-9)));
}

/** Sizing as the portfolio hook returns it, after an enforced skeptic REDUCE (intraday range sleeves): never more shares. */
export function skepticSizing<T extends { shares: number; binding: string; skip?: string }>(z: T, sk: { enforced?: boolean; mult?: number } | null | undefined): { shares: number; binding: string; skip?: string } {
  if (!sk?.enforced || !(z.shares >= 1)) return z;
  const cut = capShares(z.shares, sk);
  if (cut >= z.shares) return z;
  return { shares: cut, binding: 'skeptic reduce', skip: cut < 1 ? `skeptic REDUCE (×${sk.mult}) left less than one share of ${z.shares}` : undefined };
}

const SEV: Record<SkepticVerdictName, number> = { PASS: 0, REDUCE: 1, VETO: 2 };
/** Two stages of the same order (queue, then the open): the stricter verdict and the smaller size win. */
export function combineVerdicts(a: { verdict: SkepticVerdictName; mult: number; reasons: string[] } | null | undefined, b: { verdict: SkepticVerdictName; mult: number; reasons: string[] }) {
  if (!a) return { verdict: b.verdict, mult: Math.min(1, b.mult), reasons: b.reasons };
  const verdict = SEV[a.verdict] >= SEV[b.verdict] ? a.verdict : b.verdict;
  const mult = Math.min(1, Math.max(0, Math.min(a.mult, b.mult)));
  return { verdict, mult: verdict === 'VETO' ? 0 : mult, reasons: [...new Set([...a.reasons, ...b.reasons])] };
}

export function evaluateSkeptic(inp: SkepticInput): SkepticResult {
  const R = SKEPTIC_RULES;
  const reasons: string[] = [];
  let mult = 1;
  let veto = false;
  const shrink = (m: number, why: string) => { mult = Math.min(mult, m); reasons.push(why); };
  const block = (why: string) => { veto = true; reasons.push(why); };

  /* ---- news ---- */
  const t1 = inp.asOfMs - R.newsWindowHours * 3600e3;
  const t48 = inp.asOfMs - R.recentWindowHours * 3600e3;
  const inWin = inp.headlines.filter((h) => !h.broad && isFinite(Date.parse(h.publishedAt)) && Date.parse(h.publishedAt) > t1 && Date.parse(h.publishedAt) <= inp.asOfMs);
  const count48h = inWin.filter((h) => Date.parse(h.publishedAt) > t48).length;
  const byCls = new Map<NewsClassKey, Headline[]>();
  let noise = 0;
  for (const h of inWin) {
    const cs = h.about === false ? [] : headlineClasses(h.title, inp.companyName);
    if (!cs.length && categorize(h.title) === 'legal_solicitation') noise++;
    for (const c of cs) byCls.set(c, [...(byCls.get(c) ?? []), h]);
  }
  const hits: Hit[] = CLASS_ORDER.filter((c) => byCls.has(c)).map((c) => {
    const hs = [...byCls.get(c)!].sort((x, y) => y.publishedAt.localeCompare(x.publishedAt));
    return { cls: c, sev: NEWS_CLASS[c].sev, label: NEWS_CLASS[c].label, title: hs[0].title, publisher: hs[0].publisher || hs[0].source || '', publishedAt: hs[0].publishedAt, outlets: new Set(hs.map((x) => x.publisher || x.source || '')).size };
  });
  const severe = hits.filter((h) => h.sev === 'severe').map((h) => h.cls);
  const moderate = hits.filter((h) => h.sev === 'moderate').map((h) => h.cls);
  let evidenceWhy: string | undefined;
  if (inp.storedStories14d < 1) evidenceWhy = `no stored headline for ${inp.symbol} in the last ${R.noCoverageDays} days`;
  else if (inp.feedAgeHours != null && inp.feedAgeHours > R.staleFeedHours) evidenceWhy = `the news feed is stale (newest stored story is ${Math.round(inp.feedAgeHours)} h old)`;
  const news: SkepticEvidence['news'] = { status: evidenceWhy ? 'no news evidence' : 'ok', why: evidenceWhy, count48h, count72h: inWin.length, hits, severe, moderate, noise, storedStories14d: inp.storedStories14d, feedAgeHours: inp.feedAgeHours };

  /* ---- price move against its own normal (completed bars only) ---- */
  const bars = inp.bars;
  const L = bars.length - 1;
  let move: SkepticEvidence['move'] = { status: 'not enough history' };
  let worstZ: number | null = null;
  let fallingAbs = false;
  const rets: number[] = [];
  for (let k = 1; k < bars.length; k++) rets.push(bars[k].c / bars[k - 1].c - 1);
  const normRets = rets.slice(Math.max(0, rets.length - 3 - R.volNormSessions), Math.max(0, rets.length - 3));
  if (L >= 4 && normRets.length >= R.volMinSessions) {
    const sig = robustSigma(normRets);
    if (sig > 0) {
      const ret1 = rets[rets.length - 1];
      const ret3 = bars[L].c / bars[L - 3].c - 1;
      const gap = bars[L].o / bars[L - 1].c - 1;
      const z1 = ret1 / sig, z3 = ret3 / (sig * Math.sqrt(3)), gapZ = gap / sig;
      const sig10 = robustSigma(rets.slice(-10));
      // the price at the decision against the last completed close (an intraday signal, or the live open at the morning fill)
      const live = inp.livePrice != null && inp.livePrice > 0 ? inp.livePrice : null;
      const liveRet = live != null ? live / bars[L].c - 1 : null;
      const liveZ = liveRet != null ? liveRet / sig : null;
      const worstRet1 = Math.min(ret1, liveRet ?? ret1);
      const worstRet3 = Math.min(ret3, live != null ? live / bars[L - 2].c - 1 : ret3);
      worstZ = Math.min(z1, z3, gapZ, liveZ ?? z1);
      fallingAbs = worstRet1 <= R.fallingDay1 || worstRet3 <= R.fallingDay3;
      move = { status: 'ok', lastBar: bars[L].d, z1, z3, gapZ, sigmaPct: sig * 100, volRatio: sig10 / sig, ret1Pct: ret1 * 100, ret3Pct: ret3 * 100, ...(liveRet != null ? { liveRetPct: liveRet * 100, liveZ: liveZ! } : {}), worstRet1Pct: worstRet1 * 100, worstRet3Pct: worstRet3 * 100 };
    }
  }

  /* ---- liquidity ---- */
  let liquidity: SkepticEvidence['liquidity'] = { status: 'not enough history' };
  const advBars = bars.slice(-R.advSessions);
  if (advBars.length >= R.advMinSessions) liquidity = { status: 'ok', advUsd: mean(advBars.map((b) => b.c * b.v)) };

  /* ---- earnings ---- */
  const asOfDate = bars.length ? bars[L].d : dayOf(new Date(inp.asOfMs).toISOString());
  let earnings: SkepticEvidence['earnings'];
  if (!inp.earnings.covered) earnings = { status: 'no earnings data', note: 'no earnings data (the calendar does not cover this period)' };
  else {
    const horizon = addDays(asOfDate, R.earningsHorizonDays);
    const next = [...inp.earnings.rows].filter((r) => (r.date > asOfDate || (r.date === asOfDate && !/pre-?market|bmo/i.test(r.time ?? ''))) && r.date <= horizon).sort((a, b) => a.date.localeCompare(b.date))[0];
    earnings = next ? { status: 'ok', next, note: `earnings ${next.date}${next.time && !/not-supplied/.test(next.time) ? ` (${next.time})` : ''}` } : { status: 'ok', note: `no earnings in the next ${R.earningsHorizonDays} days` };
  }

  /* ---- rules ---- */
  const downReaction = (worstZ != null && worstZ <= R.shockSoftZ) || fallingAbs;
  const sevText = (h: Hit) => `${h.label} headline ("${h.title.length > 90 ? h.title.slice(0, 87) + '…' : h.title}", ${h.publisher || 'source n/a'}, ${dayOf(h.publishedAt)}${h.outlets > 1 ? `, ${h.outlets} outlets` : ''})`;
  const fallText = () => `${move.worstRet1Pct != null && move.worstRet3Pct != null ? `${Math.abs(Math.min(move.worstRet1Pct, move.worstRet3Pct)).toFixed(1)}%` : ''} (${fmtDown(worstZ ?? 0)})`.trim();
  const sh = hits.filter((h) => h.sev === 'severe');
  if (sh.length && downReaction) block(`Bad news and a falling price: ${sevText(sh[0])} in the last ${R.newsWindowHours} h, and the stock is already down ${fallText()} against its own norm`);
  if (sh.length >= 2) block(`Several serious headlines at once: ${sh.map((h) => h.label).join(' + ')} in the last ${R.newsWindowHours} h`);
  if (liquidity.status === 'ok' && liquidity.advUsd! < R.advVetoUsd) block(`Too thin to trade: average dollar volume $${(liquidity.advUsd! / 1e6).toFixed(1)}M a day (floor $${R.advVetoUsd / 1e6}M)`);
  if (!veto) {
    if (sh.length === 1) shrink(R.reduceMult, `Serious headline: ${sevText(sh[0])} in the last ${R.newsWindowHours} h, price not reacting yet`);
    const mh = hits.filter((h) => h.sev === 'moderate');
    if (mh.length >= 2 || (mh.length === 1 && downReaction && !sh.length)) shrink(R.reduceMult, `Negative headlines: ${mh.map((h) => h.label).join(' + ')} in the last ${R.newsWindowHours} h${downReaction ? `, and the price is down ${fallText()}` : ''}`);
    if (worstZ != null && worstZ <= R.shockHardZ && !sh.length) shrink(R.reduceMult, `Sharp drop of ${fmtDown(worstZ)} against its own norm with no serious headline found (unexplained)`);
    if (earnings.status === 'ok' && earnings.next) shrink(R.reduceMult, `Event risk: ${earnings.note} falls inside the ${R.earningsHorizonDays}-day window`);
    if (liquidity.status === 'ok' && liquidity.advUsd! < R.advReduceUsd) shrink(R.reduceMult, `Thin trading: average dollar volume $${(liquidity.advUsd! / 1e6).toFixed(1)}M a day (trim below $${R.advReduceUsd / 1e6}M)`);
    if (move.status === 'ok' && move.volRatio! >= R.volSpikeRatio) shrink(R.volSpikeMult, `Volatility is ${move.volRatio!.toFixed(1)}× its own 60-session normal`);
    if (news.status === 'no news evidence') shrink(R.noEvidenceMult, `no news evidence: ${news.why}. The skeptic cannot rule out bad news, so the size is trimmed`);
  } else if (news.status === 'no news evidence') reasons.push(`no news evidence: ${news.why}`);
  if (earnings.status === 'no earnings data') reasons.push(earnings.note);
  if (move.status !== 'ok') reasons.push('move check skipped: not enough price history');
  if (liquidity.status !== 'ok') reasons.push('liquidity check skipped: not enough price history');

  const verdict: SkepticVerdictName = veto ? 'VETO' : mult < 1 ? 'REDUCE' : 'PASS';
  if (verdict === 'PASS') reasons.unshift(`no red flags: ${news.count72h} headline${news.count72h === 1 ? '' : 's'} in the last ${R.newsWindowHours} h, none negative; ${earnings.note}${move.status === 'ok' ? `; last move ${move.ret1Pct!.toFixed(1)}% (${fmtZ(move.z1!)})` : ''}`);
  return {
    v: R.version, stage: inp.stage, symbol: inp.symbol, verdict, mult: veto ? 0 : Math.min(1, mult), reasons, asOf: new Date(inp.asOfMs).toISOString(),
    evidence: { news, earnings, move, liquidity },
  };
}
