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
    <p class="px-5 py-3 text-xs muted">Live forward paper results only — same rails for all: 0.5% risk per trade, 8% stop, ≤15% per stock, ≥20% cash, pause at −10%. No backtest numbers.</p>
  </div>
</template>

<script setup lang="ts">
import DataTable from './DataTable.vue'
import { usd, pct, r as rr } from '../format'
import type { Col } from '../lib/table'
defineProps<{ rows: any[]; headline?: string }>()
const cols: Col[] = [
  { key: 'name', label: 'Strategy (paper, $10k each)', tip: 'Each strategy trades its own $10,000 paper account', get: (r) => r.name, sticky: true },
  { key: 'since', label: 'Since', tip: 'First day of the forward test', get: (r) => r.startedOn },
  { key: 'equity', label: 'Equity', tip: 'Cash plus open positions at the last close', get: (r) => r.equity, fmt: (v) => usd(v), align: 'right' },
  { key: 'ret', label: 'Return', tip: 'Equity vs. the $10,000 start', get: (r) => r.returnPct, fmt: (v) => pct(v, 2, true), align: 'right' },
  { key: 'closed', label: 'Closed', tip: 'Closed trades', get: (r) => r.scorecard?.trades ?? 0, align: 'right' },
  { key: 'win', label: 'Win rate', tip: 'Share of closed trades with a profit', get: (r) => r.scorecard?.winRate, fmt: (v) => (v == null ? '—' : pct(v, 0)), align: 'right' },
  { key: 'avgr', label: 'Avg R', tip: 'Average profit in units of the initial risk (R)', get: (r) => r.scorecard?.avgR, fmt: (v) => rr(v), align: 'right' },
  { key: 'dd', label: 'Max DD', tip: 'Largest peak-to-trough fall of daily equity', get: (r) => r.maxDrawdown, fmt: (v) => pct(v, 1), align: 'right' },
  { key: 'open', label: 'Open / pending', tip: 'Open positions / orders waiting for the next open', get: (r) => r.open, fmt: (_v, r) => `${r.open} / ${r.pending}`, align: 'right' },
]
</script>
