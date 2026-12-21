import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { flowSession, FlowSession, hhmm, M5_MS } from './flow.core';
import { addDay, prevSessionDay } from '../market-time';
import { buildBoard, buildDetail, Board, RawFeed, SnapInput } from './flow.snapshot';
import { buildUniverse, FlowUniverse, FLOW_UNIVERSE_ASOF, universeV1 } from './flow.universe';
import { FLOW_DB, FLOW_FEED, FlowDb, FlowFeed, FlowRateLimited } from './flow.io';

export const FLOW_OPTS = 'FLOW_OPTS';
export interface FlowOpts { now?: () => number; sleep?: (ms: number) => Promise<void>; paceMs?: number }

/** LQUID_FLOW=off turns the view off (no fetches, overview says so). Default on. */
export const flowEnabled = () => String(process.env.LQUID_FLOW ?? 'on').toLowerCase() !== 'off';

const BACKOFF_MIN = [2, 4, 8, 15];

/**
 * Lazy, single-feed refresh with one shared in-memory cache. A pass runs only when someone has /flow open (a GET arrives)
 * and the shown session has a newer closed 5m bar than the cache (plus one freeze after the close): 50 symbols in series,
 * 0.4 s apart. A 429 aborts the pass, keeps the last good board (shown Stale) and backs off 2, 4, 8, then 15 minutes.
 * No job queue, no scheduler, no writes: the cache lives and dies with the process.
 */
@Injectable()
export class FlowService {
  private readonly log = new Logger('FlowService');
  private universe: FlowUniverse | null = null;
  private raw = new Map<string, RawFeed>();
  private input: SnapInput | null = null;
  private board: Board | null = null;
  private key: string | null = null;
  private refreshing: Promise<void> | null = null;
  private backoffUntil = 0;
  private backoffStep = 0;
  private lastError: string | null = null;
  private progress: { done: number; of: number } | null = null;
  private prevCache = new Map<string, Map<string, number>>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly paceMs: number;
  readonly passes: { at: number; key: string; ok: boolean; fetched: number; ms: number }[] = [];

  constructor(@Inject(FLOW_DB) private readonly db: FlowDb, @Inject(FLOW_FEED) private readonly feed: FlowFeed, @Optional() @Inject(FLOW_OPTS) opts?: FlowOpts) {
    this.now = opts?.now ?? Date.now;
    this.sleep = opts?.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.paceMs = opts?.paceMs ?? 400;
  }

  /** frozen list (DB read once per process) */
  async getUniverse(): Promise<FlowUniverse> {
    if (this.universe) return this.universe;
    const syms = universeV1();
    const [bars, secs] = await Promise.all([this.db.dailyWindow(syms, addDay(FLOW_UNIVERSE_ASOF, -45), FLOW_UNIVERSE_ASOF), this.db.sectors(syms)]);
    const sec = new Map(secs.map((s) => [s.symbol, s.sector ?? null]));
    const byS = new Map(bars.map((b) => [b.symbol, b.bars ?? []]));
    this.universe = buildUniverse(syms.map((s) => ({ symbol: s, sector: sec.get(s) ?? null, bars: byS.get(s) ?? [] })));
    return this.universe;
  }

  private async prevCloses(date: string, symbols: string[]): Promise<Map<string, number>> {
    const pd = prevSessionDay(date);
    const hit = this.prevCache.get(pd);
    if (hit) return hit;
    const rows = await this.db.dailyWindow(symbols, pd, pd);
    const m = new Map<string, number>();
    for (const r of rows) { const b = (r.bars ?? []).find((x) => x.d === pd); if (b && Number.isFinite(b.c)) m.set(r.symbol, b.c); }
    this.prevCache.set(pd, m);
    return m;
  }

