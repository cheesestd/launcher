import { CAPE_PRESETS, OPEN_CAPE_IDS } from './capePresets'

const KEY = 'm-ms-local-cape:'
const OPEN_URLS = new Set(CAPE_PRESETS.filter((preset) => OPEN_CAPE_IDS.has(preset.id)).map((preset) => preset.url))

export interface LocalCape {
  url: string
  name?: string
}

export function localCapeOf(accountId: string): LocalCape | null {
  if (!accountId) return null
  try {
    const raw = localStorage.getItem(KEY + accountId)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const row = parsed as Record<string, unknown>
    const url = typeof row.url === 'string' ? row.url : ''
    if (!OPEN_URLS.has(url)) {
      localStorage.removeItem(KEY + accountId)
      return null
    }
    const name = typeof row.name === 'string' ? row.name : undefined
    return { url, name }
  } catch {
    return null
  }
}

export function setLocalCape(accountId: string, cape: LocalCape | null): void {
  if (!accountId) return
  try {
    if (!cape) {
      localStorage.removeItem(KEY + accountId)
      return
    }
    if (!OPEN_URLS.has(cape.url)) return
    localStorage.setItem(KEY + accountId, JSON.stringify({ url: cape.url, name: cape.name }))
  } catch {}
}
