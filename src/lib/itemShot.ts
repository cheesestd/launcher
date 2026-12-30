import { EPOCH_LIGHT, releaseEngine } from './characterStage'
import { buildCosmetic, cosmeticClock } from './cosmeticModel'
import { hasParticles, particlesOf } from './cosmeticParticleData'
import { wearParticles, type ParticleShow } from './cosmeticParticles'
import { gpuLite } from './gpuLite'
import { loadMine3d } from './mine3d'
import { encodeStrip } from './shotEncode'
import { textureSource } from './textureSource'
import { hasCapePreviewFallback, loadCosmeticModel, modelBody, resolveItemAssets, type WardrobeItem } from './wardrobeCatalog'

const SHOT_W = 360
const SHOT_H = 280
const SOLO_S = 320
const SOLO_OUT = 256
const SOLO_PAD = 0.86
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
  disposed?: boolean
  dispose(): void
}

type EngineModule = {
  SkinViewEngine: new (canvas: HTMLCanvasElement, options: Record<string, unknown>) => Engine
  SkinModelType: { Slim: unknown; Classic: unknown }
  createSkinAnimation: (id: string) => unknown
}

let engine: Engine | null = null
let soloEngine: Engine | null = null
let soloDressed = false
let engineModule: EngineModule | null = null
let lastSkin = ''
let idle = 0
let tail: Promise<unknown> = Promise.resolve()
const cache = new Map<string, string | null>()
const loopCache = new Map<string, ShotLoop>()
const loopPending = new Map<string, Promise<ShotLoop | null>>()
let blankSkin = ''
const LOOP_FRAMES = 16
const LOOP_SECONDS = 2
const LOOP_SIZE = 192
const LOOP_SEAM = 0.25

export interface ShotLoop {
  url: string
  frames: number
  seconds: number
}

