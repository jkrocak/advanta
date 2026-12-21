<template>
  <div class="fdc" data-testid="flow-detail-chart">
    <div ref="el" class="fdc-chart"></div>
    <canvas ref="ov" class="fdc-ov" aria-hidden="true"></canvas>
    <div class="fdc-legend">
      <span><i class="lg-vwap"></i>VWAP</span>
      <span><i class="lg-solid"></i>Untested OB</span>
      <span><i class="lg-dash"></i>Held OB</span>
      <span v-if="showBroken"><i class="lg-broken"></i>Broken OB</span>
      <span><i class="lg-prof"></i>Volume profile · POC · 70% value area (approx. from 1m bars)</span>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The drawer's live 5m chart (lightweight-charts 5.2): candles (the prior session faint), the session VWAP, order-block
 * zones (untested solid, held dashed, broken faint grey only when asked), a dashed invalidation line, and the volume
 * profile on the right with its POC line and value-area bracket. Zones and the profile are drawn on an overlay canvas
 * that follows the chart's own price and time coordinates. Display only.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createChart, CandlestickSeries, LineSeries, LineStyle, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts'
import { etWallSec } from '../../lib/flow'

interface Bar { t: number; end: number; o: number; h: number; l: number; c: number; v: number; prior: boolean }
interface Zone { id: string; side: 'bull' | 'bear'; low: number; high: number; obT: number; confirmedAt: number; state: 'untested' | 'held' | 'broken'; prior: boolean }
const props = defineProps<{
  bars: Bar[]; vwap: { t: number; v: number }[]; zones: Zone[]; showBroken: boolean
  profile: { lo: number; hi: number; step: number; rows: number[]; poc: number; vah: number; val: number } | null
  invalidation: { price: number; text: string } | null
}>()
const el = ref<HTMLDivElement>()
const ov = ref<HTMLCanvasElement>()
let chart: IChartApi | null = null
let candles: ISeriesApi<'Candlestick'> | null = null
let ro: ResizeObserver | null = null

const T = (ms: number) => etWallSec(ms) as UTCTimestamp

function drawOverlay() {
  const c = ov.value, box = el.value
  if (!c || !box || !chart || !candles) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = box.clientWidth, H = box.clientHeight
  c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'
  const x = c.getContext('2d')!
  x.setTransform(dpr, 0, 0, dpr, 0, 0)
  x.clearRect(0, 0, W, H)
  const axisW = chart.priceScale('right').width()
  const plotW = W - axisW
  const ts = chart.timeScale()
  const py = (p: number) => candles!.priceToCoordinate(p)
  // order-block zones from the OB candle to the right edge
  for (const z of props.zones) {
    if (z.state === 'broken' && !props.showBroken) continue
    const y1 = py(z.high), y2 = py(z.low)
    if (y1 == null || y2 == null) continue
    const x0 = ts.timeToCoordinate(T(z.obT)) ?? 0
    const col = z.state === 'broken' ? '143,163,150' : z.side === 'bull' ? '62,214,122' : '253,164,175'
    const a = z.state === 'broken' ? 0.06 : z.prior ? 0.07 : 0.13
    x.fillStyle = `rgba(${col},${a})`
    x.fillRect(Math.max(0, x0), y1, plotW - Math.max(0, x0), Math.max(1, y2 - y1))
    x.strokeStyle = `rgba(${col},${z.state === 'broken' ? 0.3 : z.prior ? 0.45 : 0.85})`
    x.lineWidth = 1
    x.setLineDash(z.state === 'held' ? [5, 4] : z.state === 'broken' ? [2, 3] : [])
    x.strokeRect(Math.max(0, x0) + 0.5, y1 + 0.5, plotW - Math.max(0, x0) - 1, Math.max(1, y2 - y1) - 1)
    x.setLineDash([])
  }
  // volume profile at the right of the plot
  const pf = props.profile
  if (pf && pf.rows.length) {
    const maxV = Math.max(...pf.rows, 1e-9), pw = Math.min(110, plotW * 0.18)
    pf.rows.forEach((v, i) => {
      const lo = pf.step > 0 ? pf.lo + i * pf.step : pf.lo - 0.0005 * pf.lo, hi = pf.step > 0 ? lo + pf.step : pf.lo + 0.0005 * pf.lo
      const yT = py(hi), yB = py(lo)
      if (yT == null || yB == null || !v) return
      const inVa = lo >= pf.val - 1e-9 && hi <= pf.vah + 1e-9
      x.fillStyle = inVa ? 'rgba(143,211,255,0.28)' : 'rgba(143,163,150,0.18)'
      const len = (v / maxV) * pw
      x.fillRect(plotW - len, yT + 0.5, len, Math.max(1, yB - yT - 1))
    })
    const yP = py(pf.poc)
    if (yP != null) {
      x.strokeStyle = 'rgba(143,211,255,0.9)'; x.lineWidth = 1; x.setLineDash([])
      x.beginPath(); x.moveTo(plotW - pw - 6, yP); x.lineTo(plotW, yP); x.stroke()
      x.fillStyle = '#8FD3FF'; x.font = '10px Inter, system-ui, sans-serif'; x.fillText('POC', plotW - pw - 30, yP + 3)
    }
    const yH = py(pf.vah), yL = py(pf.val)
    if (yH != null && yL != null) {
      const bx = plotW - pw - 4
      x.strokeStyle = 'rgba(143,211,255,0.55)'; x.beginPath(); x.moveTo(bx + 4, yH); x.lineTo(bx, yH); x.lineTo(bx, yL); x.lineTo(bx + 4, yL); x.stroke()
    }
  }
}

