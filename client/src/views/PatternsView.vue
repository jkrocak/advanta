<template>
  <div class="mx-auto max-w-6xl space-y-4" data-testid="patterns">
    <div class="flex flex-wrap items-baseline gap-3">
      <h1 class="text-2xl font-semibold">Patterns</h1>
      <span class="rounded-full bg-white/5 px-2.5 py-0.5 text-xs text-lq-soft ring-1 ring-lq-line">research · not trading</span>
      <label v-if="runs.length > 1" class="ml-auto text-xs muted">Scan
        <select v-model="date" class="pt-select" data-testid="pt-run" @change="load">
          <option v-for="r in runs" :key="r" :value="r">{{ day(r) }}</option>
        </select>
      </label>
    </div>

    <MarketTabs />
    <PageGuide id="patterns">
      <template #art><StrategyArt :spec="profileArt" /></template>
    </PageGuide>
    <div v-if="err" class="card muted">{{ err }}</div>
    <div v-else-if="!s" class="card muted">Loading…</div>
    <template v-else>
      <p class="text-sm muted max-w-3xl">
        Where each stock sits against its own volume profile on monthly, weekly and daily bars, read with fixed rules
        ({{ s.version }}). Only bars up to each date are used and nothing about what happened next is computed, so this
        describes shapes; it does not test them. Strategies built from these shapes are judged by forward paper trading.
      </p>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="pt-k"><span>As of</span><b>{{ day(s.asOf.daily) }}</b><small class="muted">week {{ day(s.asOf.week) }} · month {{ s.asOf.month }}</small></div>
        <div class="pt-k"><span>Stocks read</span><b>{{ s.stocks }}</b><small class="muted">LQUID universe</small></div>
        <div class="pt-k"><span>Windows</span><b>{{ s.windows.M }} / {{ s.windows.W }} / {{ s.windows.D }}</b><small class="muted">monthly / weekly / daily bars, as on the floor cards</small></div>
        <div class="pt-k"><span>Timeframes lined up today</span><b>{{ alignedToday }}</b><small class="muted">all three lean the same way</small></div>
      </div>

      <section v-if="notes" class="card space-y-2" data-testid="pt-notes">
        <h2 class="card-title">Review notes</h2>
        <div class="pt-notes">{{ notes }}</div>
      </section>

      <!-- multi-timeframe alignment -->
      <section class="card space-y-3" data-testid="pt-align">
        <h2 class="card-title">Monthly · weekly · daily, lined up today</h2>
        <p class="text-xs muted">Each state has a lean: the direction a strategy built on it would test forward. The lean is a hypothesis, not a result. "Aligned" means all three timeframes lean the same way; "conflict" means at least one leans the other way.</p>
        <div v-for="g in ALIGN_GROUPS" :key="g.k" class="pt-arow">
          <div class="pt-aname"><span class="pt-dot" :class="g.tone" />{{ g.label }}</div>
          <div class="pt-acount tabular-nums">{{ (byAlign[g.k] || []).length }}<small class="muted"> today · {{ histPct(g.k) }} of history</small></div>
          <div class="pt-chips">
            <router-link v-for="sym in (byAlign[g.k] || []).slice(0, 24)" :key="sym" :to="'/stocks/' + sym" class="pt-sym" :title="trio(sym)">{{ sym }}</router-link>
            <span v-if="(byAlign[g.k] || []).length > 24" class="text-xs muted">+{{ (byAlign[g.k] || []).length - 24 }} more in the table</span>
          </div>
        </div>
      </section>

      <!-- shapes -->
      <h2 class="pt-h2">The shapes</h2>
      <p class="text-xs muted -mt-2">The big chart is a composite: the median of up to 1,500 real windows in that state, from every stock in the universe, scaled to the window (bottom = the window's low, top = its high). The small charts are real stocks in that state today.</p>
      <div class="grid gap-4 lg:grid-cols-2">
        <article v-for="f in FAMILIES" :key="f.name" class="card space-y-3" :data-testid="'pt-fam-' + f.keys[0]">
          <div class="flex flex-wrap items-center gap-2">
            <b class="text-base">{{ f.name }}</b>
            <div class="ml-auto flex gap-1">
              <button v-for="k in f.keys" :key="k" type="button" class="pt-tab" :class="{ on: pick[f.name] === k }" @click="pick[f.name] = k">{{ SIDE[s.labels[k].side] }}</button>
            </div>
            <div class="flex gap-1">
              <button v-for="t in TFS" :key="t" type="button" class="pt-tab" :class="{ on: tfPick[f.name] === t }" @click="tfPick[f.name] = t">{{ TF_LABEL[t] }}</button>
            </div>
          </div>
          <template v-for="lab in [pick[f.name]]" :key="lab">
            <template v-for="tf in [tfPick[f.name]]" :key="tf">
              <p class="text-sm">{{ s.labels[lab].text }}</p>
              <div class="flex flex-wrap gap-2 text-xs">
                <span class="pt-lean" :class="s.labels[lab].lean">hypothesis: leans {{ s.labels[lab].lean }}</span>
                <span class="muted">{{ share(tf, lab) }} of {{ TF_LONG[tf] }} windows in 10 years · {{ todayList(tf, lab).length }} {{ todayList(tf, lab).length === 1 ? "stock" : "stocks" }} today</span>
              </div>
              <PatternChart v-if="comp(tf, lab)" :bars="comp(tf, lab).bars" :profile="comp(tf, lab).profile" :height="200" :label="`${f.name} composite, ${TF_LONG[tf]}`" />
              <p v-else class="text-sm muted">No windows in this state on {{ TF_LONG[tf] }} bars.</p>
              <div v-if="ex(tf, lab).length" class="grid gap-2 sm:grid-cols-3">
                <div v-for="e in ex(tf, lab)" :key="e.symbol" class="pt-ex">
                  <div class="flex items-baseline justify-between text-xs"><router-link :to="'/stocks/' + e.symbol" class="font-semibold text-lq-text">{{ e.symbol }}</router-link><span class="muted">{{ day(e.date) }}</span></div>
                  <PatternChart :bars="e.bars" :profile="e.profile" :height="110" :lo="e.lo" :hi="e.hi" :label="`${e.symbol} ${TF_LONG[tf]}`" />
                </div>
              </div>
              <div v-if="todayList(tf, lab).length > 3" class="pt-chips">
                <router-link v-for="sym in todayList(tf, lab).slice(0, 30)" :key="sym" :to="'/stocks/' + sym" class="pt-sym">{{ sym }}</router-link>
              </div>
            </template>
          </template>
        </article>
      </div>

      <!-- the full map -->
      <section class="card space-y-3" data-testid="pt-map">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="card-title !mb-0">Every stock today</h2>
          <select v-model="mapFilter" class="pt-select ml-auto" data-testid="pt-filter">
            <option value="active">Aligned, leaning or conflict</option>
            <option v-for="g in ALIGN_GROUPS" :key="g.k" :value="g.k">{{ g.label }}</option>
            <option value="all">All {{ s.stocks }}</option>
          </select>
        </div>
        <div class="overflow-x-auto">
          <table class="tbl pt-tbl">
            <thead><tr><th>Stock</th><th>Monthly</th><th>Weekly</th><th>Daily</th><th>Together</th></tr></thead>
            <tbody>
              <tr v-for="r in mapRows" :key="r.sym">
                <td><router-link :to="'/stocks/' + r.sym" class="font-semibold">{{ r.sym }}</router-link></td>
                <td v-for="tf in TFS" :key="tf"><span class="pt-chip" :class="lean(r.t[tf]?.label)">{{ SHORT[r.t[tf]?.label] || '—' }}</span></td>
                <td><span class="pt-chip" :class="alignTone(r.t.align)">{{ ALIGN_LABEL[r.t.align] }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card space-y-2 text-xs muted">
        <h2 class="card-title">Rules ({{ s.version }})</h2>
        <p>Profile: {{ s.thresholds.bins }} rows over the window's own high-low range, each bar's volume spread over its range, buying (up bars) and selling (down bars) kept apart. Value area: {{ pct(s.thresholds.valueArea) }} of the volume around the busiest row. Shelf: a peak row with at least {{ pct(s.thresholds.shelfMin) }} of the busiest row. Thin: under {{ pct(s.thresholds.thin) }} of the busiest row. Accepted: the close's row has at least {{ pct(s.thresholds.accepted) }}. A push lasts at most {{ s.thresholds.probeBars }} bars. Extended: the nearest shelf is at least {{ pct(s.thresholds.extendedR) }} of the window's range away with at least {{ pct(s.thresholds.extendedThin) }} of the rows between thin, and the move off that shelf took at most {{ pct(s.thresholds.extendedFast ?? 0.25) }} of the window. Shelf break: closed through a shelf within 3 bars, with at least {{ pct(s.thresholds.breakThin) }} of the rows to the next shelf thin.</p>
        <p>Thresholds were set by reasoning before the first run, not by results. Daily history is read every {{ s.dailyStep }}th session. Source: {{ s.source }}. Ran {{ when(s.runAt) }} in {{ s.seconds }} s. Procedure: docs/PATTERN-SCAN.md.</p>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import PageGuide from '../components/ui/PageGuide.vue'
import MarketTabs from '../components/layout/MarketTabs.vue'
import StrategyArt from '../components/strategy/StrategyArt.vue'
import { artFor } from '../lib/strategyArt'
const profileArt = artFor('profile')
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import { lquidApi } from '../api'
import PatternChart from '../components/PatternChart.vue'

type Tf = 'M' | 'W' | 'D'
const TFS: Tf[] = ['M', 'W', 'D']
const TF_LABEL: Record<Tf, string> = { M: 'Month', W: 'Week', D: 'Day' }
const TF_LONG: Record<Tf, string> = { M: 'monthly', W: 'weekly', D: 'daily' }
const SIDE: Record<string, string> = { up: 'Up', down: 'Down' }
const FAMILIES = [
  { name: 'Extended over a shelf', keys: ['extended_up', 'extended_down'] },
  { name: 'Thin push', keys: ['probe_high', 'probe_low'] },
  { name: 'Failed push', keys: ['failed_high', 'failed_low'] },
  { name: 'Shelf break', keys: ['break_down', 'break_up'] },
  { name: 'Accepted', keys: ['accepted_high', 'accepted_low'] },
]
const SHORT: Record<string, string> = {
  extended_up: 'Extended ↑', extended_down: 'Extended ↓', probe_high: 'Thin push ↑', probe_low: 'Thin push ↓',
  failed_high: 'Failed push ↑', failed_low: 'Failed push ↓', break_down: 'Shelf break ↓', break_up: 'Shelf break ↑',
  accepted_high: 'Accepted ↑', accepted_low: 'Accepted ↓', edge_high: 'Above value', edge_low: 'Below value', in_value: 'In value',
}
const ALIGN_GROUPS = [
  { k: 'aligned_down', label: 'Aligned, leaning down', tone: 'down' },
  { k: 'aligned_up', label: 'Aligned, leaning up', tone: 'up' },
  { k: 'conflict', label: 'Conflict', tone: 'warn' },
  { k: 'leaning_down', label: 'Two of three lean down', tone: 'down' },
  { k: 'leaning_up', label: 'Two of three lean up', tone: 'up' },
  { k: 'single_down', label: 'One leans down', tone: 'none' },
  { k: 'single_up', label: 'One leans up', tone: 'none' },
  { k: 'quiet', label: 'Quiet', tone: 'none' },
]
const ALIGN_LABEL: Record<string, string> = Object.fromEntries(ALIGN_GROUPS.map((g) => [g.k, g.label]))

const s = shallowRef<any>(null)
const notes = ref<string | null>(null)
const runs = ref<string[]>([])
const date = ref('latest')
const err = ref('')
const mapFilter = ref('active')
const pick = reactive<Record<string, string>>(Object.fromEntries(FAMILIES.map((f) => [f.name, f.keys[0]])))
const tfPick = reactive<Record<string, Tf>>(Object.fromEntries(FAMILIES.map((f) => [f.name, 'D' as Tf])))

async function load() {
  err.value = ''
  try {
    const r = (await lquidApi.patternScan(date.value)).data
    s.value = r.scan; notes.value = r.notes; runs.value = r.runs; date.value = r.date
  } catch (e: any) {
    err.value = e?.response?.status === 404 ? 'No pattern scan on file yet. See docs/PATTERN-SCAN.md for how to run one.' : 'Could not load the pattern scan.'
  }
}
onMounted(load)

const byAlign = computed(() => {
  const out: Record<string, string[]> = {}
  for (const [sym, t] of Object.entries<any>(s.value?.today ?? {})) (out[t.align] ||= []).push(sym)
  return out
})
const alignedToday = computed(() => (byAlign.value.aligned_up?.length ?? 0) + (byAlign.value.aligned_down?.length ?? 0))
const histPct = (k: string) => {
  const h = s.value?.alignmentHistory ?? {}, tot = Object.values<number>(h).reduce((a, b) => a + b, 0)
  return tot ? ((100 * (h[k] ?? 0)) / tot).toFixed(1) + '%' : '—'
}
const share = (tf: Tf, lab: string) => {
  const c = s.value?.counts?.[tf] ?? {}, tot = Object.values<number>(c).reduce((a, b) => a + b, 0)
  return tot ? ((100 * (c[lab] ?? 0)) / tot).toFixed(1) + '%' : '—'
}
const comp = (tf: Tf, lab: string) => s.value?.composites?.[tf]?.[lab] ?? null
const ex = (tf: Tf, lab: string) => s.value?.examples?.[tf]?.[lab]?.shown ?? []
const todayList = (tf: Tf, lab: string): string[] => s.value?.examples?.[tf]?.[lab]?.symbols ?? []
const lean = (lab?: string) => (lab && s.value?.labels?.[lab]?.lean) || 'none'
const alignTone = (a: string) => ALIGN_GROUPS.find((g) => g.k === a)?.tone ?? 'none'
const trio = (sym: string) => { const t = s.value?.today?.[sym]; return t ? TFS.map((tf) => `${TF_LABEL[tf]}: ${SHORT[t[tf]?.label] ?? '—'}`).join(' · ') : '' }
const mapRows = computed(() => {
  const rows = Object.entries<any>(s.value?.today ?? {}).map(([sym, t]) => ({ sym, t }))
  const f = mapFilter.value
  const keep = f === 'all' ? rows : f === 'active' ? rows.filter((r) => /^(aligned|leaning|conflict)/.test(r.t.align)) : rows.filter((r) => r.t.align === f)
  const order = Object.fromEntries(ALIGN_GROUPS.map((g, i) => [g.k, i]))
  return keep.sort((a, b) => (order[a.t.align] ?? 99) - (order[b.t.align] ?? 99) || a.sym.localeCompare(b.sym))
})
const pct = (x: number) => Math.round(x * 100) + '%'
const day = (d: string) => (d ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(d + 'T12:00:00')) : '—')
const when = (t: string) => (t ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) : '—')
</script>

