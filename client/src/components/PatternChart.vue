<template>
  <div ref="box" class="pc-box" :style="{ height: height + 'px' }">
    <canvas ref="cv" :aria-label="label" role="img" />
    <span v-if="lo != null && hi != null" class="pc-scale pc-hi">{{ hi.toFixed(2) }}</span>
    <span v-if="lo != null && hi != null" class="pc-scale pc-lo">{{ lo.toFixed(2) }}</span>
  </div>
</template>

<script setup lang="ts">
/**
 * A pattern window drawn the floor's way (display only): candles with volume bars and the volume-at-price column on
 * the right (buying volume green, selling red, the busiest row brighter), plus the value area as a faint band.
 * Bars come in "fraction of the view" units (0 = window low, 1 = window high), volume relative to the window median.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ bars: number[][]; profile: number[][]; height?: number; label?: string; lo?: number | null; hi?: number | null }>(), { height: 200, label: 'pattern chart', lo: null, hi: null })
const box = ref<HTMLDivElement | null>(null)
const cv = ref<HTMLCanvasElement | null>(null)
let ro: ResizeObserver | null = null

function valueArea(tot: number[]) {
  const T = tot.reduce((a, b) => a + b, 0)
  let poc = 0
  tot.forEach((v, i) => { if (v > tot[poc]) poc = i })
  let L = poc, R = poc, s = tot[poc]
  while (s < 0.7 * T && (L > 0 || R < tot.length - 1)) {
    const nl = L > 0 ? tot[L - 1] : -1, nr = R < tot.length - 1 ? tot[R + 1] : -1
    if (nr >= nl) { R++; s += tot[R] } else { L--; s += tot[L] }
  }
  return { poc, L, R }
}

function draw() {
  const c = cv.value, b = box.value
  if (!c || !b) return
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = b.clientWidth, H = props.height
  c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'
  const x = c.getContext('2d')!
  const w = c.width, h = c.height, k = props.bars.filter((r) => r && r.every((v) => v != null))
  x.clearRect(0, 0, w, h)
  if (k.length < 2) return
  const pw = Math.round(w * 0.16), gap = Math.round(w * 0.02), cw = w - pw - gap, ph = h * 0.8
  const pad = 0.04, y = (v: number) => ph - ((v + pad) / (1 + 2 * pad)) * ph
  const bw = cw / k.length, vmax = Math.max(...k.map((r) => r[4] || 0), 1)
  const prof = props.profile ?? [], tot = prof.map((r) => (r[0] || 0) + (r[1] || 0)), rows = tot.length
  // value area band and busiest price
  if (rows) {
    const va = valueArea(tot), rh = 1 / rows
    x.fillStyle = 'rgba(62,214,122,0.05)'
    x.fillRect(0, y((va.R + 1) * rh), cw, y(va.L * rh) - y((va.R + 1) * rh))
    const yy = Math.round(y((va.poc + 0.5) * rh)) + 0.5
    x.strokeStyle = 'rgba(221,239,227,0.25)'; x.lineWidth = 1; x.setLineDash([2 * dpr, 4 * dpr]); x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke(); x.setLineDash([])
  }
  x.strokeStyle = 'rgba(143,163,150,0.12)'; x.lineWidth = 1
  for (let g = 1; g < 4; g++) { x.beginPath(); x.moveTo(0, (ph * g) / 4); x.lineTo(cw, (ph * g) / 4); x.stroke() }
  k.forEach((r, i) => {
    const [o, hh, l, cl, v] = r, up = cl >= o, cx = i * bw + bw / 2, col = up ? '#3ED67A' : '#E8858F'
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1, bw * 0.12)
    x.beginPath(); x.moveTo(cx, y(hh)); x.lineTo(cx, y(l)); x.stroke()
    const top = y(Math.max(o, cl)), bot = y(Math.min(o, cl)); x.fillRect(cx - bw * 0.32, top, bw * 0.64, Math.max(1, bot - top))
    if (v) { x.globalAlpha = 0.35; x.fillRect(cx - bw * 0.32, h - (v / vmax) * h * 0.16, bw * 0.64, (v / vmax) * h * 0.16); x.globalAlpha = 1 }
  })
  if (rows) {
    const mx = Math.max(...tot, 1e-9), rh = 1 / rows, va = valueArea(tot)
    prof.forEach((r, i) => {
      const t = tot[i]
      if (!t) return
      const len = (t / mx) * pw, lu = ((r[0] || 0) / t) * len, top = y((i + 1) * rh) + 1 * dpr, hgt = Math.max(1, y(i * rh) - y((i + 1) * rh) - 2 * dpr)
      x.globalAlpha = i === va.poc ? 0.8 : 0.45
      x.fillStyle = '#3ED67A'; x.fillRect(w - lu, top, lu, hgt)
      x.fillStyle = '#E8858F'; x.fillRect(w - len, top, len - lu, hgt)
    })
    x.globalAlpha = 1
    x.strokeStyle = 'rgba(143,163,150,0.18)'; x.beginPath(); x.moveTo(w - pw - gap / 2, 0); x.lineTo(w - pw - gap / 2, ph); x.stroke()
  }
}

onMounted(() => {
  draw()
  if (box.value && 'ResizeObserver' in window) { ro = new ResizeObserver(() => draw()); ro.observe(box.value) }
})
onBeforeUnmount(() => ro?.disconnect())
watch(() => [props.bars, props.profile], draw)
</script>

<style scoped>
.pc-box { position: relative; width: 100%; }
.pc-box canvas { display: block; }
.pc-scale { position: absolute; left: 4px; font-size: 10px; color: #8FA396; background: rgba(3,12,7,.6); padding: 0 4px; border-radius: 3px; font-variant-numeric: tabular-nums; }
.pc-hi { top: 2px; }
.pc-lo { top: 68%; }
</style>
