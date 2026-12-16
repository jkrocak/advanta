<template>
  <div class="space-y-4" data-testid="sleeves-page">
    <div v-if="!embedded" class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 class="text-2xl font-semibold">Sleeves</h1>
      <span class="text-sm muted">each strategy's slice of the shared $10,000 paper portfolio · simulated fills only</span>
    </div>
    <PageGuide v-if="!embedded" id="sleeves" />
    <div class="grid gap-4" :class="{ 'lg:grid-cols-[290px_minmax(0,1fr)]': !embedded }">
      <!-- the list -->
      <aside v-if="!embedded" class="space-y-2" data-testid="sl-list">
        <label class="block lg:hidden">
          <span class="sr-only">Strategy</span>
          <select class="dx-select" :value="archive || frozen ? '' : id" data-testid="sleeve-select" @change="(e: any) => e.target.value && router.push(`/paper?s=${e.target.value}`)">
            <optgroup v-for="g in listGroups" :key="g.label" :label="g.label"><option v-for="x in g.items" :key="x.id" :value="x.id">{{ strategyCode(x.id) }} · {{ x.name }}</option></optgroup>
            <option v-if="archive || frozen" value="">{{ p?.control ? `${id} (retired, read-only)` : 'Archived account (read-only)' }}</option>
          </select>
        </label>
        <nav class="hidden max-h-[78vh] space-y-3 overflow-y-auto pr-1 lg:block">
          <div v-for="g in listGroups" :key="g.label" class="space-y-1" :data-testid="g.testid">
            <div class="card-title !mb-1" :title="g.tip">{{ g.label }} <span class="muted">· {{ g.items.length }}</span></div>
            <RouterLink v-for="x in g.items" :key="x.id" :to="`/paper?s=${x.id}`" class="dx-item" :class="{ on: x.id === id && !archive }" :data-testid="'sl-item-' + x.id">
              <span class="dx-code" :style="{ borderColor: sleeveColor(x.id) }">{{ strategyCode(x.id) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ x.name }}</span>
                <span class="block truncate text-[11px] muted">{{ miniOf(x.id) }}</span>
              </span>
              <span v-if="cmp(x.id)" class="text-xs font-semibold tabular-nums" :class="tone(cmp(x.id).pnl)">{{ signedUsd(cmp(x.id).pnl) }}</span>
            </RouterLink>
          </div>
        </nav>
      </aside>

      <!-- the detail -->
      <section class="min-w-0 space-y-5" data-testid="sl-detail">
        <div class="card space-y-2">
          <div v-if="!embedded" class="flex flex-wrap items-center gap-2">
            <span class="dx-code lg" :style="{ borderColor: sleeveColor(id) }">{{ strategyCode(id) }}</span>
            <h2 class="min-w-0 flex-1 basis-48 text-xl font-semibold [overflow-wrap:anywhere]">{{ p?.strategy?.name || nameOf(id) }}</h2>
            <span v-if="frozen" class="dx-pill">archived · read-only</span>
            <span v-else-if="p?.account" class="dx-pill good">trading on paper</span>
          </div>
          <p class="muted text-sm"><span v-if="p?.strategy">{{ p.strategy.key ?? `${p.strategy.id}@${p.strategy.version}` }}{{ p.strategy.rung && p.strategy.rung !== 'daily' ? ` · ${p.strategy.rung} bars` : '' }} · </span>Forward test since {{ p?.account?.startedOn || '—' }} · {{ frozen ? 'final' : 'last processed' }} {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? 'bar' : 'session' }} {{ p?.account?.lastProcessedDate || '—' }}{{ frozen ? ' (archived)' : '' }}. Simulated fills only, nothing is sent to a broker.</p>
          <p class="inline-block rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-200" data-testid="paper-note">PAPER · {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? PAPER_NOTE_INTRADAY : PAPER_NOTE }}</p>
          <p v-if="p?.sleeve" class="text-sm" data-testid="sleeve-note">This strategy is a sleeve of the one shared portfolio: it draws from the same cash, at most {{ pct(p.alloc?.maxSleevePct, 0) }} of equity, one trade at most {{ pct(p.alloc?.maxPositionPct, 0) }}. <RouterLink to="/" class="text-lq-soft hover:underline">Portfolio →</RouterLink><template v-if="p.archivedAccount"> · <RouterLink :to="strategyHref(id, 'money', { archive: '1' })" class="muted underline">archived $10k account (before {{ String(p.archivedAccount.archivedAt).slice(0, 10) }})</RouterLink></template></p>
          <div v-else-if="p?.control" class="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm" data-testid="control-note">
            <div class="font-semibold text-lq-text" data-testid="archive-head">Archived {{ archDate || 'Dec 4, 2026' }} — final state, read-only</div>
            <div class="muted">Retired random-entry account. Everything below is frozen at its final bar before archive ({{ p.account?.lastProcessedDate || '—' }}); nothing here updates. Its comparison now lives on each range strategy's own trades as the counterpart.</div>
          </div>
          <div v-else-if="p?.archived" class="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm" data-testid="archive-note">
            <div class="font-semibold text-lq-text" data-testid="archive-head">Archived {{ archDate || '—' }} — final state, read-only</div>
            <div class="muted">The per-strategy $10,000 account from before the shared portfolio, frozen at its final bar before archive ({{ p.account?.lastProcessedDate || '—' }}); nothing here updates. {{ p.account?.archiveNote }} <RouterLink :to="strategyHref(id, 'money')" class="text-lq-soft hover:underline">current sleeve →</RouterLink></div>
          </div>
        </div>

        <div v-if="guide && !frozen && !embedded" class="card" data-testid="sl-plain">
          <div class="flex flex-wrap items-baseline gap-2">
            <h3 class="card-title !mb-0">In plain words</h3>
            <RouterLink :to="strategyHref(id, 'overview')" class="dx-link ml-auto text-xs" data-testid="sl-how">How it works, drawn →</RouterLink>
          </div>
          <p class="mt-2 text-[15px] leading-relaxed">{{ guide.plain }}</p>
          <div class="mt-3 grid gap-4 md:grid-cols-2">
            <div><div class="dx-sub">What it waits for</div><ol class="dx-ol !text-[13px]"><li v-for="(x, k) in guide.looksFor" :key="k">{{ x }}</li></ol></div>
            <div class="space-y-3"><div><div class="dx-sub">How a trade ends</div><p class="text-sm">{{ guide.exits }}</p></div><div class="dx-risk"><div class="dx-sub">What can go wrong</div><p class="text-sm">{{ guide.risk }}</p></div></div>
          </div>
        </div>

    <p v-if="p && !p.account" class="card muted">This opens on the next run.</p>
    <div v-if="p?.account && p.sleeve" class="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="sleeve-cards">
      <div class="card"><div class="card-title">In trades</div><div class="text-xl font-semibold tabular-nums">{{ usd(p.account.inUse, 0) }}</div><div class="text-sm muted">{{ pct(p.account.inUsePct, 1) }} of {{ pct(p.account.capPct, 0) }} cap</div></div>
      <div class="card"><div class="card-title">P&amp;L</div><div class="text-xl font-semibold tabular-nums" :class="p.account.pnl > 0 ? 'up' : p.account.pnl < 0 ? 'down' : ''">{{ usd(p.account.pnl) }}</div><div class="text-sm muted">closed {{ usd(p.account.realized, 0) }} · open {{ usd(p.account.unrealized, 0) }}</div></div>
      <div class="card"><div class="card-title">Closed trades</div><div class="text-xl font-semibold">{{ p.scorecard.trades }}</div><div class="text-sm muted">{{ p.scorecard.wins }} wins · win rate {{ p.scorecard.winRate == null ? '—' : pct(p.scorecard.winRate, 0) }}</div></div>
      <div class="card"><div class="card-title">Average R</div><div class="text-xl font-semibold">{{ rr(p.scorecard.avgR) }}</div><div class="text-sm muted">total {{ rr(p.scorecard.totalR) }}</div></div>
      <RouterLink :to="strategyHref(id, 'trades', { tab: 'skipped' })" class="card hover:bg-white/5"><div class="card-title">Skipped</div><div class="text-xl font-semibold">{{ p.skippedTotal ?? 0 }}</div><div class="text-sm muted">signals with no room</div></RouterLink>
    </div>

        <div v-if="p?.account && p.open?.length" class="card space-y-3" data-testid="sl-open-drawn">
          <div class="flex flex-wrap items-baseline gap-2">
            <h3 class="card-title !mb-0">Open trades, drawn</h3>
            <span class="text-xs muted">entry, stop and target on each chart · click one for the story</span>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            <div v-for="o in p.open.slice(0, 6)" :key="o._id" role="button" tabindex="0" class="sl-ex" :aria-label="`${o.symbol}: trade details`" @click="openTrade('open', o)" @keydown.enter.prevent="openTrade('open', o)"><ExampleCard :ex="toExample(rowOf('open', o))" /></div>
          </div>
          <p v-if="p.open.length > 6" class="text-xs muted">The other {{ p.open.length - 6 }} are in the table below.</p>
        </div>
    <AlabLadderCard v-if="id === 'alab_channel'" />
    <div v-if="id === 'session_model' && sess" class="card space-y-3" data-testid="session-log">
      <div class="card-title">Session log (forward only, from {{ sess.startedOn }})</div>
      <p class="text-xs muted">Sessions in US Central time: Asia {{ sess.sessionsCt.asia }}, London {{ sess.sessionsCt.london }}, New York {{ sess.sessionsCt.newYork }}; the trigger bar must close by 11:00 CT. One row per day and instrument; the long side is traded on paper, the short mirror is only recorded. Counts below are setups seen, not results.</p>
      <div class="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div><div class="text-xs muted">Days read</div><div class="text-lg font-semibold tabular-nums">{{ sess.counts.daysRead }}</div></div>
        <div><div class="text-xs muted">Setups (long + short)</div><div class="text-lg font-semibold tabular-nums">{{ sess.counts.setups }}</div></div>
        <div><div class="text-xs muted">Long entered</div><div class="text-lg font-semibold tabular-nums">{{ sess.counts.longEntered }}</div></div>
        <div><div class="text-xs muted">Long not entered</div><div class="text-lg font-semibold tabular-nums">{{ sess.counts.longSkipped }}</div></div>
        <div><div class="text-xs muted">Short observed</div><div class="text-lg font-semibold tabular-nums">{{ sess.counts.shortObserved }}</div></div>
      </div>
      <div v-if="!sess.days.length" class="text-sm muted">No session read yet. The first read is today's New York session after 08:30 CT.</div>
      <ul v-else class="space-y-1.5 text-sm">
        <li v-for="d in sess.days" :key="d.date + d.symbol" class="flex flex-wrap items-baseline gap-x-2">
          <span class="w-24 tabular-nums muted">{{ d.date }}</span><b class="w-14">{{ d.symbol }}</b>
          <span class="rounded-full bg-white/5 px-2 py-0.5 text-[11px] ring-1 ring-white/10">{{ d.status }}{{ d.status === 'signal' ? ' · ' + d.side : '' }}</span>
          <span class="min-w-0 flex-1 text-xs muted">{{ d.tradeNote || d.note }}</span>
        </li>
      </ul>
    </div>
    <div v-if="p?.counterpart" class="card" data-testid="counterpart-card">
      <div class="card-title">Versus its random counterpart</div>
      <p class="text-xs muted">Each trade of this strategy is paired with a random stock bought at the same moment, with the same stop and target distances and the same dollars. It is a logged comparison, never a trade.</p>
      <div v-if="p.counterpart.pairs" class="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div><div class="text-xs muted">This strategy, P&amp;L</div><div class="text-lg font-semibold tabular-nums" :class="p.counterpart.strategy.pnl > 0 ? 'up' : p.counterpart.strategy.pnl < 0 ? 'down' : ''">{{ usd(p.counterpart.strategy.pnl) }}</div></div>
        <div><div class="text-xs muted">Counterpart, P&amp;L</div><div class="text-lg font-semibold tabular-nums" :class="p.counterpart.counterpart.pnl > 0 ? 'up' : p.counterpart.counterpart.pnl < 0 ? 'down' : ''">{{ usd(p.counterpart.counterpart.pnl) }}</div></div>
        <div><div class="text-xs muted">This strategy, average R</div><div class="text-lg font-semibold tabular-nums">{{ rr(p.counterpart.strategy.avgR) }}</div></div>
        <div><div class="text-xs muted">Counterpart, average R</div><div class="text-lg font-semibold tabular-nums">{{ rr(p.counterpart.counterpart.avgR) }}</div></div>
      </div>
      <p class="mt-2 text-sm muted">{{ p.counterpart.pairs ? `Closed pairs: ${p.counterpart.pairs}; the strategy beat its counterpart in ${p.counterpart.strategyWins}.` : 'No closed pairs yet; results appear as trades close.' }} {{ p.counterpart.withCounterpart }} of {{ p.counterpart.trades }} trades have a counterpart logged.</p>
    </div>
    <div v-if="p?.account && !p.sleeve" class="grid gap-4 md:grid-cols-5">
      <div class="card"><div class="card-title">Equity (paper)</div><div class="text-xl font-semibold">{{ usd(p.account.equity) }}</div><div class="text-sm" :class="p.account.returnPct >= 0 ? 'up' : 'down'">{{ pct(p.account.returnPct, 2, true) }}</div></div>
      <div class="card"><div class="card-title">Cash</div><div class="text-xl font-semibold">{{ usd(p.account.cash) }}</div><div class="text-sm muted">in positions {{ usd(p.account.positionsValue) }}</div></div>
      <div class="card"><div class="card-title">Closed trades</div><div class="text-xl font-semibold">{{ p.scorecard.trades }}</div><div class="text-sm muted">{{ p.scorecard.wins }} wins · win rate {{ p.scorecard.winRate == null ? '—' : pct(p.scorecard.winRate, 0) }}</div></div>
      <div class="card"><div class="card-title">Average R</div><div class="text-xl font-semibold">{{ rr(p.scorecard.avgR) }}</div><div class="text-sm muted">total {{ rr(p.scorecard.totalR) }}</div></div>
      <div class="card"><div class="card-title">Max drawdown</div><div class="text-xl font-semibold">{{ pct(p.account.maxDrawdown, 1) }}</div><div class="text-sm muted">{{ num(p.scorecard.maxDrawdownR, 1) }}R in trade terms</div></div>
    </div>

    <div v-if="p?.account && !p.sleeve" class="card">
      <div class="card-title">Equity curve</div>
      <EquityChart :curve="p.equityCurve || []" />
    </div>

    <details v-if="p?.account" class="sl-tables" :open="!embedded || tablesOpen" data-testid="sl-tables" @toggle="tablesOpen = ($event.target as HTMLDetailsElement).open">
      <summary class="sl-sum"><span>Detailed tables</span><small>open {{ p.open.length }} · pending {{ p.pending.length }} · closed {{ p.totals?.closed ?? p.closed.length }} · orders {{ p.totals?.orders ?? p.recentOrders.length }} · ledger {{ p.totals?.ledger ?? p.ledger.length }} · sort, filter, CSV</small></summary>
      <div class="mt-4 space-y-5">
    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Open positions ({{ p.open.length }})</div>
      <DataTable :cols="openColsX" :rows="p.open" prefix="o_" clickable @row="(r: any) => openTrade('open', r)" :default-sort="{ key: 'pnl', dir: 'desc' }" csv-name="lquid-open-positions" :row-key="(r: any) => r._id" empty-text="No open positions.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'">
            <RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline" @click.stop>{{ row.symbol }}</RouterLink>
            <div v-if="row.counterpart?.symbol" class="cp-sub lg:hidden" data-testid="counterpart-sub">
              vs {{ row.counterpart.symbol }}
              <span class="tabular-nums" :class="cpTone(row.counterpart.r)">{{ row.counterpart.r == null ? '—' : rr(row.counterpart.r) }}</span>
              <span class="tabular-nums" :class="cpTone(row.counterpart.pnl)">{{ row.counterpart.pnl == null ? '—' : usd(row.counterpart.pnl) }}</span>
              <span v-if="row.counterpart.status === 'open'">open</span>
            </div>
          </template>
          <span v-else-if="col.key === 'pnl'" :class="row.unrealized >= 0 ? 'up' : 'down'">{{ usd(row.unrealized) }}</span>
          <span v-else-if="col.key === 'cpr' || col.key === 'cpp'" :class="cpTone(value)">{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Pending, fill at next {{ p?.strategy?.rung && p.strategy.rung !== 'daily' ? 'bar\'s open' : 'open' }} ({{ p.pending.length }})</div>
      <DataTable :cols="pendCols" :rows="p.pending" prefix="p_" :default-sort="{ key: 'signal', dir: 'desc' }" :row-key="(r: any) => r._id" empty-text="No pending orders.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline" @click.stop>{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'why' || col.key === 'news' || col.key === 'ctx'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Closed trades ({{ p.closed.length }}<template v-if="capped('closed')"> newest of {{ p.totals.closed }}</template>)</div>
      <p v-if="capped('closed')" class="px-4 pb-2 text-xs text-amber-200" data-testid="capped-closed">Showing the newest {{ p.closed.length }} of {{ p.totals.closed }} closed trades. The scorecard, equity and drawdown above use all of them.</p>
      <RowFilters prefix="t" cat-label="Exit reason" :options="reasons" dates :shown="closedF.length" :total="p.closed.length" />
      <DataTable :cols="closedColsX" :rows="closedF" prefix="t_" clickable @row="(r: any) => openTrade('closed', r)" :default-sort="{ key: 'exit', dir: 'desc' }" csv-name="lquid-closed-trades" :row-key="(r: any) => r._id" empty-text="No closed trades match. Win rate and average R appear here as trades close.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'">
            <RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline" @click.stop>{{ row.symbol }}</RouterLink>
            <div v-if="row.counterpart?.symbol" class="cp-sub lg:hidden" data-testid="counterpart-sub">
              vs {{ row.counterpart.symbol }}
              <span class="tabular-nums" :class="cpTone(row.counterpart.r)">{{ row.counterpart.r == null ? '—' : rr(row.counterpart.r) }}</span>
              <span class="tabular-nums" :class="cpTone(row.counterpart.pnl)">{{ row.counterpart.pnl == null ? '—' : usd(row.counterpart.pnl) }}</span>
              <span v-if="row.counterpart.status === 'open'">open</span>
            </div>
          </template>
          <span v-else-if="col.key === 'pnl'" :class="row.pnl >= 0 ? 'up' : 'down'">{{ usd(row.pnl) }}</span>
          <span v-else-if="col.key === 'cpr' || col.key === 'cpp'" :class="cpTone(value)">{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</span>
          <span v-else-if="col.key === 'reason'" class="capitalize">{{ value }}</span>
          <span v-else-if="col.key === 'news' || col.key === 'ver' || col.key === 'ctx' || col.key === 'xctx'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Orders: filled and skipped ({{ p.recentOrders.length }}<template v-if="capped('orders')"> newest of {{ p.totals.orders }}</template>)</div>
      <p v-if="capped('orders')" class="px-4 pb-2 text-xs text-amber-200">Showing the newest {{ p.recentOrders.length }} of {{ p.totals.orders }} orders.</p>
      <RowFilters prefix="r" cat-label="Status" :options="statuses" dates :shown="ordersF.length" :total="p.recentOrders.length" />
      <DataTable :cols="orderCols" :rows="ordersF" prefix="r_" :default-sort="{ key: 'signal', dir: 'desc' }" csv-name="lquid-orders" :row-key="(r: any) => r._id" empty-text="No orders match.">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'symbol'"><RouterLink :to="`/stocks/${row.symbol}`" class="font-semibold hover:underline" @click.stop>{{ row.symbol }}</RouterLink></template>
          <span v-else-if="col.key === 'status'" class="capitalize" :class="row.status === 'vetoed' ? 'text-red-300' : row.status === 'skipped' ? 'text-amber-200' : ''">{{ value }}</span>
          <span v-else-if="col.key === 'detail' || col.key === 'news'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>

    <div v-if="p?.account" class="card overflow-hidden px-0 pb-0">
      <div class="card-title px-4">Ledger, append-only ({{ p.ledger.length }}<template v-if="capped('ledger')"> newest of {{ p.totals.ledger }}</template>)</div>
      <p v-if="capped('ledger')" class="px-4 pb-2 text-xs text-amber-200">Showing the newest {{ p.ledger.length }} of {{ p.totals.ledger }} ledger rows.</p>
      <RowFilters prefix="l" cat-label="Type" :options="kinds" dates :shown="ledgerF.length" :total="p.ledger.length" />
      <DataTable :cols="ledgerCols" :rows="ledgerF" prefix="l_" :default-sort="{ key: 'date', dir: 'desc' }" csv-name="lquid-ledger" :row-key="(r: any) => r._id" empty-text="No ledger rows match.">
        <template #cell="{ col, row, value }">
          <span v-if="col.key === 'kind'" class="capitalize">{{ value }}</span>
          <span v-else-if="col.key === 'memo'" class="muted text-xs">{{ value }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '') }}</template>
        </template>
      </DataTable>
    </div>
      </div>
    </details>
      </section>
    </div>
    <TradeDrawer :row="drawer" :name="p?.strategy?.short || nameOf(id)" @close="drawer = null" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import DataTable from '../components/DataTable.vue'
const EquityChart = defineAsyncComponent(() => import('../components/EquityChart.vue'))
const AlabLadderCard = defineAsyncComponent(() => import('../components/strategy/AlabLadderCard.vue'))
import RowFilters from '../components/RowFilters.vue'
import { usd, pct, num, r as rr } from '../format'
import { filterRows, type Col } from '../lib/table'
import { METRIC_TIPS as T, PAPER_NOTE, PAPER_NOTE_INTRADAY } from '../lib/metrics'
import { ctxLine } from '../lib/context'
import { sleeveColor } from '../lib/sleeves'
import { strategyCode } from '../lib/floor/strategyCode'
import { strategyHref } from '../lib/stocknav'
import { guideFor } from '../lib/strategyGuide'
import { rowOf, toExample, type TradeKind, type TradeRow } from '../lib/tradeStory'
import PageGuide from '../components/ui/PageGuide.vue'
import TradeDrawer from '../components/trade/TradeDrawer.vue'
import ExampleCard from '../components/strategy/ExampleCard.vue'

/** embedded: the Money tab of the Strategies hub (no title, list or plain words: the hub has them) */
defineProps<{ embedded?: boolean }>()
/** the detailed tables fold away inside the Strategies hub (the Trades tab shows the same trades drawn) */
const tablesOpen = ref(false)
const store = useLquidStore()
const newsLine = (n: any) => (n ? `${n.storiesRecent} stories${n.volumeRatio != null ? `, ${n.volumeRatio.toFixed(1)}× normal` : ''}, sent ${n.sentiment == null ? '—' : n.sentiment.toFixed(2)}${n.bad?.length ? `, bad: ${n.bad.map((b: any) => b.category).join('/')}` : ''}${n.absorption ? ', absorbed' : ''}${n.positiveConfirm ? ', confirms' : ''}` : '—')
const route = useRoute()
const router = useRouter()
const qv = (k: string) => (route.query[k] ? String(route.query[k]) : undefined)
const rf = (p: string) => ({ q: qv(p + '_q'), cat: qv(p + '_cat'), from: qv(p + '_from'), to: qv(p + '_to') })
const uniq = (a: any[]) => [...new Set(a.filter(Boolean))].sort() as string[]
const reasons = computed(() => uniq((p.value?.closed || []).map((x: any) => x.exitReason)))
const statuses = computed(() => uniq((p.value?.recentOrders || []).map((x: any) => x.status)))
const kinds = computed(() => uniq((p.value?.ledger || []).map((x: any) => x.kind)))
const closedF = computed(() => filterRows(p.value?.closed || [], rf('t'), { text: (r: any) => r.symbol, cat: (r: any) => r.exitReason, date: (r: any) => r.exitDate }))
const ordersF = computed(() => filterRows(p.value?.recentOrders || [], rf('r'), { text: (r: any) => r.symbol, cat: (r: any) => r.status, date: (r: any) => r.signalDate }))
const ledgerF = computed(() => filterRows(p.value?.ledger || [], rf('l'), { text: (r: any) => r.symbol || '', cat: (r: any) => r.kind, date: (r: any) => r.date }))
const capped = (k: 'closed' | 'orders' | 'ledger') => !!p.value?.totals && p.value.totals[k] > (k === 'closed' ? p.value.closed : k === 'orders' ? p.value.recentOrders : p.value.ledger).length
const R = 'right' as const
const openCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'entryDate', label: 'Entered', get: (r) => r.entryDate },
  { key: 'entry', label: 'Entry', unit: 'USD', get: (r) => r.entry, fmt: (v) => usd(v), align: R },
  { key: 'shares', label: 'Shares', get: (r) => r.shares, align: R },
  { key: 'last', label: 'Last', unit: 'USD', tip: T.close, get: (r) => r.price ?? r.lastClose, fmt: (v) => usd(v), align: R },
  { key: 'stop', label: 'Stop', unit: 'USD', tip: T.stopPrice, get: (r) => r.stop, fmt: (v) => usd(v), align: R },
  { key: 'target', label: 'Target', unit: 'USD', get: (r) => r.target, fmt: (v, r) => (v ? usd(v) : r.partials?.length ? `half sold ${usd(r.partials[0].price)}` : '—'), align: R },
  { key: 'days', label: 'Days', tip: T.days, get: (r) => r.barsHeld ?? 0, align: R },
  { key: 'pnl', label: 'Open P&L', unit: 'USD', tip: T.openPnl, get: (r) => r.unrealized, fmt: (v) => usd(v), align: R },
  { key: 'r', label: 'R', unit: 'R', tip: T.openR, get: (r) => r.openR, fmt: (v) => rr(v), align: R },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
