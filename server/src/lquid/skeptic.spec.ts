import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkepticService } from './skeptic.service';
import { SkepticVerdictSchema } from './lquid.schemas';
import { Bar } from './core/types';

/* ---- a tiny in-memory stand-in for the mongoose calls the skeptic service makes ---- */
const get = (d: any, k: string) => k.split('.').reduce((a, p) => a?.[p], d);
const cmp = (x: any, v: any): boolean => {
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.entries(v).every(([op, w]: [string, any]) => (op === '$gt' ? x > w : op === '$gte' ? x >= w : op === '$lte' ? x <= w : op === '$lt' ? x < w : false));
  return x instanceof Date && v instanceof Date ? x.getTime() === v.getTime() : x === v;
};
const matches = (d: any, q: any = {}) => Object.entries(q).every(([k, v]) => cmp(get(d, k), v));
function model(seed: any[] = []) {
  const docs: any[] = [...seed];
  const chain = (arr: any[], single: boolean) => {
    const c: any = {
      sort(spec: any) { const [k, dir] = Object.entries(spec)[0] as [string, number]; arr = [...arr].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * dir); return c; },
      lean() { return Promise.resolve(single ? (arr[0] ? JSON.parse(JSON.stringify(arr[0]), (_k, v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? new Date(v) : v)) : null) : arr); },
    };
    return c;
  };
  return {
    docs,
    find: (q: any) => chain(docs.filter((d) => matches(d, q)), false),
    findOne: (q: any) => chain(docs.filter((d) => matches(d, q)), true),
    countDocuments: async (q: any) => docs.filter((d) => matches(d, q)).length,
    create: async (d: any) => { if (d.key && docs.some((x) => x.key === d.key)) throw new Error('E11000 duplicate key'); docs.push({ ...d }); return d; },
    updateOne: async (q: any, u: any) => { const d = docs.find((x) => matches(x, q)); if (d) Object.assign(d, u.$set); else docs.push({ ...q, ...u.$set }); },
    aggregate: async () => [],
  } as any;
}

const ASOF = Date.parse('2026-12-04T22:00:00Z');
const hrs = (h: number) => new Date(ASOF - h * 3600e3);
const sessions = (n: number) => { const out: string[] = []; const t = new Date('2026-12-04T12:00:00Z'); while (out.length < n) { const wd = t.getUTCDay(); if (wd && wd !== 6) out.unshift(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() - 1); } return out; };
const calm = (last?: number): Bar[] => {
  let c = 100;
  return sessions(80).map((d, i, a) => { const p = c; c = i === a.length - 1 && last != null ? p * (1 + last) : p * (1 + 0.01 * Math.sin(i * 1.7)); return { d, o: p, h: Math.max(p, c), l: Math.min(p, c), c, v: 2e6 }; });
};
const story = (symbol: string, title: string, hAgo: number, extra: any = {}) => ({ symbol, title, source: 'nasdaq', publisher: 'Wire', publishedAt: hrs(hAgo), fetchedAt: hrs(hAgo - 0.1), broad: false, ...extra });

function setup(o: { news?: any[]; bars?: Record<string, Bar[]>; throwBars?: boolean } = {}) {
  const m = {
    news: model(o.news ?? []),
    company: model([{ symbol: 'ACME', name: 'Acme Corp' }, { symbol: 'BETA', name: 'Beta Inc' }, { symbol: 'GAMA', name: 'Gamma Inc' }]),
    earnings: model([{ symbol: 'OTHR', date: '2026-12-08', time: 'after-hours' }]),
    verdicts: model(),
    settings: model(),
    orders: model([{ _id: 'o1', status: 'pending', side: 'buy', symbol: 'BETA', strategyId: 'pullback_rsi2' }, { _id: 'o2', status: 'pending', side: 'buy', symbol: 'ACME', strategyId: 'pead', skeptic: { verdict: 'PASS' } }]),
  };
  const bars = o.bars ?? { ACME: calm(), BETA: calm(), GAMA: calm(-0.07) };
  const data = { getBars: async (s: string) => { if (o.throwBars) throw new Error('bars unavailable'); return bars[s] ?? []; } };
  const svc = new SkepticService(m.news, m.company, m.earnings, m.verdicts, m.settings, m.orders, data as any);
  return { m, svc };
}
const args = (symbol: string, over: any = {}) => ({ account: 'portfolio', strategyId: 'pullback_rsi2', symbol, signalDate: '2026-12-04', refPrice: 100, stage: 'fill' as const, asOfMs: ASOF, ...over });

