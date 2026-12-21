<template>
  <div class="lc-load" role="status" aria-live="polite">
    <div class="lc-box">
      <svg :viewBox="`0 0 ${W} ${H}`" class="lc-svg" aria-hidden="true">
        <line :x1="0" :x2="W" :y1="H - 2" :y2="H - 2" class="lc-base" />
        <g v-for="(c, i) in bars" :key="i" class="lc-c" :class="c.up ? 'up' : 'down'" :style="{ animationDelay: `${i * STEP}s`, animationDuration: `${CYCLE}s` }">
          <line :x1="c.x" :x2="c.x" :y1="c.hi" :y2="c.lo" class="wick" />
          <rect :x="c.x - BW / 2" :y="c.top" :width="BW" :height="c.h" rx="1.5" />
        </g>
      </svg>
      <div class="lc-txt">Loading<span class="d1">.</span><span class="d2">.</span><span class="d3">.</span></div>
      <div v-if="progress != null" class="lc-prog" data-testid="boot-progress">
        <div class="lc-bar" role="progressbar" :aria-valuenow="Math.round(progress * 100)" aria-valuemin="0" aria-valuemax="100"><i :style="{ width: (progress * 100).toFixed(1) + '%' }" /></div>
        <div class="lc-step"><span>{{ step }}</span><b class="tabular-nums">{{ Math.round(progress * 100) }}%</b></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The page's loading screen: candles appear one at a time in a zigzag that trends up (three up, two down, ...),
 * then the row clears and starts again. Pure decoration: nothing here is market data.
 * Dec 21: with `progress` (0..1) and `step` it also shows how far the floor has loaded (room, portfolio, market list,
 * prices); the bar always runs to 100% before the floor shows.
 */
defineProps<{ progress?: number | null; step?: string }>()
const W = 260, H = 110, BW = 12, STEP = 0.16
// closes along a zigzag uptrend (y grows upward here; flipped when drawn)
const path = [10, 26, 40, 54, 44, 34, 50, 66, 80, 70, 60, 76, 92]
const CYCLE = path.length * STEP + 1.4
const y = (v: number) => H - 6 - v
const bars = path.map((c, i) => {
  const o = i ? path[i - 1] : c - 12, up = c >= o
  const top = y(Math.max(o, c)), bot = y(Math.min(o, c))
  return { x: 10 + i * ((W - 20) / (path.length - 1)), up, top, h: Math.max(3, bot - top), hi: top - 5, lo: bot + 5 }
})
</script>

<style scoped>
.lc-load { position: absolute; inset: 0; z-index: 40; display: grid; place-items: center; background: radial-gradient(ellipse at 50% 45%, #0b2416 0%, #051109 55%, #030a06 100%); }
.lc-box { display: flex; flex-direction: column; align-items: center; gap: 18px; }
.lc-svg { width: min(46vw, 300px); height: auto; overflow: visible; }
.lc-base { stroke: rgba(143,163,150,.18); stroke-width: 1; }
.lc-c { opacity: 0; transform-box: fill-box; transform-origin: 50% 100%; animation-name: lcin; animation-timing-function: ease-out; animation-iteration-count: infinite; animation-fill-mode: both; }
.lc-c.up { fill: #3ED67A; stroke: #3ED67A; filter: drop-shadow(0 0 4px rgba(92,255,152,.55)); }
.lc-c.down { fill: #E8858F; stroke: #E8858F; filter: drop-shadow(0 0 3px rgba(232,133,143,.45)); }
.lc-c .wick { stroke-width: 1.6; }
/* each candle grows in at its turn, holds, and the whole row fades together at the end of the cycle */
@keyframes lcin {
  0% { opacity: 0; transform: scaleY(.2); }
  6% { opacity: 1; transform: scaleY(1); }
  80% { opacity: 1; transform: scaleY(1); }
  92%, 100% { opacity: 0; transform: scaleY(1); }
}
.lc-txt { font: 600 15px Inter, system-ui, sans-serif; letter-spacing: .32em; text-transform: uppercase; color: #9DFFC4; text-shadow: 0 0 .6em rgba(92,255,152,.45); padding-left: .32em; }
.lc-prog { width: min(46vw, 300px); display: flex; flex-direction: column; gap: 7px; }
.lc-bar { height: 3px; border-radius: 99px; background: rgba(143,163,150,.16); overflow: hidden; }
.lc-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #1FA64E, #3ED67A); box-shadow: 0 0 8px rgba(92,255,152,.55); }
.lc-step { display: flex; justify-content: space-between; font: 500 11.5px Inter, system-ui, sans-serif; letter-spacing: .08em; color: #8FA396; }
.lc-step b { color: #C9F5DA; font-weight: 600; }
.lc-txt span { animation: lcdot 1.4s infinite; opacity: .2; } .lc-txt .d2 { animation-delay: .2s; } .lc-txt .d3 { animation-delay: .4s; }
@keyframes lcdot { 30% { opacity: 1; } 60%, 100% { opacity: .2; } }
@media (prefers-reduced-motion: reduce) { .lc-c { animation: none; opacity: 1; } .lc-txt span { animation: none; opacity: 1; } }
</style>
