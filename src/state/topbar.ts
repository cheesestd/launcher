import { create } from 'zustand'


interface TopBarState {
  back: (() => void) | null
  setBack: (fn: (() => void) | null) => void
  
  bare: boolean
  setBare: (v: boolean) => void
  
  skinsWorn: boolean
  setSkinsWorn: (v: boolean) => void
}

export const useTopBar = create<TopBarState>((set) => ({
  back: null,
  setBack: (fn) => set({ back: fn }),
  bare: false,
  setBare: (v) => set({ bare: v }),
  skinsWorn: false,
  setSkinsWorn: (v) => set({ skinsWorn: v }),
}))


export const SKINS_UPLOAD_EVENT = 'm-skins-upload'
export const SKINS_IMPORT_EVENT = 'm-skins-import'
export const SKINS_TAKE_OFF_EVENT = 'm-skins-take-off'
