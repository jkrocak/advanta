import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { hostname } from 'os';
import { atomicStats, transactionsSupported } from './atomic';

/** What a job handler sees about its own run. */
export interface JobContext {
  id: string;
  type: string;
  dedupeKey: string;
  attempt: number;
  /** true when an earlier start of this job died with its process (restart or crash) */
  recovered: boolean;
}

export interface JobTypeDef<P = any, R = any> {
  /** Runs the work. Must be safe to run again after a crash (see docs/JOBS.md, "Writing a handler"). */
  handler: (payload: P, ctx: JobContext) => Promise<R>;
  /** Mark the job failed (instead of done) for a returned result, e.g. a run recorded as 'error'. */
  failedIf?: (result: R) => string | null;
  /** Compact copy of the result stored on the job (default: the result cut to ~8 KB). */
  summarize?: (result: R) => any;
  /** Failed runs (not interruptions) before enqueue stops re-queuing the same dedupe key. Default 1 (no auto retry). */
  maxFailures?: number;
  /** Interrupted starts before the job is given up (a job that kills the process every time). Default 3. */
  maxInterruptions?: number;
  /** Jobs in one lane run one at a time, in queue order. Default: the type. */
  lane?: string;
}

const HEARTBEAT_MS = 15_000;
/** A running job whose owner has not beaten for this long is treated as dead even if a process with its pid exists. */
const STALE_MS = 90_000;
const RESULT_MAX = 8_000;

export type EnqueueResult = { id: string; status: string; created: boolean; requeued?: boolean };

/**
 * Persisted job queue (docs/JOBS.md). In memory per lane, backed by lq_jobs in MongoDB:
 * - enqueue(type, payload, dedupeKey) upserts by the unique dedupeKey, so a slot is one job however often it is asked for;
 * - on boot, queued jobs and running jobs whose owner process is dead are loaded back and run again;
 * - job handlers do their writes inside atomic() units, so a re-run never doubles an order, a fill or a ledger row.
 */
