import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, ChildProcess } from 'child_process';
import { join } from 'path';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * The restart-mid-job proof (docs/JOBS.md, "How it was tested"). Real child processes on a throwaway in-memory MongoDB
 * replica set (never the live database): process A starts a job that writes like the paper engine, is killed in the
 * middle of a unit, process B boots, recovers the job from lq_jobs and finishes it. Checked: every order, fill,
 * position and ledger row exists exactly once and cash is exact. The same kill without atomic() shows the duplicates
 * the old code could produce.
 */
const WORKER = join(__dirname, 'restart.worker-spec.ts');
const SESSIONS = 3, SYMBOLS = 5, PRICE = 100, START = 10_000;

let rs: MongoMemoryReplSet;
beforeAll(async () => {
  // 15 s instead of MongoDB's default 60 s, so a transaction left open by a SIGKILLed process expires quickly in the test
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger', args: ['--setParameter', 'transactionLifetimeLimitSeconds=15'] } });
}, 120_000);
afterAll(async () => { await rs?.stop(); });

type Ev = { event: string; [k: string]: any };
function run(uri: string, enqueue: boolean, atomicOn: boolean, until?: (e: Ev) => boolean, signal: NodeJS.Signals = 'SIGKILL') {
  return new Promise<{ events: Ev[]; code: number | null; killedAt?: Ev }>((resolve) => {
    const env = { ...process.env, NODE_ENV: 'harness' };
    delete (env as any).LQ_QUEUE_TEST;
    const p: ChildProcess = spawn(process.execPath, ['-r', 'ts-node/register/transpile-only', WORKER, uri, enqueue ? '1' : '0', atomicOn ? '1' : '0'], { env, cwd: join(__dirname, '../../..') });
    const events: Ev[] = [];
    let buf = '', killedAt: Ev | undefined;
    p.stdout!.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const e = JSON.parse(line); events.push(e); if (!killedAt && until?.(e)) { killedAt = e; p.kill(signal); } } catch { /* not ours */ }
      }
    });
    p.stderr!.on('data', () => null);
    p.on('exit', (code) => resolve({ events, code, killedAt }));
  });
}

async function state(uri: string) {
  const c = await mongoose.createConnection(uri).asPromise();
  const db = c.db!;
  const dup = async (col: string) => (await db.collection(col).aggregate([{ $group: { _id: { s: '$session', y: '$symbol' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray()).length;
  const out = {
    orders: await db.collection('t_orders').countDocuments(), filled: await db.collection('t_orders').countDocuments({ status: 'filled' }),
    positions: await db.collection('t_positions').countDocuments(), ledger: await db.collection('t_ledger').countDocuments(),
    dupOrders: await dup('t_orders'), dupPositions: await dup('t_positions'), dupLedger: await dup('t_ledger'),
    acct: await db.collection('t_accounts').findOne({ name: 'portfolio' }),
    job: await db.collection('lq_jobs').findOne({ dedupeKey: 'test_engine:2026-12-09' }),
    jobs: await db.collection('lq_jobs').countDocuments(),
  };
  await c.close();
  return out;
}

const midUnit = (e: Ev) => e.event === 'wrote' && e.session === '2026-12-08' && e.n === 3; // 2nd session, 3rd stock of 5

describe('job queue: restart mid-job (real processes, throwaway MongoDB)', () => {
  it('SIGKILL mid-unit, then a new process: recovered, finished once, no duplicate order/fill/position/ledger, exact cash', async () => {
    const uri = rs.getUri('lq_restart_kill');
    const a = await run(uri, true, true, midUnit, 'SIGKILL');
    expect(a.killedAt).toBeTruthy();
    const mid = await state(uri);
    // session 1 committed whole; session 2's three stocks were rolled back by MongoDB
    expect(mid.orders).toBe(SYMBOLS);
    expect(mid.acct!.lastProcessedDate).toBe('2026-12-07');
    expect(mid.job!.status).toBe('running');
    const t0 = Date.now();
    const b = await run(uri, false, true);
    const waited = Date.now() - t0;
    const s = await state(uri);
    expect(b.events.find((e) => e.event === 'started')!.recovered[0]).toMatchObject({ from: 'running' });
    expect(b.events.find((e) => e.event === 'handler')).toMatchObject({ recovered: true, attempt: 2 });
    expect(s.orders).toBe(SESSIONS * SYMBOLS);
    expect(s.filled).toBe(SESSIONS * SYMBOLS);
    expect(s.positions).toBe(SESSIONS * SYMBOLS);
    expect(s.ledger).toBe(SESSIONS * SYMBOLS);
    expect([s.dupOrders, s.dupPositions, s.dupLedger]).toEqual([0, 0, 0]);
    expect(s.acct!.cash).toBe(START - SESSIONS * SYMBOLS * PRICE);
    expect(s.acct!.lastProcessedDate).toBe('2026-12-09');
    expect(s.job).toMatchObject({ status: 'done', attempts: 2, interruptions: 1 });
    expect(s.jobs).toBe(1); // asking again for the same slot made no second job
    console.log(`[restart test] SIGKILL: killed at ${JSON.stringify(a.killedAt)}; re-run finished in ${waited} ms (includes waiting for MongoDB to expire the dead transaction); final ${JSON.stringify({ orders: s.orders, ledger: s.ledger, cash: s.acct!.cash })}`);
  }, 180_000);

  it('SIGINT (pm2 restart / watch) mid-unit: the connection closes, the open unit is discarded at once, re-run is clean', async () => {
    const uri = rs.getUri('lq_restart_sigint');
    const a = await run(uri, true, true, midUnit, 'SIGINT');
    expect(a.killedAt).toBeTruthy();
    const t0 = Date.now();
    await run(uri, false, true);
    const waited = Date.now() - t0;
    const s = await state(uri);
    expect([s.orders, s.positions, s.ledger]).toEqual([15, 15, 15]);
    expect([s.dupOrders, s.dupPositions, s.dupLedger]).toEqual([0, 0, 0]);
    expect(s.acct!.cash).toBe(START - 15 * PRICE);
    expect(s.job).toMatchObject({ status: 'done', attempts: 2, interruptions: 1 });
    expect(waited).toBeLessThan(12_000); // no waiting for a transaction timeout
    console.log(`[restart test] SIGINT: re-run finished in ${waited} ms`);
  }, 120_000);

  it('control: the same kill without atomic() leaves duplicate orders, fills and ledger rows (what could happen before)', async () => {
    const uri = rs.getUri('lq_restart_control');
    await run(uri, true, false, midUnit, 'SIGKILL');
    await run(uri, false, false);
    const s = await state(uri);
    expect(s.dupOrders).toBeGreaterThan(0);
    console.log(`[restart test] control without transactions: ${s.orders} orders for 15 slots, ${s.dupOrders} duplicated stocks, cash ${s.acct!.cash} vs ${START - 15 * PRICE}`);
  }, 120_000);
});
