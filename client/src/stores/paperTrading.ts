import { defineStore } from 'pinia'
import { ref } from 'vue'
import { paperApi } from '../api'
import type { PaperTrade } from '../types'

export const usePaperTradingStore = defineStore('paperTrading', () => {
  const account = ref<any>(null)
  const trades = ref<PaperTrade[]>([])

  async function fetchAccount() {
    const { data } = await paperApi.account()
    account.value = data
  }

  async function fetchTrades(thesisId?: string) {
    const { data } = await paperApi.trades(thesisId)
    trades.value = data
  }

  async function buy(payload: any) {
    const { data } = await paperApi.buy(payload)
    trades.value.unshift(data)
    await fetchAccount()
    return data
  }

  async function sell(payload: any) {
    const { data } = await paperApi.sell(payload)
    trades.value.unshift(data)
    await fetchAccount()
    return data
  }

  return { account, trades, fetchAccount, fetchTrades, buy, sell }
})
