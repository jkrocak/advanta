/**
 * The screenshot test account (LQ-5, asked for by the owner). Run through `scripts/lq shot-user [--reset]`.
 * - Login file already there: does nothing (lq shot uses it). --reset: new password for the test account.
 * - Otherwise: creates the ordinary test user (or resets it) and writes LQ_EMAIL / LQ_PW to the login file, mode 600.
 * Writes only the one user marked shotBot in `users`; never the paper accounts. Prints no login.
 */
import 'dotenv/config';
import * as fs from 'node:fs';
import * as bcrypt from 'bcryptjs';
import { MongoClient } from 'mongodb';
import { formatShotFile, makeShotPassword, upsertShotUser, SHOT_EMAIL, SHOT_FILE_DEFAULT } from '../src/users/shot-user';

(async () => {
  const file = process.env.LQ_SHOT_FILE || SHOT_FILE_DEFAULT;
  const reset = process.argv.includes('--reset');
  if (fs.existsSync(file) && !reset) {
    console.log(`login file already at ${file}: lq shot uses it (lq shot-user --reset gives the test account a new password)`);
    return;
  }
  const password = makeShotPassword();
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, formatShotFile(SHOT_EMAIL, password), { mode: 0o600 });
  const c = await MongoClient.connect((process.env.MONGODB_URI || process.env.MONGO_URI)!);
  try {
    const what = await upsertShotUser(c.db().collection('users') as any, await bcrypt.hash(password, 12));
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
    console.log(`test account ${what}; login saved to ${file} (readable by its owner only)`);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  } finally {
    await c.close();
  }
})().catch((e) => { console.error('shot-user failed:', e instanceof Error ? e.message : e); process.exit(1); });
