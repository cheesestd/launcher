// The "logged in to Epoch" flag for the UI. It does not store the token.
import { create } from 'zustand'
import { hasEpochAccount } from '../lib/api'
import { SECRETS_CHANGED_EVENT } from '../lib/secure'

interface AuthState {
  epoch: boolean
  sync: () => void
}

export const useAuth = create<AuthState>((set) => ({
  epoch: hasEpochAccount(),
  sync: () => {
    const epoch = hasEpochAccount()
    set((s) => (s.epoch === epoch ? s : { ...s, epoch }))
  },
}))

export const syncAuth = () => useAuth.getState().sync()

export const useHasEpoch = () => useAuth((s) => s.epoch)

if (typeof window !== 'undefined') window.addEventListener(SECRETS_CHANGED_EVENT, syncAuth)
