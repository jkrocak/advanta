<template>
  <div class="rb" :class="{ still: reduced }" data-testid="news-ribbon" @mouseenter="hold = true" @mouseleave="hold = false">
    <span class="rb-lbl">News &amp; market info</span>
    <div ref="win" class="rb-win">
      <div v-if="shown.length" ref="track" :key="lapKey" class="rb-track" :class="{ fits }" :style="trackStyle" @animationiteration="onLap">
        <template v-for="copy in (still ? 1 : 2)" :key="copy">
          <span v-for="(it, i) in shown" :key="copy + ':' + (it.id ?? i)" class="rb-it" :class="it.tone" :aria-hidden="copy === 2 ? 'true' : undefined">
            <i v-if="it.sym" class="rb-sym">{{ it.sym }}</i><span class="rb-tx">{{ it.text }}</span><small v-if="it.src" class="rb-src">{{ it.src }}</small>
          </span>
        </template>
      </div>
      <span v-else class="rb-empty">No headlines right now</span>
    </div>
    <span class="rb-idx">
      <span v-for="x in indices" :key="x.label" class="rb-ix"><b>{{ x.label === 'Nasdaq-100' ? 'Nasdaq' : x.label }}</b> <span class="tabular-nums" :class="tone(x.change)">{{ x.change == null ? '—' : pctTxt(x.change) }}</span></span>
      <span class="rb-st" :class="isClosed ? 'closed' : 'open'" data-testid="ribbon-status">{{ isClosed ? 'Last close' : 'Live' }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
/**
 * v11 (Dec 21): the NEWS & MARKET INFO ribbon across the top of the curved wall, in place of the ceiling ticker ring.
 * The same items the ring showed (tickerFeed: real headlines with source and time for In Trades and Potential Buys and
 * the market, fills / new positions / stops, notable moves, indices, sectors, advancers / decliners, the neutral LAST
 * CLOSE tag while the market is closed), one lap through the whole list with no repeats; new content joins at the end
 * of a lap. Fixed on the right: S&P 500, Nasdaq-100, Dow and the market status. Pauses under the pointer; reduced
 * motion shows it still. Display only.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TickerItem, TickerItems } from '../../lib/floor/ticker'
import { ribbonItems } from '../../lib/floor/ribbon'

const props = defineProps<{ items: TickerItems; indices: { label: string; change: number | null | undefined }[]; closed: boolean; reduced?: boolean }>()
const hold = ref(false)
const win = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const next = computed(() => ribbonItems(props.items))
const shown = ref<TickerItem[]>(next.value)
const lapKey = ref(0)
const lapPx = ref(0)
const SPEED = 70 // px per second at the ribbon's own size
/** a list that fits the window stands still (one copy): a short list never shows itself twice side by side */
const fits = ref(false)
const still = computed(() => !!props.reduced || fits.value)
const trackStyle = computed(() => (still.value || !lapPx.value ? {} : { animationDuration: `${Math.max(12, lapPx.value / SPEED)}s`, animationPlayState: hold.value ? 'paused' : 'running', '--lap': `-${lapPx.value}px` }))
const keyOf = (l: TickerItem[]) => l.map((i) => i.id ?? `${i.sym ?? ''}${i.text}`).join('|')
/** new content waits for the end of a lap (the whole list has been through), unless nothing is showing */
const tagged = (l: TickerItem[]) => l.some((i) => i.text === 'LAST CLOSE' && !i.sym)
/** the status tag agrees with the items: closed when the page says so or the items carry the LAST CLOSE tag */
const isClosed = computed(() => props.closed || tagged(next.value))
// new content waits for the lap to end, except: nothing or only a placeholder is showing, the market opened or closed, or it stands still
watch(next, (v) => { if (shown.value.length <= 2 || still.value || tagged(shown.value) !== tagged(v)) { shown.value = v; restart() } })
function onLap() { if (keyOf(next.value) !== keyOf(shown.value)) { shown.value = next.value; restart() } }
function restart() { lapKey.value++; nextTick(measure) }
function measure() {
  const t = track.value, w = win.value
  if (!t || !w) return
  const one = fits.value || props.reduced ? t.scrollWidth : t.scrollWidth / 2
  fits.value = one <= w.clientWidth
  lapPx.value = still.value ? 0 : one
}
let ro: ResizeObserver | null = null
onMounted(() => { nextTick(measure); if (win.value && 'ResizeObserver' in window) { ro = new ResizeObserver(() => measure()); ro.observe(win.value) } document.fonts?.ready.then(measure) })
onBeforeUnmount(() => ro?.disconnect())
const tone = (v: number | null | undefined) => (v == null || Math.round(v * 10000) === 0 ? '' : v > 0 ? 'up' : 'down')
const pctTxt = (v: number) => { const p = Math.round(v * 10000) / 100; return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(2)}%` }
</script>

<style scoped>
.rb { display: flex; align-items: center; gap: 1em; width: 100%; height: 100%; padding: 0 1.1em; box-sizing: border-box; border-radius: .7em; background: linear-gradient(180deg, rgba(10, 24, 16, .82), rgba(5, 14, 9, .9)); border: 1px solid rgba(92, 255, 152, .22); box-shadow: inset 0 0 1.2em rgba(31, 166, 78, .08); color: #EDF5EF; overflow: hidden; }
.rb-lbl { flex: none; font-size: .78em; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #C9D6CD; padding-right: 1em; border-right: 1px solid rgba(92, 255, 152, .2); }
.rb-win { flex: 1; min-width: 0; overflow: hidden; mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent); -webkit-mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent); }
.rb-track { display: inline-flex; white-space: nowrap; will-change: transform; animation: rb-run linear infinite; }
.still .rb-track, .rb-track.fits { animation: none; }
@keyframes rb-run { from { transform: translateX(0); } to { transform: translateX(var(--lap)); } }
.rb-it { display: inline-flex; align-items: baseline; gap: .45em; padding: 0 1.3em; font-size: .92em; }
.rb-it + .rb-it { border-left: 1px solid rgba(143, 163, 150, .25); }
.rb-sym { font-style: normal; font-weight: 800; color: #EDF5EF; }
.rb-it.up .rb-sym, .rb-it.up .rb-tx { color: #3ED67A; }
.rb-it.down .rb-sym, .rb-it.down .rb-tx { color: #FDA4AF; }
.rb-it.up .rb-tx, .rb-it.down .rb-tx { filter: brightness(1.05); }
.rb-it.flat .rb-tx { color: #DDE7E0; }
.rb-src { font-size: .78em; color: #8FA396; }
.rb-empty { font-size: .85em; color: #8FA396; }
.rb-idx { flex: none; display: flex; align-items: center; gap: 1.1em; font-size: .92em; padding-left: 1em; border-left: 1px solid rgba(92, 255, 152, .2); }
.rb-ix b { font-weight: 700; letter-spacing: .04em; color: #C9D6CD; text-transform: uppercase; font-size: .9em; }
.rb-ix .up { color: #3ED67A; } .rb-ix .down { color: #FDA4AF; }
.rb-st { font-size: .72em; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: .15em .6em; border-radius: 99px; }
.rb-st.open { color: #3ED67A; background: rgba(62, 214, 122, .12); }
.rb-st.closed { color: #C9D6CD; background: rgba(143, 163, 150, .14); }
</style>
