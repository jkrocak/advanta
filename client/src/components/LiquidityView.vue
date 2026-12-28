<template>
  <div class="space-y-3" data-testid="liquidity">
    <div class="card">
      <div class="flex flex-wrap items-center gap-2">
        <div class="card-title !mb-0 min-w-0 flex-1">Liquidity check</div>
        <span v-if="d" class="dx-pill" :class="d.mode === 'off' ? '' : 'warn'" data-testid="liq-mode">{{ d.mode === 'off' ? 'off' : 'shadow: records only' }}</span>
      </div>
      <p class="mt-2 text-sm muted">Every buy signal gets a liquidity reading: for the month, week and day (and the 4 hours and 1 hour where the intraday bars exist), which way the untaken highs and lows, the order blocks and the average price lean. From those comes a verdict: <b>pass</b>, <b>caution</b> or <b>would veto</b>. It is recorded next to the other pre-trade checks and set against how each trade turned out. Measurement only: nothing here blocks, resizes or changes a trade.</p>
      <div class="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
        <span class="muted">Reading</span>
        <button v-for="m in MODES" :key="m.k" type="button" class="dx-chip" :class="{ on: d?.mode === m.k }" :aria-pressed="d?.mode === m.k" :disabled="!d || busy || !!(d.env === 'off' && m.k === 'shadow')" :data-testid="`liq-mode-${m.k}`" @click="setMode(m.k)">{{ m.label }}</button>
        <span v-if="d?.env === 'off'" class="text-xs muted">switched off on the server</span>
      </div>
      <p v-if="err" class="mt-2 text-xs text-rose-300">{{ err }}</p>
      <p v-if="!d && !err" class="mt-2 text-sm muted">Loading…</p>
    </div>

    <template v-if="d">
      <div class="card" data-testid="liq-verdicts">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span class="text-sm font-semibold">By verdict</span>
          <span class="text-xs muted">{{ d.reads.total }} {{ d.reads.total === 1 ? 'reading' : 'readings' }} so far: {{ d.reads.pass }} pass · {{ d.reads.caution }} caution · {{ d.reads.would_veto }} would veto</span>
        </div>
        <OutcomeTable class="mt-2" :rows="VERDICTS.map((v) => ({ key: v.k, label: v.label, tone: v.tone, c: d.byVerdict[v.k] }))" />
        <p v-if="!trades.length" class="mt-2 text-sm muted">No trade has a reading yet. Readings start with the next buy signals; results fill in as those trades close.</p>
      </div>

      <div class="card" data-testid="liq-timeframes">
        <div class="text-sm font-semibold">By timeframe</div>
        <p class="text-xs muted">Which way each timeframe pointed at entry, and how those trades did. Average return of closed trades, with the number of trades.</p>
        <div class="mt-2 overflow-x-auto">
          <table class="tbl text-xs sm:text-sm">
            <thead><tr><th>Timeframe</th><th v-for="x in DIRS" :key="x.k" class="!text-right">{{ x.label }}</th></tr></thead>
            <tbody>
              <tr v-for="tf in TFS" :key="tf.k" :data-testid="`liq-tf-${tf.k}`">
                <td>{{ tf.label }}</td>
                <td v-for="x in DIRS" :key="x.k" class="text-right" :title="cellTitle(d.byTimeframe[tf.k]?.[x.k])"><CellText :c="d.byTimeframe[tf.k]?.[x.k]" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" data-testid="liq-alignment">
        <div class="text-sm font-semibold">How the timeframes line up</div>
        <p class="text-xs muted">Higher is the month and week, lower is the day, 4 hours and 1 hour.</p>
        <OutcomeTable class="mt-2" :rows="ALIGNS.map((a) => ({ key: a.k, label: a.label, tone: '', c: d.byAlignment[a.k] }))" />
      </div>

      <div class="card" data-testid="liq-strategies">
        <div class="text-sm font-semibold">By strategy</div>
        <p v-if="!strategies.length" class="mt-1 text-sm muted">No strategy has a trade with a reading yet.</p>
        <div v-else class="mt-2 overflow-x-auto">
          <table class="tbl text-xs sm:text-sm">
            <thead><tr><th>Strategy</th><th v-for="v in VERDICTS" :key="v.k" class="!text-right">{{ v.label }}</th></tr></thead>
            <tbody>
              <tr v-for="s in strategies" :key="s" :data-testid="`liq-strategy-${s}`">
                <td class="whitespace-nowrap"><span class="mr-1.5 inline-block h-2 w-2 rounded-full" :style="{ background: sleeveColor(s) }" />{{ nameOf(s) }}</td>
                <td v-for="v in VERDICTS" :key="v.k" class="text-right" :title="cellTitle(d.byStrategy[s][v.k])"><CellText :c="d.byStrategy[s][v.k]" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-if="trades.length" class="card" data-testid="liq-trades">
        <div class="text-sm font-semibold">Trades with a reading</div>
        <div class="mt-2 overflow-x-auto">
          <table class="tbl text-xs sm:text-sm">
            <thead><tr><th>Stock</th><th class="hidden sm:table-cell">Strategy</th><th>Verdict</th><th v-for="tf in TFS" :key="tf.k" class="!text-center" :class="{ 'hidden sm:table-cell': tf.k === '4h' || tf.k === '1h' }">{{ tf.short }}</th><th class="!text-right">Result</th></tr></thead>
            <tbody>
              <tr v-for="t in shownTrades" :key="t.symbol + t.entryDate + t.strategyId">
                <td><RouterLink :to="`/stocks/${t.symbol}`" class="font-semibold hover:underline">{{ t.symbol }}</RouterLink><span class="block text-xs muted">{{ day(t.entryDate) }}</span></td>
                <td class="hidden whitespace-nowrap text-xs text-lq-soft sm:table-cell">{{ nameOf(t.strategyId) }}</td>
                <td class="whitespace-nowrap" :class="toneOf(t.verdict)">{{ labelOf(t.verdict) }}</td>
                <td v-for="tf in TFS" :key="tf.k" class="text-center" :class="[dirTone(t.dirs[tf.k]), { 'hidden sm:table-cell': tf.k === '4h' || tf.k === '1h' }]" :title="t.dirs[tf.k] ?? 'not read'">{{ arrow(t.dirs[tf.k]) }}</td>
                <td class="text-right" :class="retTone(t.retPct)">{{ t.retPct == null ? 'open' : `${t.retPct > 0 ? '+' : ''}${t.retPct.toFixed(2)}%` }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="trades.length > 25" type="button" class="mt-2 text-xs text-lq-soft hover:text-lq-text" @click="all = !all">{{ all ? 'show fewer' : `show all ${trades.length}` }}</button>
      </div>

      <p class="px-1 text-xs muted leading-snug">How it is read ({{ d.version }}): each timeframe looks only at bars that had ended before the buy was decided. It weighs the untaken highs above against the untaken lows below, where the price sits against its average price, and the nearest order block within reach; two of the three leaning the same way sets its direction. Would veto means the month and week and the shorter timeframes both point down; caution means one of them does, or too few timeframes could be read. Results are the closed trades' return from entry to exit. Paper only, not advice.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, ref, type PropType } from 'vue'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import { sleeveColor, day } from '../lib/sleeves'

/** Strategies → Whole portfolio → Liquidity (LQ-18, docs/LIQUIDITY-CHECK.md). Read-only review: GET /lquid/liquidity; the one write is the off / shadow switch. */
const store = useLquidStore()
const d = ref<any>(null)
const err = ref('')
const busy = ref(false)
const all = ref(false)
const MODES = [{ k: 'shadow', label: 'Shadow' }, { k: 'off', label: 'Off' }] as const
const VERDICTS = [{ k: 'pass', label: 'Pass', tone: 'text-emerald-300' }, { k: 'caution', label: 'Caution', tone: 'text-amber-200' }, { k: 'would_veto', label: 'Would veto', tone: 'text-rose-300' }]
const TFS = [{ k: 'month', label: 'Month', short: 'M' }, { k: 'week', label: 'Week', short: 'W' }, { k: 'day', label: 'Day', short: 'D' }, { k: '4h', label: '4 hours', short: '4h' }, { k: '1h', label: '1 hour', short: '1h' }]
const DIRS = [{ k: 'up', label: 'Up' }, { k: 'flat', label: 'Flat' }, { k: 'down', label: 'Down' }, { k: 'not read', label: 'Not read' }]
const ALIGNS = [{ k: 'aligned_up', label: 'Both up' }, { k: 'aligned_down', label: 'Both down' }, { k: 'conflict', label: 'Opposite ways' }, { k: 'mixed', label: 'One flat' }, { k: 'unknown', label: 'Could not tell' }]

const trades = computed<any[]>(() => d.value?.trades ?? [])
const shownTrades = computed(() => (all.value ? trades.value : trades.value.slice(0, 25)))
const strategies = computed(() => Object.keys(d.value?.byStrategy ?? {}).sort((a, b) => nameOf(a).localeCompare(nameOf(b))))
const nameOf = (id: string) => (store.portfolio as any)?.sleeves?.find((s: any) => s.id === id)?.name ?? id
const labelOf = (v: string) => VERDICTS.find((x) => x.k === v)?.label ?? v
const toneOf = (v: string) => VERDICTS.find((x) => x.k === v)?.tone ?? ''
const arrow = (x: string | null) => (x === 'up' ? '↑' : x === 'down' ? '↓' : x === 'flat' ? '→' : '·')
const dirTone = (x: string | null) => (x === 'up' ? 'text-emerald-300' : x === 'down' ? 'text-rose-300' : 'muted')
const retTone = (v: number | null) => (v == null ? 'muted' : v > 0.05 ? 'text-emerald-300' : v < -0.05 ? 'text-rose-300' : 'text-lq-soft')
const fmt = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`)
const cellTitle = (c: any) => (!c ? 'no trades' : `${c.n} trades: ${c.closed} closed, ${c.open} open${c.winRate == null ? '' : `; ${c.winRate}% won; average ${fmt(c.avgRetPct)}`}`)

/** a cell: average return of the closed trades, and how many trades */
const CellText = defineComponent({
  props: { c: { type: Object as PropType<any>, default: null } },
  setup: (p) => () => (!p.c ? h('span', { class: 'muted' }, '—') : h('span', [h('span', { class: retTone(p.c.avgRetPct) }, p.c.closed ? fmt(p.c.avgRetPct) : 'open'), h('span', { class: 'muted' }, ` (${p.c.n})`)])),
})
/** rows of trades, closed trades and their results */
const OutcomeTable = defineComponent({
  props: { rows: { type: Array as PropType<{ key: string; label: string; tone: string; c: any }[]>, required: true } },
  setup(p) {
    const th = (t: string, cls = '') => h('th', { class: `!text-right ${cls}` }, t)
    const td = (v: any, cls = '') => h('td', { class: `text-right ${cls}` }, v)
    return () => h('div', { class: 'overflow-x-auto' }, [h('table', { class: 'tbl text-xs sm:text-sm' }, [
      h('thead', [h('tr', [h('th', ''), th('Trades'), th('Closed', 'hidden sm:table-cell'), th('Won'), th('Avg result')])]),
      h('tbody', p.rows.map((r) => h('tr', { key: r.key, 'data-testid': `liq-row-${r.key}` }, [
        h('td', { class: `whitespace-nowrap ${r.tone}` }, r.label),
        td(r.c?.n ?? 0), td(r.c?.closed ?? 0, 'hidden sm:table-cell'),
        td(r.c?.winRate == null ? '—' : `${Math.round(r.c.winRate)}%`),
        td(fmt(r.c?.avgRetPct ?? null), retTone(r.c?.avgRetPct ?? null)),
      ]))),
    ])])
  },
})

async function load() {
  try { d.value = (await lquidApi.liquidity()).data; err.value = '' } catch { err.value = 'Could not load the liquidity check.' }
}
async function setMode(m: string) {
  if (!d.value || d.value.mode === m) return
  busy.value = true
  try { await lquidApi.liquidityMode(m); await load() } catch { err.value = 'Could not change the switch.' } finally { busy.value = false }
}
onMounted(() => { store.loadPortfolio().catch(() => {}); load() })
</script>
