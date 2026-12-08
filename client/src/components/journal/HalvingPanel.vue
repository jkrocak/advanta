<template>
  <section class="card" data-testid="halving">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <div class="card-title !mb-1">Bitcoin halving cycle</div>
      <span class="pill text-amber-200 bg-amber-500/10 ring-amber-400/30" title="lquid trades stocks only. No strategy, account or order uses this.">Watch only · not traded</span>
    </div>
    <div v-if="err" class="muted text-sm">Could not load the halving tracker: {{ err }}</div>
    <div v-else-if="!h" class="muted text-sm">Loading…</div>
    <div v-else-if="!h.latest" class="muted text-sm">No estimate yet. The daily job makes the first one shortly after a restart.</div>
    <template v-else>
      <p class="muted mb-3 text-xs">Bitcoin's block reward halves every 210,000 blocks (about 4 years). The marks 500 days before and after each halving are watched as cycle reference points.</p>

      <!-- key dates and countdowns -->
      <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">Next halving · est.</div>
          <div class="text-base font-semibold tabular-nums">{{ longDate(h.latest.date) }}</div>
          <div class="text-xs muted tabular-nums">block 1,050,000 · {{ inDays(pos.daysToNext) }}</div>
        </div>
        <div class="rounded-xl border px-3 py-2" :class="pos.inWindowBefore ? 'border-[#3ED67A]/60 bg-[#3ED67A]/5' : 'border-lq-line/70 bg-lq-deep/40'">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">500 days before</div>
          <div class="text-base font-semibold tabular-nums">{{ longDate(h.latest.entryDate) }}</div>
          <div class="text-xs tabular-nums" :class="pos.inWindowBefore ? 'up' : 'muted'">{{ pos.inWindowBefore ? `inside the window · day ${-pos.daysToEntry + 1} of 500` : inDays(pos.daysToEntry) }}</div>
        </div>
        <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">500 days after</div>
          <div class="text-base font-semibold tabular-nums">{{ longDate(h.latest.exitDate) }}</div>
          <div class="text-xs muted tabular-nums">{{ inDays(pos.daysToExit) }}</div>
        </div>
        <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">In the cycle</div>
          <div class="text-base font-semibold tabular-nums">{{ pos.cyclePct == null ? '—' : pctTxt(pos.cyclePct) }}</div>
          <div class="text-xs muted tabular-nums">{{ int(pos.sinceLast) }} days since {{ shortDate(pos.last.date) }}</div>
        </div>
      </div>

      <!-- cycle bar: last halving -> next -->
      <div class="mt-3" aria-label="cycle progress">
        <div class="relative h-2 rounded-full bg-white/5 ring-1 ring-white/10">
          <div class="absolute inset-y-0 left-0 rounded-full bg-[#F5B841]/70" :style="{ width: `${(pos.cyclePct ?? 0) * 100}%` }" />
          <div class="absolute -top-1 h-4 w-0.5 bg-[#3ED67A]" :style="{ left: `${frac(h.latest.entryDate) * 100}%` }" title="500 days before the next halving" />
          <div class="absolute -top-1 h-4 w-0.5 bg-[#3ED67A]/60" :style="{ left: `${frac(pos.lastExit) * 100}%` }" title="500 days after the last halving" />
        </div>
        <div class="mt-1 flex justify-between text-[11px] muted tabular-nums"><span>Halving {{ pos.last.n }} · {{ pos.last.date }}</span><span>next ≈ {{ h.latest.date }}</span></div>
      </div>

      <!-- BTC chart with the marks -->
      <div class="mt-4">
        <div class="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] muted">
          <span>BTC-USD daily close, log scale</span>
          <span class="flex items-center gap-1"><i class="inline-block h-3 w-0.5 bg-[#F5B841]" /> halving</span>
          <span class="flex items-center gap-1"><i class="inline-block h-3 w-0.5 border-l border-dashed border-[#3ED67A]" /> −500 d</span>
          <span class="flex items-center gap-1"><i class="inline-block h-3 w-0.5 border-l border-dashed border-[#FF6B6B]" /> +500 d</span>
          <span>faded = estimated</span>
        </div>
        <div class="relative">
        <span v-for="g in grid" :key="'l' + g.v" class="pointer-events-none absolute left-1 -translate-y-full text-[10px] muted tabular-nums" :style="{ top: `${(g.y / H) * 100}%` }">{{ usd(g.v, 0) }}</span>
        <svg :viewBox="`0 0 ${W} ${H}`" class="h-56 w-full sm:h-64" preserveAspectRatio="none" role="img" aria-label="Bitcoin price with halving markers">
          <rect v-for="b in bands" :key="b.k" :x="b.x" y="0" :width="b.w" :height="H" fill="#3ED67A" :opacity="b.est ? 0.035 : 0.06" />
          <line v-for="g in grid" :key="g.v" x1="0" :x2="W" :y1="g.y" :y2="g.y" stroke="#C9D6CD" stroke-opacity="0.08" vector-effect="non-scaling-stroke" />
          <polyline :points="line" fill="none" stroke="#F5B841" stroke-width="1.5" vector-effect="non-scaling-stroke" />
          <g v-for="m in marks" :key="m.kind + m.d">
            <line :x1="m.x" :x2="m.x" y1="0" :y2="H" :stroke="m.color" :stroke-dasharray="m.kind === 'halving' ? '' : '4 4'" :stroke-opacity="m.est ? 0.45 : 0.9" stroke-width="1.2" vector-effect="non-scaling-stroke"><title>{{ m.label }} · {{ m.d }}</title></line>
          </g>
          <line :x1="xOf(h.today)" :x2="xOf(h.today)" y1="0" :y2="H" stroke="#ffffff" stroke-opacity="0.5" stroke-width="1" vector-effect="non-scaling-stroke"><title>today {{ h.today }}</title></line>
        </svg>
        </div>
        <div class="flex justify-between text-[11px] muted tabular-nums"><span>{{ x0 }}</span><span>{{ x1 }}</span></div>
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <!-- past cycles -->
        <div>
          <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">Past cycles</div>
          <div class="mb-1 text-[11px] text-amber-200">{{ h.past.informational }}</div>
          <!-- phone: one block per cycle -->
          <div class="space-y-2 sm:hidden">
            <div v-for="c in h.past.rows" :key="'m' + c.n" class="rounded-lg border border-lq-line/60 px-3 py-2 text-xs">
              <div class="flex justify-between"><b>Halving {{ c.n }} · {{ c.halving }}</b><span class="tabular-nums" :class="cls(c.entryToExit)">{{ c.entryToExit == null ? '—' : signed(c.entryToExit) }}</span></div>
              <div class="mt-1 grid grid-cols-3 gap-1 tabular-nums">
                <div><div class="muted">−500 d</div>{{ c.entry ? usd(c.entry.c, 0) : '—' }}<div class="muted text-[10px]">{{ c.entryDate }}</div></div>
                <div><div class="muted">halving</div>{{ c.atHalving ? usd(c.atHalving.c, 0) : '—' }}<div class="text-[10px]" :class="cls(c.entryToHalving)">{{ c.entryToHalving == null ? '' : signed(c.entryToHalving) }}</div></div>
                <div><div class="muted">+500 d</div>{{ c.exit ? usd(c.exit.c, 0) : '—' }}<div class="muted text-[10px]">{{ c.exitDate }}</div></div>
              </div>
              <div v-if="c.peak" class="mt-0.5 text-[10px] muted">peak in the window {{ usd(c.peak.c, 0) }} · {{ c.peak.d }}</div>
            </div>
          </div>
          <div class="hidden overflow-x-auto sm:block">
            <table class="tbl text-xs">
              <thead><tr><th>Halving</th><th class="text-right">−500 d</th><th class="text-right">At halving</th><th class="text-right">+500 d</th><th class="text-right">−500 → +500</th></tr></thead>
              <tbody>
                <tr v-for="c in h.past.rows" :key="c.n">
                  <td class="whitespace-nowrap">{{ c.n }} · {{ c.halving }}</td>
                  <td class="text-right tabular-nums">{{ c.entry ? usd(c.entry.c, 0) : '—' }}<div class="muted whitespace-nowrap">{{ c.entryDate }}</div></td>
                  <td class="text-right tabular-nums">{{ c.atHalving ? usd(c.atHalving.c, 0) : '—' }}<div class="muted" :class="cls(c.entryToHalving)">{{ c.entryToHalving == null ? '' : signed(c.entryToHalving) }}</div></td>
                  <td class="text-right tabular-nums">{{ c.exit ? usd(c.exit.c, 0) : '—' }}<div class="muted whitespace-nowrap">{{ c.exitDate }}</div></td>
                  <td class="text-right tabular-nums" :class="cls(c.entryToExit)">{{ c.entryToExit == null ? '—' : signed(c.entryToExit) }}<div v-if="c.peak" class="muted">peak {{ usd(c.peak.c, 0) }} · {{ c.peak.d }}</div></td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="mt-1 space-y-0.5 text-[11px] muted"><li v-for="c in h.past.rows.filter((x: any) => x.why)" :key="'w' + c.n">Cycle {{ c.n }}: {{ c.why }}</li></ul>
          <div class="mt-1 text-[11px] muted">Closes: {{ h.past.src }} ({{ h.past.dataFrom }} → {{ h.past.dataTo }}).</div>
        </div>
        <!-- estimate and verification -->
        <div class="space-y-3">
          <div>
            <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">How the estimate is made</div>
            <p class="text-xs">Block {{ int(h.latest.tipHeight) }} on {{ h.latest.estimatedOn }}; {{ int(h.latest.blocksLeft) }} blocks to go at {{ num(h.latest.avgBlockSec, 1) }} s a block (average of the last 2,016 blocks).
              <span class="muted">Source: {{ h.latest.src }}.<template v-if="h.latest.ref?.mempoolPeriodAvgSec"> mempool.space's current-period average: {{ num(h.latest.ref.mempoolPeriodAvgSec, 1) }} s.</template> Re-estimated daily; the date moves as blocks speed up or slow down.</span></p>
          </div>
          <div v-if="h.history.length">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">Estimate history</div>
            <table class="tbl text-xs"><thead><tr><th>Made</th><th class="text-right">Block</th><th class="text-right">Avg s</th><th class="text-right">Halving</th></tr></thead>
              <tbody><tr v-for="x in h.history.slice(0, 7)" :key="x.date"><td>{{ x.date }}</td><td class="text-right tabular-nums">{{ int(x.tipHeight) }}</td><td class="text-right tabular-nums">{{ num(x.avgBlockSec, 1) }}</td><td class="text-right tabular-nums">{{ x.halving }}</td></tr></tbody></table>
          </div>
          <div v-if="h.verified">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-lq-muted">Past halvings, checked on the chain</div>
            <ul class="text-xs space-y-0.5"><li v-for="v in h.verified.rows" :key="v.height" class="tabular-nums"><span :class="v.ok ? 'up' : 'down'">{{ v.ok ? '✓' : '✗' }}</span> block {{ int(v.height) }} · {{ v.utcDate }} UTC <span class="muted">({{ v.time.slice(11, 16) }})</span></li></ul>
            <div class="text-[11px] muted">via {{ h.verified.src }}</div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { lquidApi } from '../../api'
