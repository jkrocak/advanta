<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-2xl font-semibold">Paper trading</h1>
      <p class="muted text-sm">Forward test since {{ p?.account?.startedOn || '—' }} · last processed session {{ p?.account?.lastProcessedDate || '—' }}. Simulated fills only — nothing is sent to a broker.</p>
    </div>
    <div v-if="p?.account" class="grid gap-4 md:grid-cols-5">
      <div class="card"><div class="card-title">Equity</div><div class="text-xl font-semibold">{{ usd(p.account.equity) }}</div><div class="text-sm" :class="p.account.returnPct >= 0 ? 'up' : 'down'">{{ pct(p.account.returnPct, 2, true) }}</div></div>
      <div class="card"><div class="card-title">Cash</div><div class="text-xl font-semibold">{{ usd(p.account.cash) }}</div><div class="text-sm muted">in positions {{ usd(p.account.positionsValue) }}</div></div>
      <div class="card"><div class="card-title">Closed trades</div><div class="text-xl font-semibold">{{ p.scorecard.trades }}</div><div class="text-sm muted">{{ p.scorecard.wins }} wins · win rate {{ p.scorecard.winRate == null ? '—' : pct(p.scorecard.winRate, 0) }}</div></div>
      <div class="card"><div class="card-title">Average R</div><div class="text-xl font-semibold">{{ rr(p.scorecard.avgR) }}</div><div class="text-sm muted">total {{ rr(p.scorecard.totalR) }}</div></div>
      <div class="card"><div class="card-title">Max drawdown</div><div class="text-xl font-semibold">{{ pct(p.account.maxDrawdown, 1) }}</div><div class="text-sm muted">{{ num(p.scorecard.maxDrawdownR, 1) }}R in trade terms</div></div>
    </div>

    <div class="card">
      <div class="card-title">Open positions</div>
      <table v-if="p?.open?.length" class="tbl">
        <thead><tr><th>Stock</th><th>Entry</th><th>Shares</th><th>Last</th><th>Stop</th><th>Target</th><th>Open P&amp;L</th><th>R</th></tr></thead>
        <tbody>
          <tr v-for="x in p.open" :key="x._id">
            <td><RouterLink :to="`/stocks/${x.symbol}`" class="font-semibold hover:underline">{{ x.symbol }}</RouterLink> <span class="muted text-xs">{{ x.entryDate }}</span></td>
            <td>{{ usd(x.entry) }}</td><td>{{ x.shares }}</td><td>{{ usd(x.lastClose) }}</td><td>{{ usd(x.stop) }}</td><td>{{ usd(x.target) }}</td>
            <td :class="x.unrealized >= 0 ? 'up' : 'down'">{{ usd(x.unrealized) }}</td><td>{{ rr(x.openR) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted text-sm">None.</p>
    </div>

    <div class="card">
      <div class="card-title">Pending (fill at next open)</div>
      <table v-if="p?.pending?.length" class="tbl">
        <thead><tr><th>Stock</th><th>Signal</th><th>Pivot</th><th>Buy up to</th></tr></thead>
        <tbody><tr v-for="o in p.pending" :key="o._id"><td class="font-semibold">{{ o.symbol }}</td><td>{{ o.signalDate }} @ {{ usd(o.refPrice) }}</td><td>{{ usd(o.pivot) }}</td><td>{{ usd(o.maxEntry) }}</td></tr></tbody>
      </table>
      <p v-else class="muted text-sm">None.</p>
    </div>

    <div class="card">
      <div class="card-title">Closed trades</div>
      <table v-if="p?.closed?.length" class="tbl">
        <thead><tr><th>Stock</th><th>Entry</th><th>Exit</th><th>Reason</th><th>P&amp;L</th><th>R</th><th>Version</th></tr></thead>
        <tbody>
          <tr v-for="x in p.closed" :key="x._id">
            <td class="font-semibold">{{ x.symbol }}</td>
            <td>{{ x.entryDate }} @ {{ usd(x.entry) }}</td><td>{{ x.exitDate }} @ {{ usd(x.exit) }}</td><td class="capitalize">{{ x.exitReason }}</td>
            <td :class="x.pnl >= 0 ? 'up' : 'down'">{{ usd(x.pnl) }}</td><td>{{ rr(x.r) }}</td><td class="muted text-xs">{{ x.strategyId }}@{{ x.strategyVersion }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted text-sm">No closed trades yet. Win rate and average R appear here as trades close.</p>
    </div>

    <div class="card">
      <div class="card-title">Skipped / filled orders</div>
      <table v-if="p?.recentOrders?.length" class="tbl">
        <thead><tr><th>Stock</th><th>Signal</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody><tr v-for="o in p.recentOrders" :key="o._id"><td class="font-semibold">{{ o.symbol }}</td><td>{{ o.signalDate }}</td><td class="capitalize">{{ o.status }}</td><td class="muted text-xs">{{ o.status === 'filled' ? `${o.shares} @ ${usd(o.fillPrice)} on ${o.fillDate}` : o.statusReason }}</td></tr></tbody>
      </table>
      <p v-else class="muted text-sm">None yet.</p>
    </div>

    <div class="card">
      <div class="card-title">Ledger (append-only)</div>
      <table v-if="p?.ledger?.length" class="tbl">
        <thead><tr><th>Date</th><th>Type</th><th>Stock</th><th>Shares</th><th>Price</th><th>Amount</th><th>Cash after</th><th>Memo</th></tr></thead>
        <tbody><tr v-for="l in p.ledger" :key="l._id"><td>{{ l.date }}</td><td class="capitalize">{{ l.kind }}</td><td>{{ l.symbol || '' }}</td><td>{{ l.shares ?? '' }}</td><td>{{ l.price ? usd(l.price) : '' }}</td><td>{{ l.amount != null ? usd(l.amount) : '' }}</td><td>{{ usd(l.cashAfter) }}</td><td class="muted text-xs">{{ l.memo }}</td></tr></tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useLquidStore } from '../stores/lquid'
import { usd, pct, num, r as rr } from '../format'

const store = useLquidStore()
const p = computed(() => store.paper)
onMounted(() => store.loadPaper().catch(() => {}))
</script>
