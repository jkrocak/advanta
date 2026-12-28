/**
 * "How to read this page" guides (display only): one short plain-words guide per page, each step with a small drawn
 * cue (a colour dot, the stop-to-target bar, the form pips...) so the picture on the guide matches the picture on the
 * page. Rendered by components/ui/PageGuide.vue. Words only: nothing here reads or changes trading data.
 */
export type GuideVis =
  | { kind: 'dot'; color: string }
  | { kind: 'gauge' }
  | { kind: 'pips' }
  | { kind: 'tickets' }
  | { kind: 'race' }
  | { kind: 'tally' }
  | { kind: 'bell' }
  | { kind: 'check' }
  | { kind: 'profile' }
  | { kind: 'key'; text: string }

export interface GuideStep { text: string; vis?: GuideVis }
export interface PageGuideDef { id: PageId; title: string; summary: string; steps: GuideStep[]; terms?: { term: string; means: string }[] }
export type PageId = 'strategies' | 'trades' | 'sleeves' | 'stocks' | 'stock' | 'patterns' | 'journal' | 'flow' | 'floor'

/** Plain meanings of the words that show up on many pages. */
export const TERMS: Record<string, string> = {
  R: 'Profit or loss in units of the risk taken. Risk = entry minus stop. +1R made what the trade risked; −1R lost it.',
  stop: 'The price that ends a losing trade. Set when the trade is bought.',
  target: 'The price where the trade takes its profit (some strategies sell half there and let the rest run).',
  sleeve: "One strategy's slice of the shared $10,000 paper portfolio, with its own cap.",
  bench: 'Strategies that trade on paper in the background, on their own ledger, outside the portfolio. They earn a desk with a good record.',
  veto: 'A buy blocked by bad company news, decided when the signal is queued.',
  skeptic: 'A second check on each order, when it is queued and again at the fill. In shadow mode it only records what it would do.',
  paper: 'Simulated trades only. Nothing is sent to a broker.',
}

