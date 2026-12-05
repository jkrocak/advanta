/**
 * One-time, idempotent retirement of the random_1h / random_4h shadow accounts (Jeremy, Dec 4 2026).
 * Deletes NOTHING. Sets archived: true (+ archivedAt, archiveNote) on the two account docs, so the health check and every
 * "live accounts" query skips them, and appends a "frozen" note to each of their open positions (no price, state or
 * share change: the positions stay exactly as they were, nothing manages them any more). Dry run by default.
 * Run: npx ts-node --transpile-only scripts/retire-controls.ts [--apply]
 * Rollback: set archived:false on the two accounts (and RETIRE_CONTROLS = false in core/ladder-config.ts); the frozen
 * notes can stay. Connection string comes from the server environment and is never printed.
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';

const IDS = ['random_1h', 'random_4h'];
(async () => {
  const apply = process.argv.includes('--apply');
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  try {
    const db = c.db();
    const now = new Date();
    const stamp = now.toISOString();
    const note = `retired ${stamp.slice(0, 10)}: the random control is now each range trade's logged counterpart (core/counterpart.ts); kept read-only for the record, open positions frozen as they were`;
    for (const id of IDS) {
      const acct = await db.collection('lq_paper_accounts').findOne({ name: id });
      const open = await db.collection('lq_paper_positions').find({ account: id, status: 'open' }).toArray();
      const closed = await db.collection('lq_paper_positions').countDocuments({ account: id, status: 'closed' });
      const pend = await db.collection('lq_paper_orders').countDocuments({ account: id, status: 'pending' });
      console.log(`${id}: account ${acct ? (acct.archived ? 'already archived' : 'live') : 'MISSING'}; open ${open.length} (${open.map((p: any) => p.symbol).join(', ')}); closed ${closed}; pending orders ${pend}`);
      if (!apply || !acct) continue;
      if (!acct.archived) await db.collection('lq_paper_accounts').updateOne({ name: id }, { $set: { archived: true, archivedAt: now, archiveNote: note } });
      for (const p of open) {
        const tag = `frozen ${stamp}: account retired, no further management (last price ${p.mark ?? p.lastClose})`;
        if (!(p.notes ?? []).some((n: string) => String(n).startsWith('frozen '))) await db.collection('lq_paper_positions').updateOne({ _id: p._id }, { $push: { notes: tag } as any });
      }
      console.log(`${id}: retired`);
    }
  } finally { await c.close(); }
})().catch((e) => { console.error(`failed: ${(e as Error).message.replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')}`); process.exit(1); });
