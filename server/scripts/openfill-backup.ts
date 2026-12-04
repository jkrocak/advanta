/**
 * READ-ONLY backup of the shared paper portfolio before the one-time open fill (docs/openfill/DEPLOY-AND-RUN.md).
 * Exports the collections a fill touches to JSON files in a new timestamped folder outside the repo. It only reads
 * (find); it never writes to the database. The connection string comes from the server's own environment
 * (dotenv/config, exactly as scripts/sanity-counts.ts does) and is NEVER printed; output is counts and paths only.
 *
 * Run (phase 2, operator, on the server, from ~/projects/advanta/server):
 *   npx ts-node --transpile-only scripts/openfill-backup.ts [outRoot]
 * Default outRoot: ~/lquid-backups. Each run writes <outRoot>/openfill-<UTC stamp>/<collection>.json and a manifest.
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { mkdirSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const COLLECTIONS = ['lq_paper_accounts', 'lq_paper_orders', 'lq_paper_positions', 'lq_ledger', 'lq_equity', 'lq_job_runs', 'lq_provisional_signals'];

(async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) { console.error('no database connection configured in the server environment'); process.exit(2); }
  const root = process.argv[2] ?? join(homedir(), 'lquid-backups');
  const dir = join(root, `openfill-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const c = await MongoClient.connect(uri);
  try {
    const db = c.db();
    const manifest: Record<string, number> = {};
    for (const name of COLLECTIONS) {
      const docs = await db.collection(name).find({}).toArray();
      writeFileSync(join(dir, `${name}.json`), JSON.stringify(docs), { mode: 0o600 });
      manifest[name] = docs.length;
      console.log(`${name}: ${docs.length} docs`);
    }
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ at: new Date().toISOString(), db: db.databaseName, counts: manifest }, null, 2), { mode: 0o600 });
    console.log(`backup written to ${dir}`);
  } finally {
    await c.close();
  }
})().catch((e) => { console.error(`backup failed: ${(e as Error).message.replace(/mongodb(\+srv)?:\/\/\S+/gi, '<uri>')}`); process.exit(1); });
