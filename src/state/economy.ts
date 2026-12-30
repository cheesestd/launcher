import { create } from 'zustand'
import { hasEpochAccount } from '../lib/api'
import {
  buyCosmetic,
  claimPassCell,
  enterPass,
  loadPass,
  loadPlayStatus,
  type ClaimPassResult,
  type PassState,
  type PlayStatus,
  type PurchaseResult,
} from '../lib/economyApi'

interface EconomyState {
  pass: PassState | null
  play: PlayStatus | null
  playAt: number
  loadingPass: boolean
  loadingPlay: boolean
  refreshPass: () => Promise<PassState | null>
  refreshPlay: () => Promise<PlayStatus | null>
  enterDay: () => Promise<PassState | null>
  claimCell: (cell: number) => Promise<ClaimPassResult>
  buy: (id: string, variant?: string | null) => Promise<PurchaseResult>
  setBalance: (balance: number) => void
}

let enterPromise: Promise<PassState | null> | null = null

const withBalance = (state: PassState | null, balance: number): PassState | null =>
  state ? { ...state, balance } : state

export const useEconomy = create<EconomyState>((set, get) => ({
  pass: null,
  play: null,
  playAt: 0,
  loadingPass: false,
  loadingPlay: false,
  refreshPass: async () => {
    if (!hasEpochAccount()) return null
    set({ loadingPass: true })
    try {
      const pass = await loadPass()
      set({ pass, loadingPass: false })
      return pass
    } catch {
      set({ loadingPass: false })
      return null
    }
  },
  refreshPlay: async () => {
    if (!hasEpochAccount()) return null
    set({ loadingPlay: true })
    try {
      const play = await loadPlayStatus()
      set({ play, playAt: Date.now(), loadingPlay: false })
      if (get().pass) set({ pass: withBalance(get().pass, play.balance) })
      return play
    } catch {
      set({ loadingPlay: false })
      return null
    }
  },
  enterDay: async () => {
    if (!hasEpochAccount()) return null
    if (enterPromise) return enterPromise
    enterPromise = enterPass()
      .then((pass) => {
        set({ pass })
        return pass
      })
      .catch(() => null)
      .finally(() => {
        enterPromise = null
      })
    return enterPromise
  },
  claimCell: async (cell: number) => {
    const result = await claimPassCell(cell)
    const { ok: _ok, cell: _cell, granted: _granted, ...pass } = result
    set({ pass })
    const play = get().play
    if (play) set({ play: { ...play, balance: pass.balance } })
    return result
  },
  buy: async (id: string, variant?: string | null) => {
    const result = await buyCosmetic(id, variant)
    const pass = get().pass
    const play = get().play
    if (pass) set({ pass: { ...pass, balance: result.balance } })
    if (play) set({ play: { ...play, balance: result.balance } })
    return result
  },
  setBalance: (balance: number) => {
    const pass = get().pass
    const play = get().play
    if (pass) set({ pass: { ...pass, balance } })
    if (play) set({ play: { ...play, balance } })
  },
}))
