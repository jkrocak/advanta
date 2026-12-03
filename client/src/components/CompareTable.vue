<template>
  <div class="card overflow-hidden p-0">
    <DataTable :cols="cols" :rows="rows" prefix="c_" :default-size="25" clickable :row-key="(r: any) => r.id" @row="(r: any) => $router.push(`/paper?s=${r.id}`)">
      <template #cell="{ col, row, value }">
        <template v-if="col.key === 'name'">
          <span class="font-semibold">{{ row.name }}</span>
          <span v-if="row.id === headline" class="pill ml-2 text-lq-soft bg-lq-green/15 ring-lq-green/40">headline</span>
          <span v-if="row.paused" class="pill ml-2 text-amber-200 bg-amber-500/10 ring-amber-400/30">paused</span>
          <div class="muted text-xs">{{ row.key }}</div>
        </template>
        <span v-else-if="col.key === 'ret'" :class="(row.returnPct ?? 0) >= 0 ? 'up' : 'down'">{{ pct(row.returnPct, 2, true) }}</span>
        <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
      </template>
    </DataTable>
    <p class="px-5 py-3 text-xs muted">Simulated paper results, forward only — same rails for all: 0.5% risk per trade, protective stops, ≤15% per stock, ≥20% cash, pause at −10%. No backtest numbers.</p>
  </div>
</template>

<script setup lang="ts">
import DataTable from './DataTable.vue'
import { usd, pct, r as rr } from '../format'
import type { Col } from '../lib/table'
import { METRIC_TIPS as T } from '../lib/metrics'
defineProps<{ rows: any[]; headline?: string }>()
const cols: Col[] = [
  { key: 'name', label: 'Strategy (paper, $10k each)', tip: 'Each strategy trades its own simulated $10,000 paper account', get: (r) => r.name, sticky: true },
  { key: 'rung', label: 'Bars', tip: 'Timeframe the account trades on: daily bars, or the ladder rungs (1h, 4h)', get: (r) => r.rung ?? 'daily' },
  { key: 'since', label: 'Since', tip: T.since, get: (r) => r.startedOn },
  { key: 'equity', label: 'Equity', unit: 'USD', tip: T.equity, get: (r) => r.equity, fmt: (v) => usd(v), align: 'right' },
  { key: 'ret', label: 'Return', unit: '%', csv: (r) => (r.returnPct == null ? null : r.returnPct * 100), tip: T.returnPct, get: (r) => r.returnPct, fmt: (v) => pct(v, 2, true), align: 'right' },
  { key: 'closed', label: 'Closed', tip: T.trades, get: (r) => r.scorecard?.trades ?? 0, align: 'right' },
  { key: 'win', label: 'Win rate', unit: '%', csv: (r) => (r.scorecard?.winRate == null ? null : r.scorecard.winRate * 100), tip: T.winRate, get: (r) => r.scorecard?.winRate, fmt: (v) => (v == null ? '—' : pct(v, 0)), align: 'right' },
  { key: 'avgr', label: 'Avg R', unit: 'R', tip: T.avgR, get: (r) => r.scorecard?.avgR, fmt: (v) => rr(v), align: 'right' },
  { key: 'dd', label: 'Max DD', unit: '%', csv: (r) => (r.maxDrawdown == null ? null : r.maxDrawdown * 100), tip: T.maxDd, get: (r) => r.maxDrawdown, fmt: (v) => pct(v, 1), align: 'right' },
  { key: 'open', label: 'Open / pending', tip: T.openPending, get: (r) => r.open, fmt: (_v, r) => `${r.open} / ${r.pending}`, align: 'right' },
]
</script>
