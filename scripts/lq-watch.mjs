// lq-watch (Dec 21, 2026; Jeremy: "with Vue.js and PM2 we don't have to run regular checks, just let them do their thing"):
// live development for lquid.ai. Runs under pm2 as `lquid-client-watch`. Watches the live checkout's client (the folder
// ~/lquid-active points at), rebuilds on every save with Vite's watch mode (vite only, no type check: a few seconds) and
// publishes each finished build to /srv/lquid: new assets first, then version.json and index.html last, so a page never
// loads half a build. Open pages notice the new entry bundle within ~10 s and reload when idle (LiveView checkVersion).
// If ~/lquid-active is pointed elsewhere (lq use), this exits and pm2 starts it again on the new checkout.
// Client only: the API (pm2 advanta-api) is untouched; API changes still go through `scripts/lq api`.
// Old asset files stay in /srv/lquid until the next `lq client` / `lq deploy` (rsync --delete) clears them.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ACTIVE = '/home/dev/lquid-active', SRV = '/srv/lquid'
const root = fs.realpathSync(ACTIVE), client = path.join(root, 'client'), out = path.join(client, 'dist-live')
const log = (...a) => console.log(new Date().toISOString(), ...a)
log('watching', client, '->', SRV)

const vite = spawn('npx', ['vite', 'build', '--watch', '--outDir', out, '--emptyOutDir', 'false', '--logLevel', 'info'], { cwd: client, stdio: ['ignore', 'pipe', 'pipe'] })
let busy = false, again = false
function publish() {
  if (busy) { again = true; return }
  busy = true
  try {
    if (!fs.existsSync(path.join(out, 'index.html'))) return
    execFileSync('rsync', ['-a', '--exclude', 'index.html', '--exclude', 'version.json', `${out}/`, `${SRV}/`])
    execFileSync('rsync', ['-a', path.join(out, 'version.json'), path.join(out, 'index.html'), `${SRV}/`])
    log('published', fs.readFileSync(path.join(out, 'version.json'), 'utf8').trim())
  } catch (e) { log('publish failed:', String(e?.message ?? e).slice(0, 300)) }
  finally { busy = false; if (again) { again = false; setTimeout(publish, 200) } }
}
const onOut = (buf) => {
  const s = buf.toString()
  process.stdout.write(s)
  if (/built in \d/.test(s)) publish() // one line per finished (re)build
}
vite.stdout.on('data', onOut)
vite.stderr.on('data', (b) => process.stderr.write(b))
vite.on('exit', (code) => { log('vite exited', code); process.exit(code ?? 1) })

// the live pointer moved (lq use): start again on the new checkout
setInterval(() => { try { if (fs.realpathSync(ACTIVE) !== root) { log('live checkout changed: restarting'); vite.kill(); process.exit(0) } } catch {} }, 10_000)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { vite.kill(); process.exit(0) })
