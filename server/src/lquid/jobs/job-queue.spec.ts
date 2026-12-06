import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose, { Connection, Schema } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { hostname } from 'os';
import { JobSchema } from './job.schema';
import { JobQueueService } from './job-queue.service';
import { atomic, transactionsSupported } from './atomic';

let rs: MongoMemoryReplSet;
let conn: Connection;
let Job: any, JobRun: any, Thing: any;
beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  conn = await mongoose.createConnection(rs.getUri('lq_queue_unit')).asPromise();
  Job = conn.model('Job', JobSchema);
  JobRun = conn.model('JobRun', new Schema({ name: String, key: String, status: String, startedAt: Date, finishedAt: Date, error: String }, { collection: 'lq_job_runs' }));
  Thing = conn.model('Thing', new Schema({ k: String, n: Number }, { collection: 't_things' }));
  for (const m of [Job, JobRun, Thing]) await m.createCollection();
  await Job.createIndexes();
}, 120_000);
afterAll(async () => { await conn?.close(); await rs?.stop(); });
beforeEach(async () => { await Job.deleteMany({}); await JobRun.deleteMany({}); await Thing.deleteMany({}); });

const make = () => { const q = new JobQueueService(Job, JobRun); q.shutdownHooks = false; q.bootCheck = false; return q; };
const until = async (f: () => Promise<boolean>, ms = 5000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); } };

