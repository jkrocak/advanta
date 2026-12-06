<template>
  <RouterLink to="/crypto" class="lf-btc" data-testid="btc-owned-tile" title="Open the Crypto view (watch and manual holdings only; not in the paper stock portfolio)" @click.stop>
    <template v-if="btc && btc.qty > 0">
      <span class="k">BTC owned <b class="tabular-nums">{{ btc.qty.toFixed(8) }}</b></span>
      <span class="v tabular-nums">{{ usd(btc.value, 2) }}</span>
      <span class="v tabular-nums" :class="cls(btc.pnl)">{{ pnlText(btc.pnl) }} <small>{{ pctText(btc.pnlPct) }}</small></span>
    </template>
    <template v-else>
      <span class="k">BTC owned</span>
      <span class="muted">No lots yet · open Crypto</span>
    </template>
  </RouterLink>
</template>

<script setup lang="ts">
import { usd } from '../../format'
defineProps<{ btc: { qty: number; value: number | null; pnl: number | null; pnlPct: number | null } | null }>()
const cls = (x: number | null | undefined) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'down' : '')
const pnlText = (x: number | null | undefined) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${usd(Math.abs(x), 2)}`)
const pctText = (x: number | null | undefined) => (x == null ? '' : `(${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(2)}%)`)
</script>

<style scoped>
.lf-btc {
  position: absolute;
  top: 52px;
  left: 0;
  right: 0;
  z-index: 9;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 14px;
  min-height: 48px;
  padding: 6px 16px;
  background: linear-gradient(180deg, rgba(10, 26, 16, 0.96), rgba(7, 17, 10, 0.9));
  border-bottom: 1px solid rgba(62, 214, 122, 0.22);
  color: #EDF5EF;
  text-decoration: none;
  line-height: 1.2;
}
.lf-btc:hover { background: rgba(62, 214, 122, 0.08); }
.k { font-size: 13px; color: #C9D6CD; }
.k b { margin-left: 6px; font-size: 1.15rem; font-weight: 700; color: #EDF5EF; letter-spacing: -0.02em; }
.v { font-size: 15px; font-weight: 600; }
.v small { font-weight: 600; font-size: 13px; margin-left: 4px; }
.muted { font-size: 13px; color: #8FA396; }
@media (max-width: 480px) {
  .lf-btc { padding: 8px 14px; min-height: 48px; gap: 2px 12px; }
  .k { font-size: 12px; }
  .k b { display: inline; font-size: 1.25rem; }
  .v { font-size: 16px; }
}
</style>
