import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { checkBreakdown, dueSlot, InStory, meaningLine, orderThemes, oursIn, pickStories, topConfidence, userPrompt } from './news-breakdown';
import { isBroadMove, isPriceMove } from './market-news';

const st = (id: string, headline: string, extra: Partial<InStory> = {}): InStory => ({ id, key: id, headline, source: 'Reuters', publishedAt: '2026-12-30T15:00:00Z', kind: 'policy', ...extra });

describe('news breakdown (LQ-16)', () => {
  it('runs the slot that is due on session days only, once, within 90 minutes', () => {
    const none = () => false;
    expect(dueSlot(new Date('2026-12-30T13:50:00Z'), none)).toBe('2026-12-30|pre'); // 8:50 ET
    expect(dueSlot(new Date('2026-12-30T15:45:00Z'), none)).toBe('2026-12-30|am'); // 10:45 ET
    expect(dueSlot(new Date('2026-12-30T19:31:00Z'), none)).toBe('2026-12-30|pm'); // 14:31 ET
    expect(dueSlot(new Date('2026-12-30T22:30:00Z'), none)).toBeNull(); // 17:30 ET: the last slot is too old
    expect(dueSlot(new Date('2026-12-30T13:00:00Z'), none)).toBeNull(); // 8:00 ET: before the first
    expect(dueSlot(new Date('2027-01-01T15:45:00Z'), none)).toBeNull(); // New Year's Day
    expect(dueSlot(new Date('2026-12-30T15:45:00Z'), (k) => k.endsWith('|am'))).toBeNull(); // done already
  });

  it('puts our stocks first (3 each), then wide news newest first, each story once', () => {
    const per = [1, 2, 3, 4].map((i) => ({ key: `p${i}`, headline: `NVDA story ${i}`, source: 'X', publishedAt: '2026-12-30T10:00:00Z', kind: 'stock', symbols: ['NVDA'] }));
    const wide = [
      { key: 'w1', headline: 'Old Fed story', source: 'Fed', publishedAt: '2026-12-29T10:00:00Z', kind: 'fed' },
      { key: 'w2', headline: 'New SEC story', source: 'SEC', publishedAt: '2026-12-30T12:00:00Z', kind: 'policy' },
      { key: 'w3', headline: 'nvda story 1', source: 'Y', publishedAt: '2026-12-30T12:00:00Z', kind: 'business' },
    ];
    const out = pickStories(wide, per);
    expect(out.map((s) => s.headline)).toEqual(['NVDA story 1', 'NVDA story 2', 'NVDA story 3', 'New SEC story', 'Old Fed story']);
    expect(out.map((s) => s.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5']);
    expect(userPrompt(out, [{ symbol: 'NVDA', name: 'NVIDIA', sector: 'Technology', flag: 'held' }], new Date('2026-12-30T15:45:00Z'))).toContain('Stocks we are in: NVDA (NVIDIA, Technology).');
  });

  it('keeps only claims that point back to real stories, and no numbers the headlines do not have', () => {
    const stories = [st('S1', 'Senate panel finds $2 billion fraud in state Medicaid program'), st('S2', 'Fed holds rates steady')];
    const raw = {
      summary: 'Fraud and the Fed.',
      themes: [
        {
          title: 'Medicaid fraud finding could squeeze state contractors', what: 'A Senate panel found $2 billion of fraud.', chain: ['States may cut', 'Contractors could lose revenue'], stories: ['S1', 'S9'],
          effects: [
            { name: 'Centene', symbol: 'CNC', kind: 'company', direction: 'down', confidence: 'medium', why: 'Paid by states.', stories: ['S1'] },
            { name: 'Made up', symbol: 'ZZZ', kind: 'company', direction: 'up', confidence: 'high', why: 'No story.', stories: ['S7'] },
          ],
        },
        { title: 'Fed cut of 50 basis points lifts banks', what: 'The Fed cut by 50 basis points.', chain: [], stories: ['S2'], effects: [] },
        { title: 'Nothing behind this', what: 'x', chain: [], stories: ['S8'], effects: [] },
      ],
    };
    const r = checkBreakdown(raw, stories);
    expect(r.themes).toHaveLength(2);
    expect(r.themes[0].effects.map((e) => e.symbol)).toEqual(['CNC']);
    expect(r.themes[0].stories).toEqual(['S1']);
    expect(r.themes[0].whatFromHeadline).toBe(false);
    expect(r.themes[1].what).toBe('Fed holds rates steady'); // the AI's "50" is in no headline
    expect(r.themes[1].title).toBe('Fed holds rates steady');
    expect(r.notes).toMatchObject({ themesIn: 3, themesKept: 2, effectsDropped: 1, whatReplaced: 1 });
    expect(r.notes.unknownIds).toBe(3);
    expect(topConfidence(r.themes[0])).toBe('medium');
  });

  it('gives the AI big crypto and commodity moves, and a fallback line that carries the meaning (1.1.0)', () => {
    expect(isPriceMove('Bitcoin plunges 25% as crypto selloff deepens')).toBe(false); // never left out
    expect(isBroadMove('Crypto stocks tumble 12% as bitcoin slides')).toBe(true); // a price story, kept for the AI
    expect(isBroadMove('Energy shares jump 4% as oil climbs on supply fears')).toBe(true);
    expect(isBroadMove('Nvidia stock falls 10%')).toBe(false);
    expect(isBroadMove('Pentagon awards drone contract')).toBe(false);
    const eff = (name: string, direction: 'up' | 'down', confidence: 'low' | 'medium' | 'high') => ({ name, symbol: null, kind: 'sector' as const, direction, confidence, why: '', stories: ['S1'] });
    expect(meaningLine('Fed holds rates steady', [eff('Regional banks', 'up', 'low'), eff('Homebuilders', 'down', 'high')])).toBe('Fed holds rates steady → Homebuilders ▼, Regional banks ▲');
    expect(meaningLine('Fed holds rates steady', [])).toBe('Fed holds rates steady');
  });

  it('is display only: nothing in the trading path reads the breakdown, and it injects no trading service', () => {
    const dir = join(__dirname, '..');
    const src = (f: string) => readFileSync(join(dir, f), 'utf8');
    for (const f of ['paper.service.ts', 'core/strategies.ts', 'core/portfolio.ts', 'provisional.service.ts', 'analysis.service.ts', 'intraday.service.ts', 'scheduler.service.ts']) {
      expect(src(f)).not.toMatch(/NewsBreakdown|news-breakdown|lq_news_breakdowns/);
    }
    expect(src('news-breakdown.service.ts')).not.toMatch(/PaperService|paper\.service|core\/strategies|ProvisionalService|IntradayService/);
  });

  it('matches themes to our stocks and puts those first', () => {
    const stories = [st('S1', 'Chip export rules tightened', { symbols: ['AMD'] }), st('S2', 'Oil jumps')];
    const r = checkBreakdown({
      summary: '',
      themes: [
        { title: 'Oil jumps', what: 'Oil jumps', chain: [], stories: ['S2'], effects: [{ name: 'Exxon', symbol: 'XOM', kind: 'company', direction: 'up', confidence: 'low', why: '', stories: ['S2'] }] },
        { title: 'Chip rules', what: 'Chip export rules tightened', chain: [], stories: ['S1'], effects: [{ name: 'NVIDIA', symbol: 'NVDA', kind: 'company', direction: 'down', confidence: 'high', why: '', stories: ['S1'] }] },
      ],
    }, stories);
    const byId = new Map(stories.map((s) => [s.id, s]));
    const held = new Set(['NVDA']), watch = new Set(['AMD', 'XOM']);
    const themes = orderThemes(r.themes.map((t) => ({ ...t, ours: oursIn(t, byId, held, watch) })));
    expect(themes.map((t) => t.title)).toEqual(['Chip rules', 'Oil jumps']);
    expect(themes[0].ours).toEqual([{ symbol: 'NVDA', flag: 'held', direction: 'down' }, { symbol: 'AMD', flag: 'watch', direction: null }]);
  });
});
