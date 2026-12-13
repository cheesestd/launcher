                                                        
  
                                                                               
                                                                            
                                                             

import { t } from '../i18n'

export const OUTFITS_LIMIT = 12
export const OUTFIT_NAME_MAX = 24

export interface WornCosmetic {
  id: string
  slot: string
  variant?: string
}

export interface OutfitSkin {
  url: string
  slim: boolean
}

export interface Outfit {
  id: string
  name: string
  skin: OutfitSkin
  cosmetics: WornCosmetic[]
}

export type Look = Omit<Outfit, 'id' | 'name'>

export const WARDROBE_EVENT = 'epoch-wardrobe-changed'

const outfitsKey = (accountId: string) => 'epoch-outfits:' + (accountId || 'guest')
const wornKey = (accountId: string) => 'epoch-worn:' + (accountId || 'guest')

const isStr = (value: unknown): value is string => typeof value === 'string'

export function parseOutfits(raw: unknown): Outfit[] {
  if (!Array.isArray(raw)) return []
  const out: Outfit[] = []
  for (const value of raw) {
    if (!value || typeof value !== 'object') continue
    const { id, name, skin, cosmetics } = value as Record<string, unknown>
    if (!isStr(id) || !isStr(name) || !skin || typeof skin !== 'object') continue
    const source = skin as Record<string, unknown>
    if (!isStr(source.url) || !source.url) continue
    out.push({
      id,
      name: name.slice(0, OUTFIT_NAME_MAX),
      skin: { url: source.url, slim: source.slim === true },
      cosmetics: Array.isArray(cosmetics)
        ? cosmetics
            .filter((c): c is WornCosmetic => !!c && isStr(c.id) && isStr(c.slot) && c.slot !== 'EMOTE' && c.slot !== 'CAPE')
            .map((c) => ({ id: c.id, slot: c.slot, variant: isStr(c.variant) ? c.variant : undefined }))
        : [],
    })
    if (out.length >= OUTFITS_LIMIT) break
  }
  return out
}

export function loadOutfits(accountId: string): Outfit[] {
  try {
    return parseOutfits(JSON.parse(localStorage.getItem(outfitsKey(accountId)) || 'null'))
  } catch {
    return []
  }
}

export function saveOutfits(accountId: string, list: Outfit[]): void {
  try {
    localStorage.setItem(outfitsKey(accountId), JSON.stringify(list))
  } catch {
                                                                          
  }
}

export function parseWorn(raw: unknown): WornCosmetic[] {
  if (!Array.isArray(raw)) return []
  const out: WornCosmetic[] = []
  const slots = new Set<string>()
  for (const value of raw) {
    if (!value || typeof value !== 'object') continue
    const { id, slot, variant } = value as Record<string, unknown>
    if (!isStr(id) || !isStr(slot) || slot === 'EMOTE' || slot === 'CAPE' || slots.has(slot)) continue
    slots.add(slot)
    out.push({ id, slot, variant: isStr(variant) ? variant : undefined })
  }
  return out
}

export function loadWorn(accountId: string): WornCosmetic[] {
  try {
    return parseWorn(JSON.parse(localStorage.getItem(wornKey(accountId)) || 'null'))
  } catch {
    return []
  }
}

export function saveWorn(accountId: string, list: WornCosmetic[]): void {
  try {
    localStorage.setItem(wornKey(accountId), JSON.stringify(list))
  } catch {
                                                                                
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(WARDROBE_EVENT))
}

export function nextOutfitName(list: Outfit[]): string {
  const taken = new Set(list.map((o) => o.name))
  let n = list.length + 1
  for (let i = 1; i <= list.length + 1; i++) {
    if (!taken.has(t('Образ {n}', { n: i }))) {
      n = i
      break
    }
  }
  return t('Образ {n}', { n })
}

export function addOutfit(list: Outfit[], look: Look, id: string = makeId()): Outfit[] {
  if (list.length >= OUTFITS_LIMIT) return list
  return list.concat({
    id,
    name: nextOutfitName(list),
    skin: { ...look.skin },
    cosmetics: look.cosmetics.map((c) => ({ ...c })),
  })
}

export function renameOutfit(list: Outfit[], id: string, name: string): Outfit[] {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, OUTFIT_NAME_MAX)
  if (!clean) return list
  return list.map((o) => (o.id === id ? { ...o, name: clean } : o))
}

export function removeOutfit(list: Outfit[], id: string): Outfit[] {
  return list.filter((o) => o.id !== id)
}

export function sameLook(a: Look, b: Look): boolean {
  if (a.skin.url !== b.skin.url || a.skin.slim !== b.skin.slim) return false
  if (a.cosmetics.length !== b.cosmetics.length) return false
  const mark = (c: WornCosmetic) => c.slot + '|' + c.id + '|' + (c.variant ?? '')
  const mine = new Set(a.cosmetics.map(mark))
  return b.cosmetics.every((c) => mine.has(mark(c)))
}

export function isWorn(list: WornCosmetic[], id: string): boolean {
  return list.some((c) => c.id === id)
}

function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}
