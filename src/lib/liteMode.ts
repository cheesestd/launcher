import { useSyncExternalStore } from 'react'
import { liteVerdict, perfOverride, weakVerdict, webviewGpu, type LiteInput } from './deviceTier'
import { gpuLite, onGpuLite } from './gpuLite'
import { slowLite } from './slowLite'
import { cachedHardware, learnHardware } from './hardwareHint'
import { hasTauri } from '../ipc/tauri'
import { whenIdle } from './idle'



export const LITE_CLASS = 'm-lite'

const nav = (): Navigator & { deviceMemory?: number } =>
  (typeof navigator === 'undefined' ? {} : navigator) as Navigator & { deviceMemory?: number }

const input = (): LiteInput => ({
  deviceMemory: nav().deviceMemory,
  hardwareConcurrency: nav().hardwareConcurrency,
  forced: perfOverride(),
  gpuLite: gpuLite(),
  slowLite: slowLite(),
  gpu: webviewGpu(),
  hw: cachedHardware(),
})


export function liteOn(): boolean {
  return liteVerdict(input())
}


export function weakOn(): boolean {
  return weakVerdict(input())
}

const subs = new Set<() => void>()
let on = false
let started = false


export function onLiteChange(cb: () => void): () => void {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}

function apply() {
  const next = liteOn()
  if (next === on) return
  on = next
  document.documentElement.classList.toggle(LITE_CLASS, on)
  subs.forEach((f) => f())
}


export function initLiteMode(): void {
  if (started || typeof document === 'undefined') return
  started = true
  apply()
  
  window.addEventListener('m-view-prefs', apply)
  onGpuLite(apply)
  
  
  if (hasTauri()) whenIdle(() => void learnHardware().then(apply), cachedHardware() ? 5000 : 300)
}


export function useLiteMode(): boolean {
  return useSyncExternalStore(onLiteChange, () => on, () => on)
}
