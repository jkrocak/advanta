import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { promises as fs } from 'fs';
import { YahooDailyProvider } from '../data.providers';
import { JobQueueService } from '../jobs/job-queue.service';
import { etParts } from '../market-time';
import { AVG_WINDOW_BLOCKS, cyclePosition, DBar, estimate, journalHalving, NEXT_HALVING_HEIGHT, PAST_HALVINGS, pastCycles, tagsFor, utcDate, WINDOW_DAYS, addDaysUtc } from './halving.core';

const TICK_MS = 10 * 60e3;
const UA = { 'User-Agent': 'LQUID research (admin@lquid.ai)' };
/** Free Esplora APIs, no key: mempool.space first, blockstream.info if it fails. */
export const BLOCK_SOURCES = [
  { name: 'mempool.space', base: 'https://mempool.space/api' },
  { name: 'blockstream.info', base: 'https://blockstream.info/api' },
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Bitcoin halving-cycle tracker. WATCH ONLY: no strategy, account, order or signal; nothing reads into trading
 * (Jeremy, Dec 5 2026: LQUID trades stocks; he handles crypto himself). One queue job type:
 * halving_estimate (dedupe halving:<UTC date>): re-estimate block 1,050,000 from the tip height and the average block
 * time over the last 2016 blocks, keep every day's estimate, verify the past halving blocks once, refresh the BTC daily
 * closes once a day, and tag the market journal (halving days, ±500-day marks, today's countdown).
 */
@Injectable()
export class HalvingService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Halving');
  private timer: NodeJS.Timeout | null = null;
  private yahoo = new YahooDailyProvider();
  private cache: { t: number; v: any } | null = null;
  /** overridable in tests */
  get = async (url: string) => (await axios.get(url, { timeout: 20000, headers: UA, responseType: 'text', transformResponse: (x) => x })).data as string;
  fetchBtc = () => this.yahoo.fetchRange('BTC-USD', '15y', { utcDates: true }) // 'max' comes back monthly; 15y is daily from 2014-09-17;
  gapMs = 400;

  constructor(
    @InjectModel('Halving') private readonly halving: Model<any>,
    @InjectModel('MarketJournal') private readonly journal: Model<any>,
    @Optional() private readonly queue?: JobQueueService,
  ) {}

  onModuleInit() {
    this.queue?.register<{ date: string }, any>('halving_estimate', { lane: 'journal', maxFailures: 3, handler: (p) => this.run(p.date), summarize: (r) => r?.summary });
    if (process.env.NODE_ENV === 'test' || process.env.LQUID_JOURNAL === 'off' || process.env.LQUID_SCHEDULER === 'off') return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), TICK_MS);
    setTimeout(() => this.tick().catch((e) => this.log.warn(`tick: ${e.message}`)), 75_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** once per UTC day (the dedupe key makes repeats a no-op) */
  async tick(now = new Date()) {
    await this.queue?.enqueue('halving_estimate', { date: utcDate(now.getTime()) }, `halving:${utcDate(now.getTime())}`);
  }

  /* ---------------- sources ---------------- */

  private async block(base: string, height: number) {
    const hash = (await this.get(`${base}/block-height/${height}`)).trim();
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`bad hash for ${height}`);
    await sleep(this.gapMs);
    const b = JSON.parse(await this.get(`${base}/block/${hash}`));
    await sleep(this.gapMs);
    if (b.height !== height || typeof b.timestamp !== 'number') throw new Error(`bad block ${height}`);
    return { height, time: b.timestamp as number, hash };
  }

  /** tip and tip−2016 from the first source that answers */
  private async chain() {
    const errs: string[] = [];
    for (const s of BLOCK_SOURCES) {
      try {
        const tipH = Number((await this.get(`${s.base}/blocks/tip/height`)).trim());
        if (!Number.isInteger(tipH) || tipH < 840_000) throw new Error(`bad tip ${tipH}`);
        await sleep(this.gapMs);
        const tip = await this.block(s.base, tipH);
        const back = await this.block(s.base, tipH - AVG_WINDOW_BLOCKS);
        let ref: any = null;
        if (s.name === 'mempool.space') {
          try { const d = JSON.parse(await this.get(`${s.base}/v1/difficulty-adjustment`)); ref = { mempoolPeriodAvgSec: d.timeAvg / 1000, progressPercent: d.progressPercent, nextRetargetHeight: d.nextRetargetHeight }; } catch { ref = null; }
        }
        return { src: s, tip, back, ref, errs };
      } catch (e: any) {
        errs.push(`${s.name}: ${e?.response?.status ? `HTTP ${e.response.status}` : e.message}`);
      }
    }
    throw new Error(`no block source answered (${errs.join('; ')})`);
  }

  /** check the past halving blocks once: the block at each height exists and its timestamp's UTC date is the recorded one */
  private async verifyPast(base: string, srcName: string) {
    const have: any = await this.halving.findOne({ key: 'verify' }).lean();
    if (have?.verified?.length === PAST_HALVINGS.length && have.verified.every((v: any) => v.ok)) return have;
    const verified = [];
    for (const h of PAST_HALVINGS) {
      const b = await this.block(base, h.height);
      const d = utcDate(b.time * 1000);
      verified.push({ height: h.height, expected: h.date, utcDate: d, time: new Date(b.time * 1000).toISOString(), hash: b.hash, ok: d === h.date });
    }
    await this.halving.updateOne({ key: 'verify' }, { $set: { key: 'verify', kind: 'verify', verified, src: srcName, at: new Date() } }, { upsert: true });
    return { verified, src: srcName };
  }

  /** BTC-USD daily closes (Yahoo, UTC days), refreshed at most once per UTC day */
  private async btcBars(today: string) {
    const have: any = await this.halving.findOne({ key: 'btc_daily' }, { at: 1, src: 1, 'bars': { $slice: -1 } }).lean();
    if (have?.at && utcDate(new Date(have.at).getTime()) === today) return 'fresh';
    const bars = (await this.fetchBtc()).filter((b) => b.d < today && isFinite(b.c)).map((b) => ({ d: b.d, c: b.c }));
    if (bars.length < 1000) throw new Error(`BTC history too short (${bars.length})`);
    // days Yahoo left empty: use the market journal's own BTC close for that day when it has one (e.g. rebuilt from 1h bars)
    const seen = new Set(bars.map((b) => b.d));
    const fill = (await this.journal.find({ date: { $gte: bars[0].d, $lt: today }, 'm.BTC.v': { $ne: null } }, { date: 1, 'm.BTC': 1 }).lean<any[]>())
      .filter((x) => !seen.has(x.date) && x.m?.BTC?.asOf === x.date && !x.m.BTC.partial && isFinite(x.m.BTC.v));
    for (const x of fill) bars.push({ d: x.date, c: x.m.BTC.v });
    bars.sort((a, b) => (a.d < b.d ? -1 : 1));
    await this.halving.updateOne({ key: 'btc_daily' }, { $set: { key: 'btc_daily', kind: 'btc_daily', bars, src: `yahoo-chart BTC-USD (UTC days)${fill.length ? `; ${fill.length} empty Yahoo day(s) from the journal` : ''}`, at: new Date() } }, { upsert: true });
    return `ok ${bars.length} days ${bars[0].d}..${bars[bars.length - 1].d}${fill.length ? ` (${fill.length} from the journal)` : ''}`;
  }

  /* ---------------- the job ---------------- */

  async run(date: string) {
    const c = await this.chain();
    const est = estimate(c.tip, c.back);
    const now = new Date();
    await this.halving.updateOne(
      { key: `estimate:${date}` },
      { $set: { key: `estimate:${date}`, kind: 'estimate', date, est, ref: c.ref, src: `${c.src.name} (tip ${c.tip.height} and ${c.back.height})`, at: now } },
      { upsert: true },
    );
    const v: any = await this.verifyPast(c.src.base, c.src.name).catch((e) => ({ error: e.message }));
    const btc = await this.btcBars(date).catch((e) => `failed: ${e.message}`);
    const tagged = await this.tagJournal(est, date);
    this.cache = null;
    const pos = cyclePosition(date, est.date);
    const line = `block ${est.tipHeight}, avg ${est.avgBlockSec.toFixed(1)} s over ${AVG_WINDOW_BLOCKS} blocks (${c.src.name}) -> block ${NEXT_HALVING_HEIGHT} about ${est.date}; −${WINDOW_DAYS} d ${est.entryDate}, +${WINDOW_DAYS} d ${est.exitDate}; ${pos.phase}, ${pos.sinceLast} d since ${pos.last.date} (${((pos.cyclePct ?? 0) * 100).toFixed(1)}% of the cycle)`;
    this.log.log(`halving ${date}: ${line}; past verified ${v?.verified ? v.verified.filter((x: any) => x.ok).length + '/' + v.verified.length : v?.error}; btc ${btc}; journal ${tagged}`);
    await this.writePreview().catch(() => null);
    return { status: 'ok', summary: { date, line, src: c.src.name, srcErrors: c.errs, btc, tagged } };
  }

  /** journal: countdown on today's ET day, tags on halving days and ±500-day marks (estimated tags move with the estimate) */
  private async tagJournal(est: { date: string; entryDate: string; exitDate: string; tipHeight: number; avgBlockSec: number }, estimatedOn: string) {
    const d = etParts(new Date()).date;
    const h = journalHalving(d, est, estimatedOn);
    const r = await this.journal.updateOne({ date: d }, { $set: { halving: h, tags: tagsFor(d, est.date) } });
    const marks = new Set<string>();
    for (const x of PAST_HALVINGS) for (const k of [-WINDOW_DAYS, 0, WINDOW_DAYS]) marks.add(addDaysUtc(x.date, k));
    for (const k of [-WINDOW_DAYS, 0, WINDOW_DAYS]) marks.add(addDaysUtc(est.date, k));
    // dates that carry a tag now, plus any that carried an estimated tag before (the estimate moved)
    const stale = (await this.journal.find({ tags: { $regex: 'estimated' } }, { date: 1 }).lean<any[]>()).map((x) => x.date);
    let n = 0;
    for (const day of new Set([...marks, ...stale])) {
      const t = tagsFor(day, est.date);
      const u = await this.journal.updateOne({ date: day }, t.length ? { $set: { tags: t } } : { $unset: { tags: 1 } });
      n += u.modifiedCount;
    }
    return `today ${r.matchedCount ? 'updated' : 'not in the journal yet'}, ${n} tag change(s)`;
  }

  /* ---------------- reads ---------------- */

  /** The tracker panel. BTC closes thinned to every 3rd day (plus the marks and the last day) for a light chart. */
  async read() {
    if (this.cache && Date.now() - this.cache.t < 5 * 60e3) return this.cache.v;
    const [latest, history, verify, btc]: any[] = await Promise.all([
      this.halving.findOne({ kind: 'estimate' }).sort({ date: -1 }).lean(),
      this.halving.find({ kind: 'estimate' }, { date: 1, est: 1, src: 1 }).sort({ date: -1 }).limit(400).lean(),
      this.halving.findOne({ key: 'verify' }).lean(),
      this.halving.findOne({ key: 'btc_daily' }).lean(),
    ]);
    const today = etParts(new Date()).date;
    const bars: DBar[] = btc?.bars ?? [];
    const est = latest?.est ?? null;
    const markers = [
      ...PAST_HALVINGS.flatMap((h) => [
        { d: h.date, kind: 'halving', label: `Halving ${h.n} (block ${h.height.toLocaleString('en-US')})` },
        { d: addDaysUtc(h.date, -WINDOW_DAYS), kind: 'minus500', label: `Halving ${h.n} −500 d` },
        { d: addDaysUtc(h.date, WINDOW_DAYS), kind: 'plus500', label: `Halving ${h.n} +500 d` },
      ]),
      ...(est ? [
        { d: est.date, kind: 'halving', est: true, label: `Next halving (estimated, block ${NEXT_HALVING_HEIGHT.toLocaleString('en-US')})` },
        { d: est.entryDate, kind: 'minus500', est: true, label: 'Next halving −500 d (estimated)' },
        { d: est.exitDate, kind: 'plus500', est: true, label: 'Next halving +500 d (estimated)' },
      ] : []),
    ];
    const keep = new Set(markers.map((m) => m.d));
    const series = bars.filter((b, i) => i % 3 === 0 || i === bars.length - 1 || keep.has(b.d));
    const v = {
      watchOnly: true,
      note: 'Watch only: LQUID does not trade crypto. No strategy, account or order uses this.',
      today,
      latest: latest ? { estimatedOn: latest.date, at: latest.at, src: latest.src, ref: latest.ref, ...est } : null,
      position: est ? cyclePosition(today, est.date) : null,
      history: history.map((h: any) => ({ date: h.date, tipHeight: h.est?.tipHeight, avgBlockSec: h.est?.avgBlockSec, halving: h.est?.date, entryDate: h.est?.entryDate, exitDate: h.est?.exitDate, src: h.src })),
      verified: verify ? { at: verify.at, src: verify.src, rows: verify.verified } : null,
      past: { informational: 'Informational: not traded, not used to tune.', rows: pastCycles(bars, today), dataFrom: bars[0]?.d ?? null, dataTo: bars[bars.length - 1]?.d ?? null, src: btc?.src ?? null },
      btc: { src: btc?.src ?? null, at: btc?.at ?? null, step: 3, series },
      markers,
    };
    this.cache = { t: Date.now(), v };
    return v;
  }

  /** server-side copy of the panel's data for the headless check (no login needed to verify) */
  private async writePreview() {
    await fs.writeFile('/tmp/lquid-halving-preview.json', JSON.stringify(await this.read()), { mode: 0o600 });
  }
}