describe('job queue', () => {
  it('runs a registered job and stores done + a compact result', async () => {
    const q = make();
    q.register('t', { handler: async (p: any) => ({ status: 'ok', echo: p.x }) });
    await q.start();
    const r = await q.enqueueAndWait('t', { x: 7 }, 't:1');
    expect(r).toEqual({ status: 'ok', echo: 7 });
    const j = await Job.findOne({ dedupeKey: 't:1' }).lean();
    expect(j).toMatchObject({ status: 'done', attempts: 1, interruptions: 0, result: { status: 'ok', echo: 7 } });
    q.onModuleDestroy();
  });

  it('dedupe: the same key is one job; a done job is never run again', async () => {
    const q = make();
    let runs = 0;
    q.register('t', { handler: async () => { runs++; return 'ok'; } });
    await q.start();
    const a = await q.enqueue('t', {}, 't:slot');
    const b = await q.enqueue('t', {}, 't:slot');
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    await until(async () => (await Job.findOne({ dedupeKey: 't:slot' }).lean())?.status === 'done');
    await q.enqueue('t', {}, 't:slot');
    await new Promise((r) => setTimeout(r, 100));
    expect(runs).toBe(1);
    expect(await Job.countDocuments()).toBe(1);
    q.onModuleDestroy();
  });

  it('failed: re-queued by a later enqueue only while failures < maxFailures', async () => {
    const q = make();
    let runs = 0;
    q.register('t', { maxFailures: 2, handler: async () => { runs++; throw new Error('boom'); } });
    await q.start();
    for (let i = 0; i < 4; i++) {
      await q.enqueue('t', {}, 't:f');
      await until(async () => (await Job.findOne({ dedupeKey: 't:f' }).lean())?.status === 'failed');
    }
    expect(runs).toBe(2);
    expect(await Job.findOne({ dedupeKey: 't:f' }).lean()).toMatchObject({ status: 'failed', attempts: 2, error: 'boom' });
    q.onModuleDestroy();
  });

  it('failedIf marks a returned error run as failed', async () => {
    const q = make();
    q.register('t', { handler: async () => ({ status: 'error', error: 'no bars' }), failedIf: (r: any) => (r.status === 'error' ? r.error : null) });
    await q.start();
    await q.enqueueAndWait('t', {}, 't:e');
    expect(await Job.findOne({ dedupeKey: 't:e' }).lean()).toMatchObject({ status: 'failed', error: 'no bars' });
    q.onModuleDestroy();
  });

  it('boot: a running job whose owner process is dead is re-queued and run (interruption counted); its run record is marked interrupted', async () => {
    const old = new Date(Date.now() - 600_000);
    await Job.create({ _id: 'dead1', type: 't', dedupeKey: 't:dead', status: 'running', attempts: 1, owner: { bootId: 'x', pid: 2 ** 22 + 12345, host: hostname() }, heartbeatAt: old, queuedAt: old, startedAt: old });
    await JobRun.create({ name: 'intraday', key: 'k', status: 'running', startedAt: old });
    const q = make();
    const seen: any[] = [];
    q.register('t', { handler: async (_p, ctx) => { seen.push(ctx); return 'ok'; } });
    await q.start();
    await until(async () => (await Job.findById('dead1').lean())?.status === 'done');
    expect(seen[0]).toMatchObject({ recovered: true, attempt: 2 });
    expect(await Job.findById('dead1').lean()).toMatchObject({ attempts: 2, interruptions: 1 });
    expect((await JobRun.findOne({ key: 'k' }).lean()).status).toBe('interrupted');
    expect(q.recovered[0]).toMatchObject({ id: 'dead1', from: 'running' });
    q.onModuleDestroy();
  });

  it('boot: a running job of a live owner with a fresh heartbeat is left alone', async () => {
    await Job.create({ _id: 'live1', type: 't', dedupeKey: 't:live', status: 'running', attempts: 1, owner: { bootId: 'y', pid: process.ppid, host: hostname() }, heartbeatAt: new Date(), queuedAt: new Date() });
    const q = make();
    q.register('t', { handler: async () => 'ok' });
    await q.start();
    await new Promise((r) => setTimeout(r, 150));
    expect((await Job.findById('live1').lean()).status).toBe('running');
    q.onModuleDestroy();
  });

  it('boot: queued jobs are loaded and run in queue order per lane', async () => {
    const t = Date.now();
    await Job.create({ _id: 'q2', type: 't', dedupeKey: 't:q2', status: 'queued', queuedAt: new Date(t + 1) });
    await Job.create({ _id: 'q1', type: 't', dedupeKey: 't:q1', status: 'queued', queuedAt: new Date(t) });
    const q = make();
    const order: string[] = [];
    q.register('t', { handler: async (_p, ctx) => { order.push(ctx.id); return 'ok'; } });
    await q.start();
    await until(async () => (await Job.countDocuments({ status: 'done' })) === 2);
    expect(order).toEqual(['q1', 'q2']);
    q.onModuleDestroy();
  });

  it('gives up after maxInterruptions (a job that kills its process every time)', async () => {
    const old = new Date(Date.now() - 600_000);
    await Job.create({ _id: 'loop', type: 't', dedupeKey: 't:loop', status: 'running', attempts: 3, interruptions: 2, owner: { bootId: 'z', pid: 2 ** 22 + 999, host: hostname() }, heartbeatAt: old, queuedAt: old });
    const q = make();
    q.register('t', { maxInterruptions: 2, handler: async () => 'ok' });
    await q.start();
    expect(await Job.findById('loop').lean()).toMatchObject({ status: 'failed', interruptions: 3 });
    q.onModuleDestroy();
  });
});

describe('atomic()', () => {
  it('transactions are available on a replica set', async () => {
    expect(await transactionsSupported(conn)).toBe(true);
  });
  it('commits all writes together and returns the result', async () => {
    const r = await atomic(conn, 't', async () => { await Thing.create({ k: 'a', n: 1 }); await Thing.updateOne({ k: 'a' }, { $set: { n: 2 } }); return 42; });
    expect(r).toBe(42);
    expect((await Thing.findOne({ k: 'a' }).lean()).n).toBe(2);
  });
  it('a failure mid-unit leaves nothing behind (create, save and update all rolled back)', async () => {
    await Thing.create({ k: 'keep', n: 1 });
    await expect(atomic(conn, 't', async () => {
      await Thing.create({ k: 'b', n: 1 });
      const d = await Thing.findOne({ k: 'keep' });
      d.n = 99;
      await d.save();
      await Thing.insertMany([{ k: 'c' }, { k: 'd' }]);
      throw new Error('process died here');
    })).rejects.toThrow('process died here');
    expect(await Thing.countDocuments()).toBe(1);
    expect((await Thing.findOne({ k: 'keep' }).lean()).n).toBe(1);
  });
  it('no connection (unit-test mocks): runs the function as before', async () => {
    expect(await atomic(undefined, 't', async () => 'plain')).toBe('plain');
  });
});
