import { api } from './api'
import { getLocale } from '../i18n'
import { hasTauri } from '../ipc/tauri'
import { cosmeticsClearToken, cosmeticsStoreToken } from '../ipc/commands'
import type { WardrobeItem, WardrobeVariant } from './wardrobeCatalog'

export interface ApiCosmeticVariant {
  name: string
  title?: string | null
  color?: string | null
  texture?: string | null
  textureAsset?: string | null
  emissive?: string | null
  emissiveAsset?: string | null
  preview?: string | null
  rarity?: string | null
  price?: number | null
  code?: string | null
}

export interface ApiCosmeticItem {
  id: string
  name: string
  slot: string
  model?: string | null
  modelAsset?: string | null
  texture?: string | null
  textureAsset?: string | null
  emissive?: string | null
  emissiveAsset?: string | null
  preview?: string | null
  access: string
  channel?: string | null
  staffOnly?: boolean
  priceRubies?: number | null
  rarity?: string | null
  animation?: string | null
  side?: string | null
  tags?: string[]
  hides?: Record<string, unknown> | null
  masks?: Record<string, string> | null
  maskAssets?: Record<string, string> | null
  baseId?: string | null
  tint?: string | null
  tintFrom?: string | null
  releasedAt?: string | null
  sales30d?: number
  variants?: ApiCosmeticVariant[]
}

export interface ApiCatalog {
  items: ApiCosmeticItem[]
}

export interface ApiOwned {
  items: string[]
  variants?: Record<string, string[]>
}

export interface ApiWornCosmetic {
  id: string
  slot: string
  variant?: string | null
}

export interface ApiAssetEnvelope {
  id: string
  kind: 'model' | 'texture' | 'emissive' | 'mask' | 'particles'
  url: string
  sha256: string
  bytes: number
  mime: string
  alg: 'AES-256-GCM'
  wrap: 'HKDF-SHA256'
  wrapSalt: string
  wrapInfo: string
  wrapNonce: string
  wrappedKey: string
  keyVersion: number
}

export function serverCosmetics(): boolean {
  if (!import.meta.env.DEV) return true
  try {
    return new URLSearchParams(location.search).has('api-cosmetics')
  } catch {
    return false
  }
}

export function loadServerCatalog(locale: string = getLocale()): Promise<ApiCatalog> {
  return api<ApiCatalog>('/cosmetics/catalog?lang=' + encodeURIComponent(locale))
}

export function loadServerOwned(): Promise<ApiOwned> {
  return api<ApiOwned>('/cosmetics/owned')
}

export function loadServerEquipped(uuid: string): Promise<Record<string, ApiWornCosmetic[]>> {
  return api<{ players: Record<string, ApiWornCosmetic[]> }>('/cosmetics/equipped', {
    method: 'POST',
    body: JSON.stringify({ players: [uuid] }),
  }).then((answer) => {
    const key = Object.keys(answer.players || {}).find(
      (one) => one.replace(/-/g, '') === uuid.replace(/-/g, ''),
    )
    return key ? { [key]: answer.players[key] ?? [] } : {}
  })
}

export function saveServerWardrobe(
  items: readonly ApiWornCosmetic[],
): Promise<{ ok: boolean; applied: number }> {
  return api<{ ok: boolean; applied: number }>('/cosmetics/wardrobe', {
    method: 'POST',
    body: JSON.stringify({ items }),
  })
}

export function loadServerModel(modelId: string): Promise<{
  geometry: unknown
  geometrySlim?: unknown
  animations?: unknown
}> {
  return api('/cosmetics/models/' + encodeURIComponent(modelId))
}

export function loadAssetEnvelope(assetId: string): Promise<ApiAssetEnvelope> {
  return api<ApiAssetEnvelope>('/cosmetics/assets/' + encodeURIComponent(assetId) + '/envelope')
}

interface ScopedToken {
  token: string
  expiresAt: string
}

let tokenAsk: Promise<void> | null = null

export function ensureCosmeticToken(): Promise<void> {
  if (!hasTauri()) return Promise.resolve()
  if (tokenAsk) return tokenAsk
  tokenAsk = api<ScopedToken>('/cosmetics/token', { method: 'POST' })
    .then((answer) => cosmeticsStoreToken(answer.token, answer.expiresAt ?? null))
    .catch(() => undefined)
    .finally(() => {
      tokenAsk = null
    })
  return tokenAsk
}

export function dropCosmeticToken(): void {
  if (!hasTauri()) return
  void cosmeticsClearToken().catch(() => undefined)
}

const modelFileOf = (model?: string | null): string => model ?? ''

function adaptVariant(variant: ApiCosmeticVariant): WardrobeVariant {
  return {
    name: variant.name,
    color: variant.color ?? null,
    title: variant.title ?? variant.name,
    textureFile: null,
    previewFile: null,
    glowFile: null,
    textureAsset: variant.textureAsset ?? null,
    glowAsset: variant.emissiveAsset ?? null,
    previewUrl: variant.preview ?? null,
    code: variant.code ?? null,
    rarity: variant.rarity ?? null,
    priceRubies: variant.price ?? null,
  }
}

export function adaptCosmetic(item: ApiCosmeticItem): WardrobeItem {
  return {
    id: item.id,
    name: item.name,
    slot: item.slot,
    tags: Array.isArray(item.tags) ? item.tags : [],
    rarity: item.rarity ?? null,
    model: item.model ?? null,
    animation: item.animation ?? null,
    modelFile: modelFileOf(item.model),
    textureFile: null,
    previewFile: null,
    glowFile: null,
    development: false,
    releasedAt: item.releasedAt ?? null,
    sales30d: Number(item.sales30d || 0),
    hides: item.hides ?? null,
    masks: item.masks ?? null,
    side: item.side ?? undefined,
    variants: (item.variants ?? []).map(adaptVariant),
    modelId: item.model ?? null,
    modelAsset: item.modelAsset ?? null,
    textureAsset: item.textureAsset ?? null,
    glowAsset: item.emissiveAsset ?? null,
    previewUrl: item.preview ?? null,
    maskAssets: item.maskAssets ?? null,
    access: item.access,
    priceRubies: item.priceRubies ?? null,
    channel: item.channel ?? null,
    staffOnly: Boolean(item.staffOnly),
  }
}

export function adaptCatalog(catalog: ApiCatalog): WardrobeItem[] {
  return (catalog.items ?? []).map(adaptCosmetic)
}
