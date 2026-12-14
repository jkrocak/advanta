<template>
  <div class="space-y-4 tv" :class="embedded ? 'tv-emb' : 'mx-auto max-w-7xl'">
    <div v-if="!embedded" class="flex flex-wrap items-baseline gap-x-3">
      <h1 class="text-2xl font-semibold">Trades</h1>
      <span v-if="pf" class="text-xs muted">as of {{ day(pf.session) }} · paper · live from the portfolio</span>
    </div>
    <PageGuide v-if="!embedded" id="trades" />
    <div class="flex flex-wrap gap-1.5" role="tablist">
      <RouterLink v-for="t in tabs" :key="t.id" :to="{ query: { ...route.query, tab: t.id } }" class="rounded-lg px-3 py-1.5 text-sm ring-1 ring-lq-line" :class="tab === t.id ? 'bg-white/10 text-lq-text' : 'text-lq-muted hover:text-lq-text'" role="tab" :data-testid="`tab-${t.id}`">{{ t.label }} <span class="muted">{{ t.n }}</span></RouterLink>
    </div>
    <div v-if="sleeve && !sleeveId" class="flex items-center gap-2 text-sm">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1"><span class="h-2 w-2 rounded-full" :style="{ background: sleeveColor(sleeve) }" />{{ nameOf(sleeve) }}</span>
      <RouterLink :to="{ query: { ...route.query, sleeve: undefined } }" class="text-xs text-lq-soft hover:underline">show all strategies</RouterLink>
      <RouterLink :to="strategyHref(sleeve, 'money')" class="text-xs text-lq-soft hover:underline">strategy detail →</RouterLink>
    </div>
    <div v-if="!pf" class="card muted">Loading…</div>

    <!-- the visual status board: All, Open, Waiting, Closed, Not taken -->
    <template v-else-if="boardTabs.includes(tab)">
      <!-- status tiles: one colour per status; click to focus -->
      <section v-if="!embedded || sleeveId" class="tv-tiles" data-testid="trade-tiles">
        <RouterLink v-for="t in tiles" :key="t.key" :to="{ query: { ...route.query, tab: t.id } }" class="tv-tile" :style="{ '--c': t.color }" :data-testid="`tile-${t.id}`">
          <div class="tv-k"><i :style="{ background: t.color }" />{{ t.label }}</div>
          <div class="tv-n">{{ t.n }}</div>
          <div class="tv-s" :class="t.tone">{{ t.sub }}</div>
        </RouterLink>
      </section>
      <div v-if="!embedded || sleeveId" class="tv-allbar" aria-hidden="true"><i v-for="t in tiles" :key="t.key" :style="{ flex: Math.max(t.n, 0.0001), background: t.color }" /></div>

      <!-- strategy filter chips (counts = open trades) -->
      <div v-if="!sleeveId" class="tv-strats" data-testid="strategy-chips">
        <span class="tv-lbl">Strategy</span>
        <RouterLink :to="{ query: { ...route.query, sleeve: undefined } }" class="tv-sp" :class="{ on: !sleeve }">All</RouterLink>
        <RouterLink v-for="c in chips" :key="c.id" :to="{ query: { ...route.query, sleeve: c.id } }" class="tv-sp" :class="{ on: sleeve === c.id, fresh: isNewSleeve(c.id, today) }">
          <i :style="{ background: sleeveColor(c.id) }" />{{ c.short }}<b v-if="isNewSleeve(c.id, today)" class="tv-new">NEW</b><em v-if="c.retired" class="tv-ret">retired</em><b :class="{ z: !c.n }">{{ c.n }}</b><span class="tv-lbl2">open</span>
        </RouterLink>
      </div>

      <!-- strategy_weighting@1.0.0: current size multipliers, one light line (docs/strategy-weighting.md) -->
      <div v-if="wLine" class="tv-wt" :title="wLine.title" data-testid="weights-line">{{ wLine.text }}</div>
      <!-- strategy_lifecycle: bench strategies and their forward stats, one muted line (docs/strategy-lifecycle.md) -->
      <div v-if="bLine" class="tv-wt" :title="bLine.title" data-testid="bench-line">{{ bLine.text }}</div>

      <div class="tv-cols" :class="{ one: tab !== 'all' }">
        <div class="tv-col">
          <!-- OPEN -->
          <section v-if="show('open')" class="tv-sec" data-testid="sec-open">
            <header class="tv-sh"><i :style="{ background: C.open }" /><h2 :style="{ color: C.open }">Open</h2><span class="cnt">{{ openRows.length }} {{ openRows.length === 1 ? 'position' : 'positions' }}</span></header>
            <div v-if="!openRows.length" class="tv-empty">No open trades{{ sleeve ? ' for this strategy' : '' }}.</div>
            <article v-for="o in openShown" :key="o._id" class="tv-row tv-open tv-click" :class="o.unrealized >= 0 ? 'rup' : 'rdn'" data-testid="open-row" role="button" tabindex="0" :aria-label="`${o.symbol} open trade, details`" @click="pick('open', o)" @keydown.enter.prevent="pick('open', o)">
              <span class="tv-pill open"><i />Open</span>
              <div class="tv-sym">
                <RouterLink :to="`/stocks/${o.symbol}`" class="tv-tk" @click.stop>{{ o.symbol }}</RouterLink>
                <span class="tv-co" :title="`since ${day(o.entryDate)}`">{{ o.shares }} sh · {{ usd(o.entry) }} → {{ usd(o.price) }}</span>
              </div>
              <span class="tv-chip"><i :style="{ background: sleeveColor(o.strategyId) }" />{{ o.sleeveName || shortOf(o.strategyId) }}</span>
              <div class="tv-gauge" :title="gaugeTitle(o)">
                <div class="tv-pb" :style="{ '--e': gaugeOf(o).e + '%', '--n': gaugeOf(o).n + '%' }"><span class="e" /><span class="n" /></div>
                <div class="tv-pbl"><span class="r">{{ o.stop != null ? 'stop ' + usd(o.stop) : 'no stop' }}</span><span class="g">{{ gaugeOf(o).hasTarget ? 'target ' + usd(o.target) : o.partials?.length ? 'half sold' : 'no fixed target' }}</span></div>
              </div>
              <svg v-if="(sparks[o.symbol] || []).length > 2" class="tv-spark" viewBox="0 0 110 28" preserveAspectRatio="none" aria-hidden="true"><path :d="sparkD([...(sparks[o.symbol] || []), o.price])" :stroke="o.unrealized >= 0 ? C.up : C.down" /></svg>
              <span v-else class="tv-spark" />
              <div class="tv-pnl" :class="o.unrealized >= 0 ? 'up' : 'down'">{{ signed(o.unrealized) }}<small>{{ pct(o.unrealizedPct, 1, true) }}<template v-if="o.openR != null"> · {{ rr(o.openR) }}</template></small></div>
            </article>
            <button v-if="openRows.length > LIM.open" class="tv-more" @click="more.open = !more.open">{{ more.open ? 'show fewer' : `+ ${openRows.length - LIM.open} more open` }}</button>
          </section>

          <!-- WAITING -->
          <component :is="wrap" v-if="show('pending')" v-bind="wrapProps"><section class="tv-sec" data-testid="sec-waiting">
            <header class="tv-sh"><i :style="{ background: C.pend }" /><h2 :style="{ color: C.pend }">Waiting for the open</h2><span class="cnt">{{ pendRows.length }} {{ pendRows.length === 1 ? 'order' : 'orders' }}<template v-if="pendSummary"> ({{ pendSummary }})</template></span></header>
            <div v-if="!pendRows.length" class="tv-empty">No orders waiting for the open.</div>
            <article v-for="r in pendShown" :key="r._id" class="tv-row tv-pend tv-click" data-testid="pending-row" role="button" tabindex="0" :aria-label="`${r.symbol} waiting order, details`" @click="pick('pending', r)" @keydown.enter.prevent="pick('pending', r)">
              <span class="tv-pill pend">◷ Waiting</span>
              <div class="tv-sym"><RouterLink :to="`/stocks/${r.symbol}`" class="tv-tk" @click.stop>{{ r.symbol }}</RouterLink><span class="tv-co">signal {{ day(r.signalDate) }} @ {{ usd(r.refPrice) }}</span></div>
              <span class="tv-chip"><i :style="{ background: sleeveColor(r.strategyId) }" />{{ shortOf(r.strategyId) }}</span>
              <div class="tv-wtext">fills at the next open<template v-if="r.reserved?.shares"> · {{ r.reserved.shares }} sh · {{ usd(r.reserved.cost, 0) }} held</template><template v-else> · no room held yet</template><template v-if="r.maxEntry != null"> · max {{ usd(r.maxEntry) }}</template></div>
              <span v-if="skOf(r)" class="tv-sk" :class="[skOf(r).verdict, { shadow: skOf(r).enforced === false }]" :title="(skOf(r).reasons || []).join(' · ')"><svg viewBox="0 0 24 24"><path :d="ICON.skeptic" /></svg>skeptic<template v-if="skOf(r).enforced === false"> shadow</template>: {{ skOf(r).verdict }}</span>
              <span v-else class="tv-sk none">skeptic checks at the open</span>
            </article>
            <button v-if="pendRows.length > LIM.pend" class="tv-more" @click="more.pend = !more.pend">{{ more.pend ? 'show fewer' : `+ ${pendRows.length - LIM.pend} more waiting` }}</button>
          </section></component>
        </div>

        <div class="tv-col">
          <!-- CLOSED -->
          <section v-if="show('closed')" class="tv-sec" data-testid="sec-closed">
            <header class="tv-sh"><i :style="{ background: closedColor }" /><h2 :style="{ color: closedColor }">Closed</h2><span class="cnt">{{ closedCount }}<template v-if="closedCount"> · realized <b :class="realized >= 0 ? 'up' : 'down'">{{ signed(realized) }}</b></template></span></header>
            <div v-if="!closedRows.length" class="tv-empty">No closed trades yet{{ sleeve ? ' for this strategy' : '' }}.</div>
            <article v-for="c in closedShown" :key="c._id" class="tv-row tv-closed tv-click" :class="c.pnl >= 0 ? 'rup' : 'rdn'" data-testid="closed-row" role="button" tabindex="0" :aria-label="`${c.symbol} closed trade, details`" @click="pick('closed', c)" @keydown.enter.prevent="pick('closed', c)">
              <span class="tv-pill" :class="c.pnl >= 0 ? 'win' : 'loss'">{{ c.pnl >= 0 ? '▲ Win' : '▼ Loss' }}</span>
              <div class="tv-sym"><RouterLink :to="`/stocks/${c.symbol}`" class="tv-tk" @click.stop>{{ c.symbol }}</RouterLink><span class="tv-co">{{ c.shares }} sh · {{ usd(c.entry) }} → {{ usd(c.exit) }}</span></div>
              <span class="tv-chip"><i :style="{ background: sleeveColor(c.strategyId) }" />{{ c.sleeveName || shortOf(c.strategyId) }}</span>
              <div class="tv-dv"><i :class="c.pnl >= 0 ? 'up' : 'down'" :style="c.pnl >= 0 ? { left: '50%', width: pnlHalf(c.pnl, closedRows, floor) + '%' } : { right: '50%', width: pnlHalf(c.pnl, closedRows, floor) + '%' }" /></div>
              <div class="tv-pnl" :class="c.pnl >= 0 ? 'up' : 'down'">{{ signed(c.pnl) }}<small><template v-if="c.r != null">{{ rr(c.r) }} · </template>{{ exitLabel(c.exitReason) }}<template v-if="held(c) != null"> · {{ held(c) }}d</template></small></div>
            </article>
            <button v-if="closedRows.length > LIM.closed" class="tv-more" @click="more.closed = !more.closed">{{ more.closed ? 'show fewer' : `+ ${closedRows.length - LIM.closed} more closed` }}</button>
            <p v-if="closedCount > closedRows.length && !sleeve" class="tv-note">showing the newest {{ closedRows.length }} of {{ closedCount }}</p>
          </section>

          <!-- NOT TAKEN -->
          <section v-if="show('skipped')" class="tv-sec" data-testid="sec-nottaken">
            <header class="tv-sh"><i :style="{ background: C.skip }" /><h2 :style="{ color: C.skip }">Not taken · why</h2><span class="cnt">skipped {{ nSkipped }} · vetoed {{ nVetoed }} · cancelled {{ nCancelled }}</span></header>
            <div v-if="reasonChips.length" class="tv-reasons" data-testid="reason-chips">
              <button v-for="r in reasonChips" :key="r.key" type="button" class="tv-rc" :class="{ on: reasonSel === r.key }" @click="reasonSel = reasonSel === r.key ? null : r.key"><span class="ic"><svg viewBox="0 0 24 24"><path :d="ICON[r.key]" /></svg></span>{{ REASON_LABEL[r.key] }}<b>{{ r.n }}</b></button>
            </div>
            <div v-if="!ntRows.length" class="tv-empty">Nothing skipped, vetoed or cancelled{{ sleeve ? ' for this strategy' : reasonSel ? ' for this reason' : '' }}.</div>
            <article v-for="n in ntShown" :key="n.id" class="tv-row tv-nt tv-click" :style="{ '--c': C[n.kind] }" data-testid="nottaken-row" role="button" tabindex="0" :aria-label="`${n.symbol} not taken, details`" @click="pick(n.kind, n)" @keydown.enter.prevent="pick(n.kind, n)">
              <span class="tv-pill" :style="{ color: C[n.kind], borderColor: C[n.kind] + '66', background: C[n.kind] + '1f' }">{{ KIND[n.kind] }}</span>
              <div class="tv-sym"><RouterLink :to="`/stocks/${n.symbol}`" class="tv-tk" @click.stop>{{ n.symbol }}</RouterLink><span class="tv-co">{{ day(n.when) }}<template v-if="n.refPrice != null"> · {{ usd(n.refPrice) }}</template></span></div>
              <span class="tv-chip"><i :style="{ background: sleeveColor(n.strategyId) }" />{{ shortOf(n.strategyId) }}</span>
              <div class="tv-why" :title="REASON_LABEL[n.key]"><span class="ic" :style="{ background: C[n.kind] + '1a', color: C[n.kind] }"><svg viewBox="0 0 24 24"><path :d="ICON[n.key]" /></svg></span><span>{{ n.reason || REASON_LABEL[n.key] }}</span></div>
            </article>
            <button v-if="ntRows.length > LIM.nt" class="tv-more" @click="more.nt = !more.nt">{{ more.nt ? 'show fewer' : `+ ${ntRows.length - LIM.nt} more` }}</button>
          </section>
        </div>
      </div>

      <div class="tv-legend"><b>Legend</b><span><i :style="{ background: C.up }" /> win / up</span><span><i :style="{ background: C.down }" /> loss / down</span><span><i :style="{ background: C.open }" /> open</span><span><i :style="{ background: C.pend }" /> waiting for the open</span><span><i :style="{ background: C.skip }" /> skipped (caps)</span><span><i :style="{ background: C.veto }" /> vetoed</span><span><i :style="{ background: C.cancel }" /> cancelled</span></div>
    </template>

    <SkepticLog v-else-if="tab === 'skeptic'" />
    <VariantsView v-else-if="tab === 'variants'" />

    <div v-else-if="tab === 'sleeves'" class="card" data-testid="sleeves">
      <div class="card-title">Money by strategy (cap {{ pct(pf.alloc.maxSleevePct, 0) }} of equity each)</div>
      <ul class="space-y-2">
        <li v-for="s in pf.sleeves" :key="s.id">
          <RouterLink :to="strategyHref(s.id, 'money')" class="flex items-center gap-3 text-sm hover:underline">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: sleeveColor(s.id) }" />
            <span class="min-w-0 flex-1 truncate">{{ s.name }} <span class="muted text-xs">{{ s.rung }}</span></span>
            <span class="relative hidden h-1.5 w-32 overflow-hidden rounded bg-white/10 sm:block"><span class="absolute inset-y-0 left-0" :style="{ width: `${Math.min(1, s.pctOfEquity / pf.alloc.maxSleevePct) * 100}%`, background: sleeveColor(s.id) }" /></span>
            <span class="w-24 text-right tabular-nums">{{ usd(s.cost, 0) }}</span>
            <span class="w-16 text-right text-xs muted">{{ s.open }} open</span>
          </RouterLink>
        </li>
      </ul>
    </div>

    <div v-else class="card" data-testid="activity">
      <div class="card-title">Recent entries and exits</div>
      <ul v-if="activity.length" class="space-y-1 text-sm">
        <li v-for="(e, k) in activity" :key="k" class="flex items-start gap-2">
          <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full" :style="{ background: sleeveColor(e.sleeve) }" />
          <span class="w-28 shrink-0 text-xs muted tabular-nums">{{ e.at }}</span>
          <span class="min-w-0"><b class="font-medium" :class="e.kind === 'entry' ? 'text-lq-soft' : ''">{{ e.kind === 'entry' ? 'Bought' : 'Sold' }}</b> <RouterLink :to="`/stocks/${e.symbol}`" class="font-semibold hover:underline">{{ e.symbol }}</RouterLink> <span class="muted">{{ e.shares }} @ {{ usd(e.price) }} · {{ e.memo }}</span></span>
        </li>
      </ul>
      <p v-else class="text-sm muted">No entries or exits yet.</p>
    </div>
    <TradeDrawer :row="selRow" :name="selRow ? nameOf(selRow.strategyId) : ''" @close="pick(null)" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import ProvisionalList from '../components/ProvisionalList.vue'
