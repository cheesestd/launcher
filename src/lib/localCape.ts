const KEY = 'm-ms-local-cape:'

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
    if (!url.startsWith('/capes/')) return null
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
    if (!cape.url.startsWith('/capes/')) return
    localStorage.setItem(KEY + accountId, JSON.stringify({ url: cape.url, name: cape.name }))
  } catch {}
}
