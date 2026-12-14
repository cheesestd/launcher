import { useSyncExternalStore } from 'react'
import { listenWindowVisibility } from '../ipc/events'
import { hasTauri, tauri } from '../ipc/tauri'
import { useGame } from '../state/game'



interface GateState {
  hidden: boolean
  
  shown: boolean
  focused: boolean
  game: boolean
  
  blurQuiet?: boolean
}


function isLinuxDesktop() {
  if (typeof navigator === 'undefined') return false
  return /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent)
}

const state: GateState = {
  hidden: typeof document !== 'undefined' ? document.hidden : false,
  shown: true,
  focused: typeof document !== 'undefined' ? document.hasFocus() || !hasTauri() : true,
  game: false,
  blurQuiet: isLinuxDesktop(),
}

export const quietFor = (s: GateState) => s.hidden || !s.shown || ((s.game || !!s.blurQuiet) && !s.focused)

let quiet = quietFor(state)
const subs = new Set<() => void>()

function update(patch: Partial<GateState>) {
  Object.assign(state, patch)
  const next = quietFor(state)
  if (next === quiet) return
  quiet = next
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('m-quiet', quiet)
  subs.forEach((f) => f())
}


export const renderLive = () => !quiet


export function onRenderGate(cb: () => void): () => void {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}


export function useRenderLive(): boolean {
  return useSyncExternalStore(onRenderGate, renderLive, renderLive)
}

let started = false


export function initRenderGate() {
  if (started || typeof window === 'undefined') return
  started = true
  document.addEventListener('visibilitychange', () => update({ hidden: document.hidden }))
  window.addEventListener('focus', () => update({ focused: true }))
  window.addEventListener('blur', () => update({ focused: false }))
  update({ game: useGame.getState().list.length > 0 })
  useGame.subscribe((s) => update({ game: s.list.length > 0 }))
  void listenWindowVisibility((visible) =>
    update({
      shown: visible,
      hidden: visible ? false : state.hidden,
      focused: visible ? true : false,
    }),
  )
  
  
  const T = tauri()
  const w = T?.window?.getCurrentWindow() as unknown as
    | { onFocusChanged?: (h: (e: { payload: boolean }) => void) => Promise<() => void> }
    | undefined
  if (w?.onFocusChanged) void w.onFocusChanged((e) => update({ focused: !!e.payload })).catch(() => {})
}


export function _resetRenderGate(patch: Partial<GateState> = {}) {
  Object.assign(state, { hidden: false, shown: true, focused: true, game: false, blurQuiet: false }, patch)
  quiet = quietFor(state)
}