const hash = (value: string) => {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

const keyOf = (skin: string, slim: boolean, item: WardrobeItem, variant: string | null) =>
  hash(skin) + ':' + (slim ? 's' : 'c') + ':' + item.id + ':' + (variant ?? '')

const soloKeyOf = (item: WardrobeItem, variant: string | null) => 'solo:' + item.id + ':' + (variant ?? '')

const hasTexture = (item: WardrobeItem, variant: string | null): boolean => {
  const tone = variant ? item.variants.find((one) => one.name === variant) : null
  return Boolean(tone?.textureAsset || tone?.textureFile || item.textureAsset || item.textureFile || hasCapePreviewFallback(item))
}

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

async function ensureModule(): Promise<EngineModule> {
  if (!engineModule) {
    const m3d = await loadMine3d()
    engineModule = m3d as unknown as EngineModule
  }
  return engineModule
}

function transparentSkin(): string {
  if (blankSkin) return blankSkin
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  blankSkin = canvas.toDataURL('image/png')
  return blankSkin
}

async function makeEngine(): Promise<Engine> {
  await ensureModule()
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

async function makeSoloEngine(): Promise<Engine> {
  await ensureModule()
  if (soloEngine && !soloEngine.disposed) return soloEngine
  const canvas = document.createElement('canvas')
  canvas.width = SOLO_S
  canvas.height = SOLO_S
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
  next.setSize(SOLO_S, SOLO_S)
  soloEngine = next
  soloDressed = false
  return next
}

function releaseLater(): void {
  window.clearTimeout(idle)
  idle = window.setTimeout(() => {
    if (engine) {
      releaseEngine(engine)
      engine = null
      lastSkin = ''
    }
    if (soloEngine) {
      releaseEngine(soloEngine)
      soloEngine = null
      soloDressed = false
    }
  }, IDLE_MS)
}

type SceneNode = { isMesh?: boolean; visible: boolean; traverse?: (visit: (node: SceneNode) => void) => void }

function hideBody(e: Engine, pieces: { object: unknown }[]): SceneNode[] {
  const scene = (e as unknown as { scene?: { getObjectByName?: (name: string) => unknown } }).scene
  const player = scene?.getObjectByName?.('player') as { skin?: SceneNode } | undefined
  const skin = player?.skin
  if (!skin?.traverse) return []
  const keep = new Set<SceneNode>()
  for (const piece of pieces) {
    const obj = piece.object as SceneNode
    obj.traverse?.((node) => keep.add(node))
  }
  const hidden: SceneNode[] = []
  skin.traverse((node) => {
    if (!node.isMesh || !node.visible || keep.has(node)) return
    node.visible = false
    hidden.push(node)
  })
  return hidden
}

function fitSolo(src: HTMLCanvasElement): string | null {
  const side = src.width
  const probe = document.createElement('canvas')
  probe.width = side
  probe.height = side
  const g = probe.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(src, 0, 0)
  const data = g.getImageData(0, 0, side, side).data
  let x0 = side
  let y0 = side
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (data[(y * side + x) * 4 + 3]! > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < x0 || y1 < y0) return null
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const k = (SOLO_OUT * SOLO_PAD) / Math.max(w, h)
  const out = document.createElement('canvas')
  out.width = SOLO_OUT
  out.height = SOLO_OUT
  const o = out.getContext('2d')
  if (!o) return null
  o.imageSmoothingEnabled = true
  o.imageSmoothingQuality = 'high'
  o.drawImage(
    src,
    x0,
    y0,
    w,
    h,
    Math.round((SOLO_OUT - w * k) / 2),
    Math.round((SOLO_OUT - h * k) / 2),
    Math.round(w * k),
    Math.round(h * k),
  )
  return out.toDataURL('image/png')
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
    file?.animations,
    item.animation || undefined,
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

async function shootSolo(item: WardrobeItem, variant: string | null): Promise<string | null> {
  const e = await makeSoloEngine()
  if (!soloDressed) {
    e.setModelType(engineModule!.SkinModelType.Classic)
    await e.setSkin(transparentSkin())
    soloDressed = true
  }
  e.clearCosmetics()
  let hidden: SceneNode[] = []
  try {
    const file = await loadCosmeticModel(item.modelFile, item.modelAsset)
    const body = modelBody(file, false)
    if (!body) return null
    const assets = await resolveItemAssets(item, variant)
    const pieces = buildCosmetic(
      body,
      assets.textureUrl,
      item.slot,
      file?.animations,
      item.animation || undefined,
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
    hidden = hideBody(e, pieces)
    e.renderFrame()
    e.renderFrame()
    return fitSolo(e.canvas)
  } finally {
    for (const node of hidden) node.visible = true
    e.clearCosmetics()
  }
}

function resetEngine(): void {
  window.clearTimeout(idle)
  if (engine) releaseEngine(engine)
  engine = null
  lastSkin = ''
  if (soloEngine) releaseEngine(soloEngine)
  soloEngine = null
  soloDressed = false
}

function resetSoloEngine(): void {
  if (soloEngine) releaseEngine(soloEngine)
  soloEngine = null
  soloDressed = false
}

function remember(key: string, url: string | null): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  cache.set(key, url)
}

export function itemShot(skin: string, slim: boolean, item: WardrobeItem, variant: string | null): Promise<string | null> {
  if (!skin || gpuLite() || !hasTexture(item, variant)) return Promise.resolve(null)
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
    remember(key, url)
    releaseLater()
    return url
  })
}

export function itemShotSolo(item: WardrobeItem, variant: string | null): Promise<string | null> {
  if (gpuLite() || !hasTexture(item, variant)) return Promise.resolve(null)
  const key = soloKeyOf(item, variant)
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null)
  const run = tail.then(() => {
    let timer = 0
    const job = shootSolo(item, variant).catch(() => null)
    const timeout = new Promise<null>((resolve) => {
      timer = window.setTimeout(() => {
        resetSoloEngine()
        resolve(null)
      }, 5000)
    })
    return Promise.race([job, timeout]).finally(() => window.clearTimeout(timer))
  })
  tail = run.then(() => undefined, () => undefined)
  return run.then((url) => {
    remember(key, url)
    releaseLater()
    return url
  })
}

