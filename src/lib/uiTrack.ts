

import { track, telemetryEnabled } from './telemetry'
import { CLICKABLE, describeClick } from './uiClick'
import type { TrackNode } from './uiClick'



export type LaunchSource =
  | 'lobby_play'
  | 'hub_card'
  | 'foryou'
  | 'catalog'
  | 'mode'
  | 'server_search'
  | 'recommend'
  | 'today'
  | 'my_servers'
  | 'friend'
  | 'pack_page'
  | 'deeplink'
  | 'other'


const DEDUPE_MS = 400


const SOURCE_TTL_MS = 20_000


const SESSION_CAP = 3000





interface Intent {
  src: string
  id?: string
  kind?: string
  mode?: string
  at: number
}

let lastIntent: Intent | null = null
const ORIGIN_KEY = 'm-lobby-origin'

export function noteIntent(src: string, extra?: { id?: string; kind?: string; mode?: string }) {
  lastIntent = { src, ...extra, at: Date.now() }
}


export function actionSource(fallback: LaunchSource | string = 'other'): { source: string; mode?: string; srcId?: string } {
  const it = lastIntent
  if (it && Date.now() - it.at <= SOURCE_TTL_MS) {
    const out: { source: string; mode?: string; srcId?: string } = { source: it.src }
    if (it.mode) out.mode = it.mode
    if (it.id) out.srcId = it.id
    return out
  }
  return { source: fallback }
}


export function rememberLobbyOrigin() {
  const it = lastIntent
  const origin = it && Date.now() - it.at <= SOURCE_TTL_MS ? { src: it.src, mode: it.mode, id: it.id } : { src: 'other' }
  try {
    localStorage.setItem(ORIGIN_KEY, JSON.stringify(origin))
  } catch {}
}

export function lobbyOrigin(): { src: string; mode?: string; id?: string } | null {
  try {
    const raw = localStorage.getItem(ORIGIN_KEY)
    return raw ? (JSON.parse(raw) as { src: string; mode?: string; id?: string }) : null
  } catch {
    return null
  }
}


export function launchAttribution(fallback: LaunchSource = 'other'): Record<string, string> {
  const a = actionSource(fallback)
  const out: Record<string, string> = { source: a.source }
  if (a.mode) out.mode = a.mode
  if (a.srcId) out.srcId = a.srcId.slice(0, 64)
  if (a.source === 'lobby_play') {
    const o = lobbyOrigin()
    if (o?.src) out.origin = o.src
    if (o?.mode && !out.mode) out.mode = o.mode
  }
  return out
}





const seenImpressions = new Set<string>()

export function trackImpression(section: string, ids: (string | null | undefined)[], screen?: string) {
  if (!telemetryEnabled()) return
  const list = ids.filter((x): x is string => !!x).map((x) => x.slice(0, 48))
  if (!list.length) return
  let joined = ''
  for (const id of list) {
    const next = joined ? joined + ',' + id : id
    if (next.length > 118) break
    joined = next
  }
  const key = section + '|' + joined
  if (seenImpressions.has(key)) return
  seenImpressions.add(key)
  track('impression', { section: section.slice(0, 32), screen: (screen || currentScreen()).slice(0, 24), ids: joined, n: list.length })
}



let screenOf: () => string = () => 'unknown'
const currentScreen = () => {
  try {
    return screenOf()
  } catch {
    return 'unknown'
  }
}

let lastEl: unknown = null
let lastAt = 0
let sent = 0

function onClick(e: MouseEvent) {
  if (!telemetryEnabled()) return
  if (e.button !== 0) return
  const t = e.target as unknown as TrackNode | null
  if (!t || typeof (t as TrackNode).closest !== 'function') return
  const info = describeClick(t, currentScreen())
  if (!info) return
  const el = t.closest(CLICKABLE)
  const now = performance.now()
  if (el === lastEl && now - lastAt < DEDUPE_MS) return
  lastEl = el
  lastAt = now
  if (info.src) noteIntent(info.src, { id: info.id, kind: info.kind, mode: info.mode })
  if (sent >= SESSION_CAP) return
  sent += 1
  const data: Record<string, string | number> = { screen: info.screen, el: info.el }
  if (info.section) data.section = info.section
  if (info.id) data.id = info.id
  if (info.kind) data.kind = info.kind
  if (info.pos !== undefined) data.pos = info.pos
  if (info.src) data.src = info.src
  if (info.mode) data.mode = info.mode
  if (info.badge) data.badge = info.badge
  track('ui_click', data)
}

const INIT_FLAG = '__epochUiTrackInit'


export function initUiTracking(getScreen: () => string, subscribeScreen?: (cb: (s: string, prev: string) => void) => () => void) {
  screenOf = getScreen
  const w = window as unknown as Record<string, boolean>
  if (w[INIT_FLAG]) return
  w[INIT_FLAG] = true
  
  document.addEventListener('click', onClick, true)
  const unsub = subscribeScreen?.((s, prev) => {
    if (s !== prev) track('screen_view', { screen: s, from: prev })
  })
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      document.removeEventListener('click', onClick, true)
      unsub?.()
      w[INIT_FLAG] = false
    })
  }
}
