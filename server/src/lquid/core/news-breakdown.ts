/**
 * LQ-16: the AI news breakdown (news_breakdown@1.0.0). DISPLAY ONLY: several times a session the AI reads the collected
 * news (LQ-15's market news plus the per-stock headlines of the stocks we are in or about to buy) and writes what it
 * expects to follow: one theme per story or group of stories, the chain of likely effects, and the companies, sectors or
 * regions likely to gain or lose, each with a direction and how sure it is. Nothing here places, blocks or sizes a trade,
 * and no trading code reads it. Every breakdown is kept (lq_news_breakdowns, append-only) for a later accuracy check.
 *
 * Pure helpers here: when a run is due, the stories handed to the AI (each with a short id), the prompt and the answer
 * format, and the check of the answer: every theme and every effect must cite stories it was given (unknown ids are
 * dropped, an uncited claim is dropped), and a "what happened" line carrying a number no cited headline has is replaced
 * by the headline itself, so the AI never adds facts that are not in the stories. The service (news-breakdown.service.ts)
 * fetches, calls the AI and stores.
 */
import { etParts, isSessionDay } from '../market-time';

/** 1.1.0 (Dec 30): titles carry the meaning, not the headline; second-order effects across the market; big crypto,
 *  commodity, currency, rate and index moves are given to the AI as events */
export const BREAKDOWN_VERSION = 'news_breakdown@1.1.0';

/** when it runs (ET, session days): once before the open, then three times during the session */
export const BREAKDOWN_SLOTS = [
  { id: 'pre', hm: 845, label: 'Before the open' },
  { id: 'am', hm: 1030, label: 'Morning' },
  { id: 'mid', hm: 1230, label: 'Midday' },
  { id: 'pm', hm: 1430, label: 'Afternoon' },
] as const;
export type SlotId = (typeof BREAKDOWN_SLOTS)[number]['id'];
/** a slot missed by more than this (the API was down) is not run late: the next one covers it */
const SLOT_WINDOW_MIN = 90;
/** a failed slot is tried again after this, at most twice in all */
export const RETRY_GAP_MS = 15 * 60e3;
export const MAX_TRIES = 2;

/** The slot due now (`YYYY-MM-DD|slot`), or null: a session day, its time has passed by less than 90 minutes, not done yet. */
export function dueSlot(now: Date, done: (key: string) => boolean): string | null {
  const p = etParts(now);
  if (!isSessionDay(p.date)) return null;
  const m = p.hour * 60 + p.minute;
  for (const s of [...BREAKDOWN_SLOTS].reverse()) {
    const at = Math.floor(s.hm / 100) * 60 + (s.hm % 100);
    if (m < at) continue;
    if (m - at > SLOT_WINDOW_MIN) return null; // the latest passed slot is too old: wait for the next
    const key = `${p.date}|${s.id}`;
    return done(key) ? null : key;
  }
  return null;
}

export type Flag = 'held' | 'watch';
/** a story as handed to the AI: `id` is the short id it cites (S1, S2, ...) */
export interface InStory { id: string; key: string; headline: string; source: string; url?: string; publishedAt: string; kind: string; also?: string[]; symbols?: string[] }
export interface OurStock { symbol: string; name?: string | null; sector?: string | null; flag: Flag }

const MAX_STORIES = 90;
/**
 * The stories for one run: per-stock headlines of our stocks first (at most 3 each), then the market-wide stories,
 * newest first, each telling once, up to 90. Ids are given in that order.
 */
export function pickStories(wide: Omit<InStory, 'id'>[], perStock: Omit<InStory, 'id'>[], max = MAX_STORIES): InStory[] {
  const seen = new Set<string>(), per = new Map<string, number>(), out: Omit<InStory, 'id'>[] = [];
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const s of perStock) {
    const sym = s.symbols?.[0] ?? '';
    const n = norm(s.headline);
    if (!n || seen.has(n) || (per.get(sym) ?? 0) >= 3) continue;
    seen.add(n); per.set(sym, (per.get(sym) ?? 0) + 1); out.push(s);
  }
  for (const s of [...wide].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))) {
    const n = norm(s.headline);
    if (!n || seen.has(n)) continue;
    seen.add(n); out.push(s);
  }
  return out.slice(0, max).map((s, i) => ({ ...s, id: `S${i + 1}` }));
}

