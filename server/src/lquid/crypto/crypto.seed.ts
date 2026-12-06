import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { promises as fs } from 'fs';
import { CryptoService } from './crypto.service';

/** Jeremy's first entry (Dec 6 2026, via Cappy): 0.1 BTC at $49,250, Gemini, Fri Dec 4 2026 (date approximate, per Jeremy's update at 9:03 AM CT), stored as given. */
export const SEED_KEY = 'seed:holding:jeremy-btc-gemini-first';
export const SEED_HOLDING = { asset: 'BTC', qty: 0.1, buyPrice: 49250, buyDate: '2026-12-04', exchange: 'Gemini', notes: 'date approximate (Fri or Sat)', source: 'manual' };

/**
 * One-off seed of the first holding on Jeremy's own user, once (a marker row in lq_crypto_meta stops it ever coming
 * back after he deletes it). User: the only user, or the one whose username/email says jeremy / jkrocak. If it is
 * not clear which user, nothing is written and the usernames are logged.
 *
 * Audit line: this file alone reads the stock paper portfolio collections (read-only, straight from the database,
 * no PaperService) to log the portfolio's equity and document counts before and after the seed, as evidence that the
 * seed changed nothing there. It never writes to them.
 */
@Injectable()
export class CryptoSeed implements OnModuleInit {
  private readonly log = new Logger('CryptoSeed');
  constructor(
    @InjectConnection() private readonly conn: Connection,
    @InjectModel('CryptoHolding') private readonly holdings: Model<any>,
    @InjectModel('CryptoMeta') private readonly meta: Model<any>,
    private readonly crypto: CryptoService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.LQUID_CRYPTO_SEED === 'off') return;
    setTimeout(() => this.seed().then(() => this.writePreview()).catch((e) => this.log.warn(`seed: ${e.message}`)), 20_000);
  }

  /** stock portfolio snapshot, read-only */
  async stockAudit() {
    const db = this.conn.db!;
    const pf: any = await db.collection('lq_paper_accounts').findOne({ name: 'portfolio' }, { projection: { cash: 1 } });
    const open = await db.collection('lq_paper_positions').find({ account: 'portfolio', status: 'open' }, { projection: { shares: 1, mark: 1, lastClose: 1 } }).toArray();
    const equity = (pf?.cash ?? 0) + open.reduce((a: number, x: any) => a + x.shares * (x.mark ?? x.lastClose), 0);
    const counts: Record<string, number> = {};
    for (const c of ['lq_paper_accounts', 'lq_paper_positions', 'lq_paper_orders', 'lq_ledger', 'lq_equity']) counts[c] = await db.collection(c).countDocuments();
    return { equity, cash: pf?.cash ?? null, openPositions: open.length, counts };
  }

  /** server-side copy of the seeded user's Crypto view data, for the headless check (no login needed to verify). Mode 600. */
  async writePreview() {
    const m: any = await this.meta.findOne({ key: SEED_KEY }).lean();
    if (!m?.info?.userId) return;
    const o = await this.crypto.overview(String(m.info.userId));
    await fs.writeFile('/tmp/lquid-crypto-preview.json', JSON.stringify(o), { mode: 0o600 });
    const r: any = (o as any).rows[0];
    this.log.log(`crypto view check: ${(o as any).rows.length} holding(s)${r ? `; ${r.qty} ${r.asset} @ ${r.price} (${r.priceSrc}) value ${r.value} P/L ${r.pnl} (${r.pnlPct == null ? 'n/a' : (r.pnlPct * 100).toFixed(2) + '%'})` : ''}`);
  }

  async seed() {
    if (await this.meta.exists({ key: SEED_KEY })) return 'already seeded';
    const users = await this.conn.db!.collection('users').find({}, { projection: { username: 1, email: 1 } }).sort({ _id: 1 }).toArray();
    const me = users.length === 1 ? users[0] : users.filter((u: any) => /jeremy|jkrocak|krocak/i.test(`${u.username} ${u.email}`));
    const target: any = Array.isArray(me) ? (me.length === 1 ? me[0] : null) : me;
    if (!target) { this.log.warn(`seed skipped: ${users.length} user(s), could not tell which is Jeremy's (usernames: ${users.map((u: any) => u.username).join(', ')})`); return 'no user'; }
    const before = await this.stockAudit();
    const uid = String(target._id);
    const doc = await this.holdings.create({ ...SEED_HOLDING, userId: uid });
    const marker = await this.meta.updateOne({ key: SEED_KEY }, { $setOnInsert: { key: SEED_KEY, at: new Date(), info: { userId: uid, username: target.username, holdingId: String(doc._id) } } }, { upsert: true });
    const after = await this.stockAudit();
    const same = before.equity === after.equity && JSON.stringify(before.counts) === JSON.stringify(after.counts);
    await this.meta.updateOne({ key: SEED_KEY }, { $set: { 'info.stockAudit': { before, after, unchanged: same } } });
    this.log.log(`seeded 0.1 BTC (Gemini, 2026-12-04, $49,250) for user "${target.username}"; stock portfolio equity before ${before.equity} after ${after.equity}, counts ${JSON.stringify(before.counts) === JSON.stringify(after.counts) ? 'unchanged' : 'CHANGED'} -> ${same ? 'UNCHANGED' : 'DIFFERENT'} (${marker.upsertedCount ? 'marker written' : 'marker existed'})`);
    return 'seeded';
  }
}
