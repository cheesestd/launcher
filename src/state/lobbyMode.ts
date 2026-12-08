import { create } from 'zustand'
import { rememberLobbyOrigin } from '../lib/uiTrack'
import { pickGoneWith } from '../lib/buildPick'


export type LobbyMode =
  | { kind: 'build'; name: string }
  
  | { kind: 'version'; version: string }

const KEY = 'm-lobby-mode'

function read(): LobbyMode | null {
  try {
    const raw = localStorage.getItem(KEY)
    const v = raw ? (JSON.parse(raw) as LobbyMode) : null
    return v && (v.kind === 'build' || v.kind === 'version') ? v : null
  } catch {
    return null
  }
}

interface LobbyState {
  picked: LobbyMode | null
  pick: (m: LobbyMode) => void
  
  forgetBuild: (name: string) => void
}

export const useLobby = create<LobbyState>((set, get) => ({
  picked: read(),
  pick: (m) => {
    rememberLobbyOrigin()
    try {
      localStorage.setItem(KEY, JSON.stringify(m))
    } catch {}
    set({ picked: m })
  },
  forgetBuild: (name) => {
    if (!pickGoneWith(get().picked, name)) return
    try {
      localStorage.removeItem(KEY)
    } catch {}
    set({ picked: null })
  },
}))