export const SYSTEM_PROMPT = [
  'You are the news analyst for LQUID, a paper-trading research app. You read a list of news headlines and work out the meaning behind them: who is likely to gain or lose, and why. The reader can already see the headlines; your value is the insight they would not think of themselves.',
  'Rules you must follow:',
  '1. Facts come only from the headlines you are given. Never add a fact, number, name, date or event that is not in them. If a headline is vague, stay vague. Your reasoning about consequences is yours, and is written as expectation.',
  '2. Every theme and every effect cites the ids (S1, S2, ...) of the stories it is based on. Cite only ids from the list.',
  '3. Look across the whole market for second-order effects, not only the obvious company in the headline. For example: military action or a conflict can lift orders for defence suppliers (missiles, drones, munitions) and move energy and shipping; a proposed rule that cuts oil production can move gasoline and diesel prices, and with them refiners, airlines, truckers and producers; a large drop in Bitcoin or crypto can hit crypto miners, exchanges and companies that hold Bitcoin, and can signal weaker risk appetite; rate, tariff, trade, sanction, election and court news reaches the companies and sectors that depend on them. Effects may name any US-listed company or sector, not only ours.',
  '4. The chain of effects is your expectation, not a fact: write each step as a likely consequence ("could", "likely"), cause to effect (for example: lawmakers find fraud in a program, so states that rely on it face cuts, so companies paid by those states may lose revenue).',
  '5. Each theme\'s title is the meaning, not the headline: the event and who it likely helps or hurts, in one short line, for example "Military action abroad could lift orders for missile makers" or "Proposed oil limits could raise diesel costs for truckers". No numbers in titles. Never just restate the headline.',
  '6. For each company, sector or region likely to be affected, give a direction (up or down) and how confident you are (low, medium, high). Use high only when the link is direct and obvious. Give the US ticker when you are sure of it.',
  '7. Stocks we are in or about to buy are listed. When a story plausibly affects one of them, include it as an effect with its ticker. Do not force a link that is not there.',
  '8. Group stories about the same event into one theme. A large move in crypto, oil, gas, gold, currencies, rates or the indexes is an event with consequences: treat it like news. Leave out stories that only report one company\'s share price, and themes with no likely effect on markets. At most 8 themes, the most consequential first.',
  '9. Plain, short sentences. Information only: no advice, no instructions to buy or sell.',
].join('\n');

/** the AI's answer: one tool call with this input */
export const BREAKDOWN_TOOL = {
  name: 'write_breakdown',
  description: 'Write the news breakdown.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'One or two sentences: the main thread of the news right now.' },
      themes: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'The meaning for a news ribbon, at most 90 characters, no numbers: the event and who it likely helps or hurts, not the headline.' },
            what: { type: 'string', description: 'What happened, only from the cited headlines.' },
            chain: { type: 'array', items: { type: 'string' }, maxItems: 5, description: 'The likely chain of effects, cause to effect, one step per item.' },
            stories: { type: 'array', items: { type: 'string' }, description: 'Ids of the stories this theme is based on.' },
            effects: {
              type: 'array',
              maxItems: 8,
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'Company, sector or region.' },
                  symbol: { type: 'string', description: 'US ticker when it is a listed company and you are sure of it; otherwise empty.' },
                  kind: { type: 'string', enum: ['company', 'sector', 'region'] },
                  direction: { type: 'string', enum: ['up', 'down'] },
                  confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
                  why: { type: 'string', description: 'One sentence: why it is likely to move this way.' },
                  stories: { type: 'array', items: { type: 'string' } },
                },
                required: ['name', 'kind', 'direction', 'confidence', 'why', 'stories'],
              },
            },
          },
          required: ['title', 'what', 'chain', 'stories', 'effects'],
        },
      },
    },
    required: ['summary', 'themes'],
  },
} as const;

