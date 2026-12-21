// lq-watch (Dec 21, 2026; Jeremy: "with Vue.js and PM2 we don't have to run regular checks, just let them do their thing"):
// live development for lquid.ai. Runs under pm2 as `lquid-client-watch`. Watches the live checkout's client (the folder
// ~/lquid-active points at): on a save it runs a FULL `vite build` (no type check; about 20-25 s) into client/dist-live
// and publishes it to /srv/lquid: new assets first, then version.json and index.html last, so a page never loads half a
// build. Open pages notice the new entry bundle within ~10 s and reload when idle (LiveView checkVersion).
// Full builds, not `vite build --watch`: Vite's watch rebuilds lose the floor worker's file (the worker URL became "/",
// the server answered with index.html and the floor fell back to drawing on the page; seen Dec 21).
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

let building = false, again = false, timer = null
function build(reason) {
  if (building) { again = true; return }
  building = true
  const t0 = Date.now()
  log('build:', reason)
  const p = spawn('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', 'true', '--logLevel', 'warn'], { cwd: client, stdio: ['ignore', 'inherit', 'inherit'] })
  p.on('exit', (code) => {
    if (code === 0) publish(Date.now() - t0)
    else log('build failed (exit', code + '): the site keeps the last good build')
    building = false
    if (again) { again = false; build('changes during the last build') }
  })
}
function publish(ms) {
  try {
    execFileSync('rsync', ['-a', '--exclude', 'index.html', '--exclude', 'version.json', `${out}/`, `${SRV}/`])
    execFileSync('rsync', ['-a', path.join(out, 'version.json'), path.join(out, 'index.html'), `${SRV}/`])
    log(`published in ${Math.round(ms / 1000)} s`, fs.readFileSync(path.join(out, 'version.json'), 'utf8').trim())
  } catch (e) { log('publish failed:', String(e?.message ?? e).slice(0, 300)) }
}
// a burst of saves is one build (400 ms quiet)
const kick = (f) => { clearTimeout(timer); timer = setTimeout(() => build(f || 'change'), 400) }
for (const p of ['src', 'public', 'index.html', 'vite.config.ts']) {
  const full = path.join(client, p)
  if (!fs.existsSync(full)) continue
  fs.watch(full, { recursive: fs.statSync(full).isDirectory() }, (_e, f) => { if (f && /(^|\/)\.|~$|\.swp$/.test(f)) return; kick(f ? `${p}/${f}` : p) })
}
build('start')

// the live pointer moved (lq use): start again on the new checkout
setInterval(() => { try { if (fs.realpathSync(ACTIVE) !== root) { log('live checkout changed: restarting'); process.exit(0) } } catch {} }, 10_000)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0))
