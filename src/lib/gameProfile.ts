import { api, hasEpochAccount } from './api'
import { getAccount, lookOwner } from '../state/accounts'
import { noteTexture } from './lookHint'

export type SkinSource = 'epoch' | 'mojang'

export interface GameProfile {
  uuid: string
  uuidDashed: string
  name: string
  model: string
  skinUrl: string | null
  capeUrl: string | null
  accountNick?: string | null
  publicSlug?: string | null
  nameConflict?: boolean
}




export function skinSource(): SkinSource {
  const a = getAccount()
  const licensed = !!a && a.kind === 'microsoft'
  const stored = localStorage.getItem('m-skin-source')
  if (stored === 'epoch') return stored
  if (stored === 'mojang') return licensed ? stored : 'epoch'
  return licensed ? 'mojang' : 'epoch'
}

export function setSkinSource(v: SkinSource) {
  localStorage.setItem('m-skin-source', v)
}

export type SkinTarget = 'both' | 'license' | 'epoch'

export function skinTarget(): SkinTarget {
  const stored = localStorage.getItem('m-skin-target')
  return stored === 'license' || stored === 'epoch' ? stored : 'both'
}

export function setSkinTarget(v: SkinTarget) {
  localStorage.setItem('m-skin-target', v)
}

export function epochSkinsActive(): boolean {
  return skinSource() === 'epoch' && hasEpochAccount()
}

export function gameProfile(): Promise<GameProfile> {
  return api<GameProfile>('/launcher/game-profile')
}

export interface AppliedTexture {
  skinUrl: string | null
  capeUrl: string | null
  model: string
}

const TEXTURE_ATTEMPTS = 3


export const LOOK_EVENT = 'm-look-changed'
export let lookVersion = 0

export let textureVersion = 0
export function bumpLook(texture = false): void {
  lookVersion = Date.now()
  if (texture) textureVersion = lookVersion
  window.dispatchEvent(new Event(LOOK_EVENT))
}
const who = () => lookOwner()

export const rememberTexture = (r: AppliedTexture): AppliedTexture => {
  noteTexture(r, who())
  bumpLook(true)
  return r
}

const texturePut = (p: Promise<AppliedTexture>): Promise<AppliedTexture> =>
  p.then((r) => rememberTexture(r))



const worthRetry = (e: unknown) => !/unauthorized|http 4\d\d/i.test(String(e))

export async function uploadTexture(
  type: 'skin',
  pngBase64: string | null,
  slim = false,
  name?: string,
): Promise<AppliedTexture> {
  let last: unknown
  for (let attempt = 1; attempt <= TEXTURE_ATTEMPTS; attempt++) {
    try {
      return await texturePut(
        api<AppliedTexture>('/launcher/game-texture', {
          method: 'POST',
          body: JSON.stringify({ type, pngBase64, slim, name }),
        }),
      )
    } catch (e) {
      last = e
      if (!worthRetry(e) || attempt === TEXTURE_ATTEMPTS) break
      await new Promise((r) => setTimeout(r, 800 * attempt))
    }
  }
  throw last
}

export async function uploadCape(pngBase64: string | null): Promise<AppliedTexture> {
  let last: unknown
  for (let attempt = 1; attempt <= TEXTURE_ATTEMPTS; attempt++) {
    try {
      return await texturePut(
        api<AppliedTexture>('/launcher/game-cape', {
          method: 'POST',
          body: JSON.stringify({ pngBase64 }),
        }),
      )
    } catch (e) {
      last = e
      if (!worthRetry(e) || attempt === TEXTURE_ATTEMPTS) break
      await new Promise((r) => setTimeout(r, 800 * attempt))
    }
  }
  throw last
}

export interface AccountCape {
  id: string
  name: string
  presetId: string | null
  source: 'preset' | 'custom'
  url: string
  width?: number
  height?: number
  active: boolean
  grantedAt: string | null
  expiresAt: string | null
}

export function loadAccountCapes(): Promise<{ items: AccountCape[] }> {
  return api<{ items: AccountCape[] }>('/launcher/capes')
}

export function applyAccountCape(id: string): Promise<AppliedTexture> {
  return texturePut(
    api<AppliedTexture>('/launcher/capes/' + encodeURIComponent(id) + '/apply', {
      method: 'POST',
    }),
  )
}

export interface WardrobeItem {
  id: string
  kind: 'skin'
  name: string
  url: string
  model: string
  source: string
  createdAt: string
}

export interface Wardrobe {
  items: WardrobeItem[]
  active: AppliedTexture
}

export function loadWardrobe(): Promise<Wardrobe> {
  return api<Wardrobe>('/launcher/wardrobe')
}

export function addToWardrobe(input: {
  kind: 'skin'
  name: string
  pngBase64: string
  slim?: boolean
  source?: string
}): Promise<WardrobeItem> {
  return api<WardrobeItem>('/launcher/wardrobe', { method: 'POST', body: JSON.stringify(input) })
}

export function applyWardrobeItem(id: string): Promise<AppliedTexture> {
  return texturePut(api<AppliedTexture>('/launcher/wardrobe/' + encodeURIComponent(id) + '/apply', { method: 'POST' }))
}

export function removeWardrobeItem(id: string): Promise<unknown> {
  return api('/launcher/wardrobe/' + encodeURIComponent(id), { method: 'DELETE' })
}

