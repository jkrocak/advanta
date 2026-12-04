import { config as loadEnv } from 'dotenv';
const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath) { console.error('DOTENV_CONFIG_PATH required'); process.exit(2); }
loadEnv({ path: envPath });
import { MongoClient } from 'mongodb';

(async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) { console.error('no database connection configured'); process.exit(2); }
  const c = await MongoClient.connect(uri);
  try {
    const db = c.db();
    const P = 'portfolio'; // may be wrong - look up
    const accts = await db.collection('lq_paper_accounts').find({ kind: 'portfolio' }, { projection: { name: 1, cash: 1, lastProcessedDate: 1, paused: 1, kind: 1 } }).toArray();
    console.log('portfolio_accounts:', JSON.stringify(accts, null, 2));
    const name = accts[0]?.name;
    const orders = await db.collection('lq_paper_orders').aggregate([
      { $group: { _id: { status: '$status', side: '$side' }, n: { $sum: 1 } } },
      { $sort: { '_id.status': 1 } },
    ]).toArray();
    console.log('order_counts:', JSON.stringify(orders));
    const pending = await db.collection('lq_paper_orders').find({ status: 'pending' }, { projection: { symbol: 1, strategyId: 1, side: 1, signalDate: 1, status: 1 } }).toArray();
    console.log('still_pending:', JSON.stringify(pending));
    const filledToday = await db.collection('lq_paper_orders').find({ status: 'filled', fillDate: '2026-12-04' }, { projection: { symbol: 1, strategyId: 1, shares: 1, fillPrice: 1, fillSource: 1, fillDate: 1 } }).sort({ strategyId: 1, symbol: 1 }).toArray();
    console.log('filled_2026-12-04:', JSON.stringify(filledToday, null, 2));
    const skipped = await db.collection('lq_paper_orders').find({ status: { $in: ['skipped', 'cancelled'] }, signalDate: '2026-12-03' }, { projection: { symbol: 1, strategyId: 1, status: 1, statusReason: 1 } }).toArray();
    console.log('skipped_or_cancelled_from_2026-12-03:', JSON.stringify(skipped, null, 2));
    const pos = await db.collection('lq_paper_positions').find({ status: 'open' }, { projection: { symbol: 1, strategyId: 1, shares: 1, entry: 1, entryDate: 1, fillSource: 1 } }).sort({ entryDate: 1, symbol: 1 }).toArray();
    console.log('open_positions:', JSON.stringify(pos, null, 2));
    const posCounts = await db.collection('lq_paper_positions').aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray();
    console.log('position_counts:', JSON.stringify(posCounts));
    const buys = await db.collection('lq_ledger').find({ kind: 'buy', date: '2026-12-04' }, { projection: { symbol: 1, sleeve: 1, shares: 1, price: 1, at: 1, date: 1, memo: 1 } }).sort({ symbol: 1 }).toArray();
    console.log('ledger_buys_2026-12-04:', JSON.stringify(buys, null, 2));
    const runs = await db.collection('lq_job_runs').find({ name: 'openfill', key: '2026-12-04' }, { projection: { name: 1, key: 1, status: 1, startedAt: 1, finishedAt: 1, 'summary.dryRun': 1, 'summary.cashBefore': 1, 'summary.cashAfter': 1 } }).toArray();
    console.log('job_runs_openfill_2026-12-04:', JSON.stringify(runs, null, 2));
    const jobCounts = await db.collection('lq_job_runs').countDocuments();
    const orderCount = await db.collection('lq_paper_orders').countDocuments();
    const posCount = await db.collection('lq_paper_positions').countDocuments();
    const ledCount = await db.collection('lq_ledger').countDocuments();
    console.log('collection_totals:', JSON.stringify({ lq_job_runs: jobCounts, lq_paper_orders: orderCount, lq_paper_positions: posCount, lq_ledger: ledCount }));
  } finally {
    await c.close();
  }
})().catch((e) => { console.error(String((e as Error).message || e).replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')); process.exit(1); });
