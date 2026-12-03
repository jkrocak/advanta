<template>
  <div class="card overflow-hidden p-0">
    <DataTable :cols="cols" :rows="rows" prefix="c_" :default-size="25" clickable :row-key="(r: any) => r.id" @row="(r: any) => $router.push(`/paper?s=${r.id}`)">
      <template #cell="{ col, row, value }">
        <template v-if="col.key === 'name'">
          <span class="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" :style="{ background: sleeveColor(row.id) }" /><span class="font-semibold">{{ row.name }}</span>
          <span v-if="row.paused" class="pill ml-2 text-amber-200 bg-amber-500/10 ring-amber-400/30">paused</span>
          <div class="muted text-xs">{{ row.key }}</div>
        </template>
        <span v-else-if="col.key === 'pnl'" :class="(row.pnl ?? 0) > 0 ? 'up' : (row.pnl ?? 0) < 0 ? 'down' : 'muted'">{{ usd(row.pnl) }}</span>
        <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
      </template>
    </DataTable>
    <p class="px-5 py-3 text-xs muted">One shared $10,000 paper portfolio, forward only. Each strategy: at most 20% of equity, one trade at most 5%; daily strategies risk 0.5% per trade, 1h / 4h 0.25% and 15% together; at least 20% cash, 4% total risk to stops, 15% per stock, pause at −10%. No backtest numbers.</p>
  </div>
</template>

<script setup lang="ts">
import DataTable from './DataTable.vue'
import { sleeveColor } from '../lib/sleeves'
import { usd, pct, r as rr } from '../format'
import type { Col } from '../lib/table'
import { METRIC_TIPS as T } from '../lib/metrics'
defineProps<{ rows: any[]; headline?: string }>()
const cols: Col[] = [
  { key: 'name', label: 'Strategy (sleeve)', tip: 'Each strategy is a sleeve of the one shared paper portfolio', get: (r) => r.name, sticky: true },
  { key: 'rung', label: 'Bars', tip: 'Timeframe the strategy trades on: daily bars, or the ladder rungs (1h, 4h)', get: (r) => r.rung ?? 'daily' },
  { key: 'since', label: 'Since', tip: T.since, get: (r) => r.startedOn },
  { key: 'inuse', label: 'In trades', unit: 'USD', tip: 'Money in this strategy\'s open trades at cost, and its share of portfolio equity (cap 20%)', get: (r) => r.inUse, fmt: (v, r) => `${usd(v, 0)} · ${pct(r.inUsePct, 0)}`, align: 'right' },
  { key: 'pnl', label: 'P&L', unit: 'USD', tip: 'Closed trades plus open trades at the latest price', get: (r) => r.pnl, fmt: (v) => usd(v), align: 'right' },
  { key: 'closed', label: 'Closed', tip: T.trades, get: (r) => r.scorecard?.trades ?? 0, align: 'right' },
  { key: 'win', label: 'Win rate', unit: '%', csv: (r) => (r.scorecard?.winRate == null ? null : r.scorecard.winRate * 100), tip: T.winRate, get: (r) => r.scorecard?.winRate, fmt: (v) => (v == null ? '—' : pct(v, 0)), align: 'right' },
  { key: 'avgr', label: 'Avg R', unit: 'R', tip: T.avgR, get: (r) => r.scorecard?.avgR, fmt: (v) => rr(v), align: 'right' },
  { key: 'open', label: 'Open / pending', tip: T.openPending, get: (r) => r.open, fmt: (_v, r) => `${r.open} / ${r.pending}`, align: 'right' },
  { key: 'skipped', label: 'Skipped', tip: 'Signals the portfolio could not take (no room under a cap)', get: (r) => r.skipped ?? 0, align: 'right' },
]
</script>
