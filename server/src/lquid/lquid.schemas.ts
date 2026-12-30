import { Schema } from 'mongoose';

/** One doc per symbol with its full daily history (small: ~2.5k bars). */
export const DailyBarsSchema = new Schema(
  {
    symbol: { type: String, required: true, unique: true },
    source: String,
    bars: [{ _id: false, d: String, o: Number, h: Number, l: Number, c: Number, v: Number }],
    lastDate: String,
    fetchedAt: Date,
  },
  { collection: 'lq_daily_bars' },
);

export const JobRunSchema = new Schema(
  {
    name: String,
    key: String,
    status: { type: String, enum: ['running', 'ok', 'error', 'stale', 'partial', 'skipped', 'interrupted'] }, // skipped: nothing to do (e.g. openfill with no eligible orders); interrupted: the API process stopped mid-run (the job queue re-runs it)
    startedAt: Date,
    finishedAt: Date,
    summary: Schema.Types.Mixed,
    error: String,
  },
  { collection: 'lq_job_runs' },
);
JobRunSchema.index({ name: 1, key: 1 });

export const PaperAccountSchema = new Schema(
  {
    name: { type: String, unique: true },
    strategyId: String,
    strategyVersion: String,
    strategyConfig: Schema.Types.Mixed,
    startingEquity: Number,
    cash: Number,
    hwm: Number,
    rules: Schema.Types.Mixed,
    paused: { type: Boolean, default: false },
    pauseReason: String,
    startedOn: String,
    // daily accounts: session date; ladder accounts: last bar 'YYYY-MM-DD HH:MM' ET.
    // Archived accounts (archived: true, e.g. range_reversion_1h/4h) are frozen at the bar they were archived on and never
    // advance; their strategy now runs as a sleeve of the portfolio doc, whose sleeveD[id] / sleeveT[id] hold the live
    // last-processed bar (what the API's sleeve view reports). The random_* controls were retired (archived) on Dec 4 2026 and no longer advance.
    lastProcessedDate: String,
    rung: String, // ladder accounts only ('1h' | '4h')
    lastT: Number, // ladder accounts: start time (epoch ms) of the last processed bar
    kind: String, // 'portfolio' for the shared portfolio (portfolio_alloc); unset for per-strategy and control accounts
    alloc: Schema.Types.Mixed, // portfolio: the PortfolioAlloc in force
    allocKey: String,
    sleeveT: Schema.Types.Mixed, // portfolio: intraday sleeve id -> last processed bar (epoch ms)
    sleeveD: Schema.Types.Mixed, // portfolio: intraday sleeve id -> last processed bar 'YYYY-MM-DD HH:MM' ET
    sleeveStart: Schema.Types.Mixed, // portfolio: intraday sleeve id -> first bar
    migration: Schema.Types.Mixed, // portfolio: what the per-strategy accounts held when they were archived
    sleeveState: Schema.Types.Mixed, // portfolio: per-sleeve state between sessions (alab_channel: the ladder, core/alab-channel.ts ChannelState)
    archived: { type: Boolean, default: false }, // per-strategy accounts before the shared portfolio: read-only record
    archivedAt: Date,
    archiveNote: String,
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'lq_paper_accounts' },
);