import SkepticLog from '../components/SkepticLog.vue'
import VariantsView from '../components/VariantsView.vue'
import PageGuide from '../components/ui/PageGuide.vue'
import TradeDrawer from '../components/trade/TradeDrawer.vue'
import { rowOf, type TradeKind, type TradeRow } from '../lib/tradeStory'
import { strategyHref } from '../lib/stocknav'
import { lquidApi } from '../api'
import { useRoute, useRouter } from 'vue-router'
import { useLquidStore } from '../stores/lquid'
import { usd, pct, r as rr } from '../format'
import { day, sleeveColor } from '../lib/sleeves'
import { strategyCode } from '../lib/floor/strategyCode'
import { REASON_LABEL, REASON_ORDER, countByReason, daysBetween, exitLabel, gauge, isNewSleeve, mergeCounts, notTakenRows, pnlHalf, sleeveChips, weightLine, benchLine, type ReasonKey } from '../lib/trades'

/** embedded: inside the Strategies hub (no page title or guide); sleeveId: show one strategy only (the hub's selection) */
const props = defineProps<{ embedded?: boolean; sleeveId?: string | null }>()
const store = useLquidStore()
const route = useRoute()
const router = useRouter()
const pf = computed(() => (store.portfolio?.ready ? store.portfolio : null))
const boardTabs = ['all', 'open', 'pending', 'closed', 'skipped']
const tab = computed(() => String(route.query.tab || 'all'))
const sleeve = computed(() => props.sleeveId ?? (route.query.sleeve ? String(route.query.sleeve) : null))
const nameOf = (id: string) => pf.value?.sleeves?.find((s: any) => s.id === id)?.name ?? id
const shortOf = (id: string) => pf.value?.sleeves?.find((s: any) => s.id === id)?.short ?? id
const bySleeve = (rows: any[]) => (sleeve.value ? rows.filter((r) => (r.strategyId ?? r.sleeve) === sleeve.value) : rows)
const activity = computed(() => bySleeve((pf.value?.activity || []).map((e: any) => ({ ...e, strategyId: e.sleeve }))))
const today = new Date().toISOString().slice(0, 10)
const show = (section: string) => tab.value === 'all' || tab.value === section

