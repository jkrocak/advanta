import { defineStore } from 'pinia'
import { ref } from 'vue'
import { thesisApi } from '../api'
import type { Thesis, ThesisState } from '../types'

export const useThesisStore = defineStore('thesis', () => {
  const theses = ref<Thesis[]>([])
  const currentThesis = ref<Thesis | null>(null)
  const loading = ref(false)

  async function fetchAll(state?: string) {
    loading.value = true
    try {
      const { data } = await thesisApi.list(state)
      theses.value = data
    } finally { loading.value = false }
  }

  async function fetchOne(id: string) {
    loading.value = true
    try {
      const { data } = await thesisApi.get(id)
      currentThesis.value = data
      return data
    } finally { loading.value = false }
  }

  async function create(payload: any) {
    const { data } = await thesisApi.create(payload)
    theses.value.unshift(data)
    return data
  }

  async function update(id: string, payload: any) {
    const { data } = await thesisApi.update(id, payload)
    if (currentThesis.value?._id === id) currentThesis.value = data
    const idx = theses.value.findIndex(t => t._id === id)
    if (idx !== -1) theses.value[idx] = data
    return data
  }

  async function transition(id: string, newState: ThesisState, reason?: string) {
    const { data } = await thesisApi.transition(id, newState, reason)
    if (currentThesis.value?._id === id) currentThesis.value = data
    const idx = theses.value.findIndex(t => t._id === id)
    if (idx !== -1) theses.value[idx] = data
    return data
  }

  async function remove(id: string) {
    await thesisApi.delete(id)
    theses.value = theses.value.filter(t => t._id !== id)
    if (currentThesis.value?._id === id) currentThesis.value = null
  }

  return { theses, currentThesis, loading, fetchAll, fetchOne, create, update, transition, remove }
})
