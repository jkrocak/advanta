import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { EarningsEvent } from './core/types';

const SOURCE = 'nasdaq-earnings-calendar';

/**
 * Earnings reports from Nasdaq's public earnings calendar
 * (api.nasdaq.com/api/calendar/earnings?date=YYYY-MM-DD; no key).
 * Each row has reported EPS, consensus forecast and surprise %. Rows are
 * stored as published; nothing is estimated or filled in.
 */
@Injectable()
export class EarningsService {
  private readonly log = new Logger('Earnings');
  constructor(@InjectModel('Earnings') private readonly model: Model<any>) {}

  private parseMoney(x: any): number | null {
    if (x == null) return null;
    const s = String(x).trim();
    if (!s || s === 'N/A' || s === '--') return null;
    const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
    const n = parseFloat(s.replace(/[^0-9.]/g, ''));
    return isFinite(n) ? (neg ? -n : n) : null;
  }

  async fetchDate(date: string, universe: Set<string>): Promise<number> {
    const res = await axios.get(`https://api.nasdaq.com/api/calendar/earnings`, {
      params: { date },
      timeout: 20000,
      headers: { 'User-Agent': 'Mozilla/5.0 (lquid research)', Accept: 'application/json' },
    });
    const rows: any[] = res.data?.data?.rows || [];
    let n = 0;
    // Rescheduled reports: when the calendar for this date answered with rows, drop universe rows it no longer lists
    // (otherwise a moved report would stay on its old date). An empty answer deletes nothing.
    if (rows.length) {
      const listed = rows.map((r) => String(r.symbol || '').toUpperCase()).filter((x) => universe.has(x));
      const gone = await this.model.deleteMany({ date, symbol: { $nin: listed } });
      if (gone.deletedCount) this.log.log(`earnings ${date}: ${gone.deletedCount} rows no longer on the calendar removed`);
    }
    for (const r of rows) {
      const symbol = String(r.symbol || '').toUpperCase();
      if (!universe.has(symbol)) continue;
      const epsActual = this.parseMoney(r.eps);
      const epsEstimate = this.parseMoney(r.epsForecast);
      const sp = r.surprise != null && r.surprise !== 'N/A' ? parseFloat(r.surprise) : NaN;
      const ev: EarningsEvent = {
        symbol,
        date,
        time: String(r.time || 'time-not-supplied').replace('time-', ''),
        epsActual,
        epsEstimate,
        surprisePct: isFinite(sp) ? sp : null,
        source: SOURCE,
      };
      await this.model.updateOne({ symbol, date }, { $set: { ...ev, fetchedAt: new Date() } }, { upsert: true });
      n++;
    }
    return n;
  }

  /** Refresh every weekday in [from, to]. */
  async refresh(from: string, to: string, universe: string[]) {
    const set = new Set(universe);
    let stored = 0;
    const failed: string[] = [];
    const t = new Date(from + 'T12:00:00Z');
    const end = new Date(to + 'T12:00:00Z');
    for (; t <= end; t.setUTCDate(t.getUTCDate() + 1)) {
      const wd = t.getUTCDay();
      if (wd === 0 || wd === 6) continue;
      const d = t.toISOString().slice(0, 10);
      try {
        stored += await this.fetchDate(d, set);
      } catch (e) {
        failed.push(`${d}: ${(e as Error).message}`);
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    this.log.log(`earnings ${from}..${to}: ${stored} universe reports stored, ${failed.length} days failed`);
    return { source: SOURCE, stored, failed };
  }

  async forSymbol(symbol: string): Promise<EarningsEvent[]> {
    return this.model.find({ symbol }, { _id: 0, fetchedAt: 0, __v: 0 }).sort({ date: 1 }).lean<EarningsEvent[]>();
  }

  /**
   * Universe reports dated from `from` (YYYY-MM-DD, ET) through `days` calendar days later, as stored from the Nasdaq
   * calendar. For the Live floor's earnings flag (display only; never a trading input).
   */
  async upcoming(from: string, days = 8): Promise<{ symbol: string; date: string; time: string | null }[]> {
    const t = new Date(from + 'T12:00:00Z');
    t.setUTCDate(t.getUTCDate() + days);
    const to = t.toISOString().slice(0, 10);
    return this.model.find({ date: { $gte: from, $lte: to } }, { _id: 0, symbol: 1, date: 1, time: 1 }).sort({ date: 1 }).limit(400).lean<any[]>();
  }

  async count() {
    return this.model.countDocuments({});
  }
}
