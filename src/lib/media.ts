import { useEffect } from 'react'
import { create } from 'zustand'
import { hasTauri } from '../ipc/tauri'
import { convertFileSrc, mediaFetch, mediaReady } from '../ipc/commands'
import { noted } from './noted'










export const mediaRemote = (): boolean => typeof __MEDIA_REMOTE__ !== 'undefined' && __MEDIA_REMOTE__

const viaCore = (): boolean => hasTauri() && mediaRemote()


export const MEDIA_WAIT = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

interface MediaState {
  
  urls: Record<string, string>
  
  tick: number
}

export const useMediaStore = create<MediaState>(() => ({ urls: {}, tick: 0 }))


const RETRY_MS = 60_000
const failedAt = new Map<string, number>()

const groupDone = new Set<string>()
const isGroup = (n: string) => n.endsWith('/') || n.startsWith('@')
const groupGot = new Map<string, boolean>()
const loading = new Map<string, Promise<void>>()
let primed: Promise<void> | null = null

function merge(paths: Record<string, string>) {
  const { urls, tick } = useMediaStore.getState()
  let next: Record<string, string> | null = null
  for (const [name, path] of Object.entries(paths)) {
    const url = convertFileSrc(path)
    if (urls[name] !== url) (next ??= { ...urls })[name] = url
  }
  if (next) useMediaStore.setState({ urls: next, tick: tick + 1 })
}


export function primeMedia(): Promise<void> {
  if (!viaCore()) return Promise.resolve()
  return (primed ??= mediaReady()
    .then(merge)
    .catch(() => {
      primed = null
    }))
}


export function mediaUrl(name: string): string | null {
  if (!viaCore()) return '/media/' + name
  return useMediaStore.getState().urls[name] ?? null
}



export function ensureMedia(names: string[]): Promise<void> {
  if (!viaCore()) return Promise.resolve()
  const now = Date.now()
  const urls = useMediaStore.getState().urls
  const todo = names.filter((n) => !(n in urls) && !groupDone.has(n) && !loading.has(n) && now - (failedAt.get(n) ?? 0) > RETRY_MS)
  if (todo.length) {
    const job = primeMedia()
      .then(() => {
        const have = useMediaStore.getState().urls
        const still = todo.filter((n) => isGroup(n) || !(n in have))
        return still.length
          ? mediaFetch(still).then((paths) => {
              merge(paths)
              for (const n of still) if (n.startsWith('@')) groupGot.set(n, Object.keys(paths).length > 0)
            })
          : undefined
      })
      .catch(noted('media'))
      .then(() => {
        const have = useMediaStore.getState().urls
        for (const n of todo) {
          loading.delete(n)
          if (isGroup(n)) {
            
            const got = n.startsWith('@') ? groupGot.get(n) : Object.keys(have).some((k) => k.startsWith(n))
            if (got) groupDone.add(n)
            else failedAt.set(n, Date.now())
          } else if (!(n in have)) failedAt.set(n, Date.now())
        }
      })
    for (const n of todo) loading.set(n, job)
  }
  return Promise.all(names.map((n) => loading.get(n)).filter((p): p is Promise<void> => !!p)).then(() => undefined)
}

export const useMediaTick = (): number => useMediaStore((s) => s.tick)




export function askUntilHave(ask: () => Promise<void>, have: () => boolean, delay = RETRY_MS + 500): () => void {
  let alive = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const round = () => {
    void ask().then(() => {
      if (alive && !have()) timer = setTimeout(round, delay)
    })
  }
  round()
  return () => {
    alive = false
    clearTimeout(timer)
  }
}



export function useMedia(name: string | null): string | null {
  const url = useMediaStore((s) => (name ? (viaCore() ? s.urls[name] : '/media/' + name) ?? null : null))
  useEffect(() => {
    if (!name || url) return
    return askUntilHave(
      () => ensureMedia([name]),
      () => name in useMediaStore.getState().urls,
    )
  }, [name, url])
  return url
}


export function useMediaGroup(prefix: string | null) {
  useMediaTick()
  useEffect(() => {
    if (!prefix) return
    return askUntilHave(
      () => ensureMedia([prefix]),
      () => groupDone.has(prefix),
    )
  }, [prefix])
}


export function resetMediaForTests(): void {
  failedAt.clear()
  groupDone.clear()
  groupGot.clear()
  loading.clear()
  primed = null
  useMediaStore.setState({ urls: {}, tick: 0 })
}
