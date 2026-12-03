<template>
  <div class="card overflow-x-auto p-0">
    <table class="tbl">
      <thead>
        <tr>
          <th class="pl-5">Strategy (paper, $10k each)</th><th>Since</th><th>Equity</th><th>Return</th><th>Closed</th><th>Win rate</th><th>Avg R</th><th>Max DD</th><th>Open / pending</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rows" :key="r.id" class="cursor-pointer hover:bg-white/5" @click="$router.push(`/paper?s=${r.id}`)">
          <td class="pl-5">
            <span class="font-semibold">{{ r.name }}</span>
            <span v-if="r.id === headline" class="pill ml-2 text-lq-soft bg-lq-green/15 ring-lq-green/40">headline</span>
            <span v-if="r.paused" class="pill ml-2 text-amber-200 bg-amber-500/10 ring-amber-400/30">paused</span>
            <div class="muted text-xs">{{ r.key }}</div>
          </td>
          <td class="muted">{{ r.startedOn || '—' }}</td>
          <td>{{ usd(r.equity) }}</td>
          <td :class="(r.returnPct ?? 0) >= 0 ? 'up' : 'down'">{{ pct(r.returnPct, 2, true) }}</td>
          <td>{{ r.scorecard?.trades ?? 0 }}</td>
          <td>{{ r.scorecard?.winRate == null ? '—' : pct(r.scorecard.winRate, 0) }}</td>
          <td>{{ rr(r.scorecard?.avgR) }}</td>
          <td>{{ pct(r.maxDrawdown, 1) }}</td>
          <td>{{ r.open }} / {{ r.pending }}</td>
        </tr>
      </tbody>
    </table>
    <p class="px-5 py-3 text-xs muted">Live forward paper results only — same rails for all: 0.5% risk per trade, 8% stop, ≤15% per stock, ≥20% cash, pause at −10%. No backtest numbers.</p>
  </div>
</template>

<script setup lang="ts">
import { usd, pct, r as rr } from '../format'
defineProps<{ rows: any[]; headline?: string }>()
</script>
