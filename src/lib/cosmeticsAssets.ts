import { cosmeticsAsset } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'

const urls = new Map<string, string>()
const json = new Map<string, unknown>()
const pending = new Map<string, Promise<string | null>>()

function bytesOf(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function cosmeticAssetUrl(assetId: string | null | undefined): Promise<string | null> {
  if (!assetId) return Promise.resolve(null)
  const ready = urls.get(assetId)
  if (ready) return Promise.resolve(ready)
  const live = pending.get(assetId)
  if (live) return live
  if (!hasTauri()) return Promise.resolve(null)

  const task = cosmeticsAsset(assetId)
    .then((payload) => {
      const bytes = bytesOf(payload.base64)
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      const url = URL.createObjectURL(new Blob([buffer], { type: payload.mime }))
      urls.set(assetId, url)
      return url
    })
    .catch(() => null)
    .finally(() => pending.delete(assetId))
  pending.set(assetId, task)
  return task
}

export async function cosmeticAssetJson<T>(assetId: string | null | undefined): Promise<T | null> {
  if (!assetId) return null
  if (json.has(assetId)) return json.get(assetId) as T
  if (!hasTauri()) return null
  try {
    const payload = await cosmeticsAsset(assetId)
    const parsed = JSON.parse(new TextDecoder().decode(bytesOf(payload.base64))) as T
    json.set(assetId, parsed)
    return parsed
  } catch {
    return null
  }
}

export function clearCosmeticAssets(): void {
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
  json.clear()
  pending.clear()
}
