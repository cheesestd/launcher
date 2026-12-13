import { adaptCatalog, loadServerCatalog, loadServerModel, serverCosmetics } from './cosmeticsApi'
import { cosmeticAssetJson, cosmeticAssetUrl } from './cosmeticsAssets'
import { maskAsset, maskUrl } from './cosmeticCover'

export const COSMETICS_BASE = '/cosmetics-local/'

                                                                        
export const FALLBACK_TEXTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

export interface WardrobeVariant {
  name: string
  color: string | null
  title: string
  textureFile: string | null
  previewFile: string | null
  glowFile: string | null
  textureAsset?: string | null
  glowAsset?: string | null
  previewUrl?: string | null
  code?: string | null
  rarity?: string | null
  priceRubies?: number | null
}

export interface WardrobeItem {
  id: string
  name: string
  slot: string
  tags: string[]
  rarity: string | null
  model: string | null
  animation: string | null
  modelFile: string
  textureFile: string | null
  previewFile: string | null
  glowFile: string | null
                                                                                 
  development: boolean
  releasedAt: string | null
  sales30d: number
  hides: Record<string, unknown> | null
  masks: Record<string, string> | null
  side?: string
  variants: WardrobeVariant[]
  modelId?: string | null
  modelAsset?: string | null
  textureAsset?: string | null
  glowAsset?: string | null
  previewUrl?: string | null
  maskAssets?: Record<string, string> | null
  access?: string | null
  priceRubies?: number | null
  channel?: string | null
  staffOnly?: boolean
}

interface WardrobeFile {
  version: number
  items: WardrobeItem[]
}

let pending: Promise<WardrobeItem[]> | null = null
let serverPending: Promise<WardrobeItem[]> | null = null

export function loadWardrobeCatalog(): Promise<WardrobeItem[]> {
  if (serverCosmetics()) {
    if (!serverPending) {
      serverPending = loadServerCatalog()
        .then((catalog) => adaptCatalog(catalog))
        .catch((error) => {
          serverPending = null
          throw error
        })
    }
    return serverPending
  }
  if (!pending) {
    pending = fetch(COSMETICS_BASE + 'catalog.json')
      .then((res) => {
        if (!res.ok) throw new Error('http ' + res.status)
        return res.json() as Promise<WardrobeFile>
      })
      .then((file) => (Array.isArray(file.items) ? file.items : []))
      .catch((error) => {
        pending = null
        throw error
      })
  }
  return pending
}

export const modelUrl = (file: string) => COSMETICS_BASE + 'models/' + encodeURIComponent(file)
export const textureUrl = (file: string | null | undefined) =>
  file ? COSMETICS_BASE + 'textures/' + encodeURIComponent(file) : FALLBACK_TEXTURE
export const glowUrl = (file: string | null | undefined) =>
  file ? COSMETICS_BASE + 'emissive/' + encodeURIComponent(file) : undefined
export const previewUrl = (file: string | null | undefined) =>
  file ? COSMETICS_BASE + 'previews/' + encodeURIComponent(file) : null

export function itemPreview(item: WardrobeItem, variant?: string | null): string | null {
  const tone = variant ? item.variants.find((v) => v.name === variant) : null
  return tone?.previewUrl || item.previewUrl || previewUrl(tone?.previewFile || item.previewFile)
}

export function itemTextureAsset(item: WardrobeItem, variant?: string | null): string | null {
  const tone = variant ? item.variants.find((v) => v.name === variant) : null
  return tone?.textureAsset || item.textureAsset || null
}

export function itemGlowAsset(item: WardrobeItem, variant?: string | null): string | null {
  const tone = variant ? item.variants.find((v) => v.name === variant) : null
  return tone?.glowAsset || item.glowAsset || null
}

export function itemTexture(item: WardrobeItem, variant?: string | null): string {
  if (itemTextureAsset(item, variant)) return FALLBACK_TEXTURE
  const tone = variant ? item.variants.find((v) => v.name === variant) : null
  return textureUrl(tone?.textureFile || item.textureFile)
}

export function itemGlow(item: WardrobeItem, variant?: string | null): string | undefined {
  if (itemGlowAsset(item, variant)) return undefined
  const tone = variant ? item.variants.find((v) => v.name === variant) : null
  const file = tone?.glowFile || item.glowFile
  return glowUrl(file)
}

export async function resolveMaskUrls(
  outfit: readonly WardrobeItem[],
  slim: boolean,
  playingEmote?: WardrobeItem,
): Promise<string[]> {
  const urls = new Set<string>()
  const add = async (item: WardrobeItem) => {
    const asset = maskAsset(item, slim, item.side)
    const url = asset ? await cosmeticAssetUrl(asset) : maskUrl(item, slim, item.side)
    if (url) urls.add(url)
  }
  if (playingEmote) await add(playingEmote)
  for (const item of outfit) {
    if (item.slot !== 'EMOTE') await add(item)
  }
  return [...urls].sort()
}

export async function resolveItemAssets(
  item: WardrobeItem,
  variant?: string | null,
): Promise<{ textureUrl: string; glowUrl?: string }> {
  const textureAsset = itemTextureAsset(item, variant)
  const glowAsset = itemGlowAsset(item, variant)
  const [texture, glow] = await Promise.all([
    textureAsset ? cosmeticAssetUrl(textureAsset) : Promise.resolve(null),
    glowAsset ? cosmeticAssetUrl(glowAsset) : Promise.resolve(null),
  ])
  return {
    textureUrl: texture || itemTexture(item, variant),
    glowUrl: glow || itemGlow(item, variant),
  }
}

