/**
 * Builds the Flow board and a stock's detail from 1m bars (pure; the service supplies the bars and prior closes).
 * Read-only and descriptive: the score ranks what the three checks see; it is not a signal and nothing acts on it.
 */
import {
  B5, Check, checkPoc, checkPressure, checkVwap, dominant, FlowSession, hhmm, M1, M1_MS, HALT_MS, median, nearestActive, obCounts,
  orderBlocks, pressure, profile, rthBars, rthOpenMs, sideScore, SideScore, Side, to5m, vwap, vwapAt, Zone, flatDir, FLOW_VERSION,
} from './flow.core';
import { prevSessionDay } from '../market-time';
import { FlowUniverse, SECTOR_ETFS, SECTOR_LABEL, Tracked } from './flow.universe';

export interface RawFeed { bars: M1[]; ok: boolean; error?: string | null }
export interface SnapInput { session: FlowSession; universe: FlowUniverse; raw: Map<string, RawFeed>; prevClose: Map<string, number> }
export type SymStatus = 'ok' | 'halted' | 'nodata';

export interface Analysis {
  symbol: string; kind: Tracked['kind']; etf: string | null; sector: string | null; status: SymStatus; statusText: string | null;
  date: string; price: number | null; rthOpen: number | null; prevClose: number | null; prevCloseSource: 'daily bar' | 'last 1m bar (approx.)' | null;
  movePct: number | null; gapPct: number | null; sincePrevPct: number | null; lastBarAt: string | null;
  vwap: number | null; poc: number | null; vah: number | null; val: number | null; buyShare: number | null; netDelta: number | null;
  checks: Check[]; bull: SideScore; bear: SideScore; side: Side | null; ob: { held: number; broken: number };
  zones: Zone[]; spark: number[];
  // detail-only (dropped from the board rows)
  _m1: M1[]; _b5: B5[]; _b5prev: B5[]; _vw: (number | null)[]; _pf: ReturnType<typeof profile>;
}

const pct = (a: number | null, b: number | null) => (a != null && b != null && b !== 0 ? (a - b) / b : null);
const EMPTY_SCORE = (side: Side): SideScore => ({ side, checks: 0, checkPts: 0, obPts: 0, obExists: 0, proximity: 0, distancePct: null, zoneId: null, total: 0 });

export function analyze(t: Tracked, feed: RawFeed | undefined, s: FlowSession, prevDaily: number | undefined): Analysis {
  const d = s.showDate, pd = prevSessionDay(d);
  const bars = feed?.bars ?? [];
  const m1 = rthBars(bars, d, s.cut);
  const prev1 = rthBars(bars, pd);
  const b5 = to5m(m1, d, s.cut), b5prev = to5m(prev1, pd);
  const base = {
    symbol: t.symbol, kind: t.kind, etf: t.etf, sector: t.etf ? SECTOR_LABEL[t.etf] : null, date: d,
    checks: [] as Check[], bull: EMPTY_SCORE('bull'), bear: EMPTY_SCORE('bear'), side: null as Side | null, ob: { held: 0, broken: 0 },
    zones: [] as Zone[], spark: [] as number[], _m1: m1, _b5: b5, _b5prev: b5prev, _vw: [] as (number | null)[], _pf: null,
  };
  const prevClose = prevDaily ?? (prev1.length ? prev1[prev1.length - 1].c : null);
  const prevCloseSource = prevDaily != null ? 'daily bar' as const : prev1.length ? 'last 1m bar (approx.)' as const : null;
  if (!m1.length) {
    return { ...base, status: 'nodata', statusText: feed && !feed.ok ? 'No data · feed error' : 'No data', price: null, rthOpen: null, prevClose, prevCloseSource, movePct: null, gapPct: null, sincePrevPct: null, lastBarAt: null, vwap: null, poc: null, vah: null, val: null, buyShare: null, netDelta: null };
  }
  const last = m1[m1.length - 1];
  const halted = last.t + M1_MS < s.cut - HALT_MS;
  const price = b5.length ? b5[b5.length - 1].c : last.c;
  const rthOpen = m1[0].o;
  const vw = vwap(m1), pf = profile(m1, vw), pr = pressure(m1);
  const checks = [checkVwap(price, vw), checkPoc(price, pf), checkPressure(pr)];
  const book = orderBlocks([...b5prev, ...b5]);
  const zones = book.zones;
  const bull = sideScore('bull', checks, zones, price), bear = sideScore('bear', checks, zones, price);
  return {
    ...base, status: halted ? 'halted' : 'ok', statusText: halted ? `Halted · last trade ${hhmm(last.t)} ET` : null,
    price, rthOpen, prevClose, prevCloseSource, movePct: pct(price, rthOpen), gapPct: pct(rthOpen, prevClose), sincePrevPct: pct(price, prevClose),
    lastBarAt: hhmm(last.t), vwap: vw, poc: pf?.pocPrice ?? null, vah: pf?.vah ?? null, val: pf?.val ?? null, buyShare: pr.buyShare, netDelta: pr.netDelta,
    checks, bull, bear, side: halted || t.kind !== 'stock' ? null : dominant(bull, bear), ob: obCounts(zones, rthOpenMs(d), s.cut),
    zones, spark: b5.map((b) => (b.c - rthOpen) / rthOpen), _vw: vwapAt(m1, b5), _pf: pf,
  };
}

