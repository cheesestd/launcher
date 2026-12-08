import type { HardwareHint } from './deviceTier'



const KEY = 'm-hw-hint'

let cached: HardwareHint | null | undefined

function valid(v: unknown): v is HardwareHint {
  const h = v as HardwareHint | null
  return !!h && Array.isArray(h.gpus) && typeof h.ramMb === 'number' && typeof h.threads === 'number' && typeof h.os === 'string' && typeof h.osVersion === 'string'
}


export function normalizeHardware(v: unknown): HardwareHint | null {
  if (!valid(v)) return null
  return { ...v, cores: typeof v.cores === 'number' && v.cores > 0 ? v.cores : 0 }
}


export function cachedHardware(): HardwareHint | null {
  if (cached !== undefined) return cached
  cached = null
  try {
    cached = normalizeHardware(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch (e) {
    console.warn('[hardware] saved hardware hint is unreadable', e)
  }
  return cached
}


export async function learnHardware(): Promise<HardwareHint | null> {
  try {
    const { deviceSpecs } = await import('../ipc/commands')
    const s = await deviceSpecs()
    const hint: HardwareHint = {
      gpus: (s.gpus ?? []).map((g) => String(g).slice(0, 120)).slice(0, 8),
      ramMb: s.ram_mb || 0,
      cores: s.cpu_cores || 0,
      threads: s.cpu_threads || 0,
      os: s.os || '',
      osVersion: s.os_version || '',
    }
    cached = hint
    try {
      localStorage.setItem(KEY, JSON.stringify(hint))
    } catch (e) {
      console.warn('[hardware] hardware hint was not saved', e)
    }
    return hint
  } catch (e) {
    console.warn('[hardware] the core did not answer device_specs', e)
    return null
  }
}
