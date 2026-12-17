import { describe, it, expect } from 'vitest';
import { defaultPlacement, MANAGED_FAMILIES, PINNED_FAMILIES, TierService } from './tiers.service';
import { ALL_DAILY, CANDIDATES, LIVE_CANDIDATES, STRATEGIES } from './lquid.config';
import { CANDIDATE_FROM } from './core/strategies';

/** Minimal in-memory stand-ins for the two Mongoose models. */
function fakeModels() {
  const rows = new Map<string, any>();
  const log: any[] = [];
  const tiers: any = {
    find: () => ({ lean: async () => [...rows.values()] }),
    updateOne: async (q: any, u: any) => { const cur = rows.get(q.family); if (cur && u.$setOnInsert) return; rows.set(q.family, { ...(cur ?? {}), ...(u.$setOnInsert ?? {}), ...(u.$set ?? {}), family: q.family }); },
  };
  const logs: any = { create: async (d: any) => { log.push(d); return d; }, find: () => ({ sort: () => ({ limit: () => ({ lean: async () => [...log].reverse() }) }) }) };
  return { tiers, logs, log, rows };
}

describe('tier registry', () => {
  it('the originals are active from their first session; candidates start on the bench', () => {
    expect(defaultPlacement('wolfe_wave')).toMatchObject({ tier: 'active', since: '2026-12-09' });
    expect(defaultPlacement('pullback_rsi2')).toMatchObject({ tier: 'active', since: '2026-12-02' });
    for (const c of CANDIDATES) expect(defaultPlacement(c.family ?? c.id)).toMatchObject({ tier: 'bench', since: CANDIDATE_FROM[c.family ?? c.id] ?? '2026-12-09', kind: 'scouted' });
    expect(defaultPlacement('value_return')).toMatchObject({ tier: 'bench', since: '2026-12-14' }); // forward only from its own first session
    expect(MANAGED_FAMILIES).toHaveLength(8 + CANDIDATES.length + LIVE_CANDIDATES.length + 1); // + alab_channel (pinned)
    for (const c of LIVE_CANDIDATES) expect(defaultPlacement(c.id)).toMatchObject({ tier: 'bench', since: '2026-12-14', kind: 'scouted' });
    expect(STRATEGIES.some((s) => CANDIDATES.includes(s))).toBe(false); // candidates are not in the screener / floor list
    expect(ALL_DAILY).toHaveLength(STRATEGIES.length + CANDIDATES.length + LIVE_CANDIDATES.length);
  });
  it('places every family with a logged first placement, hides bench and retired from activeDaily, and audits every change', async () => {
    const m = fakeModels();
    const svc = new TierService(m.tiers, m.logs);
    await svc.ready(true);
    expect(m.log).toHaveLength(MANAGED_FAMILIES.length);
    expect(m.log.filter((l) => l.kind === 'scouted')).toHaveLength(CANDIDATES.length + LIVE_CANDIDATES.length);
    expect(svc.activeDaily().map((c) => c.id).sort()).toEqual(STRATEGIES.map((c) => c.id).sort());
    expect(svc.isActive('cipher_confluence_v1_1')).toBe(true); // versions share the family's tier
    expect(svc.isActive('range_reversion_1h')).toBe(true); // pinned intraday rungs are never tier-managed
    await svc.set('pead', 'bench', { reason: 'test demotion', by: 'tester', kind: 'demote_rare' });
    expect(svc.activeDaily().some((c) => c.id === 'pead')).toBe(false);
    expect(svc.benchDaily().map((c) => c.id)).toContain('pead');
    await svc.set('ibs_reversion', 'active', { reason: 'test promotion', by: 'tester', kind: 'promote' });
    expect(svc.activeDaily().some((c) => c.id === 'ibs_reversion')).toBe(true);
    const last = m.log[m.log.length - 1];
    expect(last).toMatchObject({ family: 'ibs_reversion', from: 'bench', to: 'active', reason: 'test promotion', by: 'tester' });
    await svc.set('ibs_reversion', 'active', { reason: 'no-op', by: 'tester', kind: 'manual' });
    expect(m.log[m.log.length - 1]).toBe(last); // no change, no log row
    await expect(svc.set('nope', 'bench', { reason: 'x', by: 'y', kind: 'manual' })).rejects.toThrow(/unknown/);
    await expect(svc.set('pead', 'weird' as any, { reason: 'x', by: 'y', kind: 'manual' })).rejects.toThrow(/tier must be/);
  });
  it('alab_channel: active from its first forward session, pinned, retire by hand only, never on the bench', async () => {
    expect(defaultPlacement('alab_channel')).toMatchObject({ tier: 'active', since: '2026-12-17', kind: 'init' });
    expect(PINNED_FAMILIES.has('alab_channel')).toBe(true);
    const m = fakeModels();
    const svc = new TierService(m.tiers, m.logs);
    await svc.ready(true);
    expect(svc.isActive('alab_channel')).toBe(true);
    expect(svc.activeDaily().some((c) => c.id === 'alab_channel')).toBe(false); // not a signal strategy: the nightly runs its ladder itself
    await expect(svc.set('alab_channel', 'bench', { reason: 'x', by: 't', kind: 'manual' })).rejects.toThrow('no bench ledger');
    await svc.set('alab_channel', 'retired', { reason: 'channel broke down', by: 'tester', kind: 'manual' });
    expect(svc.isActive('alab_channel')).toBe(false);
  });
});