export interface CosmeticModelFile {
  geometry?: unknown
  geometrySlim?: unknown
  animations?: unknown
}

const models = new Map<string, Promise<CosmeticModelFile | null>>()

export function loadCosmeticModel(
  file: string,
  assetId?: string | null,
): Promise<CosmeticModelFile | null> {
  const key = assetId || file
  const hit = models.get(key)
  if (hit) return hit
  const task = (serverCosmetics()
    ? assetId
      ? cosmeticAssetJson<CosmeticModelFile>(assetId)
      : loadServerModel(file)
    : fetch(modelUrl(file)).then((res) => {
        if (!res.ok) throw new Error('http ' + res.status)
        return res.json() as Promise<CosmeticModelFile>
      })
  )
    .then((json) => (json && (json.geometry || json.geometrySlim) ? json : null))
    .catch(() => {
      models.delete(key)
      return null
    })
  models.set(key, task)
  return task
}

export function modelBody(file: CosmeticModelFile | null, slim: boolean): unknown {
  if (!file) return null
  return slim && file.geometrySlim ? file.geometrySlim : file.geometry
}

export interface WardrobeChip {
  key: string
  name: string
  slots: string[]
  tag?: string
}

export interface WardrobeSection {
  key: string
  name: string
  icon: string
  chips: WardrobeChip[]
}

export const chipHas = (chip: WardrobeChip, item: { slot: string; tags?: string[] }) =>
  chip.slots.includes(item.slot) && (!chip.tag || !!item.tags?.includes(chip.tag))

const BASE_SECTIONS = (t: (key: string) => string): WardrobeSection[] => [
  {
    key: 'head',
    name: t('Голова'),
    icon: 'ws-head',
    chips: [
      { key: 'HAT', name: t('Шляпы'), slots: ['HAT'] },
      { key: 'HEAD', name: t('Причёски'), slots: ['HEAD'] },
      { key: 'FACE', name: t('Лицо'), slots: ['FACE'] },
      { key: 'EARS', name: t('Уши и рога'), slots: ['EARS'] },
    ],
  },
  {
    key: 'body',
    name: t('Тело'),
    icon: 'ws-body',
    chips: [
      { key: 'FULL_BODY', name: t('Костюмы'), slots: ['FULL_BODY'] },
      { key: 'TOP', name: t('Верх'), slots: ['TOP', 'ACCESSORY'] },
      { key: 'PANTS', name: t('Низ'), slots: ['PANTS', 'SKIRT', 'WAIST'] },
      { key: 'SHOES', name: t('Обувь'), slots: ['SHOES', 'FEET'] },
      { key: 'ARMS', name: t('Руки'), slots: ['ARMS', 'HAND', 'SHOULDERS', 'SHOULDER'] },
    ],
  },
  {
    key: 'back',
    name: t('Спина'),
    icon: 'ws-back',
    chips: [
      { key: 'WINGS', name: t('Крылья'), slots: ['WINGS'] },
      { key: 'BACK', name: t('За спиной'), slots: ['BACK'] },
    ],
  },
  {
    key: 'pet',
    name: t('Питомцы'),
    icon: 'ws-pet',
    chips: [{ key: 'PET', name: t('Питомцы'), slots: ['PET'] }],
  },
  {
    key: 'aura',
    name: t('Ауры'),
    icon: 'ws-emote',
    chips: [{ key: 'EFFECT', name: t('Ауры'), slots: ['EFFECT', 'AURA', 'ICON'] }],
  },
]

const HIDDEN_SLOTS = ['EMOTE', 'CAPE']

const KNOWN_SLOTS = new Set([...HIDDEN_SLOTS, ...BASE_SECTIONS((key) => key).flatMap((s) => s.chips.flatMap((c) => c.slots))])

export function wardrobeSections(items: { slot: string; tags?: string[] }[], t: (key: string) => string): WardrobeSection[] {
  if (!items.length) return BASE_SECTIONS(t).map((sec) => ({ ...sec, chips: sec.chips.filter((c) => !c.tag) }))
  const unknown = Array.from(new Set(items.map((i) => i.slot).filter((s) => !KNOWN_SLOTS.has(s))))
  return BASE_SECTIONS(t)
    .map((sec) => ({
      ...sec,
      chips: sec.chips
        .concat(sec.key === 'body' && unknown.length ? [{ key: 'OTHER', name: t('Другое'), slots: unknown }] : [])
        .filter((c) => items.some((item) => chipHas(c, item))),
    }))
    .filter((sec) => sec.chips.length > 0)
}

export function chipItems(items: WardrobeItem[], section: WardrobeSection, chipKey: string): WardrobeItem[] {
  if (chipKey === '*') return items.filter((item) => section.chips.some((chip) => chipHas(chip, item)))
  const chip = section.chips.find((c) => c.key === chipKey)
  return chip ? items.filter((item) => chipHas(chip, item)) : []
}

export function slotLabel(slot: string): string {
  const labels: Record<string, string> = {
    HAT: 'Шляпы',
    HEAD: 'Причёски',
    FACE: 'Лицо',
    EARS: 'Уши и рога',
    FULL_BODY: 'Костюмы',
    TOP: 'Верх',
    ACCESSORY: 'Аксессуары',
    PANTS: 'Низ',
    SKIRT: 'Юбки',
    WAIST: 'Пояс',
    SHOES: 'Обувь',
    ARMS: 'Руки',
    SHOULDERS: 'Плечи',
    WINGS: 'Крылья',
    BACK: 'За спиной',
    PET: 'Питомцы',
    EMOTE: 'Эмоции',
    EFFECT: 'Ауры',
    CAPE: 'Плащи',
  }
  return labels[slot] || slot
}
