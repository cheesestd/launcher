import { create } from 'zustand'
import { readPref, writePref } from './prefs'



export type FestiveScene = 'winter' | 'newyear'

export const FESTIVE_KEY = 'm-festive'

export interface FestiveState {
  
  scene: FestiveScene | null
  
  season: FestiveScene | null
  
  on: boolean
  setOn: (on: boolean) => void
}

export const useFestive = create<FestiveState>((set) => ({
  scene: null,
  season: null,
  on: readPref(FESTIVE_KEY, '1') !== '0',
  setOn: (on) => {
    writePref(FESTIVE_KEY, on ? '1' : '0')
    set({ on })
  },
}))


export const festiveActive = (s: Pick<FestiveState, 'scene' | 'on'>): FestiveScene | null => (s.on ? s.scene : null)



export const FESTIVE_MUSIC_KEY = 'm-festive-music'
export const FESTIVE_MUSIC_VOL_KEY = 'm-festive-music-vol'
export const FESTIVE_MUSIC_DEFAULT_VOL = 50


const local = (key: string, fallback: string): string => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
const saveLocal = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    
  }
}

const readVol = () => {
  const v = parseInt(local(FESTIVE_MUSIC_VOL_KEY, String(FESTIVE_MUSIC_DEFAULT_VOL)), 10)
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : FESTIVE_MUSIC_DEFAULT_VOL
}

export interface FestiveMusicState {
  on: boolean
  vol: number
  setOn: (on: boolean) => void
  setVol: (vol: number) => void
}

export const useFestiveMusic = create<FestiveMusicState>((set) => ({
  on: local(FESTIVE_MUSIC_KEY, '1') !== '0',
  vol: readVol(),
  setOn: (on) => {
    saveLocal(FESTIVE_MUSIC_KEY, on ? '1' : '0')
    set({ on })
  },
  setVol: (vol) => {
    const v = Math.max(0, Math.min(100, Math.round(vol)))
    saveLocal(FESTIVE_MUSIC_VOL_KEY, String(v))
    set({ vol: v })
  },
}))


export const musicGain = (vol: number) => Math.pow(Math.max(0, Math.min(100, vol)) / 100, 1.5) * 0.9
