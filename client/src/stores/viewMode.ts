import { defineStore } from 'pinia'
import { ref } from 'vue'

export type ViewMode = 'stocks' | 'crypto'
export const VIEW_KEY = 'lquid.view'

/** Stocks is the default; only an explicit 'crypto' in storage turns the crypto view on. */
export function readMode(storage: Pick<Storage, 'getItem'> | null | undefined): ViewMode {
  try { return storage?.getItem(VIEW_KEY) === 'crypto' ? 'crypto' : 'stocks' } catch { return 'stocks' }
}
/** Pages that belong to a view. The Journal is shared (it keeps the current view). */
export function modeForPath(path: string): ViewMode | null {
  if (path === '/crypto' || path.startsWith('/crypto/')) return 'crypto'
  if (path === '/journal') return null
  return 'stocks'
}
export const homeFor = (m: ViewMode) => (m === 'crypto' ? '/crypto' : '/')

/** The top-level Stocks / Crypto switch, remembered in this browser (localStorage). Crypto is watch + manual holdings only. */
export const useViewModeStore = defineStore('viewMode', () => {
  const mode = ref<ViewMode>(readMode(typeof localStorage === 'undefined' ? null : localStorage))
  function set(m: ViewMode) {
    mode.value = m
    try { localStorage.setItem(VIEW_KEY, m) } catch { /* private mode: still works for this tab */ }
  }
  return { mode, set }
})
