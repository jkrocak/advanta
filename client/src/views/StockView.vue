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
    <MarketTabs />
    <PageGuide id="stock" />
    <section v-if="a && story" class="card" data-testid="stock-plain">
      <div class="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div>
          <h2 class="card-title">In plain words</h2>
          <ul class="sv-lines">
            <li v-for="(l, k) in story.lines" :key="k" :class="'sv-' + l.tone">{{ l.text }}</li>
          </ul>
        </div>
        <div>
          <h2 class="card-title">How close each strategy is</h2>
          <ul class="space-y-1">
            <li v-for="s in story.strategies" :key="s.id">
              <RouterLink :to="strategyHref(s.id)" class="sv-row" :title="`${s.name}: ${s.met} of ${s.of} rules pass${s.signal ? ' · signal today' : ''}. Open how it works.`" :data-testid="'close-' + s.id">
                <span class="dx-code" :style="{ borderColor: sleeveColor(s.id) }">{{ strategyCode(s.id) }}</span>
                <span class="sv-name">{{ s.short }}</span>
                <span class="sv-bar" aria-hidden="true"><i :style="{ width: (s.of ? (s.met / s.of) * 100 : 0) + '%' }" :class="{ sig: s.signal }" /></span>
                <span class="sv-n tabular-nums">{{ s.signal ? 'signal' : `${s.met}/${s.of}` }}</span>
              </RouterLink>
            </li>
          </ul>
          <p class="mt-2 text-xs muted">Bars fill as more of a strategy's rules pass; a full bar is a signal. The checklists are lower down.</p>
        </div>
      </div>
    </section>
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
import PageGuide from '../components/ui/PageGuide.vue'
import MarketTabs from '../components/layout/MarketTabs.vue'
import { stockStory } from '../lib/stockStory'
import { sleeveColor } from '../lib/sleeves'
import { strategyCode } from '../lib/floor/strategyCode'
import { arrowTarget, backHref, navPosition, readNav, strategyHref, type StockNav } from '../lib/stocknav'
import { readFavs, toggleFavIn } from '../lib/favs'

/** symbol: given when the stock opens in the Market sheet over the floor (no route param there) */
const props = defineProps<{ symbol?: string }>()
const route = useRoute()
const sym = computed(() => String(props.symbol ?? route.params.symbol ?? '').toUpperCase())
const router = useRouter()
const store = useLquidStore()
if (!store.status) store.loadStatus().catch(() => {})
const a = ref<any>(null)
const err = ref('')
const story = computed(() => (a.value ? stockStory(a.value) : null))
// the list the user came from (router history state; none on a direct link)
const nav = ref<StockNav | null>(null)
const pos = computed(() => navPosition(nav.value, sym.value))
const back = computed(() => backHref(nav.value))
function go(sym: string | null) {
  if (!sym || !nav.value) return
  router.replace({ path: `/stocks/${sym}`, state: { lqNav: { qs: nav.value.qs, symbols: [...nav.value.symbols] } } })
}
// favourite star: same browser-local list as the Stocks screener
const ls = () => (typeof window === 'undefined' ? null : window.localStorage)
const fav = ref(false)
function flipFav() { fav.value = toggleFavIn(ls(), sym.value) }
function onKey(e: KeyboardEvent) {
  const t = arrowTarget(e, pos.value)
  if (t) { e.preventDefault(); go(t) }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
watch(
  sym,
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

<style scoped>
.sv-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 14.5px; }
.sv-lines li { padding-left: 12px; border-left: 3px solid #1C3324; }
.sv-lines .sv-up { border-left-color: rgba(62, 214, 122, .6); }
.sv-lines .sv-down { border-left-color: rgba(253, 164, 175, .6); }
.sv-lines .sv-warn { border-left-color: rgba(252, 211, 77, .6); }
.sv-row { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 8px; }
.sv-row:hover, .sv-row:focus-visible { background: rgba(255, 255, 255, .04); outline: none; }
.sv-name { width: 112px; flex: none; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sv-bar { flex: 1; height: 8px; border-radius: 99px; background: #1C3324; overflow: hidden; min-width: 40px; }
.sv-bar i { display: block; height: 100%; border-radius: 99px; background: rgba(143, 211, 255, .7); }
.sv-bar i.sig { background: #3ED67A; }
.sv-n { width: 44px; flex: none; text-align: right; font-size: 12px; color: #C9D6CD; }
</style>
