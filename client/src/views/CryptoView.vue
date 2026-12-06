<template>
  <div class="space-y-5" data-testid="crypto">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 class="text-xl font-semibold tracking-tight">Crypto</h1>
        <p class="muted text-sm">Watch and manual holdings only. LQUID does not trade crypto, and none of this is in the paper stock portfolio.</p>
      </div>
      <div v-if="data" class="muted text-xs tabular-nums">prices refresh every {{ data.priceTtlSec }} s<span v-if="updated"> · updated {{ updated }}</span></div>
    </div>

    <div v-if="err" class="card text-sm"><span class="down">Could not load crypto:</span> <span class="muted">{{ err }}</span></div>
    <div v-else-if="!data" class="card muted text-sm">Loading…</div>
    <template v-else>
      <!-- market chips -->
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" data-testid="crypto-market">
        <div v-for="p in data.prices" :key="p.asset" class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">{{ p.name }}</div>
          <div class="text-base font-semibold tabular-nums">{{ p.price ? usd(p.price, 0) : '—' }}</div>
          <div class="text-xs muted">{{ p.stale ? 'last known · ' : '' }}{{ p.src || '' }}</div>
        </div>
        <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2" data-testid="crypto-fng">
          <div class="text-[11px] uppercase tracking-wider text-lq-muted">Crypto Fear &amp; Greed</div>
          <div class="text-base font-semibold tabular-nums">{{ data.fng?.v ?? '—' }}</div>
          <div class="text-xs" :class="fngCls(data.fng?.v)">{{ data.fng?.label || '' }}<span class="muted"> {{ data.fng?.asOf ? '· ' + data.fng.asOf : '' }}</span></div>
        </div>
      </div>

      <!-- holdings -->
      <section class="card" data-testid="crypto-holdings">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="card-title !mb-0">My holdings</div>
          <button class="btn-ghost text-sm" @click="startAdd">+ Add holding</button>
        </div>

        <div v-if="data.totals.holdings" class="mt-3 grid grid-cols-3 gap-2">
          <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2"><div class="text-[11px] uppercase tracking-wider text-lq-muted">Cost</div><div class="font-semibold tabular-nums">{{ usd(data.totals.cost, 2) }}</div></div>
          <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2"><div class="text-[11px] uppercase tracking-wider text-lq-muted">Value now</div><div class="font-semibold tabular-nums">{{ usd(data.totals.value, 2) }}</div></div>
          <div class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2" data-testid="crypto-total-pnl"><div class="text-[11px] uppercase tracking-wider text-lq-muted">P/L</div><div class="font-semibold tabular-nums" :class="cls(data.totals.pnl)">{{ signed(data.totals.pnl) }}</div><div class="text-xs tabular-nums" :class="cls(data.totals.pnl)">{{ pctS(data.totals.pnlPct) }}</div></div>
        </div>

        <!-- add / edit form -->
        <form v-if="form" class="mt-3 grid gap-2 rounded-xl border border-lq-line/70 bg-lq-deep/40 p-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="crypto-form" @submit.prevent="save">
          <label class="text-xs muted">Asset
            <select v-model="form.asset" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line"><option v-for="a in data.assets" :key="a.id" :value="a.id">{{ a.id }} · {{ a.name }}</option></select></label>
          <label class="text-xs muted">Quantity
            <input v-model="form.qty" inputmode="decimal" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line" required /></label>
          <label class="text-xs muted">Buy price (USD each)
            <input v-model="form.buyPrice" inputmode="decimal" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line" required /></label>
          <label class="text-xs muted">Buy date
            <input v-model="form.buyDate" type="date" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line" required /></label>
          <label class="text-xs muted">Exchange
            <input v-model="form.exchange" maxlength="60" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line" /></label>
          <label class="text-xs muted">Notes
            <input v-model="form.notes" maxlength="500" class="mt-0.5 w-full rounded-lg bg-black/30 px-2 py-1.5 text-sm text-lq-text ring-1 ring-lq-line" /></label>
          <div class="flex items-center gap-2 sm:col-span-3 lg:col-span-6">
            <button type="submit" class="btn-ghost text-sm" :disabled="busy">{{ form.id ? 'Save changes' : 'Add' }}</button>
            <button type="button" class="muted text-sm hover:text-lq-text" @click="form = null">Cancel</button>
            <span v-if="formErr" class="down text-xs">{{ formErr }}</span>
          </div>
        </form>

        <div v-if="!data.rows.length" class="muted mt-3 text-sm">No holdings yet. Add one to see its live value and P/L.</div>

        <!-- table (tablet and up) -->
        <div v-else class="mt-3 hidden overflow-x-auto md:block">
          <table class="tbl text-sm">
            <thead><tr><th>Asset</th><th class="text-right">Qty</th><th class="text-right">Buy price</th><th>Bought</th><th>Exchange</th><th class="text-right">Cost</th><th class="text-right">Price now</th><th class="text-right">Value</th><th class="text-right">P/L $</th><th class="text-right">P/L %</th><th /></tr></thead>
            <tbody>
              <tr v-for="r in data.rows" :key="r.id" :data-testid="`crypto-row-${r.asset}`">
                <td class="whitespace-nowrap font-semibold">{{ r.asset }} <span class="muted font-normal">{{ r.name }}</span></td>
                <td class="text-right tabular-nums">{{ qtyS(r.qty) }}</td>
                <td class="text-right tabular-nums">{{ usd(r.buyPrice, 2) }}</td>
                <td class="whitespace-nowrap">{{ r.buyDate }}</td>
                <td>{{ r.exchange }}<div v-if="r.notes" class="muted text-xs">{{ r.notes }}</div></td>
                <td class="text-right tabular-nums">{{ usd(r.cost, 2) }}</td>
                <td class="text-right tabular-nums">{{ r.price ? usd(r.price, 2) : '—' }}<div v-if="r.priceStale" class="muted text-[10px]">last known</div></td>
                <td class="text-right tabular-nums">{{ r.value != null ? usd(r.value, 2) : '—' }}</td>
                <td class="text-right tabular-nums" :class="cls(r.pnl)">{{ r.pnl != null ? signed(r.pnl) : '—' }}</td>
                <td class="text-right tabular-nums" :class="cls(r.pnl)">{{ pctS(r.pnlPct) }}</td>
                <td class="whitespace-nowrap text-right text-xs"><button class="muted hover:text-lq-text" @click="startEdit(r)">Edit</button> · <button class="muted hover:text-red-300" @click="del(r)">Delete</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- cards (phone) -->
        <div v-if="data.rows.length" class="mt-3 space-y-2 md:hidden">
          <div v-for="r in data.rows" :key="'c' + r.id" class="rounded-xl border border-lq-line/70 bg-lq-deep/40 px-3 py-2.5 text-sm" :data-testid="`crypto-card-${r.asset}`">
            <div class="flex items-baseline justify-between"><b>{{ qtyS(r.qty) }} {{ r.asset }}</b><span class="font-semibold tabular-nums" :class="cls(r.pnl)">{{ r.pnl != null ? signed(r.pnl) : '—' }} <small>({{ pctS(r.pnlPct) }})</small></span></div>
            <div class="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs tabular-nums">
              <span class="muted">Value now</span><span class="text-right">{{ r.value != null ? usd(r.value, 2) : '—' }}</span>
              <span class="muted">Price now</span><span class="text-right">{{ r.price ? usd(r.price, 2) : '—' }}{{ r.priceStale ? ' (last known)' : '' }}</span>
              <span class="muted">Cost ({{ usd(r.buyPrice, 2) }} each)</span><span class="text-right">{{ usd(r.cost, 2) }}</span>
              <span class="muted">Bought</span><span class="text-right">{{ r.buyDate }}<template v-if="r.exchange"> · {{ r.exchange }}</template></span>
            </div>
            <div v-if="r.notes" class="muted mt-0.5 text-xs">{{ r.notes }}</div>
            <div class="mt-1.5 flex gap-4 text-xs"><button class="muted hover:text-lq-text" @click="startEdit(r)">Edit</button><button class="muted hover:text-red-300" @click="del(r)">Delete</button></div>
          </div>
        </div>
      </section>

      <HalvingPanel />
    </template>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { lquidApi } from '../api'