/** a board row: the analysis without the bar arrays, plus the card's mini chart for stocks. */
export function row(a: Analysis) {
  const { _m1, _b5, _b5prev, _vw, _pf, zones, ...rest } = a;
  const side = a.side ?? 'bull';
  const zone = a.price != null ? nearestActive(zones, side, a.price, 1)[0] ?? null : null;
  return {
    ...rest,
    zone: zone ? { id: zone.id, side: zone.side, low: zone.low, high: zone.high, state: zone.state, confirmedAt: hhmm(zone.confirmedAt), prior: zone.obSession !== a.date } : null,
    mini: a.kind === 'stock' ? { bars: _b5.map((b) => [b.o, b.h, b.l, b.c]), vwap: _vw, va: _pf ? [_pf.val, _pf.vah] : null } : null,
  };
}

export type Row = ReturnType<typeof row>;

const rank = (side: Side) => (a: Analysis, b: Analysis) =>
  b[side].total - a[side].total || Math.abs(b.movePct ?? 0) - Math.abs(a.movePct ?? 0) || (a.symbol < b.symbol ? -1 : 1);

export function buildBoard(inp: SnapInput) {
  const { session: s, universe: u } = inp;
  const all = u.symbols.map((t) => analyze(t, inp.raw.get(t.symbol), s, inp.prevClose.get(t.symbol)));
  const by = new Map(all.map((a) => [a.symbol, a]));
  const priced = all.filter((a) => a.status !== 'nodata');
  const breadth = (key: 'movePct' | 'sincePrevPct') => {
    const c = { up: 0, flat: 0, down: 0, noData: all.length - priced.length, of: all.length };
    for (const a of priced) { const k = flatDir(a[key]); if (k) c[k]++; else c.noData++; }
    return c;
  };
  const stocks = all.filter((a) => a.kind === 'stock' && a.status === 'ok');
  const top = (side: Side) => stocks.filter((a) => a.side === side).sort(rank(side)).slice(0, 3).map(row);
  const sectors = SECTOR_ETFS.map((etf) => {
    const e = by.get(etf)!;
    const cons = all.filter((a) => a.kind === 'stock' && a.etf === etf);
    const n = Math.max(0, ...cons.map((c) => c.spark.length));
    const spark = Array.from({ length: n }, (_, i) => median(cons.map((c) => c.spark[i]).filter((x) => x != null))).filter((x): x is number => x != null);
    const up = (key: 'movePct' | 'sincePrevPct') => cons.filter((c) => flatDir(c[key]) === 'up').length;
    return {
      etf, label: SECTOR_LABEL[etf], status: e.status, statusText: e.statusText, movePct: e.movePct, gapPct: e.gapPct, sincePrevPct: e.sincePrevPct,
      upOpen: up('movePct'), upPrior: up('sincePrevPct'), total: cons.length, spark, stocks: cons.map((c) => c.symbol),
    };
  });
  const ob = all.reduce((acc, a) => ({ held: acc.held + a.ob.held, broken: acc.broken + a.ob.broken }), { held: 0, broken: 0 });
  return {
    version: FLOW_VERSION, readOnly: true as const, date: s.showDate, asOf: hhmm(s.cut), cutMs: s.cut,
    universe: { asOf: u.asOf, size: u.size, note: u.note, symbols: u.symbols.map((t) => t.symbol) },
    breadth: { sinceOpen: breadth('movePct'), sincePrior: breadth('sincePrevPct') }, ob, sectors,
    indexes: all.filter((a) => a.kind === 'index').map(row),
    rows: all.map(row), bullish: top('bull'), bearish: top('bear'),
  };
}

export type Board = ReturnType<typeof buildBoard>;

/** one tracked symbol's detail: 5m bars (prior session faint + today), VWAP, profile, every OB with its times, the breakdown. */
export function buildDetail(inp: SnapInput, symbol: string) {
  const t = inp.universe.symbols.find((x) => x.symbol === symbol);
  if (!t) return null;
  const a = analyze(t, inp.raw.get(symbol), inp.session, inp.prevClose.get(symbol));
  const side = a.side ?? 'bull';
  const inv = a.price != null ? nearestActive(a.zones, side, a.price, 1)[0] ?? null : null;
  const pf = a._pf;
  return {
    version: FLOW_VERSION, readOnly: true as const, ...row(a),
    bars: [...a._b5prev.map((b) => ({ ...b, prior: true })), ...a._b5.map((b) => ({ ...b, prior: false }))].map((b) => ({ t: b.t, end: b.end, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, prior: b.prior })),
    vwapSeries: a._b5.map((b, i) => ({ t: b.t, v: a._vw[i] })).filter((x) => x.v != null),
    profile: pf ? { lo: pf.lo, hi: pf.hi, step: pf.step, rows: pf.rows, poc: pf.pocPrice, vah: pf.vah, val: pf.val, vaRows: [pf.vaLo, pf.vaHi], note: 'approx. from 1m bars' } : null,
    zones: a.zones.map((z) => ({ ...z, confirmed: `${hhmm(z.confirmedAt)} ET`, prior: z.obSession !== a.date })),
    invalidation: inv ? { zoneId: inv.id, price: inv.side === 'bull' ? inv.low : inv.high, text: `Broken if a 5m candle closes ${inv.side === 'bull' ? 'below' : 'above'} ${(inv.side === 'bull' ? inv.low : inv.high).toFixed(2)}` } : null,
    scores: { bull: a.bull, bear: a.bear },
  };
}
