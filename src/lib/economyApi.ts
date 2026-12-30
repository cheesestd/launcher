import { api } from './api'

export interface PassCosmetic {
  id: string
  name: string
  slot: string
  rarity: string | null
  preview: string | null
}

export interface PassCell {
  cell: number
  unlocked: boolean
  claimed: boolean
  claimable: boolean
  reward: { rubies: number; cosmetic: PassCosmetic | null }
}

export interface PassState {
  streak: number
  bestStreak: number
  activeToday: boolean
  lastEntryDay: string | null
  cells: number
  rewards: PassCell[]
  balance: number
}

export interface PlayStatus {
  balance: number
  today: {
    day: string
    seconds: number
    maxSeconds: number
    payouts: number
    limit: number
    remain: number
    secondsPerPayout: number
    rubiesPerPayout: number
    nextInSeconds: number | null
    resetsAt: string
  }
}

export interface ClaimPassResult extends PassState {
  ok: boolean
  cell: number
  granted: { rubies: number; cosmeticId: string | null }
}

export interface PurchaseResult {
  ok: boolean
  id: string
  variant: string | null
  balance: number
}

export const loadRubyBalance = () => api<{ balance: number }>('/rubies/balance')
export const loadPlayStatus = () => api<PlayStatus>('/rubies/play')
export const loadPass = () => api<PassState>('/pass')
export const enterPass = () => api<PassState>('/pass/enter', { method: 'POST' })
export const claimPassCell = (cell: number) =>
  api<ClaimPassResult>('/pass/claim', { method: 'POST', body: JSON.stringify({ cell }) })
export const buyCosmetic = (id: string, variant?: string | null) =>
  api<PurchaseResult>('/shop/buy', {
    method: 'POST',
    body: JSON.stringify({ id, ...(variant ? { variant } : {}) }),
  })
