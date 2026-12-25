




import { mcTextures, setLocalSkin } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'
import { t } from '../i18n'
import { hasEpochAccount } from './api'
import { loadWardrobe, uploadCape, uploadTexture } from './gameProfile'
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
 * Если в Epoch-аккаунте ещё нет скина, переносим скин из Microsoft (вместе с
 * выбранным плащом), чтобы новый игрок не остался со стандартным Стивом.
 * Уже загруженный вручную скин Epoch не перезаписываем.
 */
export async function syncEpochLookFromMicrosoft(): Promise<void> {
  if (!hasTauri() || !hasEpochAccount()) return
  const acc = getAccount()
  if (!acc || acc.kind !== 'microsoft') return
  const override = localCapeOf(acc.id)
  const [textures, wardrobe] = await Promise.all([
    mcTextures(acc.uuid || acc.nick).catch(() => null),
    loadWardrobe().catch(() => null),
  ])
  const jobs: Promise<unknown>[] = []
  if (wardrobe && !wardrobe.active.skinUrl && textures?.skin) {
    const slim = !!textures.slim
    jobs.push(
      toPngBase64(textures.skin).then((png) => (png ? uploadTexture('skin', png, slim) : undefined)),
    )
  }
  const capeUrl = override?.url || textures?.cape || ''
  if (capeUrl) {
    jobs.push(toPngBase64(capeUrl).then((png) => (png ? uploadCape(png) : undefined)))
  }
  await Promise.allSettled(jobs)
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
