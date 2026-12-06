/**
 * Child process for job-queue.restart.spec.ts (never built into dist: the name ends in spec.ts). It plays an API process:
 * a JobQueueService on a throwaway in-memory MongoDB, with one job type 'test_engine' that writes the way the paper
 * engine does (order, fill, position and ledger rows one by one, then cash and progress last), one session per unit.
 *
 *   node -r ts-node/register/transpile-only restart.worker-spec.ts <mongoUri> <enqueue:0|1> <atomic:0|1>
 *
 * Prints one JSON line per event so the parent can kill it at an exact point.
 */
import mongoose, { Schema } from 'mongoose';
import { JobSchema } from './job.schema';
import { JobQueueService } from './job-queue.service';
import { atomic } from './atomic';

const [uri, doEnqueue, useAtomic] = process.argv.slice(2);
const say = (event: string, extra: Record<string, unknown> = {}) => process.stdout.write(JSON.stringify({ event, pid: process.pid, ...extra }) + '\n');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const SESSIONS = ['2026-12-07', '2026-12-08', '2026-12-09'];
export const SYMBOLS = ['AAPL', 'AON', 'BNY', 'DOCU', 'ICE'];
export const START_CASH = 10_000;
export const PRICE = 100;

async function main() {
  const conn = await mongoose.createConnection(uri).asPromise();
  const Job = conn.model('Job', JobSchema);
  const JobRun = conn.model('JobRun', new Schema({ name: String, key: String, status: String, startedAt: Date, finishedAt: Date, error: String }, { collection: 'lq_job_runs' }));
  const Acct = conn.model('Acct', new Schema({ name: String, cash: Number, lastProcessedDate: String, touches: Number }, { collection: 't_accounts' }));
  const Order = conn.model('Order', new Schema({ session: String, symbol: String, status: String, fillPrice: Number }, { collection: 't_orders' }));
  const Pos = conn.model('Pos', new Schema({ session: String, symbol: String, shares: Number }, { collection: 't_positions' }));
  const Ledger = conn.model('Ledger', new Schema({ session: String, symbol: String, kind: String, amount: Number }, { collection: 't_ledger' }));
  for (const m of [Acct, Order, Pos, Ledger, Job, JobRun]) await m.createCollection().catch(() => null);
  if (!(await Acct.findOne({ name: 'portfolio' }))) await Acct.create({ name: 'portfolio', cash: START_CASH, lastProcessedDate: '2026-12-04', touches: 0 });

  const q = new JobQueueService(Job as any, JobRun as any);
  q.bootCheck = false;
  q.onClaim = (j) => say('claimed', { id: j._id, attempts: j.attempts, interruptions: j.interruptions });
  q.register<{ upTo: string }, any>('test_engine', {
    handler: async (p, ctx) => {
      say('handler', { recovered: ctx.recovered, attempt: ctx.attempt });
      const acct0: any = await Acct.findOne({ name: 'portfolio' }).lean();
      // like processAll: only sessions after the committed progress marker
      const todo = SESSIONS.filter((d) => d > acct0.lastProcessedDate && d <= p.upTo);
      for (const d of todo) {
        const unit = async () => {
          const acct: any = await Acct.findOne({ name: 'portfolio' });
          acct.touches = (acct.touches ?? 0) + 1; // an existing doc changed early in the unit (like pos.save on an open position)
          await acct.save();
          let cash = acct.cash;
          for (const [i, s] of SYMBOLS.entries()) {
            const o = await Order.create({ session: d, symbol: s, status: 'pending' });
            o.status = 'filled';
            o.fillPrice = PRICE;
            await o.save();
            await Pos.create({ session: d, symbol: s, shares: 1 });
            cash -= PRICE;
            await Ledger.create({ session: d, symbol: s, kind: 'buy', amount: -PRICE });
            say('wrote', { session: d, n: i + 1 });
            await sleep(150);
          }
          await Acct.updateOne({ name: 'portfolio' }, { $set: { cash, lastProcessedDate: d } });
        };
        if (useAtomic === '1') await atomic(conn, `test ${d}`, unit);
        else await unit();
        say('unit-committed', { session: d });
      }
      return { status: 'ok', processed: todo };
    },
  });
  await q.start();
  say('started', { recovered: q.recovered });
  if (doEnqueue === '1') say('enqueued', await q.enqueue('test_engine', { upTo: SESSIONS[SESSIONS.length - 1] }, 'test_engine:2026-12-09'));
  // also ask again for the same slot from the "scheduler" (must not make a second job)
  setTimeout(async () => say('enqueued-again', await q.enqueue('test_engine', { upTo: SESSIONS[SESSIONS.length - 1] }, 'test_engine:2026-12-09')), 50);
  const poll = setInterval(async () => {
    const j: any = await Job.findOne({ dedupeKey: 'test_engine:2026-12-09' }).lean();
    if (j && (j.status === 'done' || j.status === 'failed')) {
      clearInterval(poll);
      say('job-finished', { status: j.status, attempts: j.attempts, interruptions: j.interruptions });
      await conn.close();
      process.exit(0);
    }
  }, 200);
}
main().catch((e) => {
  say('crash', { error: e.message });
  process.exit(1);
});
