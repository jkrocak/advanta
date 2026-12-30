<template>
  <div ref="root" class="rb" :class="{ still: reduced, curved: !!curve }" data-testid="news-ribbon" data-cf="ribbon" data-cf-kind="ribbon" @mouseenter="enter" @mouseleave="leave">
    <span class="rb-lbl" data-cv>News &amp; market info</span>
    <!-- LQ-16: the AI read of today's news: opens the panel with the full reasoning and the stories behind it -->
    <button v-if="ai" type="button" class="rb-ai" :class="{ fresh: ai.fresh }" data-cv data-testid="ribbon-ai" :title="ai.title" @click.stop="emit('ai', null)" @pointerdown.stop>AI read</button>
    <div ref="win" class="rb-win">
      <!-- LQ-14: each item is laid out flat as usual, but only its pieces (the divider, the symbol, each word) show, each
           one placed on the curved glass by itself every frame, so a headline bends with the wall along its whole length -->
      <template v-if="curve">
        <span v-for="(it, i) in shown" :key="lapKey + ':' + (it.id ?? i)" :ref="(el) => (itemEls[i] = el as HTMLElement)" class="rb-it" :class="[it.tone, { ai: !!it.ai }]" @click="it.ai && open(it.ai, $event)">
          <span class="rb-dv cvm" aria-hidden="true"></span><b v-if="it.flag" class="rb-flag cvm" :class="it.flag">{{ FLAG[it.flag] }}</b><b v-if="it.neg" class="rb-flag neg cvm">Negative</b><i v-if="it.sym" class="rb-sym cvm" :class="{ kind: it.kind, ai: !!it.ai }">{{ it.sym }}</i><span class="rb-tx"><template v-for="(w, j) in words(it.text)" :key="j">{{ j ? ' ' : '' }}<span class="rb-w cvm">{{ w }}</span></template></span><small v-if="it.src" class="rb-src"><template v-for="(w, j) in words(it.src)" :key="j">{{ j ? ' ' : '' }}<span class="rb-w cvm">{{ w }}</span></template></small>
        </span>
        <span v-if="!shown.length" class="rb-empty" data-cv>No headlines right now</span>
      </template>
      <template v-else>
        <div v-if="shown.length" ref="track" :key="lapKey" class="rb-track" :class="{ fits }" :style="trackStyle" @animationiteration="onLap">
          <template v-for="copy in (still ? 1 : 2)" :key="copy">
            <span v-for="(it, i) in shown" :key="copy + ':' + (it.id ?? i)" class="rb-it" :class="[it.tone, { ai: !!it.ai }]" :aria-hidden="copy === 2 ? 'true' : undefined" @click="it.ai && open(it.ai, $event)">
              <b v-if="it.flag" class="rb-flag" :class="it.flag">{{ FLAG[it.flag] }}</b><b v-if="it.neg" class="rb-flag neg">Negative</b><i v-if="it.sym" class="rb-sym" :class="{ kind: it.kind, ai: !!it.ai }">{{ it.sym }}</i><span class="rb-tx">{{ it.text }}</span><small v-if="it.src" class="rb-src">{{ it.src }}</small>
            </span>
          </template>
        </div>
        <span v-else class="rb-empty">No headlines right now</span>
      </template>
    </div>
    <span class="rb-idx">
      <span v-if="gap" class="rb-gap" data-cv :title="gap.title" data-testid="ribbon-gap"><i class="rb-gd" aria-hidden="true"></i>{{ gap.text }}</span>
      <span v-for="x in indices" :key="x.label" class="rb-ix" data-cv><b>{{ x.label === 'Nasdaq-100' ? 'Nasdaq' : x.label }}</b> <span class="tabular-nums" :class="tone(x.change)">{{ x.change == null ? '—' : pctTxt(x.change) }}</span></span>
      <span class="rb-st" :class="isClosed ? 'closed' : 'open'" data-cv data-testid="ribbon-status">{{ isClosed ? 'Last close' : 'Live' }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
/**
 * The NEWS & MARKET INFO ribbon across the top of the curved wall (v11, in place of the ceiling ring). The same items the
 * ring showed (tickerFeed: real headlines with source and time for In Trades and Potential Buys and the market, fills /
 * new positions / stops, notable moves, indices, sectors, advancers / decliners, the neutral LAST CLOSE tag while the
 * market is closed), one lap through the whole list with no repeats; new content joins at the end of a lap. Fixed: the
 * label on the left; S&P 500, Nasdaq-100, Dow and the market status on the right. Pauses under the pointer; reduced
 * motion shows it still.
 * v11c (curve set): the ribbon lies on the curved glass. The label and the readouts are placed by the floor's curve
 * pass (data-cv); the moving items glide along the glass here, faded in on the right and out on the left, so the
 * ribbon curves like the wall. LQ-14: an item is placed piece by piece (its divider, its symbol, each word), each piece
 * on the glass by itself every frame, so a long headline bends with the curve instead of lying on it as one flat card.
 * LQ-15: given `stories` (newsRibbon), the ribbon carries news stories only: our stocks first, marked In trade /
 * Watching with bad news flagged Negative, then market-wide news with its kind; each with its source and age. A news
 * source that is down shows as a quiet note by the indices (`gap`), never filled in.
 * LQ-16: an "AI read" button by the label, and the AI read's lines (tagged "AI read"), open the breakdown panel.
 * Display only.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TickerItem, TickerItems } from '../../lib/floor/ticker'
import type { NewsItem } from '../../lib/floor/newsRibbon'
import { ribbonItems, ribbonPiece, ribbonWords } from '../../lib/floor/ribbon'
import { boxIn, facetTransform, onCurveFrame, unrollT, unrollY, type CylView, type Unroll } from '../../lib/floor/curve'

const props = defineProps<{ items: TickerItems; stories?: NewsItem[] | null; gap?: { text: string; title: string } | null; ai?: { title: string; fresh: boolean } | null; indices: { label: string; change: number | null | undefined }[]; closed: boolean; reduced?: boolean; curve?: { cv: CylView; u: Unroll } | null }>()
const emit = defineEmits<{ (e: 'ai', theme: string | null): void }>()
/** LQ-16: an AI read line opens the panel at its theme */
function open(theme: string, e: Event) { e.stopPropagation(); emit('ai', theme) }
const hold = ref(false)
const root = ref<HTMLElement | null>(null)
const win = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const itemEls: HTMLElement[] = []
// LQ-15: news stories only when the page gives them (newsRibbon); the older mixed list otherwise (?room=v5)
const next = computed<NewsItem[]>(() => props.stories ?? ribbonItems(props.items))
const shown = ref<NewsItem[]>(next.value)
const FLAG = { held: 'In trade', watch: 'Watching' } as const
const lapKey = ref(0)
const lapPx = ref(0)
const SPEED = 70 // px per second at the ribbon's own size
/** a list that fits the window stands still (one copy): a short list never shows itself twice side by side */
const fits = ref(false)
const still = computed(() => !!props.reduced || fits.value)
const trackStyle = computed(() => (still.value || !lapPx.value ? {} : { animationDuration: `${Math.max(12, lapPx.value / SPEED)}s`, animationPlayState: hold.value ? 'paused' : 'running', '--lap': `-${lapPx.value}px` }))
const keyOf = (l: TickerItem[]) => l.map((i) => `${i.id ?? `${i.sym ?? ''}${i.text}`}~${i.src ?? ''}`).join('|') // the source line too: its age refreshes at the end of a lap
const tagged = (l: TickerItem[]) => l.some((i) => i.text === 'LAST CLOSE' && !i.sym)
/** the status tag agrees with the items: closed when the page says so or the items carry the LAST CLOSE tag */
const isClosed = computed(() => props.closed || tagged(next.value))
// new content waits for the lap to end, except: nothing or only a placeholder is showing, the market opened or closed, or it stands still
watch(next, (v) => { if (keyOf(v) === keyOf(shown.value)) return; if (shown.value.length <= 2 || still.value || tagged(shown.value) !== tagged(v)) { shown.value = v; restart() } }) // the same items again (a new array each tick) change nothing
function onLap() { if (keyOf(next.value) !== keyOf(shown.value)) { shown.value = next.value; restart() } }
function restart() { lapKey.value++; itemEls.length = 0; scroll = 0; dirty = true; nextTick(measure) }
function measure() {
  if (props.curve) return
  const t = track.value, w = win.value
  if (!t || !w) return
  const one = fits.value || props.reduced ? t.scrollWidth : t.scrollWidth / 2
  fits.value = one <= w.clientWidth
  lapPx.value = still.value ? 0 : one
}

/* ---- v11c / LQ-14: the curved marquee, placed piece by piece ---- */
const FADE = 48 // px at each end of the window
const words = ribbonWords
/** one piece: its element, its place in the whole list (x, px from the list's start), its layout box inside its item */
interface Piece { el: HTMLElement; x: number; ox: number; oy: number; w: number; h: number }
let geo: { n: number; total: number; pieces: Piece[] } | null = null
let dirty = true // the pieces are measured again (a new lap, a resize, fonts loaded); never every frame
function measurePieces(els: HTMLElement[]) {
  const pieces: Piece[] = []
  let base = 0
  for (const el of els) {
    for (const pc of Array.from(el.querySelectorAll<HTMLElement>('.cvm'))) {
      const b = boxIn(pc, el)
      if (b) pieces.push({ el: pc, x: base + b.x, ox: b.x, oy: b.y, w: b.w, h: b.h })
      else if (pc.style.visibility !== 'hidden') pc.style.visibility = 'hidden'
    }
    base += el.offsetWidth
  }
  return { n: els.length, total: base, pieces }
}
/** out of the window: hidden and flat again (only the pieces on show carry a 3D transform, so the list costs no layers) */
const hide = (el: HTMLElement) => { if (el.style.visibility !== 'hidden') { el.style.visibility = 'hidden'; el.style.transform = '' } }
let scroll = 0, last = 0
function curveFrame() {
  const c = props.curve, r = root.value, w = win.value
  if (!c || !r || !w) return
  const now = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 0
  last = now
  const wb = boxIn(w, r)
  if (!wb) return
  const els = itemEls.slice(0, shown.value.length).filter(Boolean)
  if (dirty || !geo || geo.n !== els.length) { geo = measurePieces(els); dirty = false }
  const total = geo.total
  const fitsNow = total <= wb.w
  if (fits.value !== fitsNow) fits.value = fitsNow
  const L = Math.max(total, wb.w) + 80 // the loop: the whole list once, then a short pause before it comes round
  if (!fitsNow && !hold.value && !props.reduced) scroll += dt * SPEED
  if (scroll >= L) { scroll -= L; if (keyOf(next.value) !== keyOf(shown.value)) { shown.value = next.value; lapKey.value++; itemEls.length = 0; scroll = 0; dirty = true; return } }
  for (const pc of geo.pieces) {
    const at = ribbonPiece(pc.x, pc.w, scroll, L, wb.w, FADE, fitsNow)
    if (!at) { hide(pc.el); continue }
    const { p, a } = at
    const t = unrollT(c.u, wb.x + p + pc.w / 2), y = unrollY(c.u, wb.y + pc.oy + pc.h / 2)
    const tf = facetTransform(c.cv, t, y, pc.w, pc.h, wb.x + pc.ox, wb.y + pc.oy, c.u.k)
    if (pc.el.style.transform !== tf) { pc.el.style.transformOrigin = '0 0'; pc.el.style.transform = tf }
    const o = a >= 0.999 ? '' : a.toFixed(3)
    if (pc.el.style.opacity !== o) pc.el.style.opacity = o
    if (pc.el.style.visibility !== 'visible') pc.el.style.visibility = 'visible'
  }
}
/** pause under the pointer; leaving waits a moment, so the small gaps between words don't restart it */
let leaveT = 0
function enter() { clearTimeout(leaveT); hold.value = true }
function leave() { clearTimeout(leaveT); leaveT = window.setTimeout(() => { hold.value = false }, 250) }
watch(() => props.curve, () => { dirty = true })
let stop: (() => void) | null = null
let ro: ResizeObserver | null = null
onMounted(() => {
  nextTick(measure)
  if (win.value && 'ResizeObserver' in window) { ro = new ResizeObserver(() => { dirty = true; measure() }); ro.observe(win.value); if (root.value) ro.observe(root.value) }
  document.fonts?.ready.then(() => { dirty = true; measure() })
  stop = onCurveFrame(curveFrame)
})
onBeforeUnmount(() => { ro?.disconnect(); stop?.(); clearTimeout(leaveT) })
const tone = (v: number | null | undefined) => (v == null || Math.round(v * 10000) === 0 ? '' : v > 0 ? 'up' : 'down')
const pctTxt = (v: number) => { const p = Math.round(v * 10000) / 100; return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(2)}%` }
</script>

<style scoped>
.rb { display: flex; align-items: center; gap: 1em; width: 100%; height: 100%; padding: 0 1.1em; box-sizing: border-box; border-radius: .7em; background: linear-gradient(180deg, rgba(10, 24, 16, .82), rgba(5, 14, 9, .9)); border: 1px solid rgba(92, 255, 152, .22); box-shadow: inset 0 0 1.2em rgba(31, 166, 78, .08); color: #EDF5EF; overflow: hidden; }
.rb.curved { background: none; border-color: transparent; box-shadow: none; overflow: visible; }
.rb-lbl { flex: none; font-size: .78em; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #C9D6CD; padding-right: 1em; border-right: 1px solid rgba(92, 255, 152, .2); }
.rb-win { flex: 1; min-width: 0; overflow: hidden; mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent); -webkit-mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent); }
.curved .rb-win { position: relative; align-self: stretch; overflow: visible; mask-image: none; -webkit-mask-image: none; }
.curved .rb-win .rb-it { position: absolute; left: 0; top: 0; height: 100%; align-items: center; white-space: nowrap; }
.rb-track { display: inline-flex; white-space: nowrap; will-change: transform; animation: rb-run linear infinite; }
.still .rb-track, .rb-track.fits { animation: none; }
@keyframes rb-run { from { transform: translateX(0); } to { transform: translateX(var(--lap)); } }
.rb-it { display: inline-flex; align-items: baseline; gap: .45em; padding: 0 1.3em; font-size: .92em; }
.rb-it + .rb-it { border-left: 1px solid rgba(143, 163, 150, .25); }
.curved .rb-it { border-left: none; }
/* LQ-14: the pieces placed on the glass one by one; each stays hidden until it is placed (never seen flat) */
.curved .rb-win .cvm { visibility: hidden; }
.curved .rb-w { display: inline-block; }
.curved .rb-dv { position: absolute; left: 0; top: 28%; bottom: 28%; width: 1px; background: rgba(143, 163, 150, .25); }
.curved .rb-it.up .rb-tx, .curved .rb-it.down .rb-tx { filter: none; }
.rb-sym { font-style: normal; font-weight: 800; color: #EDF5EF; }
.rb-it.up .rb-sym, .rb-it.up .rb-tx { color: #3ED67A; }
.rb-it.down .rb-sym, .rb-it.down .rb-tx { color: #FDA4AF; }
.rb-it.up .rb-tx, .rb-it.down .rb-tx { filter: brightness(1.05); }
.rb-it.flat .rb-tx { color: #DDE7E0; }
.rb-src { font-size: .78em; color: #8FA396; }
/* LQ-15: our stocks stand out (In trade / Watching), bad news on them is flagged; a market story's kind is a quiet tag */
.rb-flag { display: inline-block; align-self: center; font-size: .66em; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; line-height: 1; padding: .3em .55em; border-radius: 99px; white-space: nowrap; }
.rb-flag.held { color: #3ED67A; background: rgba(62, 214, 122, .16); }
.rb-flag.watch { color: #C9D6CD; background: rgba(143, 163, 150, .18); }
.rb-flag.neg { color: #FDA4AF; background: rgba(253, 164, 175, .16); }
/* LQ-16: the AI read: a button by the label, and its lines tagged in the accent; a line opens the panel */
.rb-ai { flex: none; align-self: center; min-height: 2.2em; padding: 0 .9em; border-radius: 99px; border: 1px solid rgba(62, 214, 122, .45); background: rgba(62, 214, 122, .1); color: #9DFFC4; font: inherit; font-size: .74em; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; white-space: nowrap; }
.rb-ai.fresh { box-shadow: 0 0 .8em rgba(62, 214, 122, .35); }
.rb-ai:hover, .rb-ai:focus-visible { border-color: #3ED67A; background: rgba(62, 214, 122, .18); outline: none; }
.rb-it.ai { cursor: pointer; }
.curved .rb-win .rb-it { pointer-events: none; } /* the flat boxes overlap at the window's start: only the placed pieces take a tap */
.curved .rb-win .rb-it.ai .cvm { pointer-events: auto; }
.rb-sym.ai { font-weight: 700; font-size: .74em; letter-spacing: .08em; text-transform: uppercase; color: #9DFFC4; }
.rb-it.up .rb-sym.ai, .rb-it.down .rb-sym.ai { color: #9DFFC4; }
.rb-sym.kind { font-weight: 700; font-size: .74em; letter-spacing: .08em; text-transform: uppercase; color: #8FA396; }
.rb-it.down .rb-sym.kind { color: #8FA396; }
.rb-gap { display: inline-flex; align-items: center; gap: .45em; font-size: .74em; color: #8FA396; white-space: nowrap; cursor: help; }
.rb-gd { width: .5em; height: .5em; border-radius: 50%; background: #FCD34D; flex: none; }
.rb-empty { font-size: .85em; color: #8FA396; }
.rb-idx { flex: none; display: flex; align-items: center; gap: 1.1em; font-size: .92em; padding-left: 1em; border-left: 1px solid rgba(92, 255, 152, .2); }
.curved .rb-idx { border-left: none; }
.rb-ix b { font-weight: 700; letter-spacing: .04em; color: #C9D6CD; text-transform: uppercase; font-size: .9em; }
.rb-ix .up { color: #3ED67A; } .rb-ix .down { color: #FDA4AF; }
.rb-st { font-size: .72em; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: .15em .6em; border-radius: 99px; }
.rb-st.open { color: #3ED67A; background: rgba(62, 214, 122, .12); }
.rb-st.closed { color: #C9D6CD; background: rgba(143, 163, 150, .14); }
</style>