export const PaperPositionSchema = new Schema(
  {
    account: String,
    symbol: String,
    strategyId: String,
    strategyVersion: String,
    signalDate: String,
    entryDate: String,
    entry: Number,
    shares: Number,
    state: Schema.Types.Mixed, // PositionState (or ManagedState for range_reversion)
    lastClose: Number,
    mark: Number, // latest known price (1h close during the session, the daily close at night)
    markAt: String,
    markAtTs: Date, // quote time of the 5-minute mark refresh (absent until it first marks the position)
    sizing: Schema.Types.Mixed, // { equity, binding, limits } at entry
    fillSource: String, // daily fills: 'open-live' (morning job, first 1m bar at/after 09:30 ET) or 'nightly-bar' (daily bar open)
    partials: Schema.Types.Mixed, // managed: [{ date, shares, price, reason }]
    finalExit: Number, // managed: price of the last fill (exit = average over all exit fills)
    status: { type: String, enum: ['open', 'closed'] },
    news: Schema.Types.Mixed, // news snapshot at signal time
    exitNews: Schema.Types.Mixed, // news snapshot at exit
    context: Schema.Types.Mixed, // ctx_v1 snapshot at signal time (phase, shelf, market arrows); record only
    fillContext: Schema.Types.Mixed, // ctx_v1 snapshot on the fill session's bar
    exitContext: Schema.Types.Mixed, // ctx_v1 snapshot at exit
    exitDate: String,
    exit: Number,
    exitReason: String,
    pnl: Number,
    r: Number,
    notes: [String],
    skeptic: Schema.Types.Mixed, // the order's skeptic_v1 verdict copied at the fill (docs/SKEPTIC.md); record only
    counterpart: Schema.Types.Mixed, // range_reversion trades: the logged random counterpart and its hypothetical result (core/counterpart.ts); record only
  },
  { collection: 'lq_paper_positions', timestamps: true },
);

export const PaperOrderSchema = new Schema(
  {
    account: String,
    symbol: String,
    side: { type: String, enum: ['buy', 'sell'] },
    type: { type: String, default: 'market_on_open' },
    strategyId: String,
    strategyVersion: String,
    signalDate: String,
    signalT: Number, // ladder orders: signal bar start (epoch ms); fills only on a later bar
    refPrice: Number,
    pivot: Number,
    maxEntry: Number,
    score: Number,
    plan: Schema.Types.Mixed, // managed strategies: { stop, target, atr, rewardRisk } from the signal
    notes: [String],
    status: { type: String, enum: ['pending', 'filled', 'cancelled', 'vetoed', 'skipped'] }, // skipped: no room in the shared portfolio
    reserved: Schema.Types.Mixed, // daily orders: { shares, cost, risk, binding } held for the next open (0 shares = no room reserved)
    sizing: Schema.Types.Mixed, // { equity, binding, limits } at the fill decision
    news: Schema.Types.Mixed, // news snapshot at signal time (news_v1)
    context: Schema.Types.Mixed, // ctx_v1 snapshot at signal time (phase, shelf, market arrows); record only
    skeptic: Schema.Types.Mixed, // skeptic_v1 verdict (PASS / REDUCE / VETO, reasons, size multiplier); can only shrink or block (docs/SKEPTIC.md)
    selection: Schema.Types.Mixed, // strategy_weighting 1.1.0 entry-selection record: { shift, threshold, adjusted, gated, level, sector, score, on, table, key } (docs/strategy-weighting.md)
    statusReason: String,
    fillDate: String,
    fillPrice: Number,
    fillSource: String, // daily orders: 'open-live' (morning job) or 'nightly-bar' (nightly, daily bar open)
    shares: Number,
  },
  { collection: 'lq_paper_orders', timestamps: true },
);

/** Append-only ledger. Never updated or deleted by the app. */
export const LedgerSchema = new Schema(
  {
    account: String,
    date: String,
    kind: { type: String, enum: ['deposit', 'buy', 'sell', 'note'] },
    sleeve: String, // shared portfolio: the strategy sleeve the row belongs to
    symbol: String,
    shares: Number,
    price: Number,
    amount: Number,
    cashAfter: Number,
    memo: String,
    at: { type: Date, default: Date.now },
  },
  { collection: 'lq_ledger' },
);
LedgerSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('ledger is append-only');
});

export const EquitySnapshotSchema = new Schema(
  {
    account: String,
    date: String,
    equity: Number,
    cash: Number,
    positionsValue: Number,
    hwm: Number,
  },
  { collection: 'lq_equity' },
);
EquitySnapshotSchema.index({ account: 1, date: 1 }, { unique: true });
// Dec 21 (performance only, no change to what any query returns): the paper tables had no indexes, so every read of the
// portfolio, the floor and the hourly pass scanned whole collections, slower every day as they grew. Built on boot.
PaperPositionSchema.index({ account: 1, status: 1 });
PaperPositionSchema.index({ account: 1, strategyId: 1 });
PaperOrderSchema.index({ account: 1, status: 1, updatedAt: -1 });
PaperOrderSchema.index({ account: 1, strategyId: 1 });
LedgerSchema.index({ account: 1, at: -1 });