<style scoped>
.pt-h2 { font-size: 1.05rem; font-weight: 600; margin-top: .5rem; }
.pt-k { background: rgba(16,31,21,.8); border: 1px solid #1C3324; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
.pt-k span { font-size: 11px; text-transform: uppercase; letter-spacing: .12em; color: #8FA396; font-weight: 600; }
.pt-k b { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
.pt-k small { font-size: 11px; }
.pt-select { background: #07110A; border: 1px solid #1C3324; border-radius: 8px; padding: 3px 8px; color: #EDF5EF; font-size: 12px; }
.pt-notes { white-space: pre-wrap; font-size: 13px; line-height: 1.55; color: #C9D6CD; }
.pt-arow { display: grid; grid-template-columns: minmax(160px, 220px) 150px 1fr; gap: 10px; align-items: start; padding: 6px 0; border-top: 1px solid #1C3324; }
.pt-arow:first-of-type { border-top: 0; }
@media (max-width: 720px) { .pt-arow { grid-template-columns: 1fr; gap: 4px; } }
.pt-aname { font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
.pt-acount { font-size: 15px; font-weight: 600; }
.pt-acount small { font-size: 11px; font-weight: 400; }
.pt-dot { width: 9px; height: 9px; border-radius: 99px; background: #2A4632; flex: none; }
.pt-dot.up { background: #3ED67A; } .pt-dot.down { background: #FDA4AF; } .pt-dot.warn { background: #FCD34D; }
.pt-chips { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.pt-sym { font-size: 11.5px; font-weight: 600; padding: 1px 7px; border-radius: 6px; background: rgba(255,255,255,.04); border: 1px solid #1C3324; color: #EDF5EF; }
.pt-sym:hover, .pt-sym:focus-visible { border-color: #1FA64E; outline: none; }
.pt-tab { font-size: 11.5px; padding: 2px 9px; border-radius: 7px; border: 1px solid #1C3324; color: #8FA396; background: transparent; }
.pt-tab.on { color: #07110A; background: #3ED67A; border-color: #3ED67A; font-weight: 600; }
.pt-tab:focus-visible { outline: 2px solid #1FA64E; outline-offset: 1px; }
.pt-lean { padding: 1px 8px; border-radius: 99px; border: 1px solid #1C3324; }
.pt-lean.up { color: #3ED67A; border-color: rgba(62,214,122,.4); } .pt-lean.down { color: #FDA4AF; border-color: rgba(253,164,175,.4); }
.pt-ex { background: rgba(7,17,10,.6); border: 1px solid #1C3324; border-radius: 10px; padding: 6px 8px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.pt-chip { font-size: 11.5px; padding: 1px 8px; border-radius: 99px; border: 1px solid #1C3324; color: #8FA396; white-space: nowrap; }
.pt-chip.up { color: #3ED67A; border-color: rgba(62,214,122,.35); } .pt-chip.down { color: #FDA4AF; border-color: rgba(253,164,175,.35); } .pt-chip.warn { color: #FCD34D; border-color: rgba(252,211,77,.4); }
.pt-tbl td, .pt-tbl th { white-space: nowrap; }
</style>
