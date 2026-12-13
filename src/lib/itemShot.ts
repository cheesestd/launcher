import { EPOCH_LIGHT, releaseEngine } from './characterStage'
import { buildCosmetic } from './cosmeticModel'
import { gpuLite } from './gpuLite'
import { loadMine3d } from './mine3d'
import { textureSource } from './textureSource'
import { loadCosmeticModel, modelBody, resolveItemAssets, type WardrobeItem } from './wardrobeCatalog'

const SHOT_W = 360
const SHOT_H = 280
const CACHE_LIMIT = 120
const IDLE_MS = 20_000

type Focus = 'full' | 'body' | 'head' | 'upper' | 'legs' | 'back' | 'wide'

const FOCUS: Record<Focus, { fillY: number; offsetY: number; yaw: number }> = {
  full: { fillY: 0.5, offsetY: -0.14, yaw: 0.26 },
  body: { fillY: 0.7, offsetY: -0.02, yaw: 0.26 },
  head: { fillY: 1.15, offsetY: -1.1025, yaw: 0.26 },
  upper: { fillY: 1, offsetY: -0.425, yaw: 0.26 },
  legs: { fillY: 1, offsetY: 0.3, yaw: 0.26 },
  back: { fillY: 0.72, offsetY: -0.236, yaw: Math.PI - 0.62 },
  wide: { fillY: 0.5, offsetY: -0.17, yaw: Math.PI - 0.62 },
}

const SLOT_FOCUS: Record<string, Focus> = {
  HAT: 'head',
  HEAD: 'head',
  FACE: 'head',
  EARS: 'head',
  BACK: 'back',
  CAPE: 'back',
  WINGS: 'wide',
  SHOES: 'legs',
  FEET: 'legs',
  PANTS: 'legs',
  SKIRT: 'legs',
  PET: 'full',
  EFFECT: 'full',
  AURA: 'full',
  ARMS: 'upper',
  HAND: 'upper',
  SHOULDERS: 'upper',
  SHOULDER: 'upper',
  ACCESSORY: 'upper',
}

const focusOf = (slot: string): Focus => SLOT_FOCUS[slot] ?? 'body'

type Engine = {
  applyLightSettings(light: unknown): void
  setContactShadowVisible(on: boolean): void
  setPresentationMode(mode: 'full'): void
  setCursorFollow(on: boolean): void
  setSize(width: number, height: number): void
  setModelType(type: unknown): void
  setSkin(source: string): Promise<void>
  setAnimation(animation: unknown): void
  setPlayerYaw(yaw: number): void
  fitPlayerToFrame(frame: { fillY: number; offsetY: number }): unknown
  compileAsync(): Promise<void>
  renderFrame(): void
  clearCosmetics(): void
  attachCosmetic(anchor: string, object: unknown): void
  canvas: HTMLCanvasElement
  scene?: unknown
  disposed?: boolean
  dispose(): void
}

let engine: Engine | null = null
let engineModule: { SkinViewEngine: new (canvas: HTMLCanvasElement, options: Record<string, unknown>) => Engine; SkinModelType: { Slim: unknown; Classic: unknown }; createSkinAnimation: (id: string) => unknown } | null = null
let lastSkin = ''
let idle = 0
let tail: Promise<unknown> = Promise.resolve()
const cache = new Map<string, string | null>()

const hash = (value: string) => {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

const keyOf = (skin: string, slim: boolean, item: WardrobeItem, variant: string | null) =>
  hash(skin) + ':' + (slim ? 's' : 'c') + ':' + item.id + ':' + (variant ?? '')

const textured = (scene: unknown): boolean => {
  let ready = true
  const root = scene as { traverse?: (visit: (node: { material?: unknown }) => void) => void } | undefined
  root?.traverse?.((node) => {
    const material = node.material
    for (const one of Array.isArray(material) ? material : material ? [material] : []) {
      const map = (one as { map?: { image?: unknown } }).map
      const emissive = (one as { emissiveMap?: { image?: unknown } }).emissiveMap
      if ((map && !map.image) || (emissive && !emissive.image)) ready = false
    }
  })
  return ready
}

const sleepFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 16)
  })

