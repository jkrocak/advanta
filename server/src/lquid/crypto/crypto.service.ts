import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { ASSETS, assetTotals, cleanHolding, exchangeTotals, holdingRow, Quote, totals } from './crypto.core';

export const PRICE_TTL_MS = 60_000;
const UA = { 'User-Agent': 'Mozilla/5.0 (lquid research)' };

/**
 * Crypto view data: a user's manual holdings (lq_crypto_holdings) with live prices. WATCH ONLY. This service has no
 * access to any stock/paper model and never will (see crypto.isolation.spec.ts).
 * Prices: Yahoo BTC-USD style quotes (the same source as the market journal), then CoinGecko, then the last cached
 * price (marked stale), then the journal's latest close for that asset. Cached 60 s per asset; concurrent asks share one fetch.
 */
@Injectable()
export class CryptoService {
  private readonly log = new Logger('Crypto');
  private cache = new Map<string, { q: Quote; t: number }>();
  private inflight = new Map<string, Promise<Quote | null>>();
  /** overridable in tests */
  getJson = async (url: string) => (await axios.get(url, { timeout: 15000, headers: UA })).data;
  now = () => Date.now();

  constructor(
    @InjectModel('CryptoHolding') private readonly holdings: Model<any>,
    @InjectModel('MarketJournal') private readonly journal: Model<any>,
  ) {}

  /* ---------------- prices ---------------- */

  private async fromYahoo(asset: string): Promise<Quote> {
    const d = await this.getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ASSETS[asset].yahoo)}?range=1d&interval=1d`);
    const m = d?.chart?.result?.[0]?.meta;
    const p = Number(m?.regularMarketPrice);
    if (!isFinite(p) || p <= 0) throw new Error('no Yahoo price');
    return { price: p, at: new Date((Number(m.regularMarketTime) || this.now() / 1000) * 1000).toISOString(), src: 'yahoo-chart' };
  }
  private async fromGecko(asset: string): Promise<Quote> {
    const id = ASSETS[asset].gecko;
    const d = await this.getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd&include_last_updated_at=true`);
    const p = Number(d?.[id]?.usd);
    if (!isFinite(p) || p <= 0) throw new Error('no CoinGecko price');
    return { price: p, at: new Date((Number(d[id].last_updated_at) || this.now() / 1000) * 1000).toISOString(), src: 'coingecko' };
  }
  private async fromJournal(asset: string): Promise<Quote | null> {
    const id = asset === 'BTC' || asset === 'ETH' ? asset : null;
    if (!id) return null;
    const doc: any = await this.journal.findOne({ [`m.${id}.v`]: { $ne: null } }, { date: 1, [`m.${id}`]: 1 }).sort({ date: -1 }).lean();
    const f = doc?.m?.[id];
    return f?.v > 0 ? { price: f.v, at: new Date(`${doc.date}T23:59:59Z`).toISOString(), src: `market journal close ${doc.date}`, stale: true } : null;
  }

  private async fetchQuote(asset: string): Promise<Quote | null> {
    const errs: string[] = [];
    try { return await this.fromYahoo(asset); } catch (e: any) { errs.push(`yahoo ${e?.response?.status ?? e.message}`); }
    try { return await this.fromGecko(asset); } catch (e: any) { errs.push(`coingecko ${e?.response?.status ?? e.message}`); }
    const last = this.cache.get(asset)?.q;
    if (last) { this.log.warn(`${asset}: live price failed (${errs.join('; ')}); showing the last cached price from ${last.at}`); return { ...last, stale: true }; }
    const j = await this.fromJournal(asset).catch(() => null);
    this.log.warn(`${asset}: live price failed (${errs.join('; ')}); ${j ? 'using the journal close' : 'no price'}`);
    return j;
  }

  /** price for one asset, cached 60 s */
  async quote(asset: string): Promise<Quote | null> {
    const c = this.cache.get(asset);
    if (c && this.now() - c.t < PRICE_TTL_MS) return c.q;
    let p = this.inflight.get(asset);
    if (!p) {
      p = this.fetchQuote(asset).then((q) => {
        if (q && !q.stale) this.cache.set(asset, { q, t: this.now() });
        return q;
      }).finally(() => this.inflight.delete(asset));
      this.inflight.set(asset, p);
    }
    return p;
  }

  /* ---------------- holdings ---------------- */

  async overview(userId: string) {
    const docs: any[] = await this.holdings.find({ userId }).sort({ buyDate: -1, createdAt: -1 }).lean();
    const assets = [...new Set(docs.map((d) => d.asset))];
    const q = new Map<string, Quote | null>();
    for (const a of assets) q.set(a, await this.quote(a));
    const rows = docs.map((d) => holdingRow(d, q.get(d.asset)));
    const mk: any[] = await Promise.all(['BTC', 'ETH'].map(async (a) => ({ asset: a, name: ASSETS[a].name, ...((await this.quote(a)) ?? { price: null }) })));
    const fng: any = await this.journal.findOne({ 'fng.v': { $ne: null } }, { date: 1, fng: 1 }).sort({ date: -1 }).lean();
    return {
      watchOnly: true,
      note: 'Watch only: manual holdings. LQUID does not trade crypto, and none of this is in the paper stock portfolio.',
      rows, totals: totals(rows), byAsset: assetTotals(rows), byExchange: exchangeTotals(rows), assets: Object.entries(ASSETS).map(([id, a]) => ({ id, name: a.name })),
      prices: mk, priceTtlSec: PRICE_TTL_MS / 1000,
      fng: fng?.fng ? { date: fng.date, ...fng.fng } : null,
    };
  }

  async add(userId: string, body: any) {
    const c = cleanHolding(body);
    if ('errors' in c) throw new BadRequestException(c.errors.join('; '));
    const d: any = await this.holdings.create({ ...c.v, userId, source: 'manual' });
    return holdingRow(d.toObject(), await this.quote(d.asset));
  }

  async update(userId: string, id: string, body: any) {
    const c = cleanHolding(body, true);
    if ('errors' in c) throw new BadRequestException(c.errors.join('; '));
    if (!Object.keys(c.v).length) throw new BadRequestException('nothing to change');
    if (!/^[0-9a-f]{24}$/i.test(id)) throw new NotFoundException();
    const d: any = await this.holdings.findOneAndUpdate({ _id: id, userId }, { $set: c.v }, { returnDocument: 'after', lean: true });
    if (!d) throw new NotFoundException();
    return holdingRow(d, await this.quote(d.asset));
  }

  async remove(userId: string, id: string) {
    if (!/^[0-9a-f]{24}$/i.test(id)) throw new NotFoundException();
    const r = await this.holdings.deleteOne({ _id: id, userId });
    if (!r.deletedCount) throw new NotFoundException();
    return { deleted: true };
  }
}