async function shootSoloLoop(item: WardrobeItem, variant: string | null): Promise<ShotLoop | null> {
  const e = await makeSoloEngine()
  if (!soloDressed) {
    e.setModelType(engineModule!.SkinModelType.Classic)
    await e.setSkin(transparentSkin())
    soloDressed = true
  }
  e.clearCosmetics()
  let hidden: SceneNode[] = []
  let show: ParticleShow | null = null
  try {
    const file = await loadCosmeticModel(item.modelFile, item.modelAsset)
    const body = modelBody(file, false)
    if (!body) return null
    const assets = await resolveItemAssets(item, variant)
    const pieces = buildCosmetic(
      body,
      assets.textureUrl,
      item.slot,
      file?.animations,
      item.animation || undefined,
      undefined,
      undefined,
      assets.glowUrl,
    )
    for (const piece of pieces) e.attachCosmetic(piece.anchor, piece.object)
    const raw = await particlesOf(item.model ?? undefined)
    if (raw) {
      try {
        show = wearParticles(
          raw,
          body,
          assets.textureUrl,
          item.animation || undefined,
          { still: true, lit: true, warm: 2.4 },
          (anchor, object) => e.attachCosmetic(anchor, object),
        )
      } catch {
        show = null
      }
    }
    if (!pieces.length && !show) return null
    const frame = FOCUS.full
    const pose = engineModule!.createSkinAnimation('idle')
    e.setAnimation(pose)
    ;(pose as { progress?: number }).progress = 7.4
    e.setPlayerYaw(frame.yaw)
    e.fitPlayerToFrame({ fillY: frame.fillY, offsetY: frame.offsetY })
    await e.compileAsync()
    const nodes = [...pieces.map((piece) => piece.object), ...(show ? show.pieces.map((piece) => piece.object) : [])]
    const until = performance.now() + 3000
    while (!nodes.every((node) => textured(node)) && performance.now() < until) await sleepFrame()
    hidden = hideBody(e, show ? [...pieces, ...show.pieces] : pieces)
    const n = LOOP_FRAMES
    const seam = Math.round(n * LOOP_SEAM)
    const dt = LOOP_SECONDS / n
    const work = document.createElement('canvas')
    work.width = LOOP_SIZE
    work.height = LOOP_SIZE
    const workCtx = work.getContext('2d', { willReadFrequently: true })
    if (!workCtx) return null
    const frames: HTMLCanvasElement[] = []
    let minX = LOOP_SIZE
    let minY = LOOP_SIZE
    let maxX = -1
    let maxY = -1
    for (let k = 0; k < n + seam; k += 1) {
      cosmeticClock.now = () => ((k % n) + 0.5) * dt
      if (show) show.advance(dt)
      e.renderFrame()
      e.renderFrame()
      workCtx.clearRect(0, 0, LOOP_SIZE, LOOP_SIZE)
      workCtx.globalAlpha = 1
      workCtx.globalCompositeOperation = 'source-over'
      workCtx.drawImage(e.canvas, 0, 0, e.canvas.width, e.canvas.height, 0, 0, LOOP_SIZE, LOOP_SIZE)
      if (k < n) {
        const data = workCtx.getImageData(0, 0, LOOP_SIZE, LOOP_SIZE).data
        for (let y = 0; y < LOOP_SIZE; y += 1) {
          for (let x = 0; x < LOOP_SIZE; x += 1) {
            if (data[(y * LOOP_SIZE + x) * 4 + 3]! > 10) {
              if (x < minX) minX = x
              if (x > maxX) maxX = x
              if (y < minY) minY = y
              if (y > maxY) maxY = y
            }
          }
        }
      }
      const copy = document.createElement('canvas')
      copy.width = LOOP_SIZE
      copy.height = LOOP_SIZE
      copy.getContext('2d')?.drawImage(work, 0, 0)
      frames.push(copy)
    }
    if (maxX < minX || maxY < minY) {
      minX = Math.round(LOOP_SIZE * 0.15)
      minY = Math.round(LOOP_SIZE * 0.15)
      maxX = Math.round(LOOP_SIZE * 0.85)
      maxY = Math.round(LOOP_SIZE * 0.85)
    }
    const span = Math.max(maxX - minX + 1, maxY - minY + 1) / SOLO_PAD
    const sx = (minX + maxX + 1) / 2 - span / 2
    const sy = (minY + maxY + 1) / 2 - span / 2
    const strip = document.createElement('canvas')
    strip.width = LOOP_SIZE * n
    strip.height = LOOP_SIZE
    const ctx = strip.getContext('2d')
    if (!ctx) return null
    const left = Math.max(0, sx)
    const top = Math.max(0, sy)
    const right = Math.min(LOOP_SIZE, sx + span)
    const bottom = Math.min(LOOP_SIZE, sy + span)
    if (right - left < 1 || bottom - top < 1) return null
    const dx = ((left - sx) / span) * LOOP_SIZE
    const dy = ((top - sy) / span) * LOOP_SIZE
    const dw = ((right - left) / span) * LOOP_SIZE
    const dh = ((bottom - top) / span) * LOOP_SIZE
    if (show) ctx.globalCompositeOperation = 'lighter'
    for (let k = 0; k < n + seam; k += 1) {
      const share = (k % n) < seam ? ((k % n) + 1) / (seam + 1) : 1
      ctx.globalAlpha = k < n ? share : 1 - share
      ctx.drawImage(frames[k]!, left, top, right - left, bottom - top, (k % n) * LOOP_SIZE + dx, dy, dw, dh)
    }
    ctx.globalAlpha = 1
    cosmeticClock.now = null
    const blob = await encodeStrip(strip)
    if (!blob) return null
    return { url: URL.createObjectURL(blob), frames: n, seconds: LOOP_SECONDS }
  } finally {
    cosmeticClock.now = null
    for (const node of hidden) node.visible = true
    show?.dispose()
    e.clearCosmetics()
  }
}