import { usd } from '../format'
import HalvingPanel from '../components/journal/HalvingPanel.vue'

const data = ref<any>(null)
const err = ref('')
const updated = ref('')
const form = ref<any>(null)
const formErr = ref('')
const busy = ref(false)
let timer: any = null

const cls = (x: number | null | undefined) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'down' : '')
const signed = (x: number) => `${x >= 0 ? '+' : '−'}${usd(Math.abs(x), 2)}`
const pctS = (x: number | null | undefined) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(2)}%`)
const qtyS = (q: number) => (q >= 1 ? q.toFixed(4) : q.toFixed(6)).replace(/\.?0+$/, '')
const fngCls = (v: number | null | undefined) => (v == null ? 'muted' : v < 25 ? 'down' : v < 45 ? 'text-amber-300' : v < 56 ? 'muted' : 'up')
const apiErr = (e: any) => e?.response?.data?.message ? [].concat(e.response.data.message).join('; ') : e?.response?.status ? `HTTP ${e.response.status}` : e?.message ?? 'error'

async function load() {
  try {
    data.value = (await lquidApi.crypto()).data
    err.value = ''
    updated.value = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }) + ' CT'
  } catch (e: any) { if (!data.value) err.value = apiErr(e) }
}
const today = () => new Date().toISOString().slice(0, 10)
function startAdd() { form.value = { id: null, asset: 'BTC', qty: '', buyPrice: '', buyDate: today(), exchange: '', notes: '' }; formErr.value = '' }
function startEdit(r: any) { form.value = { id: r.id, asset: r.asset, qty: String(r.qty), buyPrice: String(r.buyPrice), buyDate: r.buyDate, exchange: r.exchange, notes: r.notes }; formErr.value = ''; window.scrollTo({ top: 0, behavior: 'smooth' }) }
async function save() {
  const f = form.value
  busy.value = true; formErr.value = ''
  const body = { asset: f.asset, qty: Number(f.qty), buyPrice: Number(f.buyPrice), buyDate: f.buyDate, exchange: f.exchange, notes: f.notes }
  try {
    if (f.id) await lquidApi.cryptoUpdate(f.id, body); else await lquidApi.cryptoAdd(body)
    form.value = null
    await load()
  } catch (e: any) { formErr.value = apiErr(e) } finally { busy.value = false }
}
async function del(r: any) {
  if (!window.confirm(`Delete ${qtyS(r.qty)} ${r.asset} bought ${r.buyDate}?`)) return
  try { await lquidApi.cryptoDelete(r.id); await load() } catch (e: any) { err.value = apiErr(e) }
}
onMounted(() => { load(); timer = setInterval(load, 60_000) })
onBeforeUnmount(() => clearInterval(timer))
</script>
