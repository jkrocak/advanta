import { defineStore } from 'pinia'
import { ref } from 'vue'
import { overlayApi } from '../api'
import type { Overlay } from '../types'

export const useOverlaysStore = defineStore('overlays', () => {
  const overlays = ref<Overlay[]>([])

  async function fetchByThesis(thesisId: string) {
    const { data } = await overlayApi.list(thesisId)
    overlays.value = data
  }

  function addOverlay(overlay: Overlay) {
    overlays.value.push(overlay)
  }

  async function toggle(id: string) {
    const { data } = await overlayApi.toggle(id)
    const idx = overlays.value.findIndex(o => o._id === id)
    if (idx !== -1) overlays.value[idx] = data
  }

  async function remove(id: string) {
    await overlayApi.delete(id)
    overlays.value = overlays.value.filter(o => o._id !== id)
  }

  function clear() { overlays.value = [] }

  return { overlays, fetchByThesis, addOverlay, toggle, remove, clear }
})
