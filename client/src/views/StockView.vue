<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2" data-testid="stock-nav">
      <div class="flex items-center gap-3">
        <RouterLink :to="back" class="text-sm muted hover:text-lq-text" data-testid="back-to-list">← {{ nav ? 'Back to list' : 'All stocks' }}</RouterLink>
        <button class="btn-ghost !px-2.5 !py-0.5 text-sm" :class="fav ? 'text-amber-300' : 'muted hover:text-amber-200'" :aria-pressed="fav" :title="fav ? 'Remove from favourites (this browser only)' : 'Add to favourites (this browser only)'" data-testid="fav-toggle" @click="flipFav"><span class="text-base leading-none">{{ fav ? '★' : '☆' }}</span> <span class="hidden sm:inline">{{ fav ? 'Favourite' : 'Add to favourites' }}</span></button>
      </div>
      <div v-if="pos" class="flex items-center gap-2 text-sm" title="Walk the list you came from (← / → keys)">
        <button class="btn-ghost !px-2.5 !py-0.5" :disabled="!pos.prev" :title="pos.prev ? `Previous: ${pos.prev} (←)` : 'First in the list'" data-testid="nav-prev" @click="go(pos.prev)">‹ <span class="hidden sm:inline">{{ pos.prev || 'Prev' }}</span><span class="sm:hidden">Prev</span></button>
        <span class="muted tabular-nums" data-testid="nav-pos">{{ pos.index }} of {{ pos.total }}</span>
        <button class="btn-ghost !px-2.5 !py-0.5" :disabled="!pos.next" :title="pos.next ? `Next: ${pos.next} (→)` : 'Last in the list'" data-testid="nav-next" @click="go(pos.next)"><span class="hidden sm:inline">{{ pos.next || 'Next' }}</span><span class="sm:hidden">Next</span> ›</button>
      </div>
    </div>
    <StockRead v-if="a" :a="a" :headline="store.headline" />
    <div v-else class="card muted">{{ err || 'Loading…' }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { lquidApi } from '../api'
import { useLquidStore } from '../stores/lquid'
import StockRead from '../components/StockRead.vue'
import { arrowTarget, backHref, navPosition, readNav, type StockNav } from '../lib/stocknav'
import { readFavs, toggleFavIn } from '../lib/favs'

const route = useRoute()
const router = useRouter()
const store = useLquidStore()
if (!store.status) store.loadStatus().catch(() => {})
const a = ref<any>(null)
const err = ref('')
// the list the user came from (router history state; none on a direct link)
const nav = ref<StockNav | null>(null)
const pos = computed(() => navPosition(nav.value, String(route.params.symbol || '')))
const back = computed(() => backHref(nav.value))
function go(sym: string | null) {
  if (!sym || !nav.value) return
  router.replace({ path: `/stocks/${sym}`, state: { lqNav: { qs: nav.value.qs, symbols: [...nav.value.symbols] } } })
}
// favourite star: same browser-local list as the Stocks screener
const ls = () => (typeof window === 'undefined' ? null : window.localStorage)
const fav = ref(false)
function flipFav() { fav.value = toggleFavIn(ls(), String(route.params.symbol || '')) }
function onKey(e: KeyboardEvent) {
  const t = arrowTarget(e, pos.value)
  if (t) { e.preventDefault(); go(t) }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
watch(
  () => route.params.symbol,
  async (s) => {
    nav.value = readNav(typeof window === 'undefined' ? null : window.history.state)
    fav.value = readFavs(ls()).has(String(s || ''))
    a.value = null
    err.value = ''
    try {
      a.value = (await lquidApi.stock(String(s))).data
    } catch (e: any) {
      err.value = e?.response?.data?.message || 'Could not load this stock.'
    }
  },
  { immediate: true },
)
</script>
