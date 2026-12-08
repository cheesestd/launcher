import { useSyncExternalStore } from 'react'



const KEY = 'm-gpu-lite-since'
const GPU_EXIT_KEY = 'm-gpu-exit-at'
const LEGACY_KEYS = ['m-gpu-lite', 'm-gpu-lite-at']
const TTL_MS = 7 * 24 * 3600 * 1000


export const EVICT_MS = 5000

export const INCIDENT_MS = 1500

export const REPEAT_MS = 10 * 60 * 1000

let forced = false
let legacyDropped = false
const subs = new Set<() => void>()

function stored(): number {
  try {
    if (!legacyDropped) {
      legacyDropped = true
      for (const k of LEGACY_KEYS) localStorage.removeItem(k)
    }
    return Number(localStorage.getItem(KEY) || 0) || 0
  } catch {
    return 0
  }
}

export const liteFrom = (at: number, now: number) => at > 0 && now - at < TTL_MS


export function gpuLite(): boolean {
  return forced || liteFrom(stored(), Date.now())
}

function enterLite(now: number): void {
  try {
    localStorage.setItem(KEY, String(now))
  } catch {}
  if (forced) return
  forced = true
  subs.forEach((f) => f())
}

export const gpuExitRepeats = (previousAt: number, now: number) =>
  previousAt > 0 && now >= previousAt && now - previousAt < REPEAT_MS


export function noteGpuProcessExit(now = Date.now()): boolean {
  let previousAt = 0
  try {
    previousAt = Number(localStorage.getItem(GPU_EXIT_KEY) || 0) || 0
    localStorage.setItem(GPU_EXIT_KEY, String(now))
  } catch {}
  if (!gpuExitRepeats(previousAt, now)) return false
  enterLite(now)
  return true
}

export function onGpuLite(cb: () => void): () => void {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}

export function useGpuLite(): boolean {
  return useSyncExternalStore(onGpuLite, gpuLite, gpuLite)
}

export interface LossHistory {
  incidentAt: number
  createdAt: number
}

export type LossVerdict = 'evicted' | 'same-incident' | 'first' | 'repeat'

export function lossVerdict(now: number, h: LossHistory): LossVerdict {
  if (h.createdAt > 0 && now - h.createdAt < EVICT_MS) return 'evicted'
  if (h.incidentAt > 0 && now - h.incidentAt < INCIDENT_MS) return 'same-incident'
  if (h.incidentAt > 0 && now - h.incidentAt < REPEAT_MS) return 'repeat'
  return 'first'
}

const history: LossHistory = { incidentAt: 0, createdAt: 0 }


export function noteContextCreated(now = Date.now()): void {
  history.createdAt = now
}


export function noteContextLost(now = Date.now()): void {
  const verdict = lossVerdict(now, history)
  if (verdict === 'evicted' || verdict === 'same-incident') return
  history.incidentAt = now
  if (verdict === 'repeat') enterLite(now)
}


export function runWithoutGpu(): void {
  if (forced) return
  forced = true
  subs.forEach((f) => f())
}


export function _resetGpuLite() {
  forced = false
  legacyDropped = false
  history.incidentAt = 0
  history.createdAt = 0
}
