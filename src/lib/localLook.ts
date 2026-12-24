




import { mcTextures, setLocalSkin } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'
import { t } from '../i18n'
import { hasEpochAccount } from './api'
import { loadWardrobe, uploadCape } from './gameProfile'
import { localCapeOf } from './localCape'
import { loadImg } from './skinArms'
import { textureSource } from './textureSource'
import { getAccount } from '../state/accounts'

const PNG_DATA_PREFIX = 'data:image/png;base64,'


export async function toPngBase64(url: string): Promise<string> {
  if (url.startsWith('data:')) return url.replace(/^data:image\/png;base64,/, '')
  
  
  
  const src = await textureSource(url)
  if (src.startsWith(PNG_DATA_PREFIX)) return src.slice(PNG_DATA_PREFIX.length)
  const img = await loadImg(url)
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error(t('canvas недоступен'))
  ctx.drawImage(img, 0, 0)
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
}

let written = ''
const markOf = (skin: string, cape: string | null | undefined, slim: boolean) => [skin, cape ?? '', slim ? 'slim' : 'classic'].join('|')


export function markLocalLook(skin: string, cape: string | null | undefined, slim: boolean) {
  written = markOf(skin, cape, slim)
}

export function forgetLocalLook() {
  written = ''
}


export async function syncLocalLook(skin: string | null, cape: string | null | undefined, slim: boolean): Promise<void> {
  if (!hasTauri() || !skin) return
  const mark = markOf(skin, cape, slim)
  if (written === mark) return
  const skinPng = await toPngBase64(skin)
  const capePng = cape ? await toPngBase64(cape) : null
  await setLocalSkin(skinPng, capePng, slim)
  written = mark
}


/**
 * Сборка запускается через Epoch Yggdrasil даже с активным Microsoft-аккаунтом.
 * Переносим выбранный в лаунчере плащ (локальный пресет или активный плащ
 * лицензии) в Epoch-аккаунт, иначе в игре будет старый плащ Epoch или его не будет.
 */
export async function syncEpochCapeFromMicrosoft(): Promise<void> {
  if (!hasTauri() || !hasEpochAccount()) return
  const acc = getAccount()
  if (!acc || acc.kind !== 'microsoft') return
  const override = localCapeOf(acc.id)
  const textures = override?.url ? null : await mcTextures(acc.uuid || acc.nick).catch(() => null)
  const capeUrl = override?.url || textures?.cape || ''
  if (!capeUrl) return
  const png = await toPngBase64(capeUrl)
  if (!png) return
  await uploadCape(png)
}

export async function syncLocalLookFromAccount(): Promise<void> {
  if (!hasTauri()) return
  const acc = getAccount()
  if (acc?.kind === 'microsoft') {
    const override = localCapeOf(acc.id)
    if (!override?.url) return
    const tex = await mcTextures(acc.uuid || acc.nick).catch(() => null)
    if (!tex?.skin) return
    await syncLocalLook(tex.skin, override.url, !!tex.slim)
    return
  }
  if (!hasEpochAccount()) return
  const w = await loadWardrobe()
  await syncLocalLook(w.active.skinUrl, w.active.capeUrl, w.active.model === 'slim')
}
