export type ThesisState = 'FORMING' | 'ACTIVE' | 'WATCHING_ENTRY' | 'IN_POSITION' | 'WATCHING_EXIT' | 'INVALIDATED' | 'COMPLETED'
export type MarketBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL'

export interface User {
  _id: string
  email: string
  username: string
  paperBalance: number
  totalBudgetUsd: number
}

export interface StateHistoryEntry {
  state: ThesisState
  timestamp: string
  trigger: string
}

export interface Thesis {
  _id: string
  title: string
  originalPrompt: string
  symbol: string
  timeframe: string
  marketBias: MarketBias
  currentState: ThesisState
  entryTheory: string
  continuationTheory: string
  exitTheory: string
  invalidationTheory: string
  targetTheory: string
  stateHistory: StateHistoryEntry[]
  watchConditions: string[]
  assumptions: string[]
  risks: string[]
  createdAt: string
  updatedAt: string
}

export interface Message {
  _id: string
  thesisId: string
  role: 'user' | 'assistant'
  content: string
  metadata: { overlaysGenerated?: boolean; scratchpadNoteId?: string }
  createdAt: string
}

export interface OHLCV {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface Overlay {
  _id: string
  thesisId: string
  type: string
  points: { time: number; price: number }[]
  style: { color: string; lineWidth?: number; lineStyle?: string; fillColor?: string; opacity?: number }
  label?: string
  timeframe: string
  isActive: boolean
}

export interface PaperTrade {
  _id: string
  symbol: string
  side: 'BUY' | 'SELL'
  quantity: number
  price: number
  amountUsd: number
  pnl: number
  createdAt: string
  thesisId?: string
}

export interface ActualBuy {
  _id: string
  symbol: string
  date: string
  price: number
  amountUsd: number
  quantity: number
  notes?: string
  thesisId?: string
}

export interface ScratchpadNote {
  _id: string
  thesisId: string
  type: 'OBSERVATION' | 'WARNING' | 'PLAN_ADJUSTMENT' | 'CONFIRMATION'
  summary: string
  detail?: string
  source: 'AI' | 'USER'
  createdAt: string
}

export interface DcaPlan {
  _id: string
  thesisId: string
  totalBudget: number
  targetZoneLow: number
  targetZoneHigh: number
  startDate: string
  endDate: string
  adaptive: boolean
  status: string
  schedule: { date: string; plannedAmountUsd: number; actualAmountUsd?: number; executed: boolean }[]
}

export interface Alert {
  _id: string
  symbol: string
  condition: string
  value: number
  triggered: boolean
  triggeredAt?: string
  message?: string
  thesisId?: string
}

export interface IndicatorUpdate {
  symbol: string
  interval: string
  waveTrend: { wt1: number[]; wt2: number[]; crosses: any[] }
  moneyFlow: { mfi: number[] }
  rsi: { rsi: number[]; overbought: boolean; oversold: boolean }
  vwap: { vwap: number[]; deviation: number[] }
  divergences: any[]
}
