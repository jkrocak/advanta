import { describe, expect, it } from 'vitest';
import { cleanTitle, groupStories, isAdvice, isPriceMove, parseRss, Story, words, sameStory } from './market-news';

describe('market news (LQ-15)', () => {
  it('leaves out stories that only report a price move', () => {
    for (const t of ['Nvidia stock falls 10% after earnings', 'Stock market today: Dow rises 300 points as tech rallies', 'Premarket movers: Tesla, Apple', 'Why Rivian stock is soaring today', 'S&P 500 hits a new record high', 'Shares of Apple are up 3.2% today', 'US Stock Futures Dip as Tech Slides', 'Wall Street losing ground as declines in big tech weigh', 'COIN Stock Heads For Fourth Straight Decline As BTIG Cuts Coinbase Target', 'COIN stock heads for fourth straight monthly decline'])
      expect(isPriceMove(t), t).toBe(true);
    for (const t of ['Inflation rose 2.7% in November, the Labor Department says', 'SK Hynix to invest $10 billion in AI and semiconductors', 'Senate passes chip export bill', 'Fed cuts rates by a quarter point', 'Apple weighs $5 billion investment in Indonesia', 'Inflation falls for a third straight month'])
      expect(isPriceMove(t), t).toBe(false);
  });
  it('leaves out personal-finance advice columns', () => {
    for (const t of ['Should I dip into my 401(k) to pay my credit-card debt?', 'The year’s most popular Moneyist letter came from a Walmart worker in his 70s', 'My husband wants to retire early. Can we afford it?'])
      expect(isAdvice(t), t).toBe(true);
    for (const t of ['Senate passes chip export bill', 'Should the Fed cut rates again? Officials are split', 'Sumitomo Mitsui to take control of Yes Bank in $5.7 billion deal'])
      expect(isAdvice(t), t).toBe(false);
  });
  it('takes the publisher off a Google News title', () => {
    expect(cleanTitle('Japan to buy Yes Bank, sources say - Reuters', 'Reuters')).toBe('Japan to buy Yes Bank, sources say');
    expect(cleanTitle('Opinion | The Cost of Auto Tariffs - WSJ', 'WSJ')).toBe('The Cost of Auto Tariffs');
  });
  it('reads RSS items with their publisher', () => {
    const x = parseRss('<rss><channel><item><title>A &amp; B agree $2 billion deal - Reuters</title><link>https://x</link><pubDate>Tue, 29 Dec 2026 20:14:57 GMT</pubDate><source url="https://reuters.com">Reuters</source></item><item><title>no date</title></item></channel></rss>');
    expect(x).toHaveLength(1);
    expect(x[0].publisher).toBe('Reuters');
    expect(x[0].title).toBe('A & B agree $2 billion deal - Reuters');
  });
  it('shows the same story from several outlets once', () => {
    const s = (headline: string, source: string): Story => ({ id: headline, headline, source, publishedAt: '2026-12-29T20:00:00Z', kind: 'company', feed: 'g', also: [] });
    const g = groupStories([s('SK Hynix to invest $10 billion in AI, semiconductors', 'CNBC'), s('SK Hynix to begin next year with $10 billion AI bet', 'WSJ'), s('SK Hynix says it will invest $10 billion in AI chips', 'Reuters'), s('Senate passes farm bill', 'AP News')]);
    expect(g.map((x) => x.source)).toEqual(['CNBC', 'AP News']);
    expect(g[0].also).toEqual(['WSJ', 'Reuters']);
    expect(sameStory(words('Fed holds rates steady'), words('Apple plans new campus'))).toBe(false);
  });
});
