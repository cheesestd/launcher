import { create } from 'zustand'
import { liteOn } from '../lib/liteMode'
import { hydratePrefs, writePref } from '../lib/prefs'
import { EPOCH_WP_ID, stillOf } from '../lib/wallpaper'
import { showToast } from './ui'
import { t } from '../i18n'

const VIDS = ['bg1', 'bg2', 'bg3', 'bg4']

const SCENE_IDS = ['taiga', 'sunset', 'cave', 'end']
const notScene = (id: string) => (SCENE_IDS.includes(id) ? 'bg4' : id)

const PICTURES_BACK = 'm-wp-pictures'
if (localStorage.getItem(PICTURES_BACK) !== '1') {
  localStorage.setItem(PICTURES_BACK, '1')
  localStorage.setItem('m-wp', 'pixels')
  localStorage.setItem('m-wp-mode', 'fixed')
}

const EPOCH_BACK = 'm-wp-epoch'
if (localStorage.getItem(EPOCH_BACK) !== '1') {
  localStorage.setItem(EPOCH_BACK, '1')
  const was = localStorage.getItem('m-wp')
  if (!was || was === 'pixels' || was === 'custom' || SCENE_IDS.includes(was)) {
    writePref('m-wp', EPOCH_WP_ID)
    writePref('m-wp-mode', 'fixed')
  }
}

const firstRun = localStorage.getItem('m-wp-seen') !== '1'
localStorage.setItem('m-wp-seen', '1')
const initMode = firstRun ? 'fixed' : localStorage.getItem('m-wp-mode') || 'random'

const PIXELS = 'pixels'
const storedCur = localStorage.getItem('m-wp') || EPOCH_WP_ID
const explicitMode = localStorage.getItem('m-wp-mode')
const initCur = notScene(
  storedCur === 'custom'
    ? EPOCH_WP_ID
    : !firstRun && explicitMode && initMode === 'random'
      ? VIDS[Math.floor(Math.random() * 4)]
      : storedCur,
)

const IS_LINUX =
  typeof navigator !== 'undefined' && /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent)
const storedAnim = localStorage.getItem('m-wp-anim')

const initAnim =
  (storedAnim === null ? !IS_LINUX && !liteOn() : storedAnim !== '0') &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches

interface WallpaperState {
  wpCur: string
  wpMode: string
  wpAnimOn: boolean
  popOpen: boolean
  setPopOpen: (v: boolean) => void
  setCur: (id: string) => void
  pick: (id: string, name: string) => void
  setMode: (m: string) => void
  toggleAnim: () => void
}

export const backdropOf = (s: Pick<WallpaperState, 'wpCur'>): string | null =>
  s.wpCur !== 'custom' ? (stillOf(s.wpCur)?.src ?? null) : null

export const useWallpaper = create<WallpaperState>((set) => ({
  wpCur: initCur,
  wpMode: initMode,
  wpAnimOn: initAnim,
  popOpen: false,
  setPopOpen: (v) => set({ popOpen: v }),
  setCur: (id) => set({ wpCur: id }),
  pick: (id, name) => {
    writePref('m-wp', id)
    writePref('m-wp-mode', 'fixed')
    set({ wpCur: id, wpMode: 'fixed' })
    showToast(t('Фон: {name}', { name }))
  },
  setMode: (m) => {
    writePref('m-wp-mode', m)
    if (m === 'random') {
      const id = ['bg1', 'bg2', 'bg3', 'bg4'][Math.floor(Math.random() * 4)]
      set({ wpMode: m, wpCur: id })
      showToast(t('Фон теперь случайный при каждом запуске'))
    } else {
      set({ wpMode: m })
    }
  },
  toggleAnim: () =>
    set((s) => {
      const v = !s.wpAnimOn
      localStorage.setItem('m-wp-anim', v ? '1' : '0')
      return { wpAnimOn: v }
    }),
}))

export function restoredPick(s: Pick<WallpaperState, 'wpCur' | 'wpMode'>, stored: string | null): string | null {
  if (!stored || s.wpMode === 'random') return null
  if (stored === PIXELS && s.wpCur === EPOCH_WP_ID) return null
  const cur = notScene(stored === 'custom' ? EPOCH_WP_ID : stored)
  return cur === s.wpCur ? null : cur
}

void hydratePrefs().then(() => {
  const s = useWallpaper.getState()
  const cur = restoredPick(s, localStorage.getItem('m-wp'))
  if (cur) useWallpaper.setState({ wpCur: cur })
})