// colours: status colours are separate from the muted per-strategy dots (sleeves.ts); green / red only ever mean gain / loss
const C = { open: '#7DD3FC', up: '#3ED67A', down: '#FB7185', pend: '#FBBF24', skip: '#94A3B8', veto: '#A78BFA', cancel: '#D6B26B' } as Record<string, string>
const KIND = { skip: 'Skipped', veto: 'Vetoed', cancel: 'Cancelled' } as Record<string, string>
const ICON: Record<ReasonKey | 'skeptic', string> = {
  sleeve: 'M3 6h18v12H3z M3 10h18 M3 14h18 M16 6v12',
  risk: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z M12 8v5 M12 16h.01',
  pos: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  cash: 'M3 7h18v12H3z M3 11h18 M16 15h2',
  stock: 'M12 3a9 9 0 1 0 9 9h-9z',
  paused: 'M8 5v14 M16 5v14',
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2z M17 8h3v9a2 2 0 0 1-2 2 M7 9h7 M7 12h7 M7 15h4',
  skeptic: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M20 20l-4.5-4.5',
  history: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2',
  zone: 'M4 15h16 M12 12V4 M9 7l3-3 3 3',
  other: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8v5 M12 16h.01',
}

// ---- data (everything below comes from GET /lquid/portfolio; nothing is made up) ----
const openRows = computed<any[]>(() => [...bySleeve(pf.value?.open || [])].sort((a, b) => (b.unrealized ?? 0) - (a.unrealized ?? 0)))
const pendRows = computed<any[]>(() => bySleeve(pf.value?.pending || []))
const closedRows = computed<any[]>(() => bySleeve(pf.value?.closed || []))
const ntAll = computed(() => notTakenRows(pf.value ? { skipped: bySleeve(pf.value.skipped || []), vetoed: bySleeve(pf.value.vetoed || []), cancelled: bySleeve(pf.value.cancelled || []) } : null))
const reasonSel = ref<ReasonKey | null>(null)
const ntRows = computed(() => (reasonSel.value ? ntAll.value.filter((n) => n.key === reasonSel.value) : ntAll.value))
const nSkipped = computed(() => (sleeve.value ? bySleeve(pf.value?.skipped || []).length : pf.value?.orderCounts?.skipped ?? (pf.value?.skipReasons || []).reduce((a: number, r: any) => a + r.n, 0)))
const nVetoed = computed(() => (sleeve.value ? bySleeve(pf.value?.vetoed || []).length : pf.value?.orderCounts?.vetoed ?? (pf.value?.vetoed || []).length))
const nCancelled = computed(() => (sleeve.value ? bySleeve(pf.value?.cancelled || []).length : pf.value?.orderCounts?.cancelled ?? (pf.value?.cancelled || []).length))
const closedCount = computed(() => (sleeve.value ? closedRows.value.length : pf.value?.closedTotal ?? closedRows.value.length))
const realized = computed(() => (sleeve.value ? pf.value?.sleeves?.find((s: any) => s.id === sleeve.value)?.realized ?? 0 : (pf.value?.sleeves || []).reduce((a: number, s: any) => a + (s.realized ?? 0), 0)))
const openPnl = computed(() => openRows.value.reduce((a, o) => a + (o.unrealized ?? 0), 0))
const floor = computed(() => (pf.value?.equity ?? 0) * 0.005)
const closedColor = computed(() => (closedCount.value && realized.value >= 0 ? C.up : C.down))
const chips = computed(() => sleeveChips(pf.value, pf.value?.open || []))
const pendSummary = computed(() => {
  const m = new Map<string, number>()
  for (const r of pendRows.value) m.set(shortOf(r.strategyId), (m.get(shortOf(r.strategyId)) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')
})
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + usd(Math.abs(v))
const tiles = computed(() => [
  { id: 'open', label: 'Open', n: openRows.value.length, color: C.open, sub: openRows.value.length ? `open P&L ${signed(openPnl.value)}` : 'no open trades', tone: openRows.value.length ? (openPnl.value >= 0 ? 'up' : 'down') : '' },
  { id: 'pending', label: 'Waiting', n: pendRows.value.length, color: C.pend, sub: 'fills at the open', tone: '' },
  { id: 'closed', label: 'Closed', n: closedCount.value, color: C.down, sub: closedCount.value ? `realized ${signed(realized.value)}` : 'none yet', tone: closedCount.value ? (realized.value >= 0 ? 'up' : 'down') : '' },
  { id: 'skipped', label: 'Skipped', n: nSkipped.value, color: C.skip, sub: 'no room / caps', tone: '' },
  { id: 'skipped', label: 'Rejected', n: nVetoed.value + nCancelled.value, color: C.veto, sub: `${nVetoed.value} vetoed · ${nCancelled.value} cancelled`, tone: '' },
].map((t, i) => ({ ...t, id: t.id, key: i })))
const tabs = computed(() => [
  { id: 'all', label: 'All', n: '' },
  { id: 'open', label: 'Open', n: openRows.value.length },
  { id: 'pending', label: 'Waiting', n: pendRows.value.length + (prov.value?.counts?.likely ?? 0) },
  { id: 'closed', label: 'Closed', n: closedCount.value },
  { id: 'skipped', label: 'Not taken', n: nSkipped.value + nVetoed.value + nCancelled.value },
  { id: 'skeptic', label: 'Skeptic', n: '' },
  { id: 'variants', label: 'Variants', n: '' },
  { id: 'sleeves', label: 'By strategy', n: '' },
  { id: 'activity', label: 'Activity', n: '' },
].filter((t) => !props.sleeveId || !['skeptic', 'variants', 'sleeves'].includes(t.id))) // one strategy: its own lists only
// per-reason counts (pf.skipReasons plus the same aggregates for vetoes and cancels)
const reasonChips = computed(() => {
  const p = pf.value
  const counts = sleeve.value
    ? mergeCounts(...ntAll.value.map((n) => ({ [n.key]: 1 }) as Partial<Record<ReasonKey, number>>))
    : mergeCounts(countByReason(p?.skipReasons), countByReason(p?.vetoReasons), countByReason(p?.cancelReasons))
  return REASON_ORDER.filter((k) => (counts[k] ?? 0) > 0).map((k) => ({ key: k, n: counts[k] as number }))
})

// ---- trade detail panel: the selected trade follows ?t=<kind>:<id>, so a trade can be linked ----
function pick(kind: TradeKind | 'skip' | 'veto' | 'cancel' | null, o?: any) {
  const t = kind && o ? `${kind}:${String(o._id ?? o.id)}` : undefined
  router.replace({ query: { ...route.query, t } }).catch(() => {})
}
const selRow = computed<TradeRow | null>(() => {
  const q = String(route.query.t || '')
  const k = q.indexOf(':')
  if (k < 0 || !pf.value) return null
  const kind = q.slice(0, k) as TradeKind, id = q.slice(k + 1)
  const list: any[] = kind === 'open' ? pf.value.open || [] : kind === 'pending' ? pf.value.pending || [] : kind === 'closed' ? pf.value.closed || [] : ntAll.value.filter((n) => n.kind === kind)
  const o = list.find((x) => String(x._id ?? x.id) === id)
  if (!o) return null
  if (kind === 'skip' || kind === 'veto' || kind === 'cancel') {
    const src = (kind === 'skip' ? pf.value.skipped : kind === 'veto' ? pf.value.vetoed : pf.value.cancelled) || []
    const raw = src.find((x: any) => String(x._id) === id)
    return rowOf(kind, raw ?? { ...o, statusReason: o.reason, signalDate: o.when })
  }
  return rowOf(kind, o)
})

// ---- row helpers ----
const LIM = { open: 8, pend: 6, closed: 6, nt: 10 }
const more = reactive({ open: false, pend: false, closed: false, nt: false })
const openShown = computed(() => (tab.value !== 'all' || more.open ? openRows.value : openRows.value.slice(0, LIM.open)))
const pendShown = computed(() => (tab.value !== 'all' || more.pend ? pendRows.value : pendRows.value.slice(0, LIM.pend)))
const closedShown = computed(() => (tab.value !== 'all' || more.closed ? closedRows.value : closedRows.value.slice(0, LIM.closed)))
const ntShown = computed(() => (tab.value !== 'all' || more.nt ? ntRows.value : ntRows.value.slice(0, LIM.nt)))
const gaugeOf = (o: any) => gauge(o.entry, o.price ?? o.entry, o.stop, o.target)
const gaugeTitle = (o: any) => `stop ${o.stop != null ? usd(o.stop) : '—'} · entry ${usd(o.entry)} · now ${usd(o.price)} · ${o.target ? 'target ' + usd(o.target) : 'no fixed target'}`
const held = (c: any) => daysBetween(c.entryDate, c.exitDate)
const skOf = (r: any) => r.skeptic || skPreview.value[r._id] || null
const wrap = computed(() => (tab.value === 'pending' ? ProvisionalList : 'div'))
const wrapProps = computed(() => (tab.value === 'pending' ? { b: prov.value, shortOf } : {}))

// ---- sparklines: the last 30 real daily closes of each open stock (same source as the live view), then the current price ----
const sparks = reactive<Record<string, number[]>>({})
const asked = new Set<string>()
async function loadSparks(syms: string[]) {
  const todo = syms.filter((s) => !asked.has(s))
  todo.forEach((s) => asked.add(s))
  const worker = async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      try { sparks[s] = ((await lquidApi.stock(s)).data.chart || []).slice(-30).map((b: any) => b.c).filter((v: any) => isFinite(v)) } catch { sparks[s] = [] }
    }
  }
  await Promise.all([worker(), worker(), worker()])
}
const sparkD = (pts: number[]) => {
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1
  return pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 110).toFixed(1)} ${(26 - ((v - lo) / span) * 24).toFixed(1)}`).join(' ')
}

const weights = ref<any>(null)
const loadWeights = () => lquidApi.weights().then((r) => (weights.value = r.data)).catch(() => {})
const wLine = computed(() => weightLine(weights.value, (f) => shortOf(f)))
const life = ref<any>(null)
const loadLife = () => lquidApi.lifecycle().then((r) => (life.value = r.data)).catch(() => {})
const bLine = computed(() => benchLine(life.value, (f) => strategyCode(f)))
const skPreview = ref<Record<string, any>>({})
const loadSk = () => lquidApi.skepticPreview().then((r) => (skPreview.value = r.data || {})).catch(() => {})
const prov = ref<any>(null)
const loadProv = () => lquidApi.provisional().then((r) => (prov.value = r.data)).catch(() => { if (!prov.value) prov.value = { board: [], review: [] } })
let poll: any
onMounted(async () => {
  loadProv()
  loadSk()
  loadWeights()
  loadLife()
  poll = setInterval(() => { loadProv(); loadSk() }, 30000)
  try { await store.loadPortfolio() } catch { /* shows Loading */ }
  loadSparks([...new Set<string>((pf.value?.open || []).map((o: any) => o.symbol))])
})
onBeforeUnmount(() => clearInterval(poll))
</script>

<style scoped>
.tv { --up: #3ED67A; --down: #FB7185; }
.tv .up { color: var(--up); } .tv .down { color: var(--down); }
.tv-tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.tv-tile { position: relative; overflow: hidden; border: 1px solid #1c3324; background: #101f15; border-radius: 14px; padding: 12px 16px; display: block; }
.tv-tile:hover { border-color: var(--c); }
.tv-tile:before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--c); }
.tv-k { display: flex; align-items: center; gap: 8px; font-size: 12px; text-transform: uppercase; letter-spacing: .1em; color: #8fa396; font-weight: 700; }
.tv-k i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.tv-n { font-size: 30px; font-weight: 800; line-height: 1.1; margin-top: 4px; font-variant-numeric: tabular-nums; }
.tv-s { font-size: 12px; color: #8fa396; margin-top: 2px; }
.tv-wt { font-size: 12px; color: #8fa396; margin-top: -2px; cursor: help; }
.tv-allbar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; gap: 2px; }
.tv-allbar i { display: block; min-width: 2px; }
.tv-strats { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.tv-lbl { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; font-weight: 700; color: #8fa396; }
.tv-sp { display: inline-flex; align-items: center; gap: 7px; border: 1px solid #1c3324; border-radius: 999px; padding: 5px 11px; font-size: 13px; background: rgba(255,255,255,.02); }
.tv-sp i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.tv-sp.on { border-color: #3ed67a; background: rgba(62,214,122,.08); }
.tv-sp.fresh { border-style: dashed; border-color: rgba(62,214,122,.45); }
.tv-sp b { font-weight: 700; } .tv-sp b.z { color: #8fa396; }
.tv-new { color: #3ed67a; font-size: 10px; }
.tv-ret { font-style: normal; font-size: 10px; color: #8fa396; }
.tv-lbl2 { font-size: 11px; color: #8fa396; }
.tv-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; align-items: start; }
.tv-cols.one { grid-template-columns: minmax(0, 1fr); }
.tv-sec { margin-top: 2px; margin-bottom: 14px; }
.tv-sh { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
.tv-sh > i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.tv-sh h2 { font-size: 14px; letter-spacing: .1em; text-transform: uppercase; font-weight: 800; }
.tv-sh .cnt { font-size: 13px; color: #8fa396; }
.tv-empty { border: 1px dashed #1c3324; border-radius: 12px; padding: 14px 16px; font-size: 14px; color: #8fa396; }
.tv-note { font-size: 12px; color: #8fa396; margin-top: 4px; }
.tv-more { font-size: 12px; color: #8fa396; padding: 2px 4px; }
.tv-more:hover { color: #edf5ef; }
.tv-row { position: relative; overflow: hidden; display: grid; align-items: center; gap: 14px; border: 1px solid #1c3324; background: #101f15; border-radius: 12px; padding: 8px 14px 8px 18px; margin-bottom: 6px; }
.tv-click { cursor: pointer; transition: border-color .15s; }
.tv-click:hover, .tv-click:focus-visible { border-color: #2c5a3c; outline: none; }
.tv-row:before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--c, #7dd3fc); }
.tv-row.rup { --c: #3ed67a; } .tv-row.rdn { --c: #fb7185; }
.tv-open { grid-template-columns: 78px 140px 120px minmax(190px, 1fr) 90px 100px; }
.tv-closed { grid-template-columns: 78px 170px 130px minmax(0, 1fr) 150px; }
.tv-pend { grid-template-columns: 90px 160px 120px minmax(0, 1fr) auto; --c: #fbbf24; }
.tv-nt { grid-template-columns: 90px 130px 130px minmax(0, 1fr); }
.tv-tk { font-size: 18px; font-weight: 800; display: block; line-height: 1.15; }
.tv-tk:hover { text-decoration: underline; }
.tv-co { font-size: 11px; color: #8fa396; display: block; }
.tv-chip { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 3px 9px; font-size: 12px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.1); white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; justify-self: start; }
.tv-chip i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.tv-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; border-radius: 999px; padding: 3px 8px; white-space: nowrap; border: 1px solid; justify-self: start; }
.tv-pill.open { background: rgba(125,211,252,.1); color: #7dd3fc; border-color: rgba(125,211,252,.4); }
.tv-pill.open i { width: 7px; height: 7px; border-radius: 50%; background: #7dd3fc; }
.tv-pill.pend { background: rgba(251,191,36,.1); color: #fbbf24; border-color: rgba(251,191,36,.45); }
.tv-pill.win { background: rgba(62,214,122,.12); color: #3ed67a; border-color: rgba(62,214,122,.4); }
.tv-pill.loss { background: rgba(251,113,133,.12); color: #fb7185; border-color: rgba(251,113,133,.4); }
.tv-gauge { min-width: 0; }
.tv-pb { position: relative; height: 8px; border-radius: 5px; background: linear-gradient(90deg, rgba(251,113,133,.55), rgba(251,113,133,.12) var(--e), rgba(62,214,122,.12) var(--e), rgba(62,214,122,.55)); }
.tv-pb .e { position: absolute; top: -4px; width: 2px; height: 16px; background: #edf5ef; left: var(--e); }
.tv-pb .n { position: absolute; top: -4px; width: 16px; height: 16px; margin-left: -8px; border-radius: 50%; left: var(--n); background: var(--c); border: 2px solid #07110a; box-shadow: 0 0 8px var(--c); }
.tv-pbl { display: flex; justify-content: space-between; gap: 6px; font-size: 10px; color: #8fa396; margin-top: 6px; white-space: nowrap; }
.tv-pbl .r { color: #fb7185; } .tv-pbl .g { color: #3ed67a; }
.tv-spark { width: 90px; height: 28px; }
.tv-spark path { fill: none; stroke-width: 2; vector-effect: non-scaling-stroke; }
.tv-pnl { font-size: 19px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
.tv-pnl small { display: block; font-size: 11px; font-weight: 600; }
.tv-dv { position: relative; height: 12px; border-radius: 6px; background: rgba(255,255,255,.05); }
.tv-dv:after { content: ''; position: absolute; left: 50%; top: -3px; width: 2px; height: 18px; background: rgba(255,255,255,.35); }
.tv-dv i { position: absolute; top: 0; bottom: 0; border-radius: 6px; }
.tv-dv i.up { background: #3ed67a; } .tv-dv i.down { background: #fb7185; }
.tv-wtext { font-size: 12px; color: #8fa396; }
.tv-sk { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; border-radius: 999px; padding: 3px 9px; border: 1px solid #a78bfa; color: #c4b5fd; white-space: nowrap; }
.tv-sk svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tv-sk.shadow { border-style: dashed; }
.tv-sk.PASS { border-color: rgba(62,214,122,.5); color: #3ed67a; }
.tv-sk.REDUCE { border-color: rgba(251,191,36,.5); color: #fbbf24; }
.tv-sk.none { border-color: #1c3324; color: #8fa396; }
.tv-why { display: flex; align-items: center; gap: 8px; font-size: 13px; min-width: 0; }
.tv-why > span:last-child { min-width: 0; overflow-wrap: anywhere; }
.ic { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; flex: none; }
.ic svg, .tv-rc svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tv-reasons { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.tv-rc { display: inline-flex; align-items: center; gap: 7px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); border-radius: 999px; padding: 3px 10px 3px 4px; font-size: 12px; }
.tv-rc .ic { width: 22px; height: 22px; border-radius: 6px; background: rgba(148,163,184,.12); color: #94a3b8; }
.tv-rc b { font-weight: 700; margin-left: 2px; }
.tv-rc.on { border-color: #3ed67a; background: rgba(62,214,122,.08); }
.tv-legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: #8fa396; align-items: center; }
.tv-legend b { color: #edf5ef; }
.tv-legend i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-right: 4px; }

@media (max-width: 1559px) { .tv-cols { grid-template-columns: minmax(0, 1fr); } }
@media (min-width: 1300px) { .tv:not(.tv-emb) { width: min(1760px, calc(100vw - 64px)); max-width: none; margin-left: 50%; transform: translateX(-50%); } }
.tv-emb .tv-cols { grid-template-columns: minmax(0, 1fr); }
.tv-emb .tv-tiles { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
@media (max-width: 720px) {
  .tv-tiles { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .tv-tile { grid-column: span 2; padding: 10px 12px; }
  .tv-tile:nth-child(n + 4) { grid-column: span 3; }
  .tv-n { font-size: 26px; } .tv-k { font-size: 11px; letter-spacing: .06em; }
  .tv-row { gap: 6px 10px; padding: 9px 12px 9px 16px; }
  .tv-open { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'pill sym pnl' 'chip chip spark' 'gauge gauge gauge'; }
  .tv-open .tv-pill { grid-area: pill; } .tv-open .tv-sym { grid-area: sym; } .tv-open .tv-pnl { grid-area: pnl; }
  .tv-open .tv-chip { grid-area: chip; } .tv-open .tv-spark { grid-area: spark; width: 90px; } .tv-open .tv-gauge { grid-area: gauge; }
  .tv-closed { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'pill sym pnl' 'chip chip chip' 'dv dv dv'; }
  .tv-closed .tv-pill { grid-area: pill; } .tv-closed .tv-sym { grid-area: sym; } .tv-closed .tv-pnl { grid-area: pnl; } .tv-closed .tv-chip { grid-area: chip; } .tv-closed .tv-dv { grid-area: dv; }
  .tv-pend { grid-template-columns: auto minmax(0, 1fr); grid-template-areas: 'pill sym' 'chip chip' 'text text' 'sk sk'; }
  .tv-pend .tv-pill { grid-area: pill; } .tv-pend .tv-sym { grid-area: sym; } .tv-pend .tv-chip { grid-area: chip; } .tv-pend .tv-wtext { grid-area: text; } .tv-pend .tv-sk { grid-area: sk; justify-self: start; }
  .tv-nt { grid-template-columns: auto minmax(0, 1fr); grid-template-areas: 'pill sym' 'chip chip' 'why why'; }
  .tv-nt .tv-pill { grid-area: pill; } .tv-nt .tv-sym { grid-area: sym; } .tv-nt .tv-chip { grid-area: chip; } .tv-nt .tv-why { grid-area: why; }
}
</style>