  private kick(s: FlowSession, key: string) {
    if (this.refreshing || this.key === key || this.now() < this.backoffUntil) return;
    this.refreshing = this.pass(s, key).catch((e) => { this.lastError = String(e?.message ?? e).slice(0, 160); this.log.warn(`flow pass failed: ${this.lastError}`); }).finally(() => { this.refreshing = null; this.progress = null; });
  }

  private async pass(s: FlowSession, key: string) {
    const t0 = this.now();
    const u = await this.getUniverse();
    const next = new Map(this.raw);
    let fetched = 0;
    this.progress = { done: 0, of: u.symbols.length };
    for (let i = 0; i < u.symbols.length; i++) {
      const sym = u.symbols[i].symbol;
      if (i > 0) await this.sleep(this.paceMs);
      this.progress = { done: i, of: u.symbols.length };
      try {
        next.set(sym, { bars: await this.feed.fetch1m(sym), ok: true });
        fetched++;
      } catch (e: any) {
        if (e instanceof FlowRateLimited) {
          const m = BACKOFF_MIN[Math.min(this.backoffStep, BACKOFF_MIN.length - 1)];
          this.backoffStep++;
          this.backoffUntil = this.now() + m * 60_000;
          this.lastError = `Yahoo 429 · backing off ${m} min`;
          this.passes.push({ at: t0, key, ok: false, fetched, ms: this.now() - t0 });
          return; // the last good board stays (shown Stale); nothing partial is published
        }
        next.set(sym, { bars: [], ok: false, error: String(e?.message ?? e).slice(0, 120) });
      }
    }
    const prevClose = await this.prevCloses(s.showDate, u.symbols.map((x) => x.symbol));
    const input: SnapInput = { session: s, universe: u, raw: next, prevClose };
    this.board = buildBoard(input);
    this.raw = next;
    this.input = input;
    this.key = key;
    this.backoffStep = 0;
    this.lastError = null;
    this.passes.push({ at: t0, key, ok: true, fetched, ms: this.now() - t0 });
    if (this.passes.length > 200) this.passes.shift();
  }

  private status(s: FlowSession) {
    const now = this.now();
    const banner = s.state === 'pre' ? `Pre-market · showing ${s.showDate}` : s.state === 'waiting' ? 'Waiting for first 5m close' : s.state === 'post' ? 'After hours' : s.state === 'closed' ? `US market closed · showing ${s.showDate}` : null;
    const b = this.board;
    const behind = !b ? null : b.date !== s.showDate ? Infinity : Math.round((s.cut - b.cutMs) / M5_MS);
    const backingOff = now < this.backoffUntil;
    const stale = b != null && behind != null && (behind > 2 || (behind > 0 && (backingOff || (!s.live && !this.refreshing))));
    return {
      enabled: true, readOnly: true as const, source: 'Yahoo 1m/5m',
      session: { state: s.state, banner, showDate: s.showDate, expectedAsOf: hhmm(s.cut) },
      stale, staleText: stale && b ? `Stale · as of ${b.asOf} ET` : null, refreshing: this.refreshing != null, progress: this.progress, lastError: this.lastError,
      backoffUntil: backingOff ? new Date(this.backoffUntil).toISOString() : null,
    };
  }

  private touch() {
    const s = flowSession(this.now());
    this.kick(s, `${s.showDate}@${s.cut}`);
    return s;
  }

  async overview() {
    if (!flowEnabled()) return { enabled: false, readOnly: true as const };
    const s = this.touch();
    return { ...this.status(s), board: this.board };
  }

  /** undefined = not a tracked symbol (404); otherwise the detail, or loading before the first board */
  async stock(symbol: string) {
    if (!flowEnabled()) return undefined;
    const u = await this.getUniverse();
    if (!u.symbols.some((x) => x.symbol === symbol)) return undefined;
    const s = this.touch();
    return { ...this.status(s), detail: this.input ? buildDetail(this.input, symbol) : null };
  }

  /** tests: wait for a running pass */
  settle() { return this.refreshing ?? Promise.resolve(); }
}
