import { api } from './api'

export type EffectKind = 'kill_effect' | 'aura' | 'jump_circle' | 'wake_trail' | 'streak_banner' | 'swing_trail'

export interface EffectItem {
  code: string
  style: string
  name: string
  rarity: string
  price: number
  note?: string | null
  owned: boolean
  equipped: boolean
}

export interface EffectShelf {
  kind: EffectKind
  title: string
  equipped: string | null
  items: EffectItem[]
}

export const loadEffects = () => api<{ shelves: EffectShelf[] }>('/cosmetics/effects')

export const buyEffect = (code: string, expectedPrice?: number) =>
  api<{ ok: boolean; code: string; balance: number }>('/cosmetics/effects/buy', {
    method: 'POST',
    body: JSON.stringify({ code, ...(typeof expectedPrice === 'number' ? { expectedPrice } : {}) }),
  })

export const equipEffect = (kind: EffectKind, code: string | null) =>
  api<{ ok: boolean; equipped: string | null }>('/cosmetics/effects/equip', {
    method: 'POST',
    body: JSON.stringify({ kind, code }),
  })
