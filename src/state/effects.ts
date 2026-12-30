import { create } from 'zustand'
import { buyEffect, equipEffect, loadEffects, type EffectKind, type EffectShelf } from '../lib/effectsApi'
import { useEconomy } from './economy'

interface EffectsState {
  shelves: EffectShelf[] | null
  loading: boolean
  load: (force?: boolean) => Promise<void>
  buy: (code: string) => Promise<boolean>
  equip: (kind: EffectKind, code: string | null) => Promise<boolean>
  drop: () => void
}

export const useEffects = create<EffectsState>((set, get) => ({
  shelves: null,
  loading: false,
  load: async (force = false) => {
    if (get().loading) return
    if (!force && get().shelves) return
    set({ loading: true })
    try {
      const answer = await loadEffects()
      set({ shelves: Array.isArray(answer.shelves) ? answer.shelves : [], loading: false })
    } catch {
      set({ loading: false })
    }
  },
  buy: async (code: string) => {
    const shelf = get().shelves?.find((row) => row.items.some((item) => item.code === code))
    const item = shelf?.items.find((entry) => entry.code === code)
    if (!shelf || !item) return false
    const answer = await buyEffect(code, item.price)
    useEconomy.getState().setBalance(answer.balance)
    set({
      shelves: get().shelves?.map((row) =>
        row.kind !== shelf.kind
          ? row
          : {
              ...row,
              items: row.items.map((entry) =>
                entry.code === code ? { ...entry, owned: true } : entry,
              ),
            },
      ) ?? null,
    })
    return true
  },
  equip: async (kind: EffectKind, code: string | null) => {
    const answer = await equipEffect(kind, code)
    set({
      shelves: get().shelves?.map((row) =>
        row.kind !== kind
          ? row
          : {
              ...row,
              equipped: answer.equipped ?? null,
              items: row.items.map((entry) => ({
                ...entry,
                owned: entry.price <= 0 || entry.owned || entry.code === answer.equipped,
                equipped: entry.code === answer.equipped,
              })),
            },
      ) ?? null,
    })
    return true
  },
  drop: () => set({ shelves: null, loading: false }),
}))
