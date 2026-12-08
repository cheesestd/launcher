

export type GpuClass = 'igpu' | 'weak' | 'mid' | 'high' | 'unknown'
export type PerfTier = 'low' | 'mid' | 'high'
export type ScreenClass = '768' | '1080' | '1440' | '2160'

export interface Hardware {
  gpu?: string
  ramMb?: number
  cores?: number
  
  screenW?: number
  screenH?: number
}

const IGPU = /intel.*(uhd|hd graphics|iris)|radeon\(tm\) (graphics|vega)|radeon (vega|graphics)\b|vega \d+ graphics|radeon\(tm\) \d{3}m|radeon \d{3}m|microsoft basic render|swiftshader|llvmpipe|mali|adreno|powervr/i
const HIGH = /rtx\s*(30[6-9]0|40[6-9]0|50\d0)|rx\s*(6[6-9]\d0|7\d{3}|9\d{3})|apple m\d (pro|max|ultra)|arc a7\d0|arc b\d{3}/i
const MID = /gtx\s*(10[5-8]0|16\d0)|rtx\s*(20\d0|30[0-5]0|40[0-5]0)|rx\s*(5[6-9]0|5[5-7]00|6[45]00|6600)|arc a[35]\d0|apple m\d\b/i
const WEAK = /\bgt\s*\d{3,4}\b|gtx\s*(6|7|9)\d\d|\bmx\s*\d{3}|radeon (r[579]|hd)|rx\s*(4\d0|5[0-5]0)\b/i

export function gpuClass(gpu: string | undefined): GpuClass {
  const g = (gpu || '').trim()
  if (!g) return 'unknown'
  if (HIGH.test(g)) return 'high'
  if (MID.test(g)) return 'mid'
  if (WEAK.test(g)) return 'weak'
  if (IGPU.test(g)) return 'igpu'
  return 'unknown'
}

const GPU_RANK: Record<GpuClass, number> = { high: 4, mid: 3, weak: 2, igpu: 1, unknown: 0 }


export function strongestGpu(names: Array<string | undefined>): string | undefined {
  let best: string | undefined
  for (const name of names) {
    const g = (name || '').trim()
    if (g && (best === undefined || GPU_RANK[gpuClass(g)] > GPU_RANK[gpuClass(best)])) best = g
  }
  return best
}

export function perfTier(hw: Hardware): PerfTier {
  const ram = hw.ramMb || 0
  const cores = hw.cores || 0
  const gpu = gpuClass(hw.gpu)
  
  if ((ram && ram < 8000) || (cores && cores <= 4)) return 'low'
  if (gpu === 'igpu' || gpu === 'weak') return 'low'
  if (gpu === 'high') return ram >= 15000 ? 'high' : 'mid'
  if (gpu === 'mid') return 'mid'
  return ram >= 15000 && cores >= 8 ? 'mid' : 'low'
}

export function screenClass(w = 0, h = 0): ScreenClass {
  const px = w * h
  if (px >= 7_000_000) return '2160'
  if (px >= 3_000_000) return '1440'
  if (px >= 1_700_000) return '1080'
  return '768'
}

type Row = [string, string]
const q = (v: string) => `"${v}"`

const BASE: Record<PerfTier, Record<string, string>> = {
  low: {
    graphicsMode: '0', fancyGraphics: 'false', graphicsPreset: q('fast'),
    renderDistance: '6', simulationDistance: '5', entityDistanceScaling: '0.5', entityShadows: 'false',
    particles: '2', ao: 'false', mipmapLevels: '0', biomeBlendRadius: '0', renderClouds: q('false'),
    cutoutLeaves: 'false', weatherRadius: '3', improvedTransparency: 'false',
    enableVsync: 'false', maxFps: '120', prioritizeChunkUpdates: '0',
  },
  mid: {
    graphicsMode: '1', fancyGraphics: 'true', graphicsPreset: q('fancy'),
    renderDistance: '12', simulationDistance: '8', entityDistanceScaling: '0.75', entityShadows: 'false',
    particles: '1', ao: 'true', mipmapLevels: '2', biomeBlendRadius: '3', renderClouds: q('fast'), cloudRange: '32',
    cutoutLeaves: 'true', weatherRadius: '5', improvedTransparency: 'false',
    enableVsync: 'false', maxFps: '260', prioritizeChunkUpdates: '0',
  },
  high: {
    graphicsMode: '1', fancyGraphics: 'true', graphicsPreset: q('fancy'),
    renderDistance: '16', simulationDistance: '12', entityDistanceScaling: '1.0', entityShadows: 'true',
    particles: '0', ao: 'true', mipmapLevels: '4', biomeBlendRadius: '5', renderClouds: q('true'), cloudRange: '64',
    cutoutLeaves: 'true', weatherRadius: '10', improvedTransparency: 'false',
    enableVsync: 'false', maxFps: '260', prioritizeChunkUpdates: '0',
  },
}

const GUI_SCALE: Record<ScreenClass, string> = { '768': '2', '1080': '3', '1440': '3', '2160': '4' }


export function videoTuning(hw: Hardware): Row[] {
  const tier = perfTier(hw)
  const screen = screenClass(hw.screenW, hw.screenH)
  const v: Record<string, string> = { ...BASE[tier], guiScale: GUI_SCALE[screen] }
  if (tier === 'low' && screen === '1440') v.renderDistance = '5'
  if (tier === 'low' && screen === '2160') v.renderDistance = '4'
  if (tier === 'mid' && screen === '1440') v.renderDistance = '10'
  if (tier === 'mid' && screen === '2160') {
    v.renderDistance = '8'
    v.mipmapLevels = '2'
  }
  return Object.entries(v)
}


export async function thisHardware(): Promise<Hardware> {
  let ramMb: number | undefined
  let cores: number | undefined
  let cards: string[] = []
  try {
    const d = await (await import('../ipc/commands')).deviceSpecs()
    if (d?.ram_mb > 0) ramMb = d.ram_mb
    cores = d?.cpu_threads || d?.cpu_cores || undefined
    cards = d?.gpus ?? []
  } catch {}
  const gpu = strongestGpu(cards)
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  const scr = typeof window !== 'undefined' ? window.screen : null
  return {
    ...(gpu ? { gpu } : {}),
    ...(ramMb ? { ramMb } : {}),
    ...(cores ? { cores } : {}),
    ...(scr ? { screenW: Math.round(scr.width * dpr), screenH: Math.round(scr.height * dpr) } : {}),
  }
}


export async function hardwareVideo(): Promise<Row[] | undefined> {
  const hw = await thisHardware()
  return hw.gpu || hw.ramMb ? videoTuning(hw) : undefined
}
