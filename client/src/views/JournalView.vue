<template>
  <div class="space-y-5" data-testid="journal">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 class="text-xl font-semibold tracking-tight">Market journal</h1>
        <p class="muted text-sm">A daily record of the market around lquid: indices, VIX, rates, the dollar, sectors, AI names, crypto, the crypto Fear &amp; Greed index and the Bitcoin halving cycle. Record only; nothing here trades.</p>
      </div>
      <div v-if="data" class="muted text-xs tabular-nums">{{ data.count }} days · {{ data.first }} → {{ data.last }}</div>
    </div>

    <MarketTabs />
    <PageGuide id="journal" />
    <div v-if="err" class="card text-sm"><span class="down">Could not load the journal:</span> <span class="muted">{{ err }}</span></div>
    <div v-else-if="!data" class="card muted text-sm">Loading the journal…</div>
    <template v-else-if="!data.count">
      <div class="card muted text-sm">No entries yet. The first snapshot is taken after the close (5:30 PM ET), and history is backfilled once.</div>
    </template>
    <template v-else>
      <!-- latest day -->
      <section v-if="latest" class="card" data-testid="journal-latest">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <div class="card-title !mb-1">Latest · {{ dayLabel(latest.date) }}</div>
          <div class="flex flex-wrap gap-1.5">
            <span v-if="!latest.equityOpen" class="pill text-lq-muted bg-white/5 ring-white/10">US market closed · last close carried</span>
            <span v-if="latest.backfilled" class="pill text-lq-muted bg-white/5 ring-white/10">backfilled</span>
          </div>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div v-for="id in KEY" :key="id" class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
            <div class="text-[11px] uppercase tracking-wider text-lq-muted">{{ labelOf(id) }}</div>
            <div class="text-base font-semibold tabular-nums">{{ fmtV(id, latest.m?.[id]) }}</div>
            <div class="text-xs tabular-nums" :class="cls(latest.m?.[id]?.chg)">
              {{ chgText(latest.m?.[id]) }}
            </div>
          </div>
          <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
            <div class="text-[11px] uppercase tracking-wider text-lq-muted">Crypto F&amp;G</div>
            <div class="text-base font-semibold tabular-nums">{{ latest.fng?.v ?? '—' }}</div>
            <div class="text-xs" :class="fngCls(latest.fng?.v)">{{ latest.fng?.label || latest.fng?.why || '' }}</div>
          </div>
        </div>
      </section>

      <HalvingPanel />

      <div class="grid gap-5 lg:grid-cols-3">
        <!-- trend -->
        <section class="card lg:col-span-1" data-testid="journal-trend">
          <div class="card-title">Trend · last {{ trendDays }} days</div>
          <div v-for="t in trends" :key="t.key" class="mb-3 last:mb-0">
            <div class="flex items-baseline justify-between text-xs">
              <span class="muted uppercase tracking-wider">{{ t.label }}</span>
              <span class="tabular-nums">{{ t.last }}</span>
            </div>
            <svg :viewBox="`0 0 ${W} ${H}`" class="mt-1 h-12 w-full" preserveAspectRatio="none" aria-hidden="true">
              <polyline :points="t.pts" fill="none" stroke="#3ED67A" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
            </svg>
            <div class="flex justify-between text-[11px] muted tabular-nums"><span>low {{ t.lo }}</span><span>high {{ t.hi }}</span></div>
          </div>
        </section>

        <!-- extremes -->
        <section class="card lg:col-span-2" data-testid="journal-extremes">
          <div class="card-title">Extremes so far · {{ data.first }} → {{ data.last }}</div>
          <div class="grid gap-x-6 sm:grid-cols-2">
            <button v-for="x in data.extremes" :key="x.id" class="flex items-baseline justify-between gap-3 border-b border-lq-line/60 py-1.5 text-left text-sm hover:bg-white/5" @click="x.d && openDay(x.d)">
              <span class="muted">{{ x.label }}</span>
              <span class="whitespace-nowrap tabular-nums"><b :class="extCls(x)">{{ fmtExt(x) }}</b> <span class="muted text-xs">{{ x.d ?? '—' }}</span></span>
            </button>
          </div>
        </section>
      </div>

      <!-- timeline -->
      <section class="card !p-0" data-testid="journal-timeline">
        <div class="card-title px-5 pt-5">Timeline · newest first</div>
        <div class="hidden grid-cols-[9.5rem_repeat(7,minmax(0,1fr))] gap-2 border-b border-lq-line px-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-lq-muted md:grid">
          <span>Date</span><span>S&amp;P 500</span><span>Nasdaq-100</span><span>VIX</span><span>10y</span><span>NVDA</span><span>BTC</span><span>F&amp;G</span>
        </div>
        <div v-for="d in days" :id="`j-${d.date}`" :key="d.date" class="border-b border-lq-line/60 last:border-0">
          <button class="grid w-full grid-cols-3 gap-x-2 gap-y-0.5 px-5 py-2 text-left text-sm hover:bg-white/5 md:grid-cols-[9.5rem_repeat(7,minmax(0,1fr))]" :class="open === d.date ? 'bg-white/5' : ''" @click="toggle(d.date)">
            <span class="col-span-3 flex items-center gap-1.5 md:col-span-1">
              <span class="whitespace-nowrap tabular-nums font-semibold">{{ d.date }}</span>
              <span class="muted text-xs">{{ wd(d.date) }}</span>
              <span v-if="d.hasNarrative" class="pill text-lq-soft bg-white/5 ring-white/10 !px-1.5" title="Narrative written">✎</span>
              <span v-for="t in d.tags || []" :key="t" class="pill whitespace-nowrap text-amber-200 bg-amber-500/10 ring-amber-400/30 !px-1.5 text-[10px]" :title="`Bitcoin ${t}`">₿ {{ t }}</span>
            </span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">SPX </span><span :class="cls(live(d.m?.SPX)?.chg)">{{ d.equityOpen ? chgText(d.m?.SPX) : 'closed' }}</span></span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">NDX </span><span :class="cls(live(d.m?.NDX)?.chg)">{{ d.equityOpen ? chgText(d.m?.NDX) : '' }}</span></span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">VIX </span>{{ d.equityOpen ? fmtV('VIX', d.m?.VIX) : '' }}</span>
            <span class="tabular-nums hidden md:inline">{{ d.equityOpen ? fmtV('TNX', d.m?.TNX) : '' }}</span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">NVDA </span><span :class="cls(live(d.m?.NVDA)?.chg)">{{ d.equityOpen ? chgText(d.m?.NVDA) : '' }}</span></span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">BTC </span>{{ fmtV('BTC', d.m?.BTC) }} <span class="text-xs" :class="cls(d.m?.BTC?.chg)">{{ chgText(d.m?.BTC) }}</span></span>
            <span class="tabular-nums"><span class="md:hidden muted text-xs">F&amp;G </span><span :class="fngCls(d.fng?.v)">{{ d.fng?.v ?? '—' }}</span> <span class="muted text-xs hidden lg:inline">{{ d.fng?.label }}</span></span>
          </button>
          <div v-if="open === d.date" class="space-y-4 bg-lq-deep/40 px-5 py-4 text-sm" data-testid="journal-day">
            <div v-if="!detail" class="muted">Loading…</div>
            <template v-else>
              <div v-if="detail.narrative?.html" class="journal-md" v-html="detail.narrative.html" />
              <div v-else class="muted text-xs">No narrative for this day yet (docs/market-journal/{{ d.date }}.md).</div>
              <div v-if="detail.halving" class="text-xs" data-testid="journal-halving"><span class="muted">Bitcoin cycle (watch only):</span> {{ detail.halving.sinceLast }} days since halving {{ detail.halving.last?.n }}, next ≈ {{ detail.halving.next?.date }} ({{ detail.halving.daysToNext }} days; −500 d {{ detail.halving.next?.entryDate }}, +500 d {{ detail.halving.next?.exitDate }}){{ detail.halving.inWindowBefore ? ' · inside the 500 days before' : '' }}</div>
              <div class="grid gap-4 lg:grid-cols-2">
                <div v-for="g in GROUPS" :key="g.id">
                  <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">{{ g.label }}</div>
                  <table class="tbl">
                    <tbody>
                      <tr v-for="s in symsOf(g.id)" :key="s.id">
                        <td class="w-28">{{ s.label }}</td>
                        <td class="text-right">{{ fmtV(s.id, detail.m?.[s.id]) }}</td>
                        <td class="text-right" :class="cls(live(detail.m?.[s.id])?.chg)">{{ chgText(detail.m?.[s.id]) }}</td>
                        <td class="muted text-xs">{{ note(detail.m?.[s.id]) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div>
                  <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">Crypto Fear &amp; Greed</div>
                  <div class="mt-1"><b :class="fngCls(detail.fng?.v)">{{ detail.fng?.v ?? '—' }}</b> {{ detail.fng?.label || '' }} <span class="muted text-xs">{{ detail.fng?.why || detail.fng?.src }}</span></div>
                </div>
              </div>
              <div>
                <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">Headlines</div>
                <ul v-if="detail.headlines?.items?.length" class="mt-1 space-y-1">
                  <li v-for="(h, i) in detail.headlines.items" :key="i" class="leading-snug">
                    <a v-if="safeUrl(h.url)" :href="h.url" target="_blank" rel="noopener noreferrer nofollow" class="hover:text-lq-soft">{{ unent(h.title) }}</a>
                    <span v-else>{{ unent(h.title) }}</span>
                    <span class="muted text-xs"> · {{ h.publisher }}<template v-if="h.symbol && h.symbol !== 'MARKET'"> · {{ h.symbol }}</template></span>
                  </li>
                </ul>
                <div v-else class="muted text-xs">{{ detail.headlines?.why || 'none' }}</div>
              </div>
              <div>
                <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted"><span class="normal-case">lquid</span> that day</div>
                <div v-if="detail.lquid?.why" class="muted text-xs">{{ detail.lquid.why }}</div>
                <div v-else class="mt-1 space-y-1">
                  <div>Portfolio equity <b class="tabular-nums">{{ usd(detail.lquid?.equityNow?.v ?? detail.lquid?.equity?.v) }}</b> <span class="muted text-xs">{{ detail.lquid?.equityNow ? 'at the latest marks' : detail.lquid?.equity ? `nightly ${detail.lquid.equity.asOf}` : '' }}</span></div>
                  <div class="text-xs"><span class="muted">Signals:</span> {{ list(detail.lquid?.signals, (s) => `${s.symbol} (${s.strategy}, ${s.status})`) }}</div>
                  <div class="text-xs"><span class="muted">Fills:</span> {{ list(detail.lquid?.fills, (s) => `${s.symbol} ${s.shares} @ ${num(s.price)} (${s.strategy})`) }}</div>
                  <div class="text-xs"><span class="muted">Exits:</span> {{ list(detail.lquid?.exits, (s) => `${s.symbol} ${usd(s.pnl)} (${s.strategy}, ${s.reason})`) }}</div>
                  <table v-if="detail.lquid?.sleeves?.length" class="tbl mt-2">
                    <thead><tr><th>Strategy</th><th class="text-right">Value</th><th class="text-right">P&amp;L</th><th class="text-right">Open</th></tr></thead>
                    <tbody><tr v-for="s in detail.lquid.sleeves" :key="s.id"><td>{{ s.short || s.id }}</td><td class="text-right">{{ usd(s.value, 0) }}</td><td class="text-right" :class="cls(s.pnl)">{{ usd(s.pnl) }}</td><td class="text-right">{{ s.open }}</td></tr></tbody>
                  </table>
                  <div v-else-if="detail.lquid?.sleevesWhy" class="muted text-xs">{{ detail.lquid.sleevesWhy }}</div>
                </div>
              </div>
              <div class="muted text-[11px]">{{ detail.backfilled ? 'Backfilled from history' : 'Snapshot' }} · {{ detail.version }} · taken {{ detail.takenAt ? new Date(detail.takenAt).toLocaleString() : '—' }}</div>
            </template>
          </div>
        </div>
        <div class="flex justify-center p-4">
          <button v-if="more" class="btn btn-ghost text-sm" :disabled="loadingMore" @click="loadOlder">{{ loadingMore ? 'Loading…' : 'Older days' }}</button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import PageGuide from '../components/ui/PageGuide.vue'
import MarketTabs from '../components/layout/MarketTabs.vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import HalvingPanel from '../components/journal/HalvingPanel.vue'
import { num, usd } from '../format'

const KEY = ['SPX', 'NDX', 'DJI', 'RUT', 'VIX', 'TNX', 'DXY', 'NVDA', 'SMH', 'BTC', 'ETH']
const GROUPS = [
  { id: 'index', label: 'Indices' }, { id: 'vol', label: 'Volatility' }, { id: 'rates', label: 'Rates' }, { id: 'fx', label: 'Dollar' },
  { id: 'ai', label: 'AI and chips' }, { id: 'crypto', label: 'Crypto' }, { id: 'sector', label: 'Sectors (SPDR)' },
]
const W = 300, H = 48
const data = ref<any>(null)
const err = ref('')
const days = ref<any[]>([])
const more = ref(true)
const loadingMore = ref(false)
const open = ref<string | null>(null)
const detail = ref<any>(null)

const latest = computed(() => days.value[0] ?? null)
const symsOf = (g: string) => (data.value?.symbols ?? []).filter((s: any) => s.group === g)
const labelOf = (id: string) => ({ TNX: '10y yield', DXY: 'Dollar (DXY)', BTC: 'Bitcoin', ETH: 'Ether' } as Record<string, string>)[id] ?? (data.value?.symbols ?? []).find((s: any) => s.id === id)?.label ?? id
const live = (f: any) => (f && !f.closed ? f : null)
const cls = (x: number | null | undefined) => (x == null || !isFinite(x) || x === 0 ? '' : x > 0 ? 'up' : 'down')
const fngCls = (v: number | null | undefined) => (v == null ? '' : v <= 25 ? 'down' : v >= 75 ? 'up' : '')
// feed titles arrive with HTML entities (&#x2019; &amp; ...): decode to plain text (shown via {{ }}, never as HTML)
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const unent = (t: string) => String(t ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m }
  return NAMED[e.toLowerCase()] ?? m
})
const wd = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const list = (xs: any[] | undefined, f: (x: any) => string) => (xs?.length ? xs.map(f).join(', ') : 'none')
const safeUrl = (u: any) => typeof u === 'string' && /^https?:\/\//.test(u)

