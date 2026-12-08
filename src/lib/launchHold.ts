import { hasTauri } from '../ipc/tauri'
import { showFromTray } from '../ipc/commands'
import { registerUnloadHold } from './unloadHold'





let busy = false
const subs = new Set<() => void>()

export const launchBusy = (): boolean => busy

export function setLaunchBusy(next: boolean): void {
  if (busy === next) return
  busy = next
  subs.forEach((cb) => cb())
}

registerUnloadHold(
  () => (busy ? 'launch' : null),
  (cb) => {
    subs.add(cb)
    return () => {
      subs.delete(cb)
    }
  },
)



export function surfaceLaunchFailure(): void {
  if (!hasTauri() || typeof document === 'undefined' || document.visibilityState !== 'hidden') return
  void showFromTray().catch((e) => console.warn('[launch] the window was not shown after a failed launch', e))
}