export const ScanSchema = new Schema(
  {
    date: String,
    strategyId: String,
    strategies: [String],
    v: Number,
    rows: Schema.Types.Mixed,
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'lq_scans' },
);

export const EarningsSchema = new Schema(
  {
    symbol: String,
    date: String,
    time: String,
    epsActual: Number,
    epsEstimate: Number,
    surprisePct: Number,
    source: String,
    fetchedAt: Date,
  },
  { collection: 'lq_earnings' },
);
EarningsSchema.index({ symbol: 1, date: 1 }, { unique: true });

export const NewsSchema = new Schema(
  {
    symbol: { type: String, index: true },
    key: String,
    source: String,
    publisher: String,
    title: String,
    url: String,
    publishedAt: Date,
    broad: Boolean,
    category: String,
    sentiment: Number,
    fetchedAt: Date,
  },
  { collection: 'lq_news' },
);
NewsSchema.index({ symbol: 1, key: 1 }, { unique: true });
NewsSchema.index({ symbol: 1, publishedAt: -1 });

export const CompanySchema = new Schema(
  { symbol: { type: String, unique: true }, cik: String, name: String, cikAt: Date, sector: String, industry: String, metaV: Number, marketCap: Number, marketCapSource: String, marketCapAt: Date },
  { collection: 'lq_companies' },
);

export const NewsStatusSchema = new Schema({ _id: String, status: String, at: Date, ok: Number, failed: Number, retried429: Number, fallbackUsed: Number, lastError: String }, { collection: 'lq_news_status' });

/** Phase state machine: persistent state per symbol + timeframe (phase_sm). */
export const PhaseStateSchema = new Schema(
  { symbol: String, tf: String, version: String, available: Boolean, bars: Number, minBars: Number, state: Schema.Types.Mixed, open: Schema.Types.Mixed },
  { collection: 'lq_phase_state', timestamps: true },
);
PhaseStateSchema.index({ symbol: 1, tf: 1, version: 1 }, { unique: true });

/** Block ledger: one row per completed phase block. Append-only (rows are inserted once, never edited). */
export const PhaseBlockSchema = new Schema(
  {
    symbol: String, tf: String, version: String, phase: String, start: String, end: String, bars: Number,
    startClose: Number, endClose: Number, changePct: Number, high: Number, low: Number, rangeAtr: Number, relVolume: Number, shelfShare: Number,
    next: String, completed: Boolean, seeded: Boolean, beforeLock: Boolean,
  },
  { collection: 'lq_phase_blocks', timestamps: true },
);
PhaseBlockSchema.index({ symbol: 1, tf: 1, version: 1, start: 1 }, { unique: true });
PhaseBlockSchema.index({ version: 1, tf: 1, phase: 1 });

/** Intraday bars (timeframe ladder): one document per symbol and timeframe, completed regular-session bars only. */
export const IntradayBarsSchema = new Schema(
  { symbol: String, tf: String, bars: Schema.Types.Mixed, lastT: Number, lastD: String, source: String, updatedAt: Date },
  { collection: 'lq_intraday_bars' },
);
IntradayBarsSchema.index({ symbol: 1, tf: 1 }, { unique: true });
// Dec 21 (performance only): answers the hourly-bars cache's change check from the index alone (core/hourlyCache.ts)
IntradayBarsSchema.index({ tf: 1, symbol: 1, lastT: 1, updatedAt: 1 });

/**
 * provisional_signals log (provisional_watch@1.0.0, t2339u / t2340u): one row per (timeframe, strategy, stock, bar)
 * that met every entry condition on a provisional (intraday) read, or that became a real signal without being seen
 * intraday. Record only: it never creates orders. Used to measure how often the intraday read matches the close.
 */