function fmtNum(id: string, v: number | null | undefined) {
  if (v == null || !isFinite(v)) return '—'
  if (id === 'TNX') return `${v.toFixed(2)}%`
  if (id === 'BTC' || id === 'ETH') return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 0 })
  if (['SPX', 'NDX', 'DJI', 'RUT'].includes(id)) return v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
  return v.toFixed(2)
}
const fmtV = (id: string, f: any) => fmtNum(id, f?.v)
function chgText(f: any) {
  if (!f || f.v == null) return f?.why ? 'n/a' : '—'
  if (f.closed) return 'closed'
  if (f.chg == null) return '—'
  return `${f.chg > 0 ? '+' : ''}${(f.chg * 100).toFixed(2)}%${f.partial ? ' (so far)' : ''}`
}
function note(f: any) {
  if (!f) return ''
  if (f.v == null) return f.why ?? ''
  if (f.closed) return `last close ${f.asOf}`
  if (f.partial) return 'day still running'
  return ''
}
function fmtExt(x: any) {
  if (x.v == null) return '—'
  if (/_up$|_dn$/.test(x.id)) return `${x.v > 0 ? '+' : ''}${(x.v * 100).toFixed(2)}%`
  if (x.id.startsWith('fng')) return String(x.v)
  const id = x.id.split('_')[0].toUpperCase()
  return fmtNum(id === 'NVDA' ? 'NVDA' : id, x.v)
}
const extCls = (x: any) => (/_up$|_dn$/.test(x.id) ? cls(x.v) : x.id.startsWith('fng') ? fngCls(x.v) : '')

