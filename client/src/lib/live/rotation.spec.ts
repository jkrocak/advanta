import { describe, expect, it } from 'vitest'
import { QUIET_MS, RotationGate } from './rotation'

describe('RotationGate', () => {
  it('pauses 5 s', () => expect(QUIET_MS).toBe(5000))
  it('fires once both one-page lists have finished a sequence', () => {
    const g = new RotationGate()
    expect(g.finish('buy', true)).toBe(false)
    expect(g.finish('trade', true)).toBe(true)
    expect(g.finish('buy', true)).toBe(false) // reset: a new pass begins
    expect(g.finish('trade', true)).toBe(true)
  })
  it('waits for the last page of a multi-page list', () => {
    const g = new RotationGate()
    expect(g.finish('buy', false)).toBe(false)
    expect(g.finish('trade', true)).toBe(false)
    expect(g.finish('buy', false)).toBe(false)
    expect(g.finish('buy', true)).toBe(true)
  })
  it('an empty other list counts as done', () => {
    const g = new RotationGate()
    expect(g.finish('buy', true, true)).toBe(true)
    expect(g.finish('buy', false, true)).toBe(false)
  })
  it('reset clears progress', () => {
    const g = new RotationGate()
    g.finish('buy', true); g.reset()
    expect(g.finish('trade', true)).toBe(false)
  })
})
