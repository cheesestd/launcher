


import { hasTauri } from '../ipc/tauri'
import { takeWindowResume } from '../ipc/commands'
import { useUi, type ScreenId } from '../state/ui'

const SCREENS: readonly ScreenId[] = ['play', 'skins', 'settings']

export const resumeScreen = (s: string | null | undefined): ScreenId | null =>
  s && (SCREENS as readonly string[]).includes(s) ? (s as ScreenId) : null

let reopened: Promise<boolean> = Promise.resolve(false)


export const windowReopened = (): Promise<boolean> => reopened

export function initWindowResume(): void {
  if (!hasTauri()) return
  const taken = takeWindowResume()
  reopened = taken.then((r) => r.reopened).catch(() => false)
  void taken
    .then((r) => {
      const screen = resumeScreen(r.screen)
      if (screen) useUi.getState().setScreen(screen)
    })
    .catch(() => {})
}