export const ProvisionalSignalSchema = new Schema(
  {
    tf: { type: String, enum: ['daily', 'weekly', '1h', '4h'] },
    strategyId: String,
    strategyVersion: String,
    symbol: String,
    barKey: String, // daily: session date; 1h / 4h: bar start 'YYYY-MM-DD HH:MM' ET
    barT: Number, // 1h / 4h: bar start epoch ms
    seenIntraday: Boolean, // false = a real signal the watch never saw provisionally
    firstSeen: Date,
    lastSeen: Date,
    checks: Number,
    firstPrice: Number,
    price: Number, // latest price at a watch step
    trigger: String,
    met: Number, // conditions met / of, at the latest watch step (screener counting)
    of: Number,
    spark: [Number], // recent closes + the price now (display)
    stillMet: Boolean, // at the latest watch step
    missingNow: [String],
    status: { type: String, enum: ['likely', 'confirmed', 'not_confirmed'] },
    settledAt: Date,
    confirmed: Boolean,
    orderId: String,
    orderStatus: String,
    filled: Boolean,
    fillPrice: Number,
    fillDate: String,
    skipReason: String,
    outcome: String,
    missing: [String], // at settle, why it did not confirm
    clearedAt: Date, // moved off the waiting list (review section)
  },
  { collection: 'lq_provisional_signals', timestamps: true },
);
ProvisionalSignalSchema.index({ tf: 1, strategyId: 1, symbol: 1, barKey: 1 }, { unique: true });
ProvisionalSignalSchema.index({ clearedAt: 1, tf: 1 });

/**
 * RECORD-ONLY headline direction scores (sentiment_dir@1.0.0). One row per headline per symbol ('MARKET' = market-wide).
 * Nothing reads this table to trade. `firstSeenAt` is when LQUID first stored the headline (so an as-of roll-up can
 * exclude anything not yet seen); `phase` = 'forward' if first seen after the capture start, else 'backfill'
 * (history that Google News returned for the existing news cache; usable for streak context, never for the forward test).
 */
export const NewsSentimentSchema = new Schema(
  {
    symbol: { type: String, index: true },
    key: String,
    headline: String,
    source: String, // nasdaq | google | marketwatch-top | marketwatch-markets
    publisher: String,
    url: String,
    publishedAt: Date, // UTC
    firstSeenAt: Date, // UTC
    score: Number, // −1..1
    label: String, // bullish | bearish | neutral
    method: String, // sentiment_dir@1.0.0
    hits: [String],
    broad: Boolean, // round-up tagged with many tickers: stored, not counted in roll-ups
    phase: String, // forward | backfill
  },
  { collection: 'lq_news_sentiment' },
);
NewsSentimentSchema.index({ symbol: 1, key: 1 }, { unique: true });
NewsSentimentSchema.index({ symbol: 1, publishedAt: -1 });
NewsSentimentSchema.index({ firstSeenAt: -1 });

/** Skeptic verdict log (docs/SKEPTIC.md). Append-only: one row per order and stage, never updated or deleted by the app. */
export const SkepticVerdictSchema = new Schema(
  {
    key: { type: String, unique: true }, // account|strategy|symbol|signalDate|signalT|stage
    account: String, strategyId: String, symbol: String, signalDate: String, signalT: Number, refPrice: Number,
    stage: { type: String, enum: ['queue', 'fill'] },
    verdict: { type: String, enum: ['PASS', 'REDUCE', 'VETO'] },
    mult: Number, mode: String, enforced: Boolean, reasons: [String], asOf: Date, rules: String,
    stored: Schema.Types.Mixed, // the full verdict with its evidence
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'lq_skeptic_verdicts' },
);
SkepticVerdictSchema.index({ createdAt: -1 });
SkepticVerdictSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('skeptic verdict log is append-only');
});

/**
 * LQ-18 liquidity reading log (docs/LIQUIDITY-CHECK.md). Append-only: one row per buy signal (key = account|strategy|symbol|signalDate|signalT),
 * the reading per timeframe and its shadow verdict. Measurement only: nothing reads it to decide a trade.
 */
