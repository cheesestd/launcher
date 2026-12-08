




import type { ScreenId } from '../state/ui'


const STALE_MS = 15_000

const MAX_PER_SESSION = 60

interface Click {
  screen: ScreenId
  from: ScreenId
  at: number
}

export interface ScreenOpen {
  screen: ScreenId
  from: ScreenId
  ms: number
  visit: 'first' | 'repeat'
}

let click: Click | null = null
const visited = new Set<ScreenId>()
let reported = 0


export function screenClicked(screen: ScreenId, from: ScreenId, now = performance.now()): void {
  if (screen === from) return
  click = { screen, from, at: now }
}


export function screenPainted(screen: ScreenId, now = performance.now()): ScreenOpen | null {
  const c = click
  if (!c || c.screen !== screen) {
    visited.add(screen)
    return null
  }
  click = null
  const ms = Math.round(now - c.at)
  const visit = visited.has(screen) ? 'repeat' : 'first'
  visited.add(screen)
  if (ms < 0 || ms > STALE_MS || reported >= MAX_PER_SESSION) return null
  reported += 1
  return { screen, from: c.from, ms, visit }
}


export function resetScreenOpen(): void {
  click = null
  visited.clear()
  reported = 0
}
