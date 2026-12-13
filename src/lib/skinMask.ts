                                                                               
  
                                                                         
                                                                               
                                                                               

import { cutSkin, type Pixels } from './cosmeticCover'
import { loadImg } from './skinArms'

const cache = new Map<string, Promise<string>>()

export function maskedSkinUrl(textureUrl: string, masks: readonly string[], slim: boolean): Promise<string> {
  if (!masks.length) return Promise.resolve(textureUrl)
  const key = textureUrl + '|' + (slim ? 'slim' : 'classic') + '|' + masks.join(',')
  const hit = cache.get(key)
  if (hit) return hit
  const task = cut(textureUrl, masks, slim).catch(() => textureUrl)
  cache.set(key, task)
  return task
}

function pixels(image: HTMLImageElement): Pixels {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || image.width
  canvas.height = image.naturalHeight || image.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas недоступен')
  ctx.drawImage(image, 0, 0)
  return {
    data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    width: canvas.width,
    height: canvas.height,
  }
}

async function cut(textureUrl: string, masks: readonly string[], slim: boolean): Promise<string> {
  const skinImage = await loadImg(textureUrl)
  const skin = pixels(skinImage)
  const covers: Pixels[] = []
  for (const url of masks) {
    try {
      covers.push(pixels(await loadImg(url)))
    } catch {
                                                                 
    }
  }
  if (!covers.length || !cutSkin(skin, covers, slim)) return textureUrl

  const canvas = document.createElement('canvas')
  canvas.width = skin.width
  canvas.height = skin.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return textureUrl
  const out = ctx.createImageData(skin.width, skin.height)
  out.data.set(skin.data)
  ctx.putImageData(out, 0, 0)
  return canvas.toDataURL('image/png')
}