export const LiquidityReadSchema = new Schema(
  {
    key: { type: String, unique: true },
    account: String, strategyId: String, symbol: String, signalDate: String, signalT: Number, refPrice: Number,
    verdict: { type: String, enum: ['pass', 'caution', 'would_veto'] },
    higher: String, lower: String, overall: String, alignment: String,
    mode: String, rules: String, asOf: Date,
    stored: Schema.Types.Mixed, // the full reading, every timeframe
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'lq_liquidity_reads' },
);
LiquidityReadSchema.index({ createdAt: -1 });
LiquidityReadSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('liquidity reading log is append-only');
});

/** Small switches the team flips in the app (no env change). Keyed by name; today: { _id: 'skeptic', mode: 'enforce' | 'shadow' | 'off' }. */
export const SettingSchema = new Schema({ _id: String, mode: String, by: String, at: Date, reason: String }, { collection: 'lq_settings' });

/**
 * HI52 intraday shadow log (docs/HI52-INTRADAY-SPEC.md), append-only: 'shadow' rows (what high52_momentum@1.1.0 would
 * have entered, sized against a read-only snapshot of the book, never written to the account) and 'switch' rows (every
 * change of the hi52_intraday switch with who and why). intradayKey is unique: one shadow row per strategy, stock, session.
 */
export const IntradayShadowSchema = new Schema(
  {
    kind: String, // shadow | switch
    intradayKey: String,
    strategyId: String,
    strategyVersion: String,
    symbol: String,
    day: String,
    triggerAt: Date,
    firstHitAt: Number,
    quote: Schema.Types.Mixed,
    setup: Schema.Types.Mixed,
    gates: Schema.Types.Mixed,
    decision: Schema.Types.Mixed,
    book: Schema.Types.Mixed,
    switch: Schema.Types.Mixed,
  },
  { collection: 'lq_intraday_shadow', timestamps: { createdAt: true, updatedAt: false } },
);
IntradayShadowSchema.index({ intradayKey: 1 }, { unique: true, partialFilterExpression: { intradayKey: { $type: 'string' } } });
IntradayShadowSchema.index({ createdAt: -1 });
IntradayShadowSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('the HI52 intraday shadow log is append-only');
});

/** session_model@1.0.0: one row per New York session date and instrument: the day's read (Asia range, London sweep, trigger) and what the paper rule did. Forward only; written by SessionService. */
export const SessionDaySchema = new Schema(
  {
    date: String, // New York session date (CT)
    symbol: String,
    version: String,
    status: String, // no-sweep | both-swept | watching | invalidated | no-trigger | entry-pending | bad-reward | signal | no-data
    note: String,
    side: String, // long | short (short is observed only)
    sweep: String,
    asia: Schema.Types.Mixed,
    london: Schema.Types.Mixed,
    reclaim: Number,
    triggerT: Number,
    entryT: Number,
    entry: Number,
    stop: Number,
    target: Number,
    rewardRisk: Number,
    decided: Boolean, // the entry decision is final for this instrument-day
    traded: Boolean,
    tradeNote: String,
    positionId: String,
    sizing: Schema.Types.Mixed,
    readAt: Date,
  },
  { collection: 'lq_session_days' },
);
SessionDaySchema.index({ date: 1, symbol: 1 }, { unique: true });

/** strategy_weighting@1.0.0 (docs/strategy-weighting.md): one row per recompute (weekly or manual) with its inputs and table. Append-only. */
export const StrategyWeightsSchema = new Schema(
  {
    key: String,
    slot: String,
    reason: String,
    computedAt: Date,
    mode: String,
    config: Schema.Types.Mixed,
    inputs: Schema.Types.Mixed, // { trades, since, account, lastExit }
    table: Schema.Types.Mixed, // WeightTable (core/weighting.ts)
    changes: [String],
    prevId: String,
  },
  { collection: 'lq_strategy_weights' },
);
StrategyWeightsSchema.index({ computedAt: -1 });
StrategyWeightsSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('strategy weights log is append-only');
});

