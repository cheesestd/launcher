
import { loadProfileSettings, setProfileRam } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'

export const ramPrefKey = (profile: string) => 'm-ram-' + profile

export const ramGbOf = (mb: number) => Math.max(1, Math.round(mb / 1024))

function legacyGb(profile: string): number {
  try {
    return parseInt(localStorage.getItem(ramPrefKey(profile)) || '0', 10) || 0
  } catch {
    return 0
  }
}

const writes = new Map<string, Promise<boolean>>()


export function setBuildRamMb(profile: string, mb: number): Promise<boolean> {
  if (!Number.isFinite(mb) || mb < 0) return Promise.resolve(false)
  const value = mb > 0 ? ramGbOf(mb) * 1024 : 0
  if (!hasTauri()) {
    try {
      if (value > 0) localStorage.setItem(ramPrefKey(profile), String(ramGbOf(value)))
      else localStorage.removeItem(ramPrefKey(profile))
    } catch {}
    return Promise.resolve(true)
  }
  const prev = writes.get(profile) ?? Promise.resolve(true)
  const settled = prev.then(() => setProfileRam(profile, value)).then(
    () => true,
    () => false,
  )
  writes.set(profile, settled)
  return settled
}


export async function adoptLegacyRam(profile: string): Promise<void> {
  const gb = legacyGb(profile)
  if (!gb) return
  if (!(await setBuildRamMb(profile, gb * 1024))) return
  try {
    localStorage.removeItem(ramPrefKey(profile))
  } catch {}
}


export function pendingLegacyRamMb(profile: string): number {
  return legacyGb(profile) * 1024
}


export async function buildRamGb(profile: string): Promise<number> {
  await adoptLegacyRam(profile)
  const s = await loadProfileSettings(profile)
  const mb = Number(s.ramMb) || 0
  return mb > 0 ? ramGbOf(mb) : 0
}
