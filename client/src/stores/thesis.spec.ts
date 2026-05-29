import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useThesisStore } from './thesis'

vi.mock('../api', () => ({
  thesisApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    transition: vi.fn(),
    delete: vi.fn(),
  },
}))

import { thesisApi } from '../api'

const mockThesis = (id: string, overrides = {}) => ({
  _id: id,
  title: `Thesis ${id}`,
  currentState: 'FORMING',
  symbol: 'BTCUSDT',
  marketBias: 'NEUTRAL',
  ...overrides,
})

describe('useThesisStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('starts with empty theses and no currentThesis', () => {
    const store = useThesisStore()
    expect(store.theses).toHaveLength(0)
    expect(store.currentThesis).toBeNull()
  })

  it('fetchAll populates theses', async () => {
    const data = [mockThesis('1'), mockThesis('2')]
    vi.mocked(thesisApi.list).mockResolvedValue({ data } as any)

    const store = useThesisStore()
    await store.fetchAll()
    expect(store.theses).toHaveLength(2)
    expect(store.loading).toBe(false)
  })

  it('fetchOne sets currentThesis', async () => {
    const thesis = mockThesis('abc')
    vi.mocked(thesisApi.get).mockResolvedValue({ data: thesis } as any)

    const store = useThesisStore()
    await store.fetchOne('abc')
    expect(store.currentThesis?._id).toBe('abc')
  })

  it('create prepends new thesis to list', async () => {
    vi.mocked(thesisApi.list).mockResolvedValue({ data: [mockThesis('1')] } as any)
    vi.mocked(thesisApi.create).mockResolvedValue({ data: mockThesis('new') } as any)

    const store = useThesisStore()
    await store.fetchAll()
    await store.create({ title: 'New', originalPrompt: 'Test' })
    expect(store.theses[0]._id).toBe('new')
    expect(store.theses).toHaveLength(2)
  })

  it('remove deletes thesis from list', async () => {
    vi.mocked(thesisApi.list).mockResolvedValue({ data: [mockThesis('1'), mockThesis('2')] } as any)
    vi.mocked(thesisApi.delete).mockResolvedValue({} as any)

    const store = useThesisStore()
    await store.fetchAll()
    await store.remove('1')
    expect(store.theses).toHaveLength(1)
    expect(store.theses[0]._id).toBe('2')
  })

  it('remove clears currentThesis when it was the deleted one', async () => {
    const thesis = mockThesis('x')
    vi.mocked(thesisApi.list).mockResolvedValue({ data: [thesis] } as any)
    vi.mocked(thesisApi.get).mockResolvedValue({ data: thesis } as any)
    vi.mocked(thesisApi.delete).mockResolvedValue({} as any)

    const store = useThesisStore()
    await store.fetchAll()
    await store.fetchOne('x')
    expect(store.currentThesis?._id).toBe('x')

    await store.remove('x')
    expect(store.currentThesis).toBeNull()
  })

  it('update reflects new data in list and currentThesis', async () => {
    const original = mockThesis('u', { title: 'Before' })
    const updated = mockThesis('u', { title: 'After' })

    vi.mocked(thesisApi.list).mockResolvedValue({ data: [original] } as any)
    vi.mocked(thesisApi.get).mockResolvedValue({ data: original } as any)
    vi.mocked(thesisApi.update).mockResolvedValue({ data: updated } as any)

    const store = useThesisStore()
    await store.fetchAll()
    await store.fetchOne('u')
    await store.update('u', { title: 'After' })

    expect(store.currentThesis?.title).toBe('After')
    expect(store.theses[0].title).toBe('After')
  })

  it('loading is true during fetch, false after', async () => {
    let resolveApi!: (v: any) => void
    vi.mocked(thesisApi.list).mockReturnValue(new Promise(r => { resolveApi = r }) as any)

    const store = useThesisStore()
    const fetchPromise = store.fetchAll()
    expect(store.loading).toBe(true)
    resolveApi({ data: [] })
    await fetchPromise
    expect(store.loading).toBe(false)
  })
})