export const PAGE_GUIDES: Record<PageId, PageGuideDef> = {
  strategies: {
    id: 'strategies',
    title: 'How to read Strategies',
    summary: 'Every strategy, its trades and its money in one place. Pick the whole portfolio or one strategy on the left, then a tab.',
    steps: [
      { text: 'The tiles at the top are the whole portfolio. Click Open, Waiting, Closed or Not taken to see that list.', vis: { kind: 'dot', color: '#7DD3FC' } },
      { text: 'Whole portfolio: Performance (lquid against the S&P 500 and Nasdaq-100, drawdown, where the result comes from), every trade, and the desks side by side.', vis: { kind: 'key', text: 'ALL' } },
      { text: 'One strategy: How it works (drawn, in plain words, with real examples), its Trades, its Money and positions, and the Exact rules.', vis: { kind: 'key', text: 'DBL7' } },
      { text: 'On a trade the bar runs from the stop (red) to the target (green); the dot is the price now. Click any trade for its chart and story.', vis: { kind: 'gauge' } },
      { text: 'Bench strategies trade on their own paper ledger, off the floor, until their record earns a desk. Practice rows only record.', vis: { kind: 'dot', color: '#FCD34D' } },
    ],
    terms: [{ term: 'R', means: TERMS.R }, { term: 'Sleeve', means: TERMS.sleeve }, { term: 'Bench', means: TERMS.bench }, { term: 'Veto', means: TERMS.veto }],
  },
  trades: {
    id: 'trades',
    title: 'How to read Trades',
    summary: 'Every paper trade in one place: open, waiting for the open, closed, and the signals that were not taken (with the reason).',
    steps: [
      { text: 'The tiles count each status. Click one to see only that list; the coloured bar under them is the same counts side by side.', vis: { kind: 'dot', color: '#7DD3FC' } },
      { text: 'Strategy chips show one strategy at a time; the number is its open trades.', vis: { kind: 'key', text: 'RSI2 3' } },
      { text: 'On an open trade the bar runs from the stop (red end) to the target (green end). The white tick is the buy price, the dot is the price now.', vis: { kind: 'gauge' } },
      { text: 'Click any trade to see it drawn on its chart, with the story of the trade in plain words and how its strategy works.', vis: { kind: 'key', text: 'click' } },
      { text: 'Not taken lists signals the portfolio passed on and why: no room under the caps, bad news (veto), the skeptic, or a price that ran away.', vis: { kind: 'dot', color: '#94A3B8' } },
    ],
    terms: [{ term: 'R', means: TERMS.R }, { term: 'Stop', means: TERMS.stop }, { term: 'Target', means: TERMS.target }, { term: 'Veto', means: TERMS.veto }],
  },
  sleeves: {
    id: 'sleeves',
    title: 'How to read Sleeves',
    summary: "Each strategy's slice of the shared $10,000 paper portfolio: how much money it has in trades, how it is doing, and every position.",
    steps: [
      { text: 'Pick a strategy from the list (on a phone, from the menu). The colour bar on its code matches its colour everywhere else.', vis: { kind: 'key', text: 'RSI2' } },
      { text: 'The tiles: money in trades against its cap, profit and loss, closed trades and the average result in R.', vis: { kind: 'dot', color: '#3ED67A' } },
      { text: 'Open trades, drawn: each open position on its own chart with the buy price, stop and target.', vis: { kind: 'gauge' } },
      { text: 'The tables below hold every number. Click a column to sort; Export CSV under a table downloads it.', vis: { kind: 'check' } },
    ],
    terms: [{ term: 'Sleeve', means: TERMS.sleeve }, { term: 'R', means: TERMS.R }],
  },
  stocks: {
    id: 'stocks',
    title: 'How to read Stocks',
    summary: 'The 250 stocks lquid watches, ranked by how close each one is to a strategy signal.',
    steps: [
      { text: 'Views are ready-made filters. Set your own filters and save them as a view (kept in this browser).', vis: { kind: 'key', text: 'Views' } },
      { text: 'Top 10 shows stocks in a trade first, then the ones closest to a signal. All shows every match.', vis: { kind: 'key', text: 'Top 10' } },
      { text: 'The strategy chip names the closest strategy and how many of its rules already pass.', vis: { kind: 'check' } },
      { text: 'Click a stock to open its page: a plain-words read, the chart and each strategy\'s checklist.', vis: { kind: 'key', text: 'click' } },
    ],
  },
  stock: {
    id: 'stock',
    title: 'How to read a stock page',
    summary: 'One stock as lquid reads it: the trend, where the price sits on its own trading volume, and how close each strategy is to a signal.',
    steps: [
      { text: '"In plain words" at the top sums it up; the strategy bars show how many rules of each strategy pass today.', vis: { kind: 'check' } },
      { text: 'On the chart: green line = 50-day average, gold line = 200-day average, yellow lines = edges of the heavy-volume shelf.', vis: { kind: 'dot', color: '#c9a227' } },
      { text: 'Volume at price: where most shares changed hands. Prices with heavy volume tend to act as floors and ceilings.', vis: { kind: 'profile' } },
      { text: 'Use ← and → to walk through the list you came from.', vis: { kind: 'key', text: '← →' } },
    ],
  },
  patterns: {
    id: 'patterns',
    title: 'How to read Patterns',
    summary: 'A research scan of where each stock sits against its own volume profile on monthly, weekly and daily bars. It describes shapes; it never trades.',
    steps: [
      { text: 'Volume at price: the bars on the right show how many shares traded at each price. The longest bar is the busiest price (POC).', vis: { kind: 'profile' } },
      { text: 'Value area: the price band that holds 70% of the volume. Outside it the price is "away from value".', vis: { kind: 'dot', color: '#3ED67A' } },
      { text: 'Lined up: monthly, weekly and daily all lean the same way. Conflict: at least one leans the other way.', vis: { kind: 'check' } },
      { text: 'The big chart of each shape is the median of many real windows; the small ones are real stocks in that shape today.', vis: { kind: 'key', text: 'median' } },
    ],
  },
  journal: {
    id: 'journal',
    title: 'How to read the Journal',
    summary: 'A daily record of the market around lquid. Record only: nothing here trades.',
    steps: [
      { text: 'Latest: the key readings of the last session and their change on the day (green up, red down).', vis: { kind: 'dot', color: '#3ED67A' } },
      { text: 'VIX measures expected stock market swings: above 20 is nervous, above 30 is fearful.', vis: { kind: 'key', text: 'VIX' } },
      { text: 'Crypto Fear & Greed runs 0 (extreme fear) to 100 (extreme greed). The halving panel tracks the Bitcoin cycle, watch only.', vis: { kind: 'key', text: 'F&G' } },
      { text: 'Trend and the day list below show how each reading moved over the last weeks.', vis: { kind: 'check' } },
    ],
  },
  flow: {
    id: 'flow',
    title: 'How to read Flow',
    summary: 'Where money is moving today across the sector ETFs and 37 leading stocks, from 5-minute bars. Read-only: no orders, no signals.',
    steps: [
      { text: 'Sector bars: the move since the 9:30 open (or since the prior close), the overnight gap beside it, and how many of its tracked stocks are up.', vis: { kind: 'dot', color: '#3ED67A' } },
      { text: 'Three checks per stock: price vs VWAP (the day\'s volume-weighted average price), price vs the busiest price (POC), and buying vs selling volume.', vis: { kind: 'check' } },
      { text: 'Order block: the last opposite candle before a sharp move that broke the last swing. Untested (solid), Held (dashed: price came back and it held), Broken (a 5m candle closed past it).', vis: { kind: 'key', text: 'OB' } },
      { text: 'The score (0-100) only describes how many checks line up and how close an order block is. It is not a signal, and nothing here places a trade.', vis: { kind: 'key', text: '85/100' } },
      { text: 'Volume pressure is estimated from 1-minute bars: about half of US stock volume prints off-exchange or hidden, and the open and close auctions are large, so it is a rough price-volume proxy, not bid/ask tape.', vis: { kind: 'profile' } },
      { text: 'Midday price action around VWAP tends to chop more than the open and close windows.', vis: { kind: 'key', text: 'VWAP' } },
    ],
    terms: [
      { term: 'VWAP', means: 'Volume-weighted average price since 9:30 ET, from 1-minute bars.' },
      { term: 'POC', means: 'Point of control: the price row with the most volume today (28 rows across the day\'s range).' },
      { term: 'Value area', means: 'The price band around the POC that holds 70% of the day\'s volume.' },
      { term: 'Held / Broken', means: 'Today\'s order-block tests: Held = first test held; Broken = a 5m candle closed past the far edge.' },
      { term: 'Stale', means: 'The data feed is behind (more than two 5-minute bars, or Yahoo asked us to slow down). The time shows how old it is.' },
    ],
  },
  floor: {
    id: 'floor',
    title: 'How to read the floor',
    summary: "The live trading floor: every strategy's open paper trades, the market and today's activity. Paper only.",
    steps: [
      { text: 'Bell: time to the next opening or closing bell.', vis: { kind: 'bell' } },
      { text: 'Today: buys, sells, vetoes, cancels and skips so far today. Click it for the portfolio details.', vis: { kind: 'tally' } },
      { text: 'At the open: orders waiting for the morning fill, one ticket per order in its strategy\'s colour.', vis: { kind: 'tickets' } },
      { text: 'Race: the portfolio against the S&P 500 and the Nasdaq-100 since the start.', vis: { kind: 'race' } },
      { text: 'Form: the last five closed trades. Green dot = win, rose ring = loss; three wins in a row turns it gold.', vis: { kind: 'pips' } },
      { text: "The desks (or the Trade Rail) carry each strategy's open trades: green when up since the buy, red when down. The glow under a desk shows how its open trades are doing.", vis: { kind: 'gauge' } },
      { text: 'Side screens: Potential buys and In trades. The wall shows the indices, news, sectors and the portfolio. Each tower window is one stock.', vis: { kind: 'dot', color: '#8FD3FF' } },
      { text: 'Main chart: daily, weekly and monthly bars, volume by price on the right. The liquidity heatmap behind the candles is estimated from price and volume, not live Level 2 order-book depth: purple is little, yellow the most. The ? on an open chart gives its bar details.', vis: { kind: 'dot', color: '#FDE725' } },
      { text: 'Tap or click any stock to open its chart; tap it again (or ✕) to close. Click the equity at the top for the portfolio details.', vis: { kind: 'key', text: 'tap' } },
    ],
  },
}

export const guideOf = (id: PageId): PageGuideDef => PAGE_GUIDES[id]
