/**
 * One shared presentation controller for the market wall's centre screen (brief §5): each Potential-buys group starts
 * with a market index, then shows the visible stocks top to bottom (highlighting each card); then the In-trades group
 * the same way; buy and trade sequences alternate; a scored headline may appear between sequences. It never triggers
 * scans, trades or strategy changes; the caller only turns list pages when a group completes.
 */
export type WallItem =
  | { kind: 'index'; symbol: string; label: string }
  | { kind: 'stock'; symbol: string; side: 'buy' | 'trade'; pending?: boolean }
  | { kind: 'news'; id: string }
  | { kind: 'baro'; id: string } // the market barometer card (display only, from the market journal)
/** trades: open positions and pending daily orders in list order; pending: the ones that are daily orders waiting for the open. */
export interface WallView { buys: string[]; trades: string[]; news: string | null; pending?: string[]; baro?: string | null }
/** Centre-screen subtitle for a stock on the wall. */
export const wallSub = (it: { side: 'buy' | 'trade'; pending?: boolean }) => (it.side === 'buy' ? 'Potential buy' : it.pending ? 'Pending - fills at the open' : 'In trade')
export interface WallStep { item: WallItem; highlight: { side: 'buy' | 'trade'; symbol: string } | null; advance: 'buy' | 'trade' | null; paused: boolean }
export interface WallOpts { indices: { symbol: string; label: string }[]; dwellStock: number; dwellIndex: number; dwellNews: number; resumeMs: number; dwellBaro?: number }

export const WALL_DEFAULTS: WallOpts = { indices: [{ symbol: 'QQQ', label: 'Nasdaq-100' }, { symbol: 'SPY', label: 'S&P 500' }], dwellStock: 12_000, dwellIndex: 15_000, dwellNews: 12_000, resumeMs: 45_000, dwellBaro: 15_000 } // Dec 11: slower (was 7 / 12 / 10 / 12 s)

/** v10 (Dec 12): each chart plays Day, Week, Month at 4 s a view (WALL_TF_MS), then the next one; the lists keep their own page timer. */
export const WALL_TF_MS = 4_000
export const WALL_FAST: WallOpts = { ...WALL_DEFAULTS, dwellStock: 3 * WALL_TF_MS, dwellIndex: 3 * WALL_TF_MS, dwellNews: 8_000, dwellBaro: 8_000 }

export class WallRotation {
  private phase: 'buy' | 'trade' | 'idle' = 'buy'
  private queue: WallItem[] = []
  private ix = 0
  private at = 0
  private nextIndex = 0
  private pausedUntil = 0
  private newsShown: string | null = null
  private pendingNews = false
  private started = false
  constructor(private o: WallOpts = WALL_DEFAULTS) {}

  private index(): WallItem { const x = this.o.indices[this.nextIndex++ % this.o.indices.length]; return { kind: 'index', symbol: x.symbol, label: x.label } }
  private dwell(it: WallItem) { return it.kind === 'index' ? this.o.dwellIndex : it.kind === 'news' ? this.o.dwellNews : it.kind === 'baro' ? this.o.dwellBaro ?? 12_000 : this.o.dwellStock }
  /** A one-off card between sequences (a headline or the barometer), not a list group. */
  private extra() { const k = this.queue[0]?.kind; return k === 'news' || k === 'baro' }
  private build(phase: 'buy' | 'trade' | 'idle', v: WallView, now: number) {
    this.phase = phase; this.ix = 0; this.at = now
    if (phase === 'idle') this.queue = [this.index()]
    else this.queue = [this.index(), ...(phase === 'buy' ? v.buys : v.trades).map((s) => ({ kind: 'stock' as const, symbol: s, side: phase, ...(phase === 'trade' && v.pending?.includes(s) ? { pending: true } : {}) }))]
  }
  /** Pick the next sequence: buys and trades alternate; an empty list is skipped; both empty → indices only. */
  private nextPhase(v: WallView, now: number) {
    const want = this.phase === 'buy' ? 'trade' : 'buy'
    const has = (p: 'buy' | 'trade') => (p === 'buy' ? v.buys : v.trades).length > 0
    if (this.pendingNews && v.news && v.news !== this.newsShown) { this.pendingNews = false; this.newsShown = v.news; this.queue = [{ kind: 'news', id: v.news }]; this.ix = 0; this.at = now; return }
    // once per full pass (after the trade sequence, or after the buys when nothing is in trades): the market barometer
    if (this.pendingNews && v.baro) { this.pendingNews = false; this.queue = [{ kind: 'baro', id: v.baro }]; this.ix = 0; this.at = now; return }
    this.pendingNews = false
    this.build(has(want) ? want : has(want === 'buy' ? 'trade' : 'buy') ? (want === 'buy' ? 'trade' : 'buy') : 'idle', v, now)
  }
  private live(it: WallItem, v: WallView) { return it.kind !== 'stock' || (it.side === 'buy' ? v.buys : v.trades).includes(it.symbol) }
  /** Manual selection: hold the current item; automatic rotation resumes after the idle interval. */
  pause(now: number) { this.pausedUntil = now + this.o.resumeMs }
  resume() { this.pausedUntil = 0 }
  /** User mode (Dec 12): hold the current item until resume(). */
  hold() { this.pausedUntil = Infinity }
  /** Manual page change: restart that list's sequence (from its index) if it is on screen now. */
  restart(side: 'buy' | 'trade', v: WallView, now: number) { if (this.phase === side) this.build(side, v, now) }
  get current(): WallItem | null { return this.queue[this.ix] ?? null }
  /** The next few chart symbols in this sequence (for prefetching, so a quick dwell never waits on data). */
  upcoming(n = 3): string[] { return this.queue.slice(this.ix + 1, this.ix + 1 + n).flatMap((x) => (x.kind === 'index' || x.kind === 'stock' ? [x.symbol] : [])) }

  step(now: number, v: WallView): WallStep {
    let advance: WallStep['advance'] = null
    if (!this.started) { this.started = true; this.build(v.buys.length ? 'buy' : v.trades.length ? 'trade' : 'idle', v, now) }
    const paused = now < this.pausedUntil
    if (!paused) {
      // a ticker that left the list is skipped at once; otherwise move on when its dwell is over
      let guard = 0
      while (guard++ < 64) {
        const it = this.queue[this.ix]
        if (!it) {
          if (this.phase === 'buy' || this.phase === 'trade') { if (!this.extra()) { advance = this.phase; if (this.phase === 'trade' || !v.trades.length) this.pendingNews = true } }
          else if (!this.extra()) this.pendingNews = true
          this.nextPhase(v, now); continue
        }
        if (!this.live(it, v)) { this.ix++; this.at = now; continue }
        if (now - this.at >= this.dwell(it)) { this.ix++; this.at = now; continue }
        break
      }
    }
    const it = this.queue[this.ix] ?? this.index()
    return { item: it, highlight: it.kind === 'stock' ? { side: it.side, symbol: it.symbol } : null, advance, paused }
  }
}
