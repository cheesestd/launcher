import { lazy } from 'react'
import type { ScreenId } from '../state/ui'
import { afterFirstInteraction, idle } from '../lib/idle'
import { markScreenReady } from '../lib/screenReady'


export const PRELOAD_QUIET_MS = 3000

export const PRELOAD_GAP_MS = 400


const loaders = {
  play: () => import('./Play'),
  skins: () => import('./Skins'),
  settings: () => import('../modals/Settings'),
} satisfies Record<ScreenId, () => Promise<unknown>>

const started = new Set<ScreenId>()


function open<K extends ScreenId>(id: K): ReturnType<(typeof loaders)[K]> {
  started.add(id)
  const loaded = loaders[id]() as ReturnType<(typeof loaders)[K]>
  void loaded.then(() => markScreenReady(id), () => undefined)
  return loaded
}



export const ClassicHome = lazy(() => import('./ClassicHome').then((m) => ({ default: m.ClassicHome })))
export const Play = lazy(() => open('play').then((m) => ({ default: m.Play })))
export const Skins = lazy(() => open('skins').then((m) => ({ default: m.Skins })))
export const Settings = lazy(() => open('settings').then((m) => ({ default: m.Settings })))

export function preloadScreen(id: ScreenId) {
  if (started.has(id)) return
  void open(id).catch(() => started.delete(id))
}


export const PRELOAD_ORDER: readonly ScreenId[] = ['play', 'skins', 'settings']


export const WEAK_PRELOAD = 2


export function preloadPlan(current: ScreenId, weak: boolean, done: ReadonlySet<ScreenId> = started): ScreenId[] {
  const todo = PRELOAD_ORDER.filter((id) => id !== current && !done.has(id))
  return weak ? todo.slice(0, WEAK_PRELOAD) : todo
}

let preloading = false


export function preloadScreens(current: () => ScreenId, weak: () => boolean = () => false): void {
  if (preloading) return
  preloading = true
  void (async () => {
    await afterFirstInteraction()
    await idle(PRELOAD_QUIET_MS, PRELOAD_QUIET_MS * 5)
    for (const id of preloadPlan(current(), weak())) {
      preloadScreen(id)
      
      await idle(PRELOAD_GAP_MS, PRELOAD_GAP_MS * 8)
    }
  })()
}