export function itemShotLoop(item: WardrobeItem, variant: string | null): Promise<ShotLoop | null> {
  if (gpuLite() || !hasParticles(item.slot)) return Promise.resolve(null)
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve(null)
  const key = soloKeyOf(item, variant)
  const hit = loopCache.get(key)
  if (hit) return Promise.resolve(hit)
  const pending = loopPending.get(key)
  if (pending) return pending
  const run = tail
    .then(async () => {
      let timer = 0
      const job = shootSoloLoop(item, variant).catch(() => null)
      const timeout = new Promise<null>((resolve) => {
        timer = window.setTimeout(() => {
          resetSoloEngine()
          resolve(null)
        }, 8000)
      })
      const shot = await Promise.race([job, timeout])
      window.clearTimeout(timer)
      if (shot) {
        loopCache.set(key, shot)
        if (loopCache.size > 120) {
          const oldest = loopCache.keys().next().value
          if (oldest) loopCache.delete(oldest)
        }
      }
      return shot
    })
    .finally(() => loopPending.delete(key))
  tail = run.then(() => undefined, () => undefined)
  loopPending.set(key, run)
  releaseLater()
  return run
}

export function releaseItemShotEngine(): void {
  window.clearTimeout(idle)
  if (engine) releaseEngine(engine)
  engine = null
  lastSkin = ''
  if (soloEngine) releaseEngine(soloEngine)
  soloEngine = null
  soloDressed = false
  cache.clear()
  loopCache.clear()
}