const trendDays = computed(() => Math.min(365, data.value?.trend?.length ?? 0))
const trends = computed(() => {
  const t = (data.value?.trend ?? []).slice(-365)
  const mk = (key: string, label: string, fmt: (v: number) => string) => {
    const pts = t.map((x: any) => x[key]).map((v: any, i: number) => [i, v]).filter(([, v]: any) => v != null && isFinite(v))
    if (pts.length < 2) return { key, label, pts: '', lo: '—', hi: '—', last: '—' }
    const vs = pts.map((p: any) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1, n = t.length - 1 || 1
    return { key, label, lo: fmt(lo), hi: fmt(hi), last: fmt(vs[vs.length - 1]), pts: pts.map(([i, v]: any) => `${((i / n) * W).toFixed(1)},${(2 + (H - 4) * (1 - (v - lo) / span)).toFixed(1)}`).join(' ') }
  }
  return [mk('spx', 'S&P 500', (v) => fmtNum('SPX', v)), mk('btc', 'Bitcoin', (v) => fmtNum('BTC', v)), mk('fng', 'Crypto Fear & Greed', (v) => String(Math.round(v))), mk('vix', 'VIX', (v) => v.toFixed(1))]
})

async function load() {
  try {
    const r = await lquidApi.journal(60)
    data.value = r.data
    days.value = r.data.days ?? []
    more.value = days.value.length >= 60
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || 'error'
  }
}
async function loadOlder() {
  const last = days.value[days.value.length - 1]?.date
  if (!last) return
  loadingMore.value = true
  try {
    const r = await lquidApi.journal(60, last)
    days.value = [...days.value, ...(r.data.days ?? [])]
    more.value = (r.data.days ?? []).length >= 60
  } finally {
    loadingMore.value = false
  }
}
async function toggle(d: string) {
  if (open.value === d) { open.value = null; return }
  open.value = d
  detail.value = null
  try { detail.value = (await lquidApi.journalDay(d)).data } catch { detail.value = { narrative: null, headlines: { why: 'could not load this day' }, lquid: { why: '' } } }
}
async function openDay(d: string) {
  while (!days.value.some((x) => x.date === d) && more.value) await loadOlder()
  await toggle(d)
  await nextTick()
  document.getElementById(`j-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
onMounted(load)
</script>

<style scoped>
.journal-md :deep(h2) { font-size: 1rem; font-weight: 600; margin: 0.25rem 0 0.4rem; }
.journal-md :deep(h3), .journal-md :deep(h4) { font-size: 0.875rem; font-weight: 600; margin: 0.6rem 0 0.3rem; color: #c9d6cd; }
.journal-md :deep(p) { margin: 0.35rem 0; color: #c9d6cd; line-height: 1.5; }
.journal-md :deep(ul), .journal-md :deep(ol) { margin: 0.35rem 0 0.35rem 1.1rem; color: #c9d6cd; }
.journal-md :deep(ul) { list-style: disc; }
.journal-md :deep(ol) { list-style: decimal; }
.journal-md :deep(blockquote) { border-left: 2px solid #1c3324; padding-left: 0.6rem; color: #8fa396; margin: 0.4rem 0; }
.journal-md :deep(a) { color: #3ed67a; }
.journal-md :deep(code) { font-size: 0.8em; background: rgba(255, 255, 255, 0.05); padding: 0 0.25rem; border-radius: 0.25rem; }
</style>
