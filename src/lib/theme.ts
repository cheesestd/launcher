import { create } from 'zustand'
import { ACCENT_EVENT, computeAccent, paintAccent, saveAccent, withColorFade } from './accent'
import type { Accent } from './accent'
import { readPref, writePref } from './prefs'

export type ThemeId = 'brass' | 'copper' | 'emerald' | 'amethyst' | 'inferno' | 'pink'

export interface ThemeDef {
  id: ThemeId
  name: string
  swatch: string
}

export const THEME_KEY = 'm-theme'
export const THEME_EVENT = 'm-theme-change'

const ACCENTS: Record<'brass' | 'copper', Accent> = {
  brass: { id: 'brass', c: '#E8AE48', h: '#FFDC8A', s: 'rgba(232,174,72,.15)' },
  copper: { id: 'copper', c: '#C4794F', h: '#E59A74', s: 'rgba(196,121,79,.16)' },
}

export const THEMES: readonly ThemeDef[] = [
  { id: 'brass', name: 'Латунь', swatch: '#E8AE48' },
  { id: 'copper', name: 'Медь', swatch: '#C4794F' },
  { id: 'emerald', name: 'Изумруд', swatch: '#8DF05A' },
  { id: 'amethyst', name: 'Аметист', swatch: '#C4A0FF' },
  { id: 'inferno', name: 'Инферно', swatch: '#FF9F3F' },
  { id: 'pink', name: 'Розовый', swatch: '#FF6BAA' },
]

export const isThemeId = (v: unknown): v is ThemeId =>
  v === 'brass' || v === 'copper' || v === 'emerald' || v === 'amethyst' || v === 'inferno' || v === 'pink'

export const normalizeTheme = (v: unknown): ThemeId => {
  if (v === 'default') return 'brass'
  return isThemeId(v) ? v : 'brass'
}

export const isStandardTheme = (id: ThemeId): id is 'brass' | 'copper' => id === 'brass' || id === 'copper'

export const storedTheme = (): ThemeId => {
  const raw = readPref(THEME_KEY, '')
  if (raw === 'default') return 'brass'
  if (isThemeId(raw)) return raw
  if (!raw) {
    const saved = readPref('m-accent', '')
    if (/"c"\s*:\s*"#c4794f"/i.test(saved)) return 'copper'
  }
  return 'brass'
}

function apply(id: ThemeId) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (isStandardTheme(id)) root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', id)
}

function paintStandardAccent(id: ThemeId) {
  if (!isStandardTheme(id)) return
  const accent = computeAccent(ACCENTS[id])
  paintAccent(accent, true)
  saveAccent(accent)
}

export function initTheme(): void {
  apply(storedTheme())
}

export function syncTheme(): void {
  const id = storedTheme()
  apply(id)
  paintStandardAccent(id)
  if (useTheme.getState().theme !== id) useTheme.setState({ theme: id })
}

export const useTheme = create<{ theme: ThemeId; setTheme: (id: ThemeId) => void }>((set) => ({
  theme: storedTheme(),
  setTheme: (id) => {
    const next = normalizeTheme(id)
    writePref(THEME_KEY, next)
    withColorFade(() => {
      apply(next)
      paintStandardAccent(next)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme: next } }))
        if (!isStandardTheme(next)) {
          window.dispatchEvent(new CustomEvent(ACCENT_EVENT, { detail: { color: '', settled: true } }))
        }
      }
    })
    set({ theme: next })
  },
}))

initTheme()
