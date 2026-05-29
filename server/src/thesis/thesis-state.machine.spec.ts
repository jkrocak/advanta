import { describe, it, expect } from 'vitest'
import { validateTransition } from './thesis-state.machine'
import type { ThesisState } from './schemas/thesis.schema'

describe('validateTransition', () => {
  const validTransitions: [ThesisState, ThesisState][] = [
    ['FORMING', 'ACTIVE'],
    ['FORMING', 'INVALIDATED'],
    ['ACTIVE', 'WATCHING_ENTRY'],
    ['ACTIVE', 'INVALIDATED'],
    ['WATCHING_ENTRY', 'IN_POSITION'],
    ['WATCHING_ENTRY', 'ACTIVE'],
    ['WATCHING_ENTRY', 'INVALIDATED'],
    ['IN_POSITION', 'WATCHING_EXIT'],
    ['IN_POSITION', 'INVALIDATED'],
    ['WATCHING_EXIT', 'COMPLETED'],
    ['WATCHING_EXIT', 'INVALIDATED'],
    ['WATCHING_EXIT', 'IN_POSITION'],
  ]

  for (const [from, to] of validTransitions) {
    it(`allows ${from} → ${to}`, () => {
      expect(() => validateTransition(from, to)).not.toThrow()
    })
  }

  const invalidTransitions: [ThesisState, ThesisState][] = [
    ['FORMING', 'COMPLETED'],
    ['FORMING', 'IN_POSITION'],
    ['ACTIVE', 'COMPLETED'],
    ['ACTIVE', 'FORMING'],
    ['IN_POSITION', 'FORMING'],
    ['IN_POSITION', 'ACTIVE'],
    ['COMPLETED', 'ACTIVE'],
    ['COMPLETED', 'FORMING'],
    ['INVALIDATED', 'ACTIVE'],
    ['INVALIDATED', 'FORMING'],
  ]

  for (const [from, to] of invalidTransitions) {
    it(`rejects ${from} → ${to}`, () => {
      expect(() => validateTransition(from, to)).toThrow()
    })
  }

  it('thrown error message names both states', () => {
    try {
      validateTransition('FORMING', 'COMPLETED')
    } catch (err: any) {
      expect(err.message).toContain('FORMING')
      expect(err.message).toContain('COMPLETED')
    }
  })
})
