import { create } from 'zustand'
import { readPref, writePref } from '../lib/prefs'
import { liteOn, onLiteChange } from '../lib/liteMode'

export const VIEW_PREFS_EVENT = 'm-view-prefs'




export const TAB_MS_DEFAULT = 100

export const TAB_WAVE_FLASH_MS = 60


const TAB_MS_LEGACY_DEFAULTS = ['380', '280', '190']
export const TAB_MS_MIN = 0
export const TAB_MS_MAX = 900

const readBool = (v: string) => v !== '0'

export function charAnimOn(): boolean {
  return readBool(readPref('m-anim-char', '1'))
}

export function bgAnimOn(): boolean {
  return readBool(readPref('m-anim-bg', '1'))
}

export function msCapeOn(): boolean {
  return readBool(readPref('m-ms-cape', '1'))
}


export function tabTransitionMs(): number {
  const stored = readPref('m-tab-ms', '')
  const fallback = liteOn() ? 0 : TAB_MS_DEFAULT
  if (stored === '' || TAB_MS_LEGACY_DEFAULTS.includes(stored)) return fallback
  const n = Number(stored)
  if (!Number.isFinite(n)) return fallback
  return Math.max(TAB_MS_MIN, Math.min(TAB_MS_MAX, Math.round(n)))
}


export function waveFrontMs(ms: number): number {
  return Math.max(0, ms - TAB_WAVE_FLASH_MS)
}

export type PerfMode = 'auto' | 'low' | 'high'

export function perfMode(): PerfMode {
  const v = readPref('m-perf-mode', 'auto')
  return v === 'low' || v === 'high' ? v : 'auto'
}

interface ViewPrefsState {
  charAnim: boolean
  bgAnim: boolean
  msCape: boolean
  tabMs: number
  perf: PerfMode
  setCharAnim: (v: boolean) => void
  setBgAnim: (v: boolean) => void
  setMsCape: (v: boolean) => void
  setTabMs: (v: number) => void
  setPerf: (v: PerfMode) => void
}

const notify = () => window.dispatchEvent(new Event(VIEW_PREFS_EVENT))


function applyTabMs(ms: number) {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--m-tab-ms', Math.round(ms * 0.42) + 'ms')
}
applyTabMs(tabTransitionMs())

export const useViewPrefs = create<ViewPrefsState>((set) => ({
  charAnim: charAnimOn(),
  bgAnim: bgAnimOn(),
  msCape: msCapeOn(),
  tabMs: tabTransitionMs(),
  perf: perfMode(),
  setCharAnim: (v) => {
    writePref('m-anim-char', v ? '1' : '0')
    set({ charAnim: v })
    notify()
  },
  setBgAnim: (v) => {
    writePref('m-anim-bg', v ? '1' : '0')
    set({ bgAnim: v })
    notify()
  },
  setMsCape: (v) => {
    writePref('m-ms-cape', v ? '1' : '0')
    set({ msCape: v })
    notify()
  },
  setTabMs: (v) => {
    const ms = Math.max(TAB_MS_MIN, Math.min(TAB_MS_MAX, Math.round(v)))
    writePref('m-tab-ms', String(ms))
    applyTabMs(ms)
    set({ tabMs: ms })
    notify()
  },
  setPerf: (v) => {
    writePref('m-perf-mode', v)
    set({ perf: v })
    notify()
  },
}))



onLiteChange(() => {
  const ms = tabTransitionMs()
  applyTabMs(ms)
  useViewPrefs.setState({ tabMs: ms })
})
