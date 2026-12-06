import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { Connection, Model } from 'mongoose';
import { promises as fs } from 'fs';
import { CryptoService } from './crypto.service';

/** Jeremy's first entry (Dec 6 2026, via Cappy): 0.1 BTC at $49,250, Gemini, Fri Dec 4 2026 (date approximate, per Jeremy's update at 9:03 AM CT), stored as given. */
export const SEED_KEY = 'seed:holding:jeremy-btc-gemini-first';
export const SEED_HOLDING = { asset: 'BTC', qty: 0.1, buyPrice: 49250, buyDate: '2026-12-04', exchange: 'Gemini', notes: 'date approximate (Fri or Sat)', source: 'manual' };

/** Additional lots (Dec 6 2026, via Cappy). Each is its own row. The two on 2026-11-20 and the two on 2026-06-30 are separate. Stored exactly as given. */
export const SEED_LOTS_KEY = 'seed:holding:jeremy-btc-lots-2026-12-06';
export const SEED_LOTS = [
  { asset: 'BTC', qty: 0.1672,     buyPrice: 59808.77, buyDate: '2026-06-24', exchange: 'Binance.US', notes: 'date read as 2026', source: 'manual' },
  { asset: 'BTC', qty: 0.08347907, buyPrice: 59015.87, buyDate: '2026-06-30', exchange: 'Gemini', notes: 'exchange assumed Gemini', source: 'manual' },
  { asset: 'BTC', qty: 0.083414,   buyPrice: 59941.98, buyDate: '2026-06-30', exchange: 'Crypto.com', notes: '', source: 'manual' },
  { asset: 'BTC', qty: 0.07805689, buyPrice: 63115.37, buyDate: '2026-11-18', exchange: 'Gemini', notes: 'exchange assumed Gemini', source: 'manual' },
  { asset: 'BTC', qty: 0.07932815, buyPrice: 62103.93, buyDate: '2026-11-19', exchange: 'Gemini', notes: 'exchange assumed Gemini', source: 'manual' },
  { asset: 'BTC', qty: 0.08099448, buyPrice: 60826.24, buyDate: '2026-11-20', exchange: 'Gemini', notes: 'exchange assumed Gemini', source: 'manual' },
  { asset: 'BTC', qty: 0.08243446, buyPrice: 59763.72, buyDate: '2026-11-20', exchange: 'Gemini', notes: 'exchange assumed Gemini', source: 'manual' },
] as const;
export const lotKeyOf = (h: { buyDate: string; qty: number; buyPrice: number }) => `btc:${h.buyDate}:${h.qty}:${h.buyPrice}`;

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
    setTimeout(() => this.seed().then(() => this.seedLots()).then(() => this.writePreview()).catch((e) => this.log.warn(`seed: ${e.message}`)), 20_000);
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
    const t: any = (o as any).byAsset?.[0] ?? (o as any).totals;
    const px: any = (o as any).prices?.find((p: any) => p.asset === 'BTC') ?? {};
    this.log.log(`crypto view check: ${(o as any).rows.length} holding(s); BTC ${t?.qty} @ ${px.price} (${px.src}) cost ${t?.cost} value ${t?.value} P/L ${t?.pnl} avg ${t?.avgCost}`);
  }

  /** Jeremy's user: the first-seed marker, or username/email jkrocak / jeremy, or the only user. */
  async findJeremy(): Promise<any | null> {
    const marked: any = await this.meta.findOne({ key: SEED_KEY }).lean();
    if (marked?.info?.userId) {
      const u = await this.conn.db!.collection('users').findOne({ _id: marked.info.userId } as any) ?? await this.conn.db!.collection('users').findOne({ username: marked.info.username });
      // userId on the marker may be a string; try both
      if (!u && marked.info.userId && mongoose.Types.ObjectId.isValid(String(marked.info.userId))) {
        const u2 = await this.conn.db!.collection('users').findOne({ _id: new mongoose.Types.ObjectId(String(marked.info.userId)) } as any);
        if (u2) return u2;
      }
      if (u) return u;
    }
    const users = await this.conn.db!.collection('users').find({}, { projection: { username: 1, email: 1 } }).sort({ _id: 1 }).toArray();
    const exact = users.filter((u: any) => String(u.username).toLowerCase() === 'jkrocak' || /jeremy|jkrocak|krocak/i.test(`${u.username} ${u.email}`));
    if (exact.length === 1) return exact[0];
    if (users.length === 1) return users[0];
    this.log.warn(`could not tell which user is Jeremy's (${users.length} user(s): ${users.map((u: any) => u.username).join(', ')})`);
    return null;
  }

  /**
   * Additional lots (Dec 6 11:33–11:37 AM CT). Idempotent: each lot has a lotKey, inserted with $setOnInsert.
   * A marker in lq_crypto_meta records the lotKeys already applied, so a rerun does not duplicate and a deleted
   * lot is not re-created, but a newly added lot in SEED_LOTS is still inserted. The Dec 4 0.1 BTC lot is not
   * in this list and is never updated.
   */
  async seedLots() {
    const target = await this.findJeremy();
    if (!target) return 'no user';
    const uid = String(target._id);
    const marked: any = await this.meta.findOne({ key: SEED_LOTS_KEY }).lean();
    const done = new Set<string>(marked?.info?.lotKeys ?? []);
    const pending = SEED_LOTS.filter((lot) => !done.has(lotKeyOf(lot)));
    if (!pending.length) return 'already seeded';
    const before = await this.stockAudit();
    let created = 0, existed = 0;
    const ids: string[] = [...(marked?.info?.holdingIds ?? [])];
    for (const lot of pending) {
      const lotKey = lotKeyOf(lot);
      const already = await this.holdings.findOne({ userId: uid, $or: [{ lotKey }, { asset: lot.asset, qty: lot.qty, buyPrice: lot.buyPrice, buyDate: lot.buyDate, exchange: lot.exchange }] }).lean();
      if (already) { existed++; ids.push(String(already._id)); done.add(lotKey); continue; }
      const r = await this.holdings.updateOne({ userId: uid, lotKey }, { $setOnInsert: { ...lot, userId: uid, lotKey } }, { upsert: true });
      if (r.upsertedCount) { created++; ids.push(String(r.upsertedId)); } else existed++;
      done.add(lotKey);
    }
    const after = await this.stockAudit();
    const same = before.equity === after.equity && JSON.stringify(before.counts) === JSON.stringify(after.counts);
    await this.meta.updateOne({ key: SEED_LOTS_KEY }, { $setOnInsert: { key: SEED_LOTS_KEY, at: new Date() }, $set: { info: { userId: uid, username: target.username, created, existed, holdingIds: ids, lotKeys: [...done], stockAudit: { before, after, unchanged: same } } } }, { upsert: true });
    this.log.log(`seeded ${created} new BTC lot(s) for user "${target.username}" (${existed} already there, ${done.size} lot keys in the marker); stock portfolio equity before ${before.equity} after ${after.equity}, counts ${JSON.stringify(before.counts) === JSON.stringify(after.counts) ? 'unchanged' : 'CHANGED'} -> ${same ? 'UNCHANGED' : 'DIFFERENT'}`);
    return created ? 'seeded' : 'already seeded';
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
