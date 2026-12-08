import { create } from 'zustand'
import { openModal } from './ui'


export type InstanceTab = 'content' | 'hzmods' | 'worlds' | 'shots' | 'logs' | 'opts'

interface InstanceState {
  profile: string | null
  
  tab: InstanceTab
  
  
  focusRename: boolean
  
  
  share: boolean
  
  
  focusGfx: boolean
  setProfile: (p: string | null) => void
  set: (patch: Partial<InstanceState>) => void
}

export const useInstance = create<InstanceState>((set) => ({
  profile: null,
  tab: 'content',
  focusRename: false,
  share: false,
  focusGfx: false,
  setProfile: (p) => set({ profile: p }),
  set: (patch) => set(patch),
}))

export function openBuildSettings(profile: string, tab: InstanceTab = 'content', focusRename = false) {
  useInstance.getState().set({ profile, tab, focusRename, share: false })
  openModal('bsModal')
}


export function openBuildGraphics(profile: string) {
  useInstance.getState().set({ profile, tab: 'opts', focusRename: false, share: false, focusGfx: true })
  openModal('bsModal')
}

export function openBuildShare(profile: string) {
  useInstance.getState().set({ profile, tab: 'content', focusRename: false, share: true })
  openModal('bsModal')
}
