import { hasTauri } from '../ipc/tauri'
import { ensureVersionBuild, versionFps } from './versionBuild'
import type { Profile } from '../ipc/commands'
import { cancelPrelaunch, realLaunch, startPrelaunch, withLaunchPrep } from './launch'
import { showToast, useUi } from '../state/ui'
import type { LobbyMode } from '../state/lobbyMode'
import { t } from '../i18n'

const launch = (name: string) => (hasTauri() ? realLaunch(name) : startPrelaunch(name))

/** «Играть» для сборки или версии Minecraft. */
export async function playMode(m: LobbyMode, profiles: Profile[]): Promise<void> {
  // Уже идёт подготовка — повторный «Играть» любой сборки отменяет её.
  if (useUi.getState().prelaunch.open) {
    cancelPrelaunch()
    return
  }
  if (m.kind === 'build') {
    const exists = profiles.some((p) => p.name === m.name)
    if (!exists) return
    launch(m.name)
    return
  }
  if (m.kind === 'version') {
    if (!hasTauri()) return
    const prep = await withLaunchPrep('Minecraft ' + m.version, () => ensureVersionBuild(m.version, { fps: versionFps(m.version) }))
    if (!prep) return
    if (prep.value) launch(prep.value)
    else showToast(t('Не получилось подготовить Minecraft {version}. Нажми «Играть» ещё раз.', { version: m.version }), 'error')
  }
}
