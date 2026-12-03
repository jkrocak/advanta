import { defineStore } from 'pinia'
import { ref } from 'vue'
import { lquidApi } from '../api'

export const useLquidStore = defineStore('lquid', () => {
  const status = ref<any>(null)
  const paper = ref<any>(null)
  async function loadStatus() {
    status.value = (await lquidApi.status()).data
  }
  async function loadPaper() {
    paper.value = (await lquidApi.paper()).data
  }
  return { status, paper, loadStatus, loadPaper }
})
