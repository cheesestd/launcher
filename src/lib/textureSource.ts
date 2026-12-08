import { fetchTexture } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'





const resolved = new Map<string, Promise<string>>()

const isRemote = (url: string) => /^https?:/i.test(url)

export function textureSource(url: string): Promise<string> {
  if (!url || !isRemote(url) || !hasTauri()) return Promise.resolve(url)
  const hit = resolved.get(url)
  if (hit) return hit
  const task = fetchTexture(url).catch(() => {
    resolved.delete(url)
    return url
  })
  resolved.set(url, task)
  return task
}

export function forgetTextureSource(url: string) {
  resolved.delete(url)
}
