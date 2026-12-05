// Dev-only smoke look: headless Chromium on the real built client files (LQ_ROOT, default /srv/lquid) with /api forwarded
// to the local API (LQ_API, default http://127.0.0.1:3010). Prints console errors and writes screenshots to LQ_OUT.
// Without credentials it loads the login page (proves the bundle boots). With LQ_EMAIL and LQ_PW in the environment
// (never stored in the repo) it signs in and shows the live floor. Run through `scripts/lq shot [sizes] [waitMs]`.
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

const authed = !!(process.env.LQ_EMAIL && process.env.LQ_PW)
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
  let view = 'login page'
  if (authed) {
    await pg.fill('input[type=email]', process.env.LQ_EMAIL); await pg.fill('input[type=password]', process.env.LQ_PW); await pg.click('button[type=submit]'); await pg.waitForTimeout(2000)
    await pg.goto('https://lquid.ai/', { timeout: 120000 })
    try { await pg.waitForSelector('.lf-wc, .lf-tc, .tf-tag', { timeout: 90000 }); view = 'live floor' } catch { errs.push('no floor cards after login') }
    await pg.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' })
    await pg.waitForTimeout(+waitArg)
  }
  const info = await pg.evaluate(() => ({ canvas: !!document.querySelector('canvas'), tags: document.querySelectorAll('.tf-tag').length, buys: document.querySelectorAll('[data-testid=live-waiting] .lf-wc').length, trades: document.querySelectorAll('[data-testid=live-trades] .lf-tc').length }))
  const shot = path.join(OUT, `${name}.png`)
  await pg.screenshot({ path: shot, timeout: 120000 })
  console.log(name, view, JSON.stringify(info), 'console errors:', errs.length, errs.slice(0, 4), shot)
  if (errs.length) bad++
  await ctx.close()
}
await b.close()
process.exit(bad ? 1 : 0)
