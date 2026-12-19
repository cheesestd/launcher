import { useEffect, useState } from 'react'
import { hasTauri } from '../ipc/tauri'
import { headAvatar, mcTextures } from '../ipc/commands'
import { SKINS_API } from './skinsApi'
import { getAccount, isEpochKind, lookOwner } from '../state/accounts'
import { LOOK_EVENT } from './gameProfile'
import { lookHint } from './lookHint'
import { loadImg } from './skinArms'
import { refreshGameNick, useGameNick } from '../state/gameNick'

const OFFLINE_NICK = 'MHF_Steve'

const mem = new Map<string, string>()
const inflight = new Map<string, Promise<string | null>>()
const RETRY_MS = 60_000
const failedAt = new Map<string, number>()


const HEAD_CELLS = 8
const HEAD_MAX = 512


export const headPx = (box: number): number =>
  Math.min(HEAD_MAX, Math.max(HEAD_CELLS, Math.round((box * 2) / HEAD_CELLS) * HEAD_CELLS))

const norm = (nick?: string): string => (nick || '').trim().toLowerCase()

const cacheKey = (nick: string, px: number): string => `${norm(nick)}@${px}`

export const headNick = (nick?: string, kind?: string): string =>
  kind === 'offline' || !norm(nick) ? OFFLINE_NICK : (nick as string).trim()

export const cachedHead = (nick?: string, kind?: string, px = headPx(32)): string | null =>
  mem.get(cacheKey(headNick(nick, kind), px)) || null

export function loadHead(nick?: string, kind?: string, px = headPx(32)): Promise<string | null> {
  const real = headNick(nick, kind)
  const key = cacheKey(real, px)
  const hit = mem.get(key)
  if (hit) return Promise.resolve(hit)
  const failed = failedAt.get(key)
  if (failed && Date.now() - failed < RETRY_MS) return Promise.resolve(null)
  const running = inflight.get(key)
  if (running) return running
  const task = (
    hasTauri()
      ? headAvatar(real, px)
      : Promise.resolve(SKINS_API + '/avatar/' + encodeURIComponent(real) + '/' + px)
  )
    .then((url) => {
      mem.set(key, url)
      return url
    })
    .catch(() => {
      failedAt.set(key, Date.now())
      return null
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, task)
  return task
}

export function warmHeads(nicks: (string | undefined)[]): void {
  for (const nick of nicks.slice(0, 60)) if (norm(nick)) void loadHead(nick)
}




const HEAD_TRIES = 3


const STEVE_ROWS = ['HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SWESSEWS', 'SSSNNSSS', 'SSMMMMSS', 'SSSSSSSS']
const STEVE_COLORS: Record<string, string> = { H: '#2f200d', S: '#b8866a', W: '#ffffff', E: '#4a3a86', N: '#8a5845', M: '#6a3a2a' }
let steveCache = ''
function steveFace(): string {
  if (steveCache) return steveCache
  let rects = ''
  STEVE_ROWS.forEach((row, y) =>
    [...row].forEach((c, x) => {
      rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + STEVE_COLORS[c] + '"/>'
    }),
  )
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">' + rects + '</svg>'
  steveCache = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return steveCache
}

export function useHead(nick?: string, size = 32, override?: string | null, kind?: string, uuid?: string): string {
  const px = headPx(size)
  const epoch = isEpochKind(kind || '')
  const ms = kind === 'microsoft'
  const profileSkin = useGameNick((s) => s.skinUrl)
  const [src, setSrc] = useState<string>(() =>
    epoch || ms ? steveFace() : override || cachedHead(nick, undefined, px) || steveFace(),
  )
  const [lookTick, setLookTick] = useState(0)

  useEffect(() => {
    if (!epoch && !ms) return
    const onLook = () => {
      setLookTick((v) => v + 1)
      if (epoch) void refreshGameNick()
    }
    window.addEventListener(LOOK_EVENT, onLook)
    return () => window.removeEventListener(LOOK_EVENT, onLook)
  }, [epoch, ms])

  useEffect(() => {
    if (epoch || ms) return
    if (override) {
      setSrc(override)
      return
    }
    const hit = cachedHead(nick, undefined, px)
    setSrc(hit || steveFace())
    if (hit) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = (left: number) => {
      void loadHead(nick, undefined, px).then((url) => {
        if (!alive) return
        if (url) {
          setSrc(url)
          return
        }
        if (left <= 1) return
        timer = setTimeout(() => attempt(left - 1), RETRY_MS + 250)
      })
    }
    attempt(HEAD_TRIES)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [nick, size, px, override, epoch, ms])

  useEffect(() => {
    if (!epoch && !ms) return
    let alive = true
    const fallback = () => {
      if (alive) setSrc(steveFace())
    }
    if (epoch) {
      // Epoch skin lives on our profile, not in Mojang/mc-heads. A fresh hint
      // wins right after equipping; it also expires into the server profile.
      const active = getAccount()
      const hinted =
        active && isEpochKind(active.kind)
          ? lookHint(lookOwner())?.texture?.skinUrl || ''
          : ''
      const skin = hinted || profileSkin || ''
      if (!skin) {
        setSrc(steveFace())
        return () => {
          alive = false
        }
      }
      const hit = skinHeadCache.get(skin)
      if (hit) {
        setSrc(hit)
        return () => {
          alive = false
        }
      }
      setSrc(steveFace())
      void loadSkinHead(skin)
        .then((url) => {
          if (alive) setSrc(url)
        })
        .catch(fallback)
      return () => {
        alive = false
      }
    }
    if (!hasTauri()) {
      void loadHead(nick, kind, px)
        .then((url) => {
          if (alive) setSrc(url || steveFace())
        })
        .catch(fallback)
      return () => {
        alive = false
      }
    }
    const query = uuid || nick || ''
    if (!query) {
      setSrc(steveFace())
      return () => {
        alive = false
      }
    }
    setSrc(steveFace())
    void mcTextures(query)
      .then((tex) => {
        if (!alive || !tex?.skin) return ''
        return loadSkinHead(tex.skin)
      })
      .then((url) => {
        if (alive) setSrc(url || steveFace())
      })
      .catch(fallback)
    return () => {
      alive = false
    }
  }, [epoch, ms, nick, kind, px, uuid, profileSkin, lookTick])

  return src
}

const skinHeadCache = new Map<string, string>()
const skinHeadTasks = new Map<string, Promise<string>>()

function faceFromSkin(img: HTMLImageElement): string {
  const scale = img.naturalWidth / 64 || 1
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unavailable')
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 64, 64)
  ctx.drawImage(img, 8 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 64, 64)
  if (img.naturalHeight >= 64 * scale) {
    ctx.drawImage(img, 40 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 64, 64)
  }
  return canvas.toDataURL('image/png')
}

function loadSkinHead(skinUrl: string): Promise<string> {
  const ready = skinHeadCache.get(skinUrl)
  if (ready) return Promise.resolve(ready)
  const running = skinHeadTasks.get(skinUrl)
  if (running) return running
  const task = loadImg(skinUrl)
    .then(faceFromSkin)
    .then((url) => {
      skinHeadCache.set(skinUrl, url)
      return url
    })
    .finally(() => skinHeadTasks.delete(skinUrl))
  skinHeadTasks.set(skinUrl, task)
  return task
}