const hm = (iso: string) => {
  const p = etParts(new Date(iso));
  return `${p.date.slice(5)} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} ET`;
};
/** the user message: our stocks, then the stories with their ids */
export function userPrompt(stories: InStory[], ours: OurStock[], now: Date): string {
  const p = etParts(now);
  const own = (f: Flag) => ours.filter((o) => o.flag === f).map((o) => `${o.symbol}${o.name ? ` (${o.name}${o.sector ? `, ${o.sector}` : ''})` : ''}`).join('; ') || 'none';
  return [
    `Now: ${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} ET.`,
    `Stocks we are in: ${own('held')}.`,
    `Stocks we are about to buy: ${own('watch')}.`,
    '',
    'Stories (id | published | source | kind | headline):',
    ...stories.map((s) => `${s.id} | ${hm(s.publishedAt)} | ${s.source}${s.also?.length ? ` (+${s.also.length} outlets)` : ''} | ${s.symbols?.length && s.kind === 'stock' ? `stock news, ${s.symbols.join(',')}` : s.kind} | ${s.headline}`),
    '',
    'Write the breakdown with the write_breakdown tool.',
  ].join('\n');
}

export type Direction = 'up' | 'down';
export type Confidence = 'low' | 'medium' | 'high';
export interface Effect { name: string; symbol: string | null; kind: 'company' | 'sector' | 'region'; direction: Direction; confidence: Confidence; why: string; stories: string[] }
export interface Theme { id: string; title: string; what: string; whatFromHeadline: boolean; chain: string[]; stories: string[]; effects: Effect[] }
export interface CheckNotes { themesIn: number; themesKept: number; effectsDropped: number; unknownIds: number; whatReplaced: number }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const CONF: Confidence[] = ['low', 'medium', 'high'];
/** the numbers a text states ("$10 billion" -> 10, "2.7%" -> 2.7, "1,200" -> 1200) */
export function numbersIn(t: string): string[] {
  return (t.match(/\d[\d,]*(\.\d+)?/g) || []).map((n) => n.replace(/,/g, '').replace(/\.0+$/, ''));
}

/** the fallback line: the headline, then the two most confident effects with their direction ("… → Regional banks ▲") */
export function meaningLine(headline: string, effects: Effect[]): string {
  const top = [...effects].sort((a, b) => CONF.indexOf(b.confidence) - CONF.indexOf(a.confidence)).slice(0, 2);
  if (!top.length) return headline.slice(0, 110);
  const who = top.map((e) => `${e.name} ${e.direction === 'up' ? '▲' : '▼'}`).join(', ');
  const room = Math.max(30, 110 - who.length - 3);
  return `${headline.length > room ? `${headline.slice(0, room - 1).trimEnd()}…` : headline} → ${who}`;
}

/**
 * Check the AI's answer against the stories it was given: unknown story ids are dropped, an effect or theme left with no
 * real story is dropped, a "what happened" line stating a number none of its headlines has is replaced by the first
 * cited headline. Returns the kept themes and what the check did.
 */
