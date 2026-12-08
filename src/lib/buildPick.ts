import type { LobbyMode } from '../state/lobbyMode'


export const versionBuildName = (version: string) => 'Minecraft ' + version


export function pickGoneWith(picked: LobbyMode | null, name: string): boolean {
  if (!picked) return false
  if (picked.kind === 'build') return picked.name === name
  if (picked.kind === 'version') {
    const base = versionBuildName(picked.version)
    return name === base || name.startsWith(base + ' (')
  }
  return false
}