/* ---------------- strategy lifecycle (docs/strategy-lifecycle.md) ---------------- */

/** Current tier of each strategy family. One row per family; every change is also appended to lq_strategy_tier_log. */
export const StrategyTierSchema = new Schema(
  {
    family: { type: String, unique: true },
    tier: { type: String, enum: ['active', 'bench', 'retired'] },
    since: String, // YYYY-MM-DD the family entered this tier
    lastChange: String, // YYYY-MM-DD of the last logged change (null for the initial placement)
    reason: String,
    by: String,
    at: Date,
  },
  { collection: 'lq_strategy_tiers' },
);

/** Append-only audit trail: every placement and tier change with its reason, who or what made it, and the evidence. */
export const TierLogSchema = new Schema(
  {
    family: String,
    from: String, // null for the first placement
    to: String,
    kind: String, // init | scouted | demote_rare | demote_perf | retire | retire_rare | promote | swap_out | manual
    reason: String,
    by: String, // 'lifecycle review' or the signed-in user
    slot: String,
    at: Date,
    evidence: Schema.Types.Mixed,
  },
  { collection: 'lq_strategy_tier_log' },
);
TierLogSchema.index({ at: -1 });
TierLogSchema.index({ family: 1, at: -1 });
const appendOnly = (s: Schema, what: string) =>
  s.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
    throw new Error(`${what} is append-only`);
  });
appendOnly(TierLogSchema, 'strategy tier log');

/** Bench ledger: paper trades of bench strategies, kept apart from the shared portfolio (core/bench.ts). */
export const BenchTradeSchema = new Schema(
  {
    family: String,
    strategyId: String,
    strategyVersion: String,
    symbol: String,
    status: { type: String, enum: ['pending', 'open', 'closed', 'cancelled'] },
    statusReason: String,
    signalDate: String,
    refPrice: Number,
    pivot: Number,
    maxEntry: Number,
    score: Number,
    plan: Schema.Types.Mixed,
    notes: [String],
    entryDate: String,
    entry: Number,
    shares: Number,
    state: Schema.Types.Mixed,
    partials: Schema.Types.Mixed,
    lastClose: Number,
    mark: Number,
    exitDate: String,
    exit: Number,
    exitReason: String,
    pnl: Number,
    r: Number,
    /** 'short' for a bench short (docs/SHORT-SIDE-SPEC.md); absent = long */
    side: String,
    /** shorts: the estimated borrow fee charged at the cover (already inside pnl and r) */
    borrowFee: Number,
    /** intraday "_live" versions (docs/INTRADAY-TRIGGER-SPEC.md): trigger, guard and fill times, quote delay, post-fill range, replay flag */
    live: Schema.Types.Mixed,
  },
  { collection: 'lq_bench_trades', timestamps: true },
);
BenchTradeSchema.index({ strategyId: 1, symbol: 1, status: 1 });
BenchTradeSchema.index({ family: 1, status: 1, exitDate: -1 });

/** The bench engine's cursor: the last session it processed (so a restart or a re-run never repeats one). */
export const BenchStateSchema = new Schema({ _id: String, lastProcessedDate: String, at: Date }, { collection: 'lq_bench_state' });

/** The weekly lifecycle report, as computed (append-only). */
export const LifecycleReportSchema = new Schema(
  {
    key: String,
    date: String,
    slot: String,
    reason: String,
    computedAt: Date,
    applied: Boolean,
    review: Schema.Types.Mixed,
    markdown: String,
    file: String,
  },
  { collection: 'lq_lifecycle_reports' },
);
LifecycleReportSchema.index({ computedAt: -1 });
appendOnly(LifecycleReportSchema, 'lifecycle report log');

/**
 * alab_channel (docs/ALAB-CHANNEL.md; 1.0.0, then 2.0.0 with a daily and a 4-hour layer): one row per tranche fill, skipped tranche and state change (below / above the
 * channel, cycle start / complete), plus one 'day' row per session (close, shares held, average cost, value, P&L, tranches
 * filled). Written by the nightly (PaperService.alabChannelDay) inside its transaction; append-only, for review.
 */