// range strategies only: the logged random counterpart of each trade
const cpHide = 'hidden lg:table-cell' // stacked under the symbol on phone / narrow widths (no extra columns to scroll)
const cpCols: Col[] = [
  { key: 'cps', label: 'Counterpart', tip: 'The random stock paired with this trade (same moment, same stop and target distances)', get: (r) => r.counterpart?.symbol ?? '', cls: cpHide },
  { key: 'cpr', label: 'Counterpart R', unit: 'R', get: (r) => r.counterpart?.r ?? null, fmt: (v, r) => (v == null ? '—' : `${rr(v)}${r.counterpart?.status === 'open' ? ' (open)' : ''}`), align: R, cls: cpHide },
  { key: 'cpp', label: 'Counterpart P&L', unit: 'USD', get: (r) => r.counterpart?.pnl ?? null, fmt: (v) => (v == null ? '—' : usd(v)), align: R, cls: cpHide },
]
const cpTone = (v: number | null | undefined) => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'down')
const openColsX = computed(() => (p.value?.counterpart ? [...openCols, ...cpCols] : openCols))
const closedColsX = computed(() => (p.value?.counterpart ? [...closedCols, ...cpCols] : closedCols))
const pendCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal', tip: 'Signal date', get: (r) => r.signalDate, fmt: (v, r) => `${v} @ ${usd(r.refPrice)}` },
  { key: 'max', label: 'Max paper fill', unit: 'USD', tip: T.maxFill, get: (r) => r.maxEntry, fmt: (v) => (v != null ? usd(v) : 'any'), align: R },
  { key: 'why', label: 'Why', get: (r) => (r.notes || []).join(' · '), sortable: false },
  { key: 'news', label: 'News at signal', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
const closedCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'entry', label: 'Entry date', get: (r) => r.entryDate },
  { key: 'entryPx', label: 'Entry price', unit: 'USD', get: (r) => r.entry, fmt: (v) => usd(v), align: R },
  { key: 'exit', label: 'Exit date', get: (r) => r.exitDate },
  { key: 'exitPx', label: 'Exit price', unit: 'USD', tip: 'Average over all exit fills when part of the position was sold at the target', get: (r) => r.exit, fmt: (v) => usd(v), align: R },
  { key: 'reason', label: 'Reason', get: (r) => (r.partials?.length ? `half at target ${r.partials[0].date}, rest ${r.exitReason}` : r.exitReason) },
  { key: 'pnl', label: 'P&L', unit: 'USD', get: (r) => r.pnl, fmt: (v) => usd(v), align: R },
  { key: 'r', label: 'R', unit: 'R', get: (r) => r.r, fmt: (v) => rr(v), align: R },
  { key: 'news', label: 'News at entry', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
  { key: 'xctx', label: 'Context at exit', tip: T.ctx, get: (r) => ctxLine(r.exitContext), sortable: false },
  { key: 'ver', label: 'Version', get: (r) => `${r.strategyId}@${r.strategyVersion}` },
]
const orderCols: Col[] = [
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol, sticky: true },
  { key: 'signal', label: 'Signal', get: (r) => r.signalDate },
  { key: 'status', label: 'Status', get: (r) => r.status },
  { key: 'detail', label: 'Detail', get: (r) => (r.status === 'filled' ? `${r.shares} @ ${usd(r.fillPrice)} on ${r.fillDate}` : r.statusReason), sortable: false },
  { key: 'news', label: 'News at signal', get: (r) => newsLine(r.news), sortable: false },
  { key: 'ctx', label: 'Context at signal', tip: T.ctx, get: (r) => ctxLine(r.context), sortable: false },
]
const ledgerCols: Col[] = [
  { key: 'date', label: 'Date', get: (r) => r.date },
  { key: 'kind', label: 'Type', get: (r) => r.kind },
  { key: 'symbol', label: 'Stock', get: (r) => r.symbol || '' },
  { key: 'shares', label: 'Shares', get: (r) => r.shares, align: R },
  { key: 'price', label: 'Price', unit: 'USD', get: (r) => r.price, fmt: (v) => (v ? usd(v) : ''), align: R },
  { key: 'amount', label: 'Amount', unit: 'USD', get: (r) => r.amount, fmt: (v) => (v != null ? usd(v) : ''), align: R },
  { key: 'cash', label: 'Cash after', unit: 'USD', get: (r) => r.cashAfter, fmt: (v) => usd(v), align: R },
  { key: 'memo', label: 'Memo', get: (r) => r.memo, sortable: false },
]
const id = computed(() => String(route.query.s || 'pullback_rsi2'))
const archive = computed(() => route.query.archive === '1')
// Archived / retired accounts are frozen at their final bar; the header says so with the archive date (CT).
const frozen = computed(() => !!(p.value?.archived || p.value?.control))
const archDate = computed(() => {
  const a = p.value?.account?.archivedAt
  const d = a ? new Date(a) : null
  return d && !isNaN(+d) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }) : null
})
const dailyStrategies = computed(() => (store.strategies as any[]).filter((x) => !x.rung || x.rung === 'daily'))
const sessionStrategies = computed(() => (store.strategies as any[]).filter((x) => x.rung === '15m'))
const sess = ref<any>(null)
const ladderSleeves = computed(() => (store.status?.ladder || []).filter((x: any) => x.kind === 'range_reversion'))
const p = ref<any>(null)
if (!store.status) store.loadStatus().catch(() => {})
if (!store.compare) store.loadCompare().catch(() => {})

