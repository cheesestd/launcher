import { seasonOf } from './ambience'
import { hydratePrefs, readPref } from './prefs'
import { api } from './api'
import { loadEventClock, shiftOn } from './eventClock'
import { createBackoff } from './net/backoff'
import { FESTIVE_KEY, festiveActive, useFestive, type FestiveScene } from './festiveStore'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { appVersion } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'


export const FESTIVE_IN_PROD = true


export const TEST_BUILD_MAJOR = 99

export { festiveActive, useFestive, type FestiveScene }


export const FESTIVE_DATE_KEY = 'm-festive-date'
const DATE_KEY = FESTIVE_DATE_KEY


export const FESTIVE_FORCE_KEY = 'm-festive-force'

function forcedHere(): boolean {
  try {
    return localStorage.getItem(FESTIVE_FORCE_KEY) === '1'
  } catch {
    return false
  }
}

export function isTestBuild(version: string): boolean {
  const major = Number(/^\s*v?(\d+)\./.exec(version)?.[1])
  return Number.isFinite(major) && major >= TEST_BUILD_MAJOR
}


export function festiveSeason(d: Date): FestiveScene | null {
  const s = seasonOf(d)
  return s === 'winter' || s === 'newyear' ? s : null
}


export function festiveScene(o: { test: boolean; prod: boolean; date: Date | null }): FestiveScene | null {
  const s = o.date ? festiveSeason(o.date) : null
  if (o.test) return s ?? 'winter'
  return o.prod ? s : null
}


export function festiveDate(override: string | null, now = new Date()): Date {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(override?.trim() ?? '')
  if (!m) return now
  const d = new Date(now.getFullYear(), Number(m[1]) - 1, Number(m[2]), 12)
  return Number.isNaN(d.getTime()) ? now : d
}

const MSK_MS = 3 * 3_600_000
const DAY_MS = 86_400_000
const ASK_MS = 30 * 60_000
const ASK_RETRY_BASE_MS = 60_000


export function mskDay(ms: number): Date {
  const m = new Date(ms + MSK_MS)
  return new Date(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate(), 12)
}


export function seasonEnd(ms: number): number {
  const d = mskDay(ms)
  return Date.UTC(d.getFullYear() + (d.getMonth() === 11 ? 1 : 0), 0, 21) - MSK_MS
}


export function releaseDay(o: { server: number | null; until: number; pc: number }): Date | null {
  if (o.server !== null) return mskDay(o.server)
  return o.pc < o.until ? mskDay(o.pc) : null
}


const nearSeason = (d: Date) => d.getMonth() === 10 || d.getMonth() === 11 || d.getMonth() === 0

const UNTIL_KEY = 'm-festive-until'

function readUntil(): number {
  try {
    const v = Number(localStorage.getItem(UNTIL_KEY))
    return Number.isFinite(v) ? v : 0
  } catch {
    return 0
  }
}

function writeUntil(until: number) {
  try {
    if (until) localStorage.setItem(UNTIL_KEY, String(until))
    else localStorage.removeItem(UNTIL_KEY)
  } catch {
    
  }
}


let server: { at: number; tick: number } | null = null
const serverNow = () => (server ? server.at + (performance.now() - server.tick) : null)


export const festiveNow = (): number => serverNow() ?? Date.now()


export function noteServerTime(iso: string | undefined): boolean {
  const at = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(at)) return false
  server = { at, tick: performance.now() }
  writeUntil(festiveSeason(mskDay(at)) ? seasonEnd(at) : 0)
  return true
}

function paint() {
  const root = document.documentElement
  const scene = festiveActive(useFestive.getState())
  if ((root.dataset.festive ?? null) === scene) return
  const apply = () => {
    if (scene) root.dataset.festive = scene
    else delete root.dataset.festive
  }
  const fade = (document as Document & { startViewTransition?: (cb: () => void) => unknown }).startViewTransition
  if (fade && !document.hidden && !calmMotion()) {
    try {
      const transition = fade.call(document, apply) as { finished?: Promise<unknown>; ready?: Promise<unknown> } | undefined
      transition?.finished?.catch(() => undefined)
      transition?.ready?.catch(() => undefined)
    } catch {
      apply()
    }
  } else apply()
}

function calmMotion(): boolean {
  return document.documentElement.classList.contains('m-lite') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function devWanted(): boolean {
  if (!import.meta.env.DEV) return false
  try {
    return new URLSearchParams(location.search).has('festive')
  } catch {
    return false
  }
}

function dateOverride(test: boolean): string | null {
  if (!test) return null
  try {
    return localStorage.getItem(DATE_KEY)
  } catch {
    return null
  }
}

let mounted = false


function mountLayer() {
  if (mounted) return
  mounted = true
  void import('../components/festive/FestiveLayer')
    .then(({ FestiveLayer }) => {
      const el = document.createElement('div')
      el.id = 'fx-root'
      document.body.appendChild(el)
      createRoot(el).render(createElement(FestiveLayer))
    })
    .catch(() => {
      mounted = false
    })
}

function onState() {
  paint()
  if (festiveActive(useFestive.getState())) mountLayer()
}

let started = false


export function initFestive() {
  if (started || typeof document === 'undefined') return
  started = true
  useFestive.subscribe(onState)
  void hydratePrefs().then(() => useFestive.setState({ on: readPref(FESTIVE_KEY, '1') !== '0' }))

  const version = hasTauri() ? appVersion().catch(() => '') : Promise.resolve('')
  void version.then((v) => {
    const test = devWanted() || isTestBuild(v) || forcedHere()
    const day = () => (test ? festiveDate(dateOverride(test)) : releaseDay({ server: serverNow(), until: readUntil(), pc: Date.now() }))
    const check = () => {
      const date = day()
      useFestive.setState({ scene: festiveScene({ test, prod: FESTIVE_IN_PROD, date }), season: date ? festiveSeason(date) : null })
    }
    check()
    
    
    let nextAskAt = 0
    let askedOnce = false
    const retry = createBackoff({ baseMs: ASK_RETRY_BASE_MS, capMs: ASK_MS })
    const ask = () => {
      
      
      if (test || performance.now() < nextAskAt || (askedOnce && !nearSeason(new Date()) && !readUntil())) return
      askedOnce = true
      nextAskAt = performance.now() + ASK_MS
      
      const now = shiftOn()
        ? loadEventClock().then((c) => c.now)
        : api<{ now?: string }>('/rubies/rules').then((r) => r.now)
      void now
        .then((at) => {
          retry.ok()
          if (noteServerTime(at)) check()
        })
        .catch((e: unknown) => {
          nextAskAt = performance.now() + retry.fail(e)
        })
    }
    ask()
    
    
    const atMidnight = () => {
      const now = serverNow() ?? Date.now()
      const next = (Math.floor((now + MSK_MS) / DAY_MS) + 1) * DAY_MS - MSK_MS
      window.setTimeout(() => {
        check()
        atMidnight()
      }, next - now + 5_000)
    }
    atMidnight()
    window.addEventListener('focus', () => {
      check()
      ask()
    })
    window.addEventListener('online', ask)
  })
}
