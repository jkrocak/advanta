import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BURST_MS, Drips, MAX_WAIT_MS } from './sound'

/** A Drips with a fake running audio context; `drip` is spied so we count scheduled cues (a buy cue = 2 drips). */
function make(opts: { on?: boolean; reduced?: boolean } = {}) {
  const d = new Drips(!!opts.reduced) as any
  d.on = opts.on ?? true
  d.ctx = { state: 'running', currentTime: 0, resume: () => Promise.resolve() }
  const drip = vi.fn()
  d.drip = drip
  return { d: d as Drips, drip }
}

describe('sound bursts', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0) })
  afterEach(() => vi.useRealTimers())

  it('a burst of buys plays one cue (two drips) after the burst ends, not one per event', () => {
    const { d, drip } = make()
    for (let i = 0; i < 5; i++) { d.play('buy'); vi.advanceTimersByTime(250) }
    expect(drip).not.toHaveBeenCalled() // still inside the burst
    vi.advanceTimersByTime(BURST_MS)
    expect(drip).toHaveBeenCalledTimes(2) // the normal drip-drip, once
    vi.advanceTimersByTime(10_000)
    expect(drip).toHaveBeenCalledTimes(2)
  })

  it('separate bursts play separate cues', () => {
    const { d, drip } = make()
    d.play('buy'); d.play('buy'); vi.advanceTimersByTime(BURST_MS + 50)
    expect(drip).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(5000)
    d.play('buy'); vi.advanceTimersByTime(BURST_MS + 50)
    expect(drip).toHaveBeenCalledTimes(4)
  })

  it('buy, win and loss are batched separately', () => {
    const { d, drip } = make()
    d.play('buy'); d.play('win'); d.play('loss'); d.play('buy'); d.play('win')
    vi.advanceTimersByTime(BURST_MS + 50)
    expect(drip).toHaveBeenCalledTimes(6) // one drip-drip each
  })

  it('a trickle that never goes quiet still plays after MAX_WAIT_MS', () => {
    const { d, drip } = make()
    for (let t = 0; t < MAX_WAIT_MS + 1000; t += 1000) { d.play('win'); vi.advanceTimersByTime(1000) }
    expect(drip.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('news and confirm cues are not delayed', () => {
    const { d, drip } = make()
    d.play('newsBull'); d.play('newsBear'); d.play('confirm')
    expect(drip).toHaveBeenCalledTimes(3)
  })

  it('muted: nothing plays or is scheduled', () => {
    const { d, drip } = make({ on: false })
    d.play('buy'); d.play('newsBull'); vi.advanceTimersByTime(10_000)
    expect(drip).not.toHaveBeenCalled()
  })

  it('muting while a burst waits cancels it', () => {
    const { d, drip } = make()
    d.play('buy'); d.set(false); vi.advanceTimersByTime(10_000)
    expect(drip).not.toHaveBeenCalled()
  })

  it('reduced motion: still one cue per burst, a single soft drip', () => {
    const { d, drip } = make({ reduced: true })
    d.play('loss'); d.play('loss'); d.play('loss'); vi.advanceTimersByTime(BURST_MS + 50)
    expect(drip).toHaveBeenCalledTimes(1)
  })
})