describe('skeptic service', () => {
  const env = process.env.LQUID_SKEPTIC;
  beforeEach(() => { delete process.env.LQUID_SKEPTIC; });
  afterEach(() => { if (env == null) delete process.env.LQUID_SKEPTIC; else process.env.LQUID_SKEPTIC = env; });

  it('logs every verdict (PASS, REDUCE and VETO) with its reasons, and returns it', async () => {
    const { m, svc } = setup({ news: [story('ACME', 'Acme opens office', 5), story('BETA', 'Beta recalls product', 6), story('GAMA', 'Gamma delays 10-Q filing', 7)] });
    await svc.setMode('enforce', 'test');
    const a = await svc.check(args('ACME'));
    const b = await svc.check(args('BETA'));
    const c = await svc.check(args('GAMA'));
    expect([a!.verdict, b!.verdict, c!.verdict]).toEqual(['PASS', 'REDUCE', 'VETO']);
    expect(c!.enforced).toBe(true);
    expect(m.verdicts.docs).toHaveLength(3);
    const veto = m.verdicts.docs.find((d: any) => d.symbol === 'GAMA');
    expect(veto).toMatchObject({ verdict: 'VETO', mult: 0, enforced: true, mode: 'enforce', stage: 'fill', rules: 'skeptic_v1@1.0.0' });
    expect(veto.reasons.length).toBeGreaterThan(0);
    expect(veto.stored.evidence.news.hits[0].cls).toBe('filing_delay');
  });

  it('is idempotent: the same order and stage has one logged verdict, and a re-run gets it back', async () => {
    const { m, svc } = setup({ news: [story('BETA', 'Beta recalls product', 6)] });
    const first = await svc.check(args('BETA'));
    m.news.docs.push(story('BETA', 'DOJ opens probe into Beta', 2)); // new bad news arrives; the recorded verdict for this stage stands
    const again = await svc.check(args('BETA'));
    const j = (x: any) => JSON.parse(JSON.stringify(x));
    expect(j(again)).toEqual(j(first));
    expect(m.verdicts.docs).toHaveLength(1);
    // another stage of the same order is its own row
    await svc.check(args('BETA', { stage: 'queue' }));
    expect(m.verdicts.docs).toHaveLength(2);
  });

  it('stale or missing news is said out loud and trims the order (never a silent pass)', async () => {
    const { svc } = setup({ news: [] });
    const r = await svc.check(args('ACME'));
    expect(r!.verdict).toBe('REDUCE');
    expect(r!.evidence.news.status).toBe('no news evidence');
    expect(r!.reasons[0]).toMatch(/^no news evidence/);
    // a feed whose newest story anywhere is days old
    const { svc: s2 } = setup({ news: [story('ACME', 'Acme opens office', 100, { fetchedAt: hrs(100) })] });
    const old = await s2.check(args('ACME'));
    expect(old!.reasons.join(' ')).toMatch(/no news evidence/);
  });

  it('reads nothing newer than the decision time (as-of review of a past buy)', async () => {
    const { svc } = setup({ news: [story('GAMA', 'Gamma delays 10-Q filing', -3), story('GAMA', 'Gamma opens office', 5)] }); // the bad headline comes 3 h after asOf
    const r = await svc.evaluate('GAMA', ASOF, 'review');
    expect(r.evidence.news.hits).toHaveLength(0);
  });

  it('shadow mode logs and shows the verdict but enforces nothing; off does nothing at all', async () => {
    const { m, svc } = setup({ news: [story('GAMA', 'Gamma delays 10-Q filing', 7)] });
    await svc.setMode('shadow', 'test');
    const sh = await svc.check(args('GAMA'));
    expect(sh).toMatchObject({ verdict: 'VETO', enforced: false, mode: 'shadow' });
    expect(m.verdicts.docs[0]).toMatchObject({ enforced: false, mode: 'shadow' });
    await svc.setMode('off', 'test');
    expect(await svc.check(args('GAMA', { signalDate: '2026-12-05' }))).toBeNull();
    expect(m.verdicts.docs).toHaveLength(1);
    await svc.setMode('enforce', 'test');
    expect((await svc.check(args('GAMA', { signalDate: '2026-12-06' })))!.enforced).toBe(true);
  });

  it('defaults to SHADOW: with nothing pressed, a VETO is logged and shown but changes nothing', async () => {
    const { m, svc } = setup({ news: [story('GAMA', 'Gamma delays 10-Q filing', 7)] });
    expect(await svc.mode()).toMatchObject({ mode: 'shadow', db: null, env: null });
    expect(await svc.check(args('GAMA'))).toMatchObject({ verdict: 'VETO', enforced: false, mode: 'shadow' });
    expect(m.verdicts.docs[0]).toMatchObject({ enforced: false });
    process.env.LQUID_SKEPTIC = 'enforce'; // an env value never makes it stricter than the app setting says
    svc['modeCache'] = null;
    expect((await svc.mode()).mode).toBe('shadow');
  });

  it('On is forward-only: an order created before the switch was pressed is judged but never enforced', async () => {
    const { m, svc } = setup({ news: [story('GAMA', 'Gamma delays 10-Q filing', 7)] });
    await svc.setMode('enforce', 'test');
    const since = m.settings.docs[0].at.getTime();
    const old = await svc.check(args('GAMA', { orderCreatedMs: since - 60_000, signalDate: '2026-12-03' }));
    expect(old).toMatchObject({ verdict: 'VETO', enforced: false });
    const fresh = await svc.check(args('GAMA', { orderCreatedMs: since + 60_000, signalDate: '2026-12-05' }));
    expect(fresh).toMatchObject({ verdict: 'VETO', enforced: true });
  });

  it('the stricter of the in-app setting and the env fallback (LQUID_SKEPTIC) wins', async () => {
    const { svc } = setup();
    process.env.LQUID_SKEPTIC = 'off';
    expect((await svc.mode()).mode).toBe('off');
    expect(await svc.check(args('ACME'))).toBeNull();
    process.env.LQUID_SKEPTIC = 'shadow';
    await svc.setMode('enforce', 'test');
    expect((await svc.mode()).mode).toBe('shadow');
    delete process.env.LQUID_SKEPTIC;
    await svc.setMode('off', 'test');
    expect((await svc.mode()).mode).toBe('off');
    await expect(svc.setMode('maybe', 'x')).rejects.toThrow(/enforce, shadow or off/);
  });

  it('a preview (dryRun) writes nothing', async () => {
    const { m, svc } = setup({ news: [story('BETA', 'Beta recalls product', 6)] });
    const r = await svc.check(args('BETA', { dryRun: true }));
    expect(r!.verdict).toBe('REDUCE');
    expect(m.verdicts.docs).toHaveLength(0);
  });

  it('preview: waiting orders get a verdict on read, nothing is written, orders with a real verdict are left alone', async () => {
    const { m, svc } = setup({ news: [story('BETA', 'Beta recalls product', 6)] });
    const p = await svc.previewPending();
    expect(Object.keys(p)).toEqual(['o1']);
    expect(p.o1).toMatchObject({ verdict: 'REDUCE', preview: true });
    expect(m.verdicts.docs).toHaveLength(0);
    expect(m.orders.docs.find((o: any) => o._id === 'o1').skeptic).toBeUndefined();
  });

  it('a failing check trims the order instead of passing it unchecked', async () => {
    const { svc } = setup({ throwBars: true });
    const r = await svc.check(args('ACME'));
    expect(r!.verdict).toBe('REDUCE');
    expect(r!.reasons[0]).toMatch(/skeptic error/);
  });

  it('merge: the stricter stage and the smaller size win, and a kill-switch flip to shadow wins over the queue stage', async () => {
    const mk = (stage: 'queue' | 'fill', verdict: any, mult: number, enforced = true) => ({ v: 'x', stage, symbol: 'ACME', verdict, mult, reasons: [`${stage} ${verdict}`], asOf: 'a', evidence: null as any, mode: 'enforce' as const, enforced, key: `k|${stage}` });
    const m1 = SkepticService.merge(mk('queue', 'REDUCE', 0.5), mk('fill', 'PASS', 1));
    expect(m1).toMatchObject({ verdict: 'REDUCE', mult: 0.5, stage: 'fill' });
    expect(m1.stages!.queue.verdict).toBe('REDUCE');
    expect(SkepticService.merge(mk('queue', 'REDUCE', 0.5), mk('fill', 'VETO', 0))).toMatchObject({ verdict: 'VETO', mult: 0 });
    expect(SkepticService.merge(mk('queue', 'REDUCE', 0.5), mk('fill', 'PASS', 1, false))).toMatchObject({ verdict: 'PASS', mult: 1, enforced: false });
    const again = SkepticService.merge(m1, mk('fill', 'PASS', 1));
    expect(again).toBe(m1);
  });

  it('the verdict log is append-only (update and delete hooks refuse)', () => {
    const pres: any = (SkepticVerdictSchema as any).s.hooks._pres;
    for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete']) expect(pres.get(op)?.length).toBeGreaterThan(0);
  });
});


describe("SkepticService wiring", () => {
  it("every constructor parameter has an explicit Nest token (vitest does not emit decorator metadata, and a Pick<> type compiles to Object and breaks boot)", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync(__dirname + "/skeptic.service.ts", "utf8");
    const m = src.match(/constructor\(([\s\S]*?)\n  \) \{\}/);
    expect(m, "constructor block found").toBeTruthy();
    const params = m![1].split("\n").map((l) => l.trim()).filter(Boolean);
    expect(params.length).toBeGreaterThan(5);
    for (const l of params) expect(l, "param without @Inject/@InjectModel: " + l).toMatch(/^@Inject(Model)?\(/);
  });
});
