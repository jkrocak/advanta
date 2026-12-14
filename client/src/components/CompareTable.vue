<template>
  <div>
    <!-- phone: one tile per strategy -->
    <div class="space-y-2 sm:hidden" data-testid="sleeve-tiles">
      <RouterLink v-for="r in rows" :key="r.id" :to="`/strategy?s=${r.id}&view=money`" class="block rounded-xl bg-white/[0.03] p-3 ring-1 ring-lq-line">
        <div class="flex items-center gap-2.5">
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: sleeveColor(r.id) }" />
          <span class="min-w-0 flex-1 truncate font-semibold">{{ r.short || r.name }}</span>
          <span class="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wide muted ring-1 ring-white/10">{{ r.rung ?? 'daily' }}</span>
          <span class="font-semibold tabular-nums" :class="(r.pnl ?? 0) > 0 ? 'up' : (r.pnl ?? 0) < 0 ? 'down' : 'muted'">{{ usd(r.pnl) }}</span>
        </div>
        <div class="mt-2.5 flex items-center gap-3">
          <div class="relative h-1.5 flex-1 rounded-full bg-white/10" :title="`${usd(r.inUse, 0)} in trades, cap ${pct(r.capPct ?? 0.2, 0)}`">
            <div class="h-full rounded-full bg-lq-text/60" :style="{ width: Math.min(100, ((r.inUsePct ?? 0) / (r.capPct || 0.2)) * 100) + '%' }" />
          </div>
          <span class="text-[11px] tabular-nums muted">{{ usd(r.inUse, 0) }}</span>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5 text-[11px] muted">
          <span class="rounded-md bg-white/5 px-1.5 py-0.5">{{ r.open }} open</span>
          <span class="rounded-md bg-white/5 px-1.5 py-0.5">{{ r.pending }} waiting</span>
          <span class="rounded-md bg-white/5 px-1.5 py-0.5">{{ r.scorecard?.trades ?? 0 }} closed</span>
          <span v-if="r.skipped" class="rounded-md bg-white/5 px-1.5 py-0.5">{{ r.skipped }} skipped</span>
          <span v-if="r.paused" class="rounded-md bg-white/10 px-1.5 py-0.5 text-lq-text">paused</span>
        </div>
      </RouterLink>
    </div>
    <div class="card hidden overflow-hidden p-0 sm:block">
      <DataTable :cols="cols" :rows="rows" prefix="c_" :default-size="25" clickable :row-key="(r: any) => r.id" @row="(r: any) => $router.push(`/strategy?s=${r.id}&view=money`)">
        <template #cell="{ col, row, value }">
          <template v-if="col.key === 'name'">
            <span class="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" :style="{ background: sleeveColor(row.id) }" /><span class="font-semibold">{{ row.name }}</span>
            <span v-if="row.paused" class="pill ml-2 text-lq-text bg-white/10 ring-white/25">paused</span>
            <div class="muted text-xs">{{ row.key }}</div>
          </template>
          <span v-else-if="col.key === 'pnl'" :class="(row.pnl ?? 0) > 0 ? 'up' : (row.pnl ?? 0) < 0 ? 'down' : 'muted'">{{ usd(row.pnl) }}</span>
          <template v-else>{{ col.fmt ? col.fmt(value, row) : (value ?? '—') }}</template>
        </template>
      </DataTable>
    </div>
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
