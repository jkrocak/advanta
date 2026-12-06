import mongoose, { Connection } from 'mongoose';
import { Logger } from '@nestjs/common';

/**
 * All-or-nothing writes for one unit of job work (one nightly session, one hourly ladder pass, one open-fill batch).
 * Every Mongoose call made inside `fn` joins the transaction automatically (transactionAsyncLocalStorage), so the
 * engine code inside does not change. If the API process dies mid-unit, MongoDB discards the uncommitted writes and the
 * re-run starts from the last committed state: no half-written orders, fills, ledger rows or cash.
 *
 * Fallback: if the database cannot run the transaction (not a replica set, or the unit ran past the server's
 * transaction time limit) nothing was committed, so `fn` runs once more without a transaction (exactly the old behavior)
 * and a warning is logged and counted (GET /api/lquid/jobs/queue -> atomic).
 */
mongoose.set('transactionAsyncLocalStorage', true);

const log = new Logger('Atomic');
const support = new WeakMap<object, boolean>();
export const atomicStats = { committed: 0, fallback: 0, lastFallback: null as null | { label: string; at: string; why: string }, slowestMs: 0, slowestLabel: '' };

/** Too long for one transaction: abort, then run without one. */
const TXN_SOFT_LIMIT_MS = 50_000;

export async function transactionsSupported(conn?: Connection | null): Promise<boolean> {
  if (!conn?.db) return false;
  const known = support.get(conn);
  if (known != null) return known;
  try {
    const h: any = await conn.db.admin().command({ hello: 1 });
    const ok = !!(h.setName || h.msg === 'isdbgrid');
    support.set(conn, ok);
    return ok;
  } catch {
    return false;
  }
}

function isTxnUnusable(e: any): boolean {
  const code = e?.code ?? e?.errorResponse?.code;
  // 20 IllegalOperation (standalone), 251 NoSuchTransaction, 257 TransactionTooLarge, 290 TransactionExceededLifetimeLimitSeconds, 50 MaxTimeMSExpired
  return [20, 251, 257, 290, 50].includes(code) || /Transaction numbers are only allowed|transaction.*(expired|too large|lifetime)/i.test(String(e?.message ?? ''));
}

export async function atomic<T>(conn: Connection | null | undefined, label: string, fn: () => Promise<T>): Promise<T> {
  if (!conn || !(await transactionsSupported(conn))) return fn();
  const t0 = Date.now();
  try {
    const out = (await conn.transaction(() => fn(), { readPreference: 'primary' } as any)) as T;
    const ms = Date.now() - t0;
    atomicStats.committed++;
    if (ms > atomicStats.slowestMs) { atomicStats.slowestMs = ms; atomicStats.slowestLabel = label; }
    return out;
  } catch (e) {
    const ms = Date.now() - t0;
    if (!isTxnUnusable(e) && ms < TXN_SOFT_LIMIT_MS) throw e;
    const why = `${(e as Error).message} after ${ms} ms`;
    atomicStats.fallback++;
    atomicStats.lastFallback = { label, at: new Date().toISOString(), why };
    log.warn(`${label}: transaction not usable (${why}); nothing was committed, running once without a transaction`);
    return fn();
  }
}
