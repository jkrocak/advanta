import { type IChartApi, type ISeriesApi, LineSeries, LineStyle } from 'lightweight-charts'
import type { Overlay } from '../types'

interface OverlayHandles {
  series?: ISeriesApi<'Line'>[]
  priceLines?: any[]
}

const overlayRegistry = new Map<string, OverlayHandles>()

export function useOverlays(chart: IChartApi | null, candleSeries: ISeriesApi<'Candlestick'> | null) {
  function renderOverlay(overlay: Overlay) {
    if (!chart || !candleSeries) return
    if (overlayRegistry.has(overlay._id)) removeOverlay(overlay._id)
    if (!overlay.isActive) return

    const handles: OverlayHandles = { series: [], priceLines: [] }

    switch (overlay.type) {
      case 'TREND_LINE':
        renderTrendLine(overlay, handles)
        break
      case 'CHANNEL':
        renderChannel(overlay, handles)
        break
      case 'TARGET_ZONE':
        renderTargetZone(overlay, handles)
        break
      case 'INVALIDATION_LINE':
        renderInvalidationLine(overlay, handles)
        break
      case 'FIBONACCI':
        renderFibonacci(overlay, handles)
        break
      case 'RECTANGLE':
        renderRectangle(overlay, handles)
        break
      case 'LABEL':
        renderLabel(overlay, handles)
        break
    }

    overlayRegistry.set(overlay._id, handles)
  }

  function renderTrendLine(overlay: Overlay, handles: OverlayHandles) {
    if (!chart || overlay.points.length < 2) return
    const series = chart.addSeries(LineSeries, {
      color: overlay.style.color,
      lineWidth: (overlay.style.lineWidth ?? 1) as any,
      lineStyle: lineStyleFromString(overlay.style.lineStyle),
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })
    series.setData(
      overlay.points.map(p => ({ time: p.time as any, value: p.price }))
    )
    handles.series!.push(series)
  }

  function renderChannel(overlay: Overlay, handles: OverlayHandles) {
    if (!chart || overlay.points.length < 4) return
    // Points: [upper_start, upper_end, lower_start, lower_end]
    const upperSeries = chart.addSeries(LineSeries, {
      color: overlay.style.color,
      lineWidth: (overlay.style.lineWidth ?? 1) as any,
      lineStyle: LineStyle.Solid,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })
    upperSeries.setData([
      { time: overlay.points[0].time as any, value: overlay.points[0].price },
      { time: overlay.points[1].time as any, value: overlay.points[1].price },
    ])

    const lowerSeries = chart.addSeries(LineSeries, {
      color: overlay.style.color,
      lineWidth: (overlay.style.lineWidth ?? 1) as any,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })
    lowerSeries.setData([
      { time: overlay.points[2].time as any, value: overlay.points[2].price },
      { time: overlay.points[3].time as any, value: overlay.points[3].price },
    ])

    handles.series!.push(upperSeries, lowerSeries)
  }

  function renderTargetZone(overlay: Overlay, handles: OverlayHandles) {
    if (!candleSeries || overlay.points.length < 2) return
    const prices = overlay.points.map(p => p.price).sort((a, b) => a - b)
    const low = prices[0]
    const high = prices[prices.length - 1]

    const lowLine = candleSeries.createPriceLine({
      price: low,
      color: overlay.style.color,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: overlay.label ? `${overlay.label} Low` : 'Target Low',
    })
    const highLine = candleSeries.createPriceLine({
      price: high,
      color: overlay.style.color,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: overlay.label ? `${overlay.label} High` : 'Target High',
    })
    handles.priceLines!.push(lowLine, highLine)
  }

  function renderInvalidationLine(overlay: Overlay, handles: OverlayHandles) {
    if (!candleSeries || !overlay.points.length) return
    const line = candleSeries.createPriceLine({
      price: overlay.points[0].price,
      color: overlay.style.color || '#ef4444',
      lineWidth: 2,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
      title: overlay.label || 'Invalidation',
    })
    handles.priceLines!.push(line)
  }

  function renderFibonacci(overlay: Overlay, handles: OverlayHandles) {
    if (!candleSeries || overlay.points.length < 2) return
    const prices = overlay.points.map(p => p.price)
    const high = Math.max(...prices)
    const low = Math.min(...prices)
    const range = high - low

    const levels = [
      { ratio: 0, label: '0%' },
      { ratio: 0.236, label: '23.6%' },
      { ratio: 0.382, label: '38.2%' },
      { ratio: 0.5, label: '50%' },
      { ratio: 0.618, label: '61.8%' },
      { ratio: 0.786, label: '78.6%' },
      { ratio: 1, label: '100%' },
    ]

    for (const level of levels) {
      const price = high - range * level.ratio
      const line = candleSeries.createPriceLine({
        price,
        color: overlay.style.color || '#f59e0b',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: `Fib ${level.label}`,
      })
      handles.priceLines!.push(line)
    }
  }

  function renderRectangle(overlay: Overlay, handles: OverlayHandles) {
    // Rectangles use two horizontal price lines (top and bottom boundary)
    if (!candleSeries || overlay.points.length < 2) return
    const prices = overlay.points.map(p => p.price).sort((a, b) => a - b)

    const topLine = candleSeries.createPriceLine({
      price: prices[prices.length - 1],
      color: overlay.style.color,
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: false,
      title: overlay.label || '',
    })
    const bottomLine = candleSeries.createPriceLine({
      price: prices[0],
      color: overlay.style.color,
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: false,
      title: '',
    })
    handles.priceLines!.push(topLine, bottomLine)
  }

  function renderLabel(overlay: Overlay, handles: OverlayHandles) {
    // In lightweight-charts v5, use a price line with a title as a label indicator
    if (!candleSeries || !overlay.points.length) return
    const line = candleSeries.createPriceLine({
      price: overlay.points[0].price,
      color: overlay.style.color || '#6366f1',
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: true,
      title: overlay.label || '',
    })
    handles.priceLines!.push(line)
  }

  function removeOverlay(id: string) {
    if (!chart || !candleSeries) return
    const handles = overlayRegistry.get(id)
    if (!handles) return

    for (const series of handles.series ?? []) {
      try { chart.removeSeries(series) } catch {}
    }
    for (const line of handles.priceLines ?? []) {
      try { candleSeries.removePriceLine(line) } catch {}
    }

    overlayRegistry.delete(id)
  }

  function renderAll(overlays: Overlay[]) {
    clearAll()
    for (const overlay of overlays) {
      if (overlay.isActive) renderOverlay(overlay)
    }
  }

  function clearAll() {
    for (const id of overlayRegistry.keys()) {
      removeOverlay(id)
    }
  }

  return { renderOverlay, removeOverlay, renderAll, clearAll }
}

function lineStyleFromString(style?: string): LineStyle {
  switch (style?.toUpperCase()) {
    case 'DASHED': return LineStyle.Dashed
    case 'DOTTED': return LineStyle.Dotted
    case 'LARGE_DASHED': return LineStyle.LargeDashed
    default: return LineStyle.Solid
  }
}