// the list: daily sleeves, the session sleeve, the 1h / 4h sleeves (same groups as before, now one list)
const listGroups = computed(() => [
  { label: 'Daily strategies', tip: 'Sleeves of the one portfolio, decided on the daily close', testid: 'daily-tabs', items: dailyStrategies.value },
  { label: 'Session strategy (15m)', tip: '15-minute bars on ES and NQ futures; counts toward the same caps', testid: 'session-tabs', items: sessionStrategies.value },
  { label: '1h / 4h strategies', tip: 'Sleeves on hourly bars, 15% of equity together', testid: 'ladder-tabs', items: ladderSleeves.value },
].filter((g) => g.items.length))
const cmp = (sid: string) => (store.compare || []).find((r: any) => r.id === sid) ?? null
const nameOf = (sid: string) => [...dailyStrategies.value, ...sessionStrategies.value, ...ladderSleeves.value].find((x: any) => x.id === sid)?.name ?? sid
const tone = (v: number | null | undefined) => (v == null || v === 0 ? 'muted' : v > 0 ? 'up' : 'down')
const signedUsd = (v: number | null | undefined) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${usd(Math.abs(v), 0)}`)
function miniOf(sid: string) {
  const c = cmp(sid)
  if (!c) return ''
  return `${c.open ?? 0} open · ${c.scorecard?.trades ?? 0} closed${c.scorecard?.avgR != null ? ` · ${rr(c.scorecard.avgR)} avg` : ''}`
}
const guide = computed(() => guideFor(id.value))
const drawer = ref<TradeRow | null>(null)
const openTrade = (kind: TradeKind, o: any) => (drawer.value = rowOf(kind, { ...o, strategyId: o.strategyId ?? id.value }))
watch(
  [id, archive],
  async ([v, a]) => {
    p.value = null
    sess.value = null
    if (v === 'session_model') lquidApi.session().then((r) => (sess.value = r.data)).catch(() => {})
    try {
      p.value = (await lquidApi.paper(v, a)).data
    } catch {
      p.value = { account: null }
    }
  },
  { immediate: true },
)
</script>

<style scoped>
.sl-sum { cursor: pointer; list-style: none; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; padding: 12px 16px; border: 1px solid #1C3324; border-radius: 16px; background: rgba(16, 31, 21, .8); }
.sl-sum::-webkit-details-marker { display: none; }
.sl-sum span { font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #EDF5EF; }
.sl-sum span::before { content: '▸ '; color: #3ED67A; }
.sl-tables[open] .sl-sum span::before { content: '▾ '; }
.sl-sum small { font-size: 12px; color: #8FA396; }
.sl-sum:hover, .sl-sum:focus-visible { border-color: #2c5a3c; outline: none; }
.sl-ex { text-align: left; border-radius: 12px; display: block; min-width: 0; cursor: pointer; }
.sl-ex:hover :deep(.ex), .sl-ex:focus-visible :deep(.ex) { border-color: #2c5a3c; }
.sl-ex:focus-visible { outline: 2px solid #1FA64E; outline-offset: 2px; }
.cp-sub { display: flex; flex-wrap: wrap; gap: 0.35rem 0.6rem; margin-top: 0.2rem; font-size: 11px; color: #8FA396; line-height: 1.3; }
</style>
