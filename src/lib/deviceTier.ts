import { gpuClass, type GpuClass } from './perfTier'

export type DeviceTier = 'low' | 'mid' | 'high'

export interface DeviceProfile {
  deviceMemory?: number
  hardwareConcurrency?: number
}

const HIGH_MEMORY_GB = 8
const HIGH_CORES = 8
const LOW_MEMORY_GB = 4
const LOW_CORES = 4


export function deviceTier(p: DeviceProfile): DeviceTier {
  const mem = p.deviceMemory
  const cores = p.hardwareConcurrency
  const weakMemory = typeof mem === 'number' && mem <= LOW_MEMORY_GB
  const weakCores = typeof cores === 'number' && cores <= LOW_CORES
  if (weakMemory || weakCores) return 'low'
  const capableMemory = typeof mem !== 'number' || mem >= HIGH_MEMORY_GB
  const capableCores = typeof cores !== 'number' || cores >= HIGH_CORES
  return capableMemory && capableCores ? 'high' : 'mid'
}


export function maxCanvasPixelRatio(tier: DeviceTier): number {
  if (tier === 'low') return 1
  if (tier === 'mid') return 1.5
  return Infinity
}







const GPU_KEY = 'm-webview-gpu'
const GPU_TTL_MS = 7 * 86_400_000
const SOFTWARE_GPU = /basic render|swiftshader|llvmpipe|software/i

let gpuName: string | null = null

export function webviewGpu(): string {
  if (gpuName !== null) return gpuName
  gpuName = ''
  try {
    const raw = localStorage.getItem(GPU_KEY)
    const saved = raw ? (JSON.parse(raw) as { name?: unknown; at?: unknown }) : null
    if (saved && typeof saved.name === 'string' && Date.now() - Number(saved.at) < GPU_TTL_MS) gpuName = saved.name
  } catch {}
  return gpuName
}


export function noteWebviewGpu(name: string): void {
  const clean = String(name || '').trim().slice(0, 160)
  if (!clean) return
  if (clean !== gpuName) cached = null
  gpuName = clean
  try {
    localStorage.setItem(GPU_KEY, JSON.stringify({ name: clean, at: Date.now() }))
  } catch {}
}


export function tierWithGpu(base: DeviceTier, gpu: string): DeviceTier {
  if (!gpu) return base
  if (SOFTWARE_GPU.test(gpu)) return 'low'
  const cls = gpuClass(gpu)
  return (cls === 'igpu' || cls === 'weak') && base === 'high' ? 'mid' : base
}


export function sceneFpsCap(tier: DeviceTier, gpu: string, forced: DeviceTier | null): number {
  if (forced === 'high') return 60
  if (tier === 'low') return 30
  const cls = gpuClass(gpu)
  return cls === 'igpu' || cls === 'weak' ? 30 : 60
}

export const currentSceneFpsCap = (): number => sceneFpsCap(currentDeviceTier(), webviewGpu(), perfOverride())


const LITE_CORES = 2

export const LITE_RAM_MB = 6144
const WIN10_RAM_MB = 8448


export interface HardwareHint {
  gpus: string[]
  ramMb: number
  
  cores: number
  threads: number
  os: string
  osVersion: string
}

export interface LiteInput extends DeviceProfile {
  
  
  
  forced: DeviceTier | null
  
  gpuLite: boolean
  
  slowLite?: boolean
  
  gpu?: string
  
  hw?: HardwareHint | null
}


export function weakWindowGpu(webviewGpu: string | undefined, cards: readonly string[] | undefined): boolean {
  const weak = (c: GpuClass) => c === 'igpu' || c === 'weak'
  if (webviewGpu) {
    const c = gpuClass(webviewGpu)
    if (c !== 'unknown') return weak(c)
  }
  const classes = (cards ?? []).map((n) => gpuClass(n))
  if (!classes.length) return false
  return classes.some(weak) && !classes.some((c) => c === 'mid' || c === 'high')
}


export function weakVerdict(p: LiteInput): boolean {
  if (p.forced === 'low') return true
  if (p.forced === 'high') return false
  if (p.slowLite) return true
  if (p.gpuLite || SOFTWARE_GPU.test(p.gpu || '') || (p.hw?.gpus ?? []).some((g) => SOFTWARE_GPU.test(g))) return true
  return weakHardware(p)
}


export function weakHardware(p: Pick<LiteInput, 'deviceMemory' | 'hardwareConcurrency' | 'hw'>): boolean {
  const hw = p.hw
  const ram = hw?.ramMb || 0
  const weakMemory = ram > 0 ? ram <= LITE_RAM_MB : typeof p.deviceMemory === 'number' && p.deviceMemory <= LOW_MEMORY_GB
  const cores = hw?.cores || 0
  const threads = hw?.threads || 0
  const weakCores =
    cores > 0
      ? cores <= LITE_CORES
      : threads > 0
        ? threads <= LITE_CORES
        : typeof p.hardwareConcurrency === 'number' && p.hardwareConcurrency <= LITE_CORES
  const noHardwareGpu = !!hw && hw.os === 'windows' && ram > 0 && hw.gpus.length === 0
  return weakMemory || weakCores || noHardwareGpu
}


export function liteVerdict(p: LiteInput): boolean {
  if (p.forced === 'low') return true
  if (p.forced === 'high') return false
  if (weakVerdict(p)) return true
  if (weakWindowGpu(p.gpu, p.hw?.gpus)) return true
  const ram = p.hw?.ramMb || 0
  return p.hw?.os === 'windows' && /^10\b/.test(p.hw.osVersion) && ram > 0 && ram <= WIN10_RAM_MB
}

let cached: DeviceTier | null = null


export function perfOverride(): DeviceTier | null {
  try {
    const v = localStorage.getItem('m-perf-mode')
    return v === 'low' || v === 'high' ? v : null
  } catch {
    return null
  }
}


export function currentDeviceTier(): DeviceTier {
  const forced = perfOverride()
  if (forced) return forced
  if (cached) return cached
  const nav = typeof navigator === 'undefined' ? ({} as Navigator) : navigator
  cached = tierWithGpu(
    deviceTier({
      deviceMemory: (nav as Navigator & { deviceMemory?: number }).deviceMemory,
      hardwareConcurrency: nav.hardwareConcurrency,
    }),
    webviewGpu(),
  )
  return cached
}
