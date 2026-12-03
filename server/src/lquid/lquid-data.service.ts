import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Bar } from './core/types';
import { AlpacaDailyProvider, DailyBarProvider, YahooDailyProvider } from './data.providers';
import { lastCompletedSessionDate } from './market-time';

const HISTORY_YEARS = 10;

@Injectable()
export class LquidDataService {
  private readonly log = new Logger('LquidData');
  private readonly primary: DailyBarProvider;
  private readonly fallback: DailyBarProvider | null;
  private cache = new Map<string, { bars: Bar[]; lastDate: string; source: string }>();

  constructor(
    @InjectModel('DailyBars') private readonly barsModel: Model<any>,
    config: ConfigService,
  ) {
    const key = config.get<string>('ALPACA_PAPER_KEY');
    const secret = config.get<string>('ALPACA_PAPER_SECRET');
    const yahoo = new YahooDailyProvider();
    if (key && secret) {
      this.primary = new AlpacaDailyProvider(key, secret, config.get<string>('ALPACA_DATA_FEED') || 'iex');
      this.fallback = yahoo;
    } else {
      this.primary = yahoo;
      this.fallback = null;
    }
  }

  get sourceName() {
    return this.primary.name;
  }

  get alpacaConfigured() {
    return this.primary.name.startsWith('alpaca');
  }

  /** Completed bars only (drops a still-forming bar for today). */
  async getBars(symbol: string): Promise<Bar[]> {
    const c = this.cache.get(symbol);
    if (c) return c.bars;
    const doc = await this.barsModel.findOne({ symbol }).lean<any>();
    if (!doc) return [];
    const done = lastCompletedSessionDate();
    const bars = (doc.bars as Bar[]).filter((b) => b.d <= done);
    this.cache.set(symbol, { bars, lastDate: bars.at(-1)?.d ?? '', source: doc.source });
    return bars;
  }

  async meta(symbol: string) {
    const doc = await this.barsModel.findOne({ symbol }, { bars: 0 }).lean<any>();
    return doc ? { symbol, source: doc.source, lastDate: doc.lastDate, fetchedAt: doc.fetchedAt } : null;
  }

  /** Download full history for each symbol and store it. Sequential and polite. */
  async refresh(symbols: string[]): Promise<{ ok: string[]; failed: { symbol: string; error: string }[]; source: string }> {
    const ok: string[] = [];
    const failed: { symbol: string; error: string }[] = [];
    for (const s of symbols) {
      try {
        let bars: Bar[];
        let source = this.primary.name;
        try {
          bars = await this.primary.fetchDaily(s, HISTORY_YEARS);
          if (bars.length < 30) {
            await new Promise((r) => setTimeout(r, 2000));
            bars = await this.primary.fetchDaily(s, HISTORY_YEARS);
          }
          if (bars.length < 30) throw new Error(`only ${bars.length} bars`);
        } catch (e) {
          if (!this.fallback) throw e;
          this.log.warn(`${s}: ${this.primary.name} failed (${(e as Error).message}); using ${this.fallback.name}`);
          bars = await this.fallback.fetchDaily(s, HISTORY_YEARS);
          source = this.fallback.name;
        }
        if (bars.length < 30) throw new Error(`only ${bars.length} bars`);
        const bad = suspiciousJump(bars);
        if (bad) throw new Error(`rejected: ${bad} (unadjusted split or ticker change?)`);
        await this.barsModel.updateOne(
          { symbol: s },
          { $set: { symbol: s, bars, source, lastDate: bars.at(-1)!.d, fetchedAt: new Date() } },
          { upsert: true },
        );
        this.cache.delete(s);
        ok.push(s);
      } catch (e) {
        failed.push({ symbol: s, error: (e as Error).message });
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    this.log.log(`refresh: ${ok.length} ok, ${failed.length} failed`);
    return { ok, failed, source: this.primary.name };
  }

  async storedSymbols(): Promise<string[]> {
    const docs = await this.barsModel.find({}, { symbol: 1 }).lean<any[]>();
    return docs.map((d) => d.symbol);
  }
}

/** Data guard: a >3x or <1/3 close-to-close move in the last ~300 bars is treated as bad data. */
export function suspiciousJump(bars: Bar[]): string | null {
  for (let i = Math.max(1, bars.length - 300); i < bars.length; i++) {
    const r = bars[i].c / bars[i - 1].c;
    if (r > 3 || r < 1 / 3) return `close ${bars[i - 1].c.toFixed(2)} → ${bars[i].c.toFixed(2)} on ${bars[i].d}`;
  }
  return null;
}
