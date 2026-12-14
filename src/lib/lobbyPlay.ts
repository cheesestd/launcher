import { hasTauri } from '../ipc/tauri'
import type { Profile } from '../ipc/commands'
import { cancelPrelaunch, realLaunch, startPrelaunch } from './launch'
import { useUi } from '../state/ui'
import type { LobbyMode } from '../state/lobbyMode'

const launch = (name: string) => (hasTauri() ? realLaunch(name) : startPrelaunch(name))

export async function playMode(m: LobbyMode, profiles: Profile[]): Promise<void> {
  if (useUi.getState().prelaunch.open) {
    cancelPrelaunch()
    return
  }
  if (m.kind !== 'build') return
  if (!profiles.some((p) => p.name === m.name)) return
  launch(m.name)
}
