import { create } from 'zustand'
import { gameProfile } from '../lib/gameProfile'
import { hasEpochAccount } from '../lib/api'
import { GAME_NICK_KEY, PROFILE_SLUG_KEY } from './accounts'

interface GameNickState {
  name: string
  accountNick: string
  skinUrl: string | null
  capeUrl: string | null
  model: string | null
  skinReady: boolean
  conflict: boolean
  load: () => Promise<void>
}

export const useGameNick = create<GameNickState>((set) => ({
  name: localStorage.getItem(GAME_NICK_KEY) || '',
  accountNick: '',
  skinUrl: null,
  capeUrl: null,
  model: null,
  skinReady: false,
  conflict: false,
  load: async () => {
    if (!hasEpochAccount()) {
      localStorage.removeItem(GAME_NICK_KEY)
      localStorage.removeItem(PROFILE_SLUG_KEY)
      set({ name: '', accountNick: '', skinUrl: null, capeUrl: null, model: null, skinReady: false, conflict: false })
      return
    }
    try {
      const p = await gameProfile()
      const name = p.name || ''
      set({
        name,
        accountNick: p.accountNick || '',
        skinUrl: p.skinUrl || null,
        capeUrl: p.capeUrl || null,
        model: p.model || null,
        skinReady: true,
        conflict: !!p.nameConflict,
      })
      if (name) localStorage.setItem(GAME_NICK_KEY, name)
      const slug = p.publicSlug || ''
      if (slug) localStorage.setItem(PROFILE_SLUG_KEY, slug)
      else localStorage.removeItem(PROFILE_SLUG_KEY)
    } catch {}
  },
}))

export const refreshGameNick = () => useGameNick.getState().load()



export function resetGameNick() {
  localStorage.removeItem(GAME_NICK_KEY)
  localStorage.removeItem(PROFILE_SLUG_KEY)
  useGameNick.setState({
    name: '',
    accountNick: '',
    skinUrl: null,
    capeUrl: null,
    model: null,
    skinReady: false,
    conflict: false,
  })
}
