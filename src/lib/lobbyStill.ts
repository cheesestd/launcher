import { getAccount, lookOwner } from '../state/accounts'
import { idbDel, idbGet, idbSet } from './idbCache'
import { lobbyFigureBox } from './lobbyFrame'




const KEY = 'lobby-still:v2:'

const OLD_KEYS = ['lobby-still:v1:']
const swept = new Set<string>()
const MAX_AGE_MS = 30 * 86_400_000

const MIN_SCALE = 0.6
const MAX_SCALE = 1.6


export interface StageGeom {
  w: number
  h: number
  top: number
  scene: number
}

export interface LobbyStill extends StageGeom {
  
  look: string
  blob: Blob
}


export function stageGeom(el: HTMLElement): StageGeom {
  const h = el.clientHeight
  return { w: el.clientWidth, h, top: el.offsetTop, scene: (el.offsetParent as HTMLElement | null)?.clientHeight || h }
}

export interface StillPlace {
  left: number
  top: number
  width: number
  height: number
}


export function stillPlacement(was: StageGeom, now: StageGeom): StillPlace | null {
  const a = lobbyFigureBox(was.h, was.top, was.scene)
  const b = lobbyFigureBox(now.h, now.top, now.scene)
  if (a.tall <= 0 || b.tall <= 0) return null
  const scale = b.tall / a.tall
  if (scale < MIN_SCALE || scale > MAX_SCALE) return null
  return { left: now.w / 2 - (was.w / 2) * scale, top: b.feet - a.feet * scale, width: was.w * scale, height: was.h * scale }
}

const ownerOf = () => lookOwner() || 'guest'

export async function readLobbyStill(): Promise<LobbyStill | null> {
  const owner = ownerOf()
  if (!swept.has(owner)) {
    swept.add(owner)
    
    for (const old of OLD_KEYS) void idbDel(old + (getAccount()?.id || 'guest'))
  }
  try {
    const row = await idbGet<LobbyStill>(KEY + owner)
    if (!row || Date.now() - row.at > MAX_AGE_MS) return null
    const v = row.value
    return v && v.blob instanceof Blob && v.w > 0 && v.h > 0 && v.scene > 0 ? v : null
  } catch {
    return null
  }
}


const keepBlob = (blob: Blob | null, key: string, look: string, stage: StageGeom): Promise<boolean> =>
  !blob || blob.size <= 2000
    ? Promise.resolve(false)
    : idbSet<LobbyStill>(key, { ...stage, look, blob }).then(
        () => true,
        () => false,
      )


export function saveLobbyStill(canvas: HTMLCanvasElement, look: string, stage: StageGeom): Promise<boolean> {
  if (stage.w < 50 || stage.h < 50) return Promise.resolve(false)
  
  const key = KEY + ownerOf()
  if (typeof createImageBitmap === 'function') {
    try {
      const shot = createImageBitmap(canvas)
      return shot
        .then((bitmap) => import('./shotEncode').then((m) => m.encodeBitmap(bitmap)))
        .then((blob) => keepBlob(blob, key, look, stage))
        .catch((e: unknown) => {
          console.warn('[lobby-still] the still frame was not saved', e)
          return false
        })
    } catch {
      
    }
  }
  return new Promise((done) => {
    try {
      canvas.toBlob((blob) => void keepBlob(blob, key, look, stage).then(done), 'image/webp', 0.9)
    } catch (e) {
      console.warn('[lobby-still] the still frame was not saved', e)
      done(false)
    }
  })
}


export const STILL_LOOK_EVENT = 'm-look-changed'


export function dropLobbyStill(): Promise<void> {
  return idbDel(KEY + ownerOf()).catch(() => {})
}

if (typeof window !== 'undefined') window.addEventListener(STILL_LOOK_EVENT, () => void dropLobbyStill())
