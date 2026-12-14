import { describe, expect, it, vi } from 'vitest'
import { swipe } from './swipe'

const ev = (type: string, x: number, y: number, pointerType = 'touch') => ({ type, clientX: x, clientY: y, pointerId: 1, pointerType, currentTarget: null }) as unknown as PointerEvent

describe('swipe', () => {
  it('follows a finger along its axis and reports the distance on release; the click after it is dropped', () => {
    const onMove = vi.fn(), onEnd = vi.fn()
    const s = swipe({ axis: 'y', onMove, onEnd })
    s.down(ev('pointerdown', 100, 300)); s.move(ev('pointermove', 102, 280)); s.move(ev('pointermove', 103, 220)); s.up(ev('pointerup', 103, 220))
    expect(onMove).toHaveBeenLastCalledWith(-80)
    expect(onEnd.mock.calls[0][0]).toBe(-80)
    const click = { stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event
    s.guard(click)
    expect(click.stopImmediatePropagation).toHaveBeenCalled()
  })
  it('a tap (no movement past the slop) is not a swipe and its click goes through', () => {
    const onEnd = vi.fn(), s = swipe({ axis: 'x', onMove: vi.fn(), onEnd })
    s.down(ev('pointerdown', 100, 100)); s.move(ev('pointermove', 104, 102)); s.up(ev('pointerup', 104, 102))
    expect(onEnd).not.toHaveBeenCalled()
    const click = { stopImmediatePropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event
    s.guard(click)
    expect(click.stopImmediatePropagation).not.toHaveBeenCalled()
  })
  it('ignores movement mostly across its axis, and any mouse', () => {
    const onMove = vi.fn(), s = swipe({ axis: 'x', onMove, onEnd: vi.fn() })
    s.down(ev('pointerdown', 100, 100)); s.move(ev('pointermove', 105, 140)); s.move(ev('pointermove', 160, 140)); s.up(ev('pointerup', 160, 140))
    s.down(ev('pointerdown', 100, 100, 'mouse')); s.move(ev('pointermove', 200, 100, 'mouse'))
    expect(onMove).not.toHaveBeenCalled()
  })
  it('cancel (a second finger) ends a drag with no fling; an idle swipe still works after a cancel', () => {
    const onEnd = vi.fn(), onMove = vi.fn(), s = swipe({ axis: 'x', onMove, onEnd })
    s.cancel()
    s.down(ev('pointerdown', 100, 100)); s.move(ev('pointermove', 150, 100)); s.cancel(); s.move(ev('pointermove', 200, 100)); s.up(ev('pointerup', 200, 100))
    expect(onEnd).toHaveBeenCalledWith(0, 0); expect(onMove).toHaveBeenCalledTimes(1)
    s.down(ev('pointerdown', 100, 100)); s.move(ev('pointermove', 160, 100)); s.up(ev('pointerup', 160, 100))
    expect(onEnd).toHaveBeenLastCalledWith(60, expect.any(Number))
  })
  it('with mouse set: a left-button drag swipes; another button does not', () => {
    const onMove = vi.fn(), onEnd = vi.fn(), s = swipe({ axis: 'x', mouse: true, onMove, onEnd })
    const m = (type: string, x: number, button = 0) => ({ ...ev(type, x, 100, 'mouse'), button }) as unknown as PointerEvent
    s.down(m('pointerdown', 100, 2)); s.move(m('pointermove', 180, 2)); s.up(m('pointerup', 180, 2))
    expect(onMove).not.toHaveBeenCalled()
    s.down(m('pointerdown', 100)); s.move(m('pointermove', 140)); s.up(m('pointerup', 140))
    expect(onEnd).toHaveBeenCalledWith(40, expect.any(Number))
  })
})
