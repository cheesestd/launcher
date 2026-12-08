import { useEffect, useState } from 'react'
import { currentDeviceTier } from './deviceTier'
import { whenIdle } from './idle'




export const QUIET_FIRST_MS = 900

export const QUIET_FIRST_MID_MS = 250

export const MAX_WAIT_MS = 5000

export const QUIET_RETURN_MS = 250

let loaded = false
let firstIdle: Promise<void> | null = null


export const lobby3dAllowed = () => true


export const mark3dLoaded = () => {
  loaded = true
}


export function idle3d(): Promise<boolean> {
  if (!lobby3dAllowed()) return Promise.resolve(false)
  if (loaded) return Promise.resolve(true)
  if (!firstIdle) firstIdle = new Promise((res) => void whenIdle(res, QUIET_FIRST_MS, MAX_WAIT_MS))
  return firstIdle.then(() => lobby3dAllowed())
}


export function firstQuietMs(tier = currentDeviceTier()): number | null {
  if (tier === 'high') return null
  return tier === 'mid' ? QUIET_FIRST_MID_MS : QUIET_FIRST_MS
}


export function preloadQuietMs(tier = currentDeviceTier()): number | null {
  return tier === 'low' ? QUIET_FIRST_MS : null
}


function afterFirstFrame(cb: () => void): () => void {
  let timer = 0
  const raf = requestAnimationFrame(() => {
    timer = window.setTimeout(cb, 0)
  })
  return () => {
    cancelAnimationFrame(raf)
    window.clearTimeout(timer)
  }
}


export function useIdle3d(active: boolean): boolean {
  const allowed = lobby3dAllowed()
  const [want, setWant] = useState(false)
  useEffect(() => {
    if (!allowed || want || !active) return
    const go = () => setWant(true)
    if (loaded) return whenIdle(go, QUIET_RETURN_MS, MAX_WAIT_MS)
    const quiet = firstQuietMs()
    return quiet === null ? afterFirstFrame(go) : whenIdle(go, quiet, MAX_WAIT_MS)
  }, [allowed, want, active])
  return allowed && want
}
