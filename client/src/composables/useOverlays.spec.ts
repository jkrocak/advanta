import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useOverlays } from './useOverlays'
import type { Overlay } from '../types'

function makeOverlay(overrides: Partial<Overlay> = {}): Overlay {
  return {
    _id: 'ov-1',
    thesisId: 'th-1',
    type: 'LABEL',
    label: 'Test',
    points: [{ time: 1000, price: 50000 }],
    style: { color: '#6366f1', lineWidth: 1, lineStyle: 'solid' },
    timeframe: '1h',
    isActive: true,
    ...overrides,
  }
}

function makeMockCandleSeries() {
  return {
    createPriceLine: vi.fn().mockReturnValue({ id: 'pl-1' }),
    removePriceLine: vi.fn(),
  }
}

function makeMockChart() {
  const removeSeries = vi.fn()
  const addSeries = vi.fn().mockReturnValue({
    setData: vi.fn(),
  })
  return { addSeries, removeSeries }
}

describe('useOverlays', () => {
  it('does nothing when chart is null', () => {
    const { renderOverlay } = useOverlays(null, null)
    expect(() => renderOverlay(makeOverlay())).not.toThrow()
  })

  it('does nothing when overlay is inactive', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({ isActive: false }))
    expect(candleSeries.createPriceLine).not.toHaveBeenCalled()
    expect(chart.addSeries).not.toHaveBeenCalled()
  })

  it('LABEL overlay calls createPriceLine', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({ type: 'LABEL', points: [{ time: 1000, price: 50000 }] }))
    expect(candleSeries.createPriceLine).toHaveBeenCalledWith(
      expect.objectContaining({ price: 50000 })
    )
  })

  it('INVALIDATION_LINE overlay calls createPriceLine', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({ type: 'INVALIDATION_LINE', points: [{ time: 1000, price: 42000 }] }))
    expect(candleSeries.createPriceLine).toHaveBeenCalledWith(
      expect.objectContaining({ price: 42000 })
    )
  })

  it('TARGET_ZONE with 2 points creates two price lines', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({
      type: 'TARGET_ZONE',
      points: [{ time: 1000, price: 48000 }, { time: 2000, price: 52000 }],
    }))
    expect(candleSeries.createPriceLine).toHaveBeenCalledTimes(2)
  })

  it('FIBONACCI with 2 points creates 7 price lines', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({
      type: 'FIBONACCI',
      points: [{ time: 1000, price: 40000 }, { time: 2000, price: 60000 }],
    }))
    expect(candleSeries.createPriceLine).toHaveBeenCalledTimes(7)
  })

  it('TREND_LINE calls chart.addSeries', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({
      type: 'TREND_LINE',
      points: [{ time: 1000, price: 48000 }, { time: 2000, price: 50000 }],
    }))
    expect(chart.addSeries).toHaveBeenCalled()
  })

  it('clearAll removes all registered overlays', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderOverlay, clearAll } = useOverlays(chart, candleSeries)

    renderOverlay(makeOverlay({ _id: 'ov-1', type: 'LABEL', points: [{ time: 1000, price: 50000 }] }))
    renderOverlay(makeOverlay({ _id: 'ov-2', type: 'LABEL', points: [{ time: 1001, price: 51000 }] }))
    clearAll()
    expect(candleSeries.removePriceLine).toHaveBeenCalled()
  })

  it('renderAll only renders active overlays', () => {
    const chart = makeMockChart() as any
    const candleSeries = makeMockCandleSeries() as any
    const { renderAll } = useOverlays(chart, candleSeries)

    const overlays: Overlay[] = [
      makeOverlay({ _id: 'a', isActive: true }),
      makeOverlay({ _id: 'b', isActive: false }),
    ]

    renderAll(overlays)
    // Only 1 label overlay was active → createPriceLine called once
    expect(candleSeries.createPriceLine).toHaveBeenCalledTimes(1)
  })
})
