import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { homeFor, modeForPath, readMode, useViewModeStore, VIEW_KEY } from './viewMode'

describe('stocks / crypto view mode', () => {
  it('defaults to stocks; only an explicit crypto turns it on', () => {
    expect(readMode(null)).toBe('stocks')
    expect(readMode({ getItem: () => null })).toBe('stocks')
    expect(readMode({ getItem: () => 'garbage' })).toBe('stocks')
    expect(readMode({ getItem: () => 'crypto' })).toBe('crypto')
    expect(readMode({ getItem: () => { throw new Error('blocked') } })).toBe('stocks')
  })
  it('persists the choice in localStorage', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const s = useViewModeStore()
    expect(s.mode).toBe('stocks')
    s.set('crypto')
    expect(localStorage.getItem(VIEW_KEY)).toBe('crypto')
    setActivePinia(createPinia())
    expect(useViewModeStore().mode).toBe('crypto')
    useViewModeStore().set('stocks')
    expect(localStorage.getItem(VIEW_KEY)).toBe('stocks')
  })
  it('pages belong to a view; the journal is shared', () => {
    expect(modeForPath('/crypto')).toBe('crypto')
    expect(modeForPath('/')).toBe('stocks')
    expect(modeForPath('/stocks/NVDA')).toBe('stocks')
    expect(modeForPath('/journal')).toBeNull()
    expect(homeFor('crypto')).toBe('/crypto')
    expect(homeFor('stocks')).toBe('/')
  })
})
