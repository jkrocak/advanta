import { defineStore } from 'pinia'
import { ref } from 'vue'
import { scratchpadApi } from '../api'
import type { ScratchpadNote } from '../types'

export const useScratchpadStore = defineStore('scratchpad', () => {
  const notes = ref<ScratchpadNote[]>([])

  async function fetchByThesis(thesisId: string) {
    const { data } = await scratchpadApi.list(thesisId)
    notes.value = data
  }

  function addNote(note: ScratchpadNote) { notes.value.unshift(note) }

  async function remove(id: string) {
    await scratchpadApi.delete(id)
    notes.value = notes.value.filter(n => n._id !== id)
  }

  function clear() { notes.value = [] }

  return { notes, fetchByThesis, addNote, remove, clear }
})