import { num, usd } from '../../format'

const h = ref<any>(null)
const err = ref('')
const W = 1000, H = 260
const pos = computed(() => h.value?.position ?? {})
const t = (d: string) => Date.parse(d + 'T00:00:00Z')
const series = computed<{ d: string; c: number }[]>(() => h.value?.btc?.series ?? [])
const x0 = computed(() => series.value[0]?.d ?? h.value?.today)
const x1 = computed(() => [h.value?.latest?.exitDate, h.value?.today].filter(Boolean).sort().pop())
const xOf = (d: string) => ((t(d) - t(x0.value)) / Math.max(1, t(x1.value) - t(x0.value))) * W
const range = computed(() => {
  const cs = series.value.map((b) => b.c).filter((c) => c > 0)
  return cs.length ? [Math.log10(Math.min(...cs)) - 0.05, Math.log10(Math.max(...cs)) + 0.05] : [0, 1]
})
const yOf = (c: number) => H - ((Math.log10(c) - range.value[0]) / (range.value[1] - range.value[0])) * H
const line = computed(() => series.value.filter((b) => b.c > 0).map((b) => `${xOf(b.d).toFixed(1)},${yOf(b.c).toFixed(1)}`).join(' '))
const grid = computed(() => [100, 1000, 10000, 100000].filter((v) => Math.log10(v) > range.value[0] && Math.log10(v) < range.value[1]).map((v) => ({ v, y: yOf(v) })))
const COLORS: Record<string, string> = { halving: '#F5B841', minus500: '#3ED67A', plus500: '#FF6B6B' }
const marks = computed(() => (h.value?.markers ?? []).filter((m: any) => m.d >= x0.value && m.d <= x1.value).map((m: any) => ({ ...m, x: xOf(m.d), color: COLORS[m.kind] })))
// shaded: each −500 d → halving stretch (markers come in threes per halving: halving, −500 d, +500 d)
const bands = computed(() => {
  const ms = h.value?.markers ?? []
  const out: { k: string; est: boolean; x: number; w: number }[] = []
  for (let i = 0; i + 1 < ms.length; i += 3) {
    const from = ms[i + 1].d > x0.value ? ms[i + 1].d : x0.value
    const to = ms[i].d < x1.value ? ms[i].d : x1.value
    if (to > from) out.push({ k: ms[i].d, est: !!ms[i].est, x: xOf(from), w: xOf(to) - xOf(from) })
  }
  return out
})
const frac = (d: string) => {
  const a = t(pos.value.last?.date), b = t(h.value?.latest?.date)
  return Math.min(1, Math.max(0, (t(d) - a) / Math.max(1, b - a)))
}
const longDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const shortDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const int = (n: number | null | undefined) => (n == null || !isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'))
const inDays = (n: number) => (n == null ? '' : n > 0 ? `in ${int(n)} days` : n === 0 ? 'today' : `${int(-n)} days ago`)
const pctTxt = (x: number) => `${(x * 100).toFixed(1)}%`
const signed = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}%`
const cls = (x: number | null) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'down' : '')

onMounted(async () => {
  try { h.value = (await lquidApi.halving()).data } catch (e: any) { err.value = e?.response?.status ? `HTTP ${e.response.status}` : e?.message ?? 'error' }
})
</script>