async function makeEngine(): Promise<Engine> {
  if (!engineModule) {
    const m3d = await loadMine3d()
    engineModule = m3d as unknown as typeof engineModule
  }
  if (engine && !engine.disposed) return engine
  const canvas = document.createElement('canvas')
  canvas.width = SHOT_W
  canvas.height = SHOT_H
  const next = new engineModule!.SkinViewEngine(canvas, {
    autoResize: false,
    autoDetectModel: false,
    transparent: true,
    enableControls: false,
    enableEffects: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: true,
  })
  next.applyLightSettings(EPOCH_LIGHT)
  next.setContactShadowVisible(false)
  next.setPresentationMode('full')
  next.setCursorFollow(false)
  next.setSize(SHOT_W, SHOT_H)
  engine = next
  lastSkin = ''
  return next
}

function releaseLater(): void {
  window.clearTimeout(idle)
  idle = window.setTimeout(() => {
    if (engine) releaseEngine(engine)
    engine = null
    lastSkin = ''
  }, IDLE_MS)
}

async function shoot(skin: string, slim: boolean, item: WardrobeItem, variant: string | null): Promise<string | null> {
  const e = await makeEngine()
  if (lastSkin !== skin || !lastSkin) {
    const source = await textureSource(skin)
    await e.setSkin(source)
    e.setModelType(slim ? engineModule!.SkinModelType.Slim : engineModule!.SkinModelType.Classic)
    lastSkin = skin
  }
  e.clearCosmetics()
  const file = await loadCosmeticModel(item.modelFile, item.modelAsset)
  const body = modelBody(file, slim)
  if (!body) return null
  const assets = await resolveItemAssets(item, variant)
  const pieces = buildCosmetic(
    body,
    assets.textureUrl,
    item.slot,
    undefined,
    undefined,
    undefined,
    undefined,
    assets.glowUrl,
  )
  if (!pieces.length) return null
  for (const piece of pieces) e.attachCosmetic(piece.anchor, piece.object)
  const frame = FOCUS[focusOf(item.slot)]
  const pose = engineModule!.createSkinAnimation('idle')
  e.setAnimation(pose)
  ;(pose as { progress?: number }).progress = 7.4
  e.setPlayerYaw(frame.yaw)
  e.fitPlayerToFrame({ fillY: frame.fillY, offsetY: frame.offsetY })
  await e.compileAsync()
  const until = performance.now() + 600
  while (!pieces.every((piece) => textured(piece.object)) && performance.now() < until) await sleepFrame()
  e.renderFrame()
  e.renderFrame()
  return e.canvas.toDataURL('image/png')
}

function resetEngine(): void {
  window.clearTimeout(idle)
  if (engine) releaseEngine(engine)
  engine = null
  lastSkin = ''
}

export function itemShot(skin: string, slim: boolean, item: WardrobeItem, variant: string | null): Promise<string | null> {
  if (!skin || gpuLite()) return Promise.resolve(null)
  const key = keyOf(skin, slim, item, variant)
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null)
  const run = tail.then(() => {
    let timer = 0
    const job = shoot(skin, slim, item, variant).catch(() => null)
    const timeout = new Promise<null>((resolve) => {
      timer = window.setTimeout(() => {
        resetEngine()
        resolve(null)
      }, 4000)
    })
    return Promise.race([job, timeout]).finally(() => window.clearTimeout(timer))
  })
  tail = run.then(() => undefined, () => undefined)
  return run.then((url) => {
    if (cache.size >= CACHE_LIMIT) {
      const oldest = cache.keys().next().value
      if (oldest) cache.delete(oldest)
    }
    cache.set(key, url)
    releaseLater()
    return url
  })
}

export function releaseItemShotEngine(): void {
  window.clearTimeout(idle)
  if (engine) releaseEngine(engine)
  engine = null
  lastSkin = ''
  cache.clear()
}