export const AlabChannelLogSchema = new Schema(
  {
    date: String, // session date
    kind: String, // buy | sell | skip | day | below-entered | below-cleared | above-entered | above-cleared | cycle-start | cycle-complete
    cycle: Number,
    layer: String, // 2.0.0: 'daily' | '4h'
    tranche: String, // 1.0.0: B1..B4 / S1..S4; 2.0.0: D1..D4 / S1..S4 (daily layer), H1..H4 (4-hour slices)
    level: Number,
    raw: Number, // the level, or the open when it gapped through
    price: Number, // fill price after the per-side cost
    shares: Number,
    dollars: Number,
    pnl: Number,
    all: Boolean,
    X: Number,
    equity: Number,
    binding: String,
    limits: Schema.Types.Mixed,
    shrunk: Boolean,
    reason: String,
    close: Number,
    note: String,
    summary: Schema.Types.Mixed,
    held: Number,
    avgCost: Number,
    value: Number,
    unrealized: Number,
    realizedCycle: Number,
    realizedClosed: Number,
    buysFilled: [String],
    sellsFilled: [String],
    slices: Schema.Types.Mixed, // 2.0.0 day row: the 4-hour slices (held, buy close, target)
    below: Boolean,
    above: Boolean,
    text: String,
    version: String,
    at: Date,
  },
  { collection: 'lq_alab_channel' },
);
AlabChannelLogSchema.index({ date: -1, kind: 1 });
AlabChannelLogSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as any, function () {
  throw new Error('the ALAB channel log is append-only');
});

/**
 * LQ-15: market-wide news for the floor's news ribbon (display only; nothing reads it to trade). One row per story per
 * feed; the same story from several outlets is grouped when it is read, never merged here.
 */
export const MarketNewsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true }, // feed + normalised headline
    feed: String, // MARKET_NEWS_FEEDS id
    kind: String, // policy | economy | company | markets
    headline: String,
    publisher: String,
    url: String,
    publishedAt: Date, // UTC
    firstSeenAt: Date, // UTC
  },
  { collection: 'lq_market_news' },
);
MarketNewsSchema.index({ publishedAt: -1 });

/** LQ-15: one row per market news feed: when it last answered and why it did not (a gap is reported, never filled in). */
export const MarketNewsFeedSchema = new Schema(
  { _id: String, label: String, kind: String, lastTryAt: Date, lastOkAt: Date, lastError: String, items: Number, pausedUntil: Date },
  { collection: 'lq_market_news_feeds' },
);

/**
 * LQ-16: one row per AI news breakdown run (news_breakdown@1.0.0). DISPLAY ONLY: nothing reads it to trade. Append-only:
 * a row is inserted once and never edited, so the AI's past calls can be checked against what happened later. Each row
 * keeps the exact stories it was given (with their short ids), our stocks at the time, the checked themes and what the
 * check dropped. A failed run is kept too (status 'error').
 */
export const NewsBreakdownSchema = new Schema(
  {
    slot: String, // 'YYYY-MM-DD|pre|am|mid|pm' or 'YYYY-MM-DD|manual'
    date: String, // ET session date
    slotId: String,
    version: String,
    at: Date, // UTC, when it was written
    status: { type: String, enum: ['ok', 'error'] },
    error: String,
    model: String,
    by: String, // 'schedule' or who asked for it
    stories: Schema.Types.Mixed, // InStory[] as handed to the AI
    ours: Schema.Types.Mixed, // OurStock[] at the time
    summary: String,
    themes: Schema.Types.Mixed, // Theme[] after the check
    notes: Schema.Types.Mixed, // CheckNotes
    usage: Schema.Types.Mixed,
  },
  { collection: 'lq_news_breakdowns' },
);
NewsBreakdownSchema.index({ at: -1 });
NewsBreakdownSchema.index({ slot: 1 });