@Injectable()
export class JobQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('JobQueue');
  readonly bootId = randomUUID();
  readonly bootAt = new Date();
  private readonly host = hostname();
  private readonly defs = new Map<string, JobTypeDef>();
  private readonly lanes = new Map<string, string[]>(); // lane -> job ids waiting (in memory)
  private readonly busyLanes = new Set<string>();
  private readonly waiters = new Map<string, ((v: any) => void)[]>();
  private readonly results = new Map<string, any>();
  private readonly mine = new Set<string>(); // running here
  private hb: NodeJS.Timeout | null = null;
  private ready = false;
  private stopped = false;
  recovered: { id: string; type: string; dedupeKey: string; from: string }[] = [];
  /** close the Mongo connection on SIGINT/SIGTERM (pm2 restart, watch): open transactions end at once instead of timing out */
  shutdownHooks = process.env.NODE_ENV !== 'test';
  /** test hook: called after a job is claimed (status running) and before its handler starts */
  onClaim?: (job: any) => void;

  constructor(
    @InjectModel('Job') private readonly jobs: Model<any>,
    @Optional() @InjectModel('JobRun') private readonly runs?: Model<any>,
  ) {}

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test' && process.env.LQ_QUEUE_TEST !== '1') return;
    await this.start();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.hb) clearInterval(this.hb);
  }

  /** Load the queue from the database and start working. Called once on boot. */
  async start() {
    if (this.ready) return;
    await this.jobs.createIndexes().catch((e) => this.log.warn(`indexes: ${e.message}`));
    await this.recover();
    this.ready = true;
    this.hb = setInterval(() => this.beat().catch(() => null), HEARTBEAT_MS);
    this.hb.unref?.();
    if (this.shutdownHooks) this.hookSignals();
    for (const lane of this.lanes.keys()) this.pump(lane);
    if (this.bootCheck) await this.startBootCheck();
  }

  /**
   * Self-test on every live boot: a 15-second 'boot_check' job that writes nothing but its own lq_jobs doc. A restart
   * inside those 15 s shows up on the next boot as "recovered boot_check ..." in the log and in GET /jobs/queue,
   * which proves the reload path on the real database without touching any paper data. Old ones are pruned after 7 days.
   */
  bootCheck = process.env.NODE_ENV !== 'test';
  private async startBootCheck() {
    this.register<{ ms: number }, any>('boot_check', { handler: async (p) => { await new Promise((r) => setTimeout(r, p.ms)); return { ok: true, pid: process.pid }; } });
    await this.jobs.deleteMany({ type: 'boot_check', status: { $in: ['done', 'failed'] }, finishedAt: { $lt: new Date(Date.now() - 7 * 864e5) } }).catch(() => null);
    await this.enqueue('boot_check', { ms: 15_000 }, `boot_check:${this.bootId}`).catch((e) => this.log.warn(`boot_check: ${e.message}`));
  }

  register<P, R>(type: string, def: JobTypeDef<P, R>) {
    this.defs.set(type, def as JobTypeDef);
    this.pump(this.laneOf(type));
  }

  private laneOf(type: string) {
    return this.defs.get(type)?.lane ?? type;
  }

  private alive(owner: any): boolean {
    if (!owner) return false;
    if (owner.bootId === this.bootId) return true;
    if (owner.host !== this.host) return true; // another machine: never steal its work (one API per database by design)
    if (owner.pid === process.pid) return false; // same pid, different boot: that process is gone
    try {
      process.kill(owner.pid, 0);
      return true;
    } catch {
      return false;
    }
  }

  /** Boot: queued jobs back into memory; running jobs of dead processes back to queued (counted as an interruption). */
  async recover() {
    const now = new Date();
    const running = await this.jobs.find({ status: 'running' }).lean<any[]>();
    for (const j of running) {
      const stale = !j.heartbeatAt || now.getTime() - new Date(j.heartbeatAt).getTime() > STALE_MS;
      if (this.alive(j.owner) && !stale) continue;
      const max = this.defs.get(j.type)?.maxInterruptions ?? 3;
      const giveUp = (j.interruptions ?? 0) + 1 >= max + 1;
      const note = `owner ${j.owner?.pid ?? '?'} (${String(j.owner?.bootId ?? '').slice(0, 8)}) died mid-run`;
      const r = await this.jobs.updateOne(
        { _id: j._id, status: 'running', 'owner.bootId': j.owner?.bootId },
        giveUp
          ? { $set: { status: 'failed', finishedAt: now, error: `interrupted ${max + 1} times; given up`, owner: null }, $inc: { interruptions: 1 }, $push: { history: { at: now, event: 'failed', note } } }
          : { $set: { status: 'queued', owner: null, queuedAt: j.queuedAt ?? now }, $inc: { interruptions: 1 }, $push: { history: { at: now, event: 'recovered', note } } },
      );
      if (r.modifiedCount) {
        this.recovered.push({ id: j._id, type: j.type, dedupeKey: j.dedupeKey, from: giveUp ? 'gave-up' : 'running' });
        this.log.warn(`recovered ${j.type} ${j.dedupeKey}: ${note}; ${giveUp ? 'given up' : 're-queued'}`);
      }
    }
    // job-run records left 'running' by a dead process (the queued types' own run log): mark them interrupted so the
    // schedulers' "already running" checks do not block the re-run
    if (this.runs) {
      await this.runs.updateMany(
        { name: { $in: ['daily', 'intraday', 'openfill'] }, status: 'running', startedAt: { $lt: this.bootAt } },
        { $set: { status: 'interrupted', finishedAt: now, error: 'API process stopped mid-run; the job queue re-runs it' } },
      );
    }
    const queued = await this.jobs.find({ status: 'queued' }).sort({ queuedAt: 1, _id: 1 }).lean<any[]>();
    for (const j of queued) {
      if (!this.recovered.some((x) => x.id === j._id)) this.recovered.push({ id: j._id, type: j.type, dedupeKey: j.dedupeKey, from: 'queued' });
      this.push(j.type, j._id);
    }
    if (queued.length) this.log.log(`loaded ${queued.length} queued job(s) on boot: ${queued.map((j) => j.dedupeKey).join(', ')}`);
  }

  private push(type: string, id: string) {
    const lane = this.laneOf(type);
    const q = this.lanes.get(lane) ?? [];
    if (!q.includes(id)) q.push(id);
    this.lanes.set(lane, q);
  }

  /**
   * Add a job. The dedupeKey is unique: an existing job with the same key is returned instead (queued, running or
   * done), and a failed one is queued again only while it has failed fewer than maxFailures times.
   */
  async enqueue<P>(type: string, payload: P, dedupeKey: string): Promise<EnqueueResult> {
    if (!this.defs.has(type)) throw new Error(`unknown job type ${type}`);
    const now = new Date();
    const id = randomUUID();
    const lane = this.laneOf(type);
    const r: any = await this.jobs.findOneAndUpdate(
      { dedupeKey },
      { $setOnInsert: { _id: id, type, dedupeKey, lane, payload, status: 'queued', attempts: 0, interruptions: 0, queuedAt: now, history: [{ at: now, event: 'queued' }] } },
      { upsert: true, returnDocument: 'after', includeResultMetadata: true, lean: true },
    );
    const doc = r.value;
    const created = !r.lastErrorObject?.updatedExisting;
    if (created) {
      this.push(type, doc._id);
      this.pump(lane);
      return { id: doc._id, status: 'queued', created: true };
    }
    if (doc.status === 'failed') {
      const max = this.defs.get(type)?.maxFailures ?? 1;
      const failures = (doc.attempts ?? 0) - (doc.interruptions ?? 0);
      if (failures < max) {
        const u = await this.jobs.updateOne({ _id: doc._id, status: 'failed' }, { $set: { status: 'queued', queuedAt: now, payload }, $push: { history: { at: now, event: 'requeued' } } });
        if (u.modifiedCount) {
          this.push(type, doc._id);
          this.pump(lane);
          return { id: doc._id, status: 'queued', created: false, requeued: true };
        }
      }
    }
    return { id: doc._id, status: doc.status, created: false };
  }

  /** Enqueue and wait for this process to finish it (manual API runs). A finished job returns its stored result. */
  async enqueueAndWait<P>(type: string, payload: P, dedupeKey: string): Promise<any> {
    const e = await this.enqueue(type, payload, dedupeKey);
    if (e.status === 'done' || e.status === 'failed') return (await this.jobs.findById(e.id).lean<any>())?.result;
    return this.wait(e.id);
  }

  wait(id: string): Promise<any> {
    if (this.results.has(id)) return Promise.resolve(this.results.get(id));
    return new Promise((res) => this.waiters.set(id, [...(this.waiters.get(id) ?? []), res]));
  }

  private pump(lane: string) {
    if (!this.ready || this.stopped || this.busyLanes.has(lane)) return;
    const q = this.lanes.get(lane);
    if (!q?.length) return;
    this.busyLanes.add(lane);
    this.runLane(lane)
      .catch((e) => this.log.error(`lane ${lane}: ${e.message}`))
      .finally(() => {
        this.busyLanes.delete(lane);
        if (this.lanes.get(lane)?.length) setImmediate(() => this.pump(lane));
      });
  }

  private async runLane(lane: string) {
    const q = this.lanes.get(lane)!;
    while (q.length && !this.stopped) {
      const id = q[0];
      const head: any = await this.jobs.findById(id, { type: 1, status: 1 }).lean();
      if (!head || head.status !== 'queued') { q.shift(); continue; }
      const def = this.defs.get(head.type);
      if (!def) return; // handler not registered yet; register() pumps again
      q.shift();
      await this.runOne(id, def);
    }
  }

  private async runOne(id: string, def: JobTypeDef) {
    const now = new Date();
    const owner = { bootId: this.bootId, pid: process.pid, host: this.host };
    const job: any = await this.jobs.findOneAndUpdate(
      { _id: id, status: 'queued' },
      { $set: { status: 'running', owner, startedAt: now, heartbeatAt: now, error: null }, $inc: { attempts: 1 }, $push: { history: { at: now, event: 'started', note: `pid ${process.pid}` } } },
      { returnDocument: 'after', lean: true },
    );
    if (!job) return; // claimed elsewhere or no longer queued
    this.mine.add(id);
    this.onClaim?.(job);
    const ctx: JobContext = { id, type: job.type, dedupeKey: job.dedupeKey, attempt: job.attempts, recovered: (job.interruptions ?? 0) > 0 };
    let result: any;
    let err: string | null = null;
    try {
      result = await def.handler(job.payload, ctx);
      err = def.failedIf?.(result) ?? null;
    } catch (e) {
      err = (e as Error).message || String(e);
    }
    this.mine.delete(id);
    // shutting down: leave it 'running' so the next boot recovers and re-runs it (its unit was rolled back or committed whole)
    if (this.stopped) return;
    const end = new Date();
    const stored = cut(def.summarize ? safe(() => def.summarize!(result)) : result);
    await this.jobs.updateOne(
      { _id: id, 'owner.bootId': this.bootId },
      { $set: { status: err ? 'failed' : 'done', finishedAt: end, error: err, result: stored ?? null }, $push: { history: { at: end, event: err ? 'failed' : 'done', note: err ?? undefined } } },
    );
    if (err) this.log.warn(`${job.type} ${job.dedupeKey} failed: ${err}`);
    this.results.set(id, result !== undefined ? result : { status: err ? 'failed' : 'done', error: err });
    setTimeout(() => this.results.delete(id), 60_000).unref?.();
    const out = result !== undefined ? result : { status: err ? 'failed' : 'done', error: err };
    for (const w of this.waiters.get(id) ?? []) w(out);
    this.waiters.delete(id);
  }

  private hookSignals() {
    const stop = (sig: string) => {
      if (this.stopped) return;
      this.stopped = true;
      if (this.mine.size) this.log.warn(`${sig}: stopping with ${this.mine.size} job(s) running; they are re-run on the next boot`);
      const conn: any = this.jobs.db;
      const exit = () => process.exit(0);
      setTimeout(exit, 2500).unref?.();
      Promise.resolve(conn?.close?.(true)).catch(() => null).finally(exit);
    };
    process.once('SIGINT', () => stop('SIGINT'));
    process.once('SIGTERM', () => stop('SIGTERM'));
  }

  private async beat() {
    if (!this.mine.size) return;
    await this.jobs.updateMany({ _id: { $in: [...this.mine] }, 'owner.bootId': this.bootId }, { $set: { heartbeatAt: new Date() } });
  }

  /** Cheap read for GET /api/lquid/jobs/queue and the health check. */
  async snapshot(limit = 20) {
    const [counts, active, recent] = await Promise.all([
      this.jobs.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      this.jobs.find({ status: { $in: ['queued', 'running'] } }, { history: 0, result: 0 }).sort({ queuedAt: 1 }).lean<any[]>(),
      this.jobs.find({ status: { $in: ['done', 'failed'] } }, { payload: 0, result: 0 }).sort({ finishedAt: -1 }).limit(limit).lean<any[]>(),
    ]);
    return {
      bootId: this.bootId,
      bootAt: this.bootAt.toISOString(),
      pid: process.pid,
      ready: this.ready,
      transactions: await transactionsSupported(this.jobs.db as any),
      atomic: atomicStats,
      types: [...this.defs.keys()],
      counts: Object.fromEntries(counts.map((c: any) => [c._id, c.n])),
      recoveredOnBoot: this.recovered,
      active: active.map(view),
      recent: recent.map(view),
    };
  }
}

function view(j: any) {
  return { id: j._id, type: j.type, dedupeKey: j.dedupeKey, status: j.status, attempts: j.attempts, interruptions: j.interruptions, queuedAt: j.queuedAt, startedAt: j.startedAt, finishedAt: j.finishedAt, error: j.error ?? null, owner: j.owner ? { pid: j.owner.pid } : null, history: j.history?.slice(-6) };
}

function safe<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch {
    return undefined;
  }
}

function cut(v: any) {
  if (v === undefined) return undefined;
  try {
    const s = JSON.stringify(v);
    if (s == null) return undefined;
    return s.length <= RESULT_MAX ? JSON.parse(s) : { truncated: true, size: s.length, head: s.slice(0, 1500) };
  } catch {
    return { unserializable: true };
  }
}
