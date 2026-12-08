import { create } from 'zustand'
import { hasTauri } from '../ipc/tauri'
import { getProfileGroups, listContent, listProfiles, protectedBuilds } from '../ipc/commands'
import type { Profile, ProfileGroups } from '../ipc/commands'
import { setInventory } from '../lib/telemetry'

async function reportInventory(profiles: Profile[]) {
  if (!hasTauri()) return
  let mods = 0
  for (const p of profiles) {
    try {
      mods += (await listContent(p.name, 'mod')).length
    } catch {}
  }
  setInventory(profiles.length, mods)
}

interface ProfilesState {
  profiles: Profile[]
  
  guarded: string[]
  selected: string | null
  groups: ProfileGroups
  ctxLocked: boolean
  setSelected: (name: string | null) => void
  setCtxLocked: (v: boolean) => void
  refresh: () => Promise<void>
}

let refreshSeq = 0

export const useProfiles = create<ProfilesState>((set, get) => ({
  profiles: [],
  guarded: [],
  selected: null,
  groups: {},
  ctxLocked: true,
  setSelected: (name) => set({ selected: name }),
  setCtxLocked: (v) => set({ ctxLocked: v }),
  refresh: async () => {
    
    
    const mine = ++refreshSeq
    let profiles: Profile[] = []
    if (hasTauri()) {
      try {
        profiles = await listProfiles()
      } catch (e) {
        
        console.warn('[profiles] список сборок не прочитался', e)
        return
      }
    }
    if (mine !== refreshSeq) return
    if (!profiles.length) {
      set({ profiles: [], guarded: [], groups: {} })
      void reportInventory([])
      return
    }
    void reportInventory(profiles)
    let groups: ProfileGroups = {}
    let guarded: string[] = []
    if (hasTauri()) {
      try {
        groups = await getProfileGroups()
      } catch {}
      
      guarded = await protectedBuilds().catch(() => [])
    }
    if (mine !== refreshSeq) return
    
    const prev = get().selected
    const selected = prev && profiles.some((p) => p.name === prev) ? prev : profiles[0].name
    set({ profiles, guarded, groups, selected })
  },
}))

export const refreshProfiles = () => useProfiles.getState().refresh()
export const selectedProfile = () => useProfiles.getState().selected
export const profilesList = () => useProfiles.getState().profiles
export const useGuarded = (name: string | null | undefined): boolean =>
  useProfiles((s) => !!name && s.guarded.includes(name))
export const findProfile = (name: string | null) =>
  useProfiles.getState().profiles.find((p) => p.name === name) || null