export function checkBreakdown(raw: any, stories: InStory[]): { summary: string; themes: Theme[]; notes: CheckNotes } {
  const byId = new Map(stories.map((s) => [s.id, s]));
  const notes: CheckNotes = { themesIn: 0, themesKept: 0, effectsDropped: 0, unknownIds: 0, whatReplaced: 0 };
  const ids = (v: unknown) => {
    const xs = Array.isArray(v) ? v.map((x) => String(x).trim().toUpperCase()) : [];
    const ok = [...new Set(xs.filter((x) => byId.has(x)))];
    notes.unknownIds += xs.filter((x) => !byId.has(x)).length;
    return ok;
  };
  const themes: Theme[] = [];
  const list = Array.isArray(raw?.themes) ? raw.themes.slice(0, 8) : [];
  notes.themesIn = list.length;
  for (const t of list) {
    const tStories = ids(t?.stories);
    const effects: Effect[] = [];
    for (const e of Array.isArray(t?.effects) ? t.effects.slice(0, 8) : []) {
      const eStories = ids(e?.stories);
      const dir = e?.direction === 'up' || e?.direction === 'down' ? e.direction : null;
      const name = str(e?.name, 80);
      if (!eStories.length || !dir || !name) { notes.effectsDropped++; continue; }
      const sym = str(e?.symbol, 10).toUpperCase();
      effects.push({
        name, symbol: /^[A-Z][A-Z.\-]{0,9}$/.test(sym) ? sym : null,
        kind: e?.kind === 'sector' || e?.kind === 'region' ? e.kind : 'company',
        direction: dir, confidence: CONF.includes(e?.confidence) ? e.confidence : 'low',
        why: str(e?.why, 280), stories: eStories,
      });
      for (const s of eStories) if (!tStories.includes(s)) tStories.push(s);
    }
    const title = str(t?.title, 110);
    if (!tStories.length || !title) continue;
    const heads = tStories.map((s) => byId.get(s)!.headline).join(' ');
    const have = new Set(numbersIn(heads));
    let what = str(t?.what, 600), fromHead = false;
    if (!what || numbersIn(what).some((n) => !have.has(n))) { what = byId.get(tStories[0])!.headline; fromHead = true; notes.whatReplaced++; }
    // a title with a number not in its headlines is the AI's own figure: the line becomes the headline and who it moves
    const safeTitle = numbersIn(title).some((n) => !have.has(n)) ? meaningLine(byId.get(tStories[0])!.headline, effects) : title;
    themes.push({ id: `T${themes.length + 1}`, title: safeTitle, what, whatFromHeadline: fromHead, chain: (Array.isArray(t?.chain) ? t.chain : []).map((c: unknown) => str(c, 240)).filter(Boolean).slice(0, 5), stories: tStories, effects });
  }
  notes.themesKept = themes.length;
  return { summary: str(raw?.summary, 400), themes, notes };
}

/**
 * Our stocks a theme touches: named in an effect (by ticker) or in one of its stories. In a trade before about to buy.
 * Read time, from the lists the floor has now, so a stock bought after the run still matches.
 */
export function oursIn(t: Theme, storyById: Map<string, { symbols?: string[] }>, held: Set<string>, watched: Set<string>): { symbol: string; flag: Flag; direction: Direction | null }[] {
  const out = new Map<string, { symbol: string; flag: Flag; direction: Direction | null }>();
  const add = (sym: string, dir: Direction | null) => {
    const flag: Flag | null = held.has(sym) ? 'held' : watched.has(sym) ? 'watch' : null;
    if (!flag) return;
    const had = out.get(sym);
    if (!had || (had.direction == null && dir)) out.set(sym, { symbol: sym, flag, direction: dir ?? had?.direction ?? null });
  };
  for (const e of t.effects) if (e.symbol) add(e.symbol, e.direction);
  for (const s of t.stories) for (const sym of storyById.get(s)?.symbols ?? []) add(sym, null);
  return [...out.values()].sort((a, b) => (a.flag === b.flag ? a.symbol.localeCompare(b.symbol) : a.flag === 'held' ? -1 : 1));
}

const RANK: Record<Confidence, number> = { low: 1, medium: 2, high: 3 };
/** themes that touch a stock we are in first, then one we may buy, then by the AI's own order */
export function orderThemes<T extends Theme & { ours: { flag: Flag }[] }>(themes: T[]): T[] {
  const w = (t: T) => (t.ours.some((o) => o.flag === 'held') ? 0 : t.ours.length ? 1 : 2);
  return themes.map((t, i) => ({ t, i })).sort((a, b) => w(a.t) - w(b.t) || a.i - b.i).map((x) => x.t);
}
export const topConfidence = (t: Theme): Confidence | null => t.effects.reduce<Confidence | null>((m, e) => (!m || RANK[e.confidence] > RANK[m] ? e.confidence : m), null);
