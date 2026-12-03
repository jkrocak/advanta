import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/** The lab is a forward test only: no file outside src/lquid/lab (other than module wiring) may touch lab tables or services. */
describe('lab isolation', () => {
  it('nothing in the trading path reads lab tables', () => {
    const root = join(__dirname, '..', '..');
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts') && !p.endsWith('.spec.ts')) files.push(p); } };
    walk(root);
    const allowed = (p: string) => p.includes(`${join('lquid', 'lab')}`) || p.endsWith(join('lquid', 'lquid.module.ts'));
    const bad = files.filter((p) => !allowed(p) && /lq_lab_|LabCandidate|LabTrade|LabRun|LabService|lab\/momentum|lab\/lab\./.test(readFileSync(p, 'utf8')));
    expect(bad).toEqual([]);
  });
});