function render() {
  if (!el.value) return
  chart?.remove()
  chart = createChart(el.value, {
    autoSize: true,
    layout: { background: { color: 'transparent' }, textColor: '#8FA396', fontFamily: 'Inter, system-ui, sans-serif' },
    grid: { vertLines: { color: 'rgba(237,245,239,0.04)' }, horzLines: { color: 'rgba(237,245,239,0.04)' } },
    rightPriceScale: { borderColor: '#1C3324' },
    timeScale: { borderColor: '#1C3324', timeVisible: true, secondsVisible: false, rightOffset: 16 }, // room on the right for the volume profile
    crosshair: { mode: 0 },
  })
  candles = chart.addSeries(CandlestickSeries, { upColor: '#1FA64E', downColor: '#e26d6d', borderVisible: false, wickUpColor: '#1FA64E', wickDownColor: '#e26d6d' })
  candles.setData(props.bars.map((b) => ({
    time: T(b.t), open: b.o, high: b.h, low: b.l, close: b.c,
    ...(b.prior ? { color: b.c >= b.o ? 'rgba(31,166,78,0.35)' : 'rgba(226,109,109,0.35)', wickColor: 'rgba(143,163,150,0.35)' } : {}),
  })))
  const vw = chart.addSeries(LineSeries, { color: '#FCD34D', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: true, title: 'VWAP' })
  vw.setData(props.vwap.map((p) => ({ time: T(p.t), value: p.v })))
  if (props.invalidation) candles.createPriceLine({ price: props.invalidation.price, color: '#FDA4AF', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'invalidation' })
  const today = props.bars.filter((b) => !b.prior)
  const n = props.bars.length, shown = Math.min(n, today.length + 12)
  if (n) chart.timeScale().setVisibleLogicalRange({ from: n - shown - 0.5, to: n - 1 + 16 }) // today, the end of the prior session, and the profile's space
  chart.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(drawOverlay))
  requestAnimationFrame(drawOverlay)
}

onMounted(() => {
  render()
  if (el.value && 'ResizeObserver' in window) { ro = new ResizeObserver(() => requestAnimationFrame(drawOverlay)); ro.observe(el.value) }
})
watch(() => [props.bars, props.zones, props.profile, props.invalidation], render)
watch(() => props.showBroken, () => requestAnimationFrame(drawOverlay))
onBeforeUnmount(() => { ro?.disconnect(); chart?.remove(); chart = null })
</script>

<style scoped>
.fdc { position: relative; }
.fdc-chart { height: 380px; width: 100%; }
.fdc-ov { position: absolute; left: 0; top: 0; pointer-events: none; }
.fdc-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; font-size: 11px; color: #8FA396; }
.fdc-legend i { display: inline-block; width: 14px; height: 8px; margin-right: 5px; vertical-align: middle; border-radius: 2px; }
.lg-vwap { border-top: 2px dashed #FCD34D; height: 0 !important; }
.lg-solid { border: 1px solid #3ED67A; background: rgba(62, 214, 122, 0.13); }
.lg-dash { border: 1px dashed #3ED67A; background: rgba(62, 214, 122, 0.13); }
.lg-broken { border: 1px dotted #8FA396; background: rgba(143, 163, 150, 0.08); }
.lg-prof { background: rgba(143, 211, 255, 0.4); }
@media (max-width: 640px) { .fdc-chart { height: 300px; } }
</style>
