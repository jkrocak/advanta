// Dev-only smoke look: headless Chromium on the real built client files (LQ_ROOT, default /srv/lquid) with /api forwarded
// to the local API (LQ_API, default http://127.0.0.1:3010). Prints console errors and writes screenshots to LQ_OUT.
// It signs in with the screenshot test account from the login file LQ_SHOT_FILE (default /home/dev/lquid-shot.env, made by
// `scripts/lq shot-user`; LQ_EMAIL and LQ_PW in the environment win) and shows the live floor and the Strategies sheet.
// Without a login it says so and loads the login page (proves the bundle boots). The login is never printed.
// Run through `scripts/lq shot [sizes] [waitMs]`.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(path.join(process.env.PW_TOOLS || '/home/dev/AlignWave', 'x.js'))
const { chromium } = require('playwright')

const ROOT = path.resolve(process.env.LQ_ROOT || '/srv/lquid')
const API = process.env.LQ_API || 'http://127.0.0.1:3010'
const OUT = path.resolve(process.env.LQ_OUT || '/tmp/lq-shots')
const [sizesArg = 'tv,phone', waitArg = '8000'] = process.argv.slice(2)
const SIZES = { tv: [1920, 1080, false], tabL: [1180, 820, true], phone: [390, 844, true] }
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' }
if (!fs.existsSync(path.join(ROOT, 'index.html'))) { console.error('missing index.html in', ROOT); process.exit(2) }
fs.mkdirSync(OUT, { recursive: true })

async function route(r) {
  const req = r.request(), url = new URL(req.url())
  if (url.pathname.startsWith('/api/')) {
    const h = {}; for (const [k, v] of Object.entries(await req.allHeaders())) if (['authorization', 'content-type'].includes(k.toLowerCase())) h[k] = v
    try {
      const res = await fetch(API + url.pathname + url.search, { method: req.method(), headers: h, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() })
      return r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': res.headers.get('content-type') || 'application/json' } })
    } catch (e) { return r.fulfill({ status: 502, body: String(e) }) }
  }
  let f = path.join(ROOT, url.pathname.replace(/^\/+/, ''))
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html')
  return r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } })
}

// the login: environment first, then the login file (LQ_EMAIL / LQ_PW lines; `export`, quotes and comments allowed)
const SHOT_FILE = process.env.LQ_SHOT_FILE || '/home/dev/lquid-shot.env'
let EMAIL = process.env.LQ_EMAIL, PW = process.env.LQ_PW
if (!(EMAIL && PW) && fs.existsSync(SHOT_FILE)) {
  const kv = {}
  for (const line of fs.readFileSync(SHOT_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m) kv[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  EMAIL = EMAIL || kv.LQ_EMAIL; PW = PW || kv.LQ_PW
  if (!(EMAIL && PW)) console.log(`login file ${SHOT_FILE} has no LQ_EMAIL and LQ_PW: login-page check only`)
} else if (!(EMAIL && PW)) console.log(`no login file at ${SHOT_FILE} (make one with: scripts/lq shot-user): login-page check only`)
const authed = !!(EMAIL && PW)

async function settle(pg) {
  await pg.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' })
  await pg.waitForTimeout(+waitArg)
}
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let bad = 0
for (const name of sizesArg.split(',')) {
  const [w, h, mob] = SIZES[name] || []; if (!w) continue
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 })
  await ctx.route('https://lquid.ai/**', route)
  const pg = await ctx.newPage(), errs = []
  pg.on('pageerror', (e) => errs.push(String(e)))
  pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await pg.goto('https://lquid.ai/login', { timeout: 120000 }); await pg.waitForTimeout(800)
  const report = async (view, file) => {
    const info = await pg.evaluate(() => ({ canvas: !!document.querySelector('canvas'), tags: document.querySelectorAll('.tf-tag').length, buys: document.querySelectorAll('[data-testid=live-waiting] .lf-wc').length, trades: document.querySelectorAll('[data-testid=live-trades] .lf-tc').length, strategies: !!document.querySelector('[data-testid=strategies]') }))
    const shot = path.join(OUT, file)
    await pg.screenshot({ path: shot, timeout: 120000 })
    console.log(name, view, JSON.stringify(info), 'console errors:', errs.length, errs.slice(0, 4), shot)
    if (errs.length) bad++
    errs.length = 0
  }
  if (!authed) { await report('login page', `${name}.png`) } else {
    await pg.fill('input[type=email]', EMAIL); await pg.fill('input[type=password]', PW); await pg.click('button[type=submit]')
    try { await pg.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }) } catch {
      errs.push('sign-in failed: still on the login page (check the login file, or run scripts/lq shot-user --reset)')
      await report('login page (sign-in failed)', `${name}.png`); await ctx.close(); continue
    }
    await pg.goto('https://lquid.ai/', { timeout: 120000 })
    let view = 'live floor'
    try { await pg.waitForSelector('.lf-wc, .lf-tc, .tf-tag', { state: 'attached', timeout: 90000 }) } catch { errs.push('no floor cards after login'); view = 'floor (not loaded)' }
    await settle(pg)
    await report(view, `${name}.png`)
    await pg.goto('https://lquid.ai/?panel=strategies', { timeout: 120000 })
    view = 'strategies sheet'
    try { await pg.waitForSelector('[data-testid=strategies] [data-testid=sd-kpis]', { timeout: 90000 }) } catch { errs.push('no Strategies sheet after login'); view = 'strategies sheet (not loaded)' }
    await settle(pg)
    await report(view, `${name}-strategies.png`)
  }
  await ctx.close()
}
await b.close()
process.exit(bad ? 1 : 0)
