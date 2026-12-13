

import { hasTauri } from '../ipc/tauri'
import { epochApi, openUrl, type ApiMarket } from '../ipc/commands'
import { getLocale, getMarket } from '../i18n'
import { hasEpochSession } from './secure'
import { webviewTimeZone } from './timeZone'
import { apiGate, backoffError, isPolledRoute } from './net/backoff'




const DEV_LOCAL =
  import.meta.env.DEV && typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)


const API_OVERRIDE = import.meta.env.DEV ? localStorage.getItem('m-api') : null
export const LAUNCHER_API = API_OVERRIDE || (DEV_LOCAL ? '/papi/v2' : 'https://api.cheesestd.xyz/v2')



export const MODRINTH_API = LAUNCHER_API + '/launcher/mr'

const SHARED_PREFIXES = [MODRINTH_API + '/', LAUNCHER_API + '/launcher/cf/']



export async function sharedFetch(url: string, init?: RequestInit): Promise<Response> {
  if (!hasTauri() || !SHARED_PREFIXES.some((p) => url.startsWith(p))) return fetch(url, init)
  try {
    const body = await epochApi(url.slice(LAUNCHER_API.length), 'GET')
    return new Response(JSON.stringify(body ?? null), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    const status = /^http (\d{3})$/.exec(String(e))
    return new Response(JSON.stringify({ error: String(e) }), { status: status ? Number(status[1]) : 502 })
  }
}

const MIRRORED_ASSET_HOSTS = [
  'cdn.modrinth.com',
  'edge.forgecdn.net',
  'mediafilez.forgecdn.net',
  'media.forgecdn.net',
]


export function mirrorAsset(url: string | undefined | null): string | undefined {
  if (!url) return undefined
  let host = ''
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return url
    host = parsed.hostname.toLowerCase()
  } catch {
    return url
  }
  if (!MIRRORED_ASSET_HOSTS.includes(host)) return url
  return LAUNCHER_API + '/launcher/dl?url=' + encodeURIComponent(url)
}

export const SUPPORT_URL = 'https://t.me/siiam96'



export function apiHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json', ...langHeaders() }
}

export function langHeaders(): Record<string, string> {
  const lang = getLocale()
  const tz = webviewTimeZone()
  return { 'Accept-Language': lang, 'X-Lang': lang, ...(tz ? { 'X-Tz': tz } : {}) }
}



export function marketFor(pathname: string): ApiMarket | undefined {
  if (!pathname.startsWith('/rating/')) return undefined
  return getMarket() === 'INTL' ? 'EN' : undefined
}

export function hasEpochAccount(): boolean {
  return hasEpochSession()
}


export const SESSION_EXPIRED_EVENT = 'epoch-session-expired'


export const isUnauthorized = (e: unknown): boolean => /^(error:\s*)?unauthorized$/i.test(String(e).trim())

export async function api<T = any>(pathname: string, opts?: RequestInit): Promise<T> {
  const method = ((opts && opts.method) || 'GET').toUpperCase()
  if (!isPolledRoute(pathname, method)) {
    const r = await apiOnce<T>(pathname, opts)
    apiGate.ok(pathname)
    return r
  }
  
  const wait = apiGate.wait(pathname)
  if (wait > 0) throw backoffError(wait)
  try {
    const r = await apiOnce<T>(pathname, opts)
    apiGate.ok(pathname)
    return r
  } catch (e) {
    apiGate.fail(pathname, e, Date.now(), method)
    throw e
  }
}

async function apiOnce<T = any>(pathname: string, opts?: RequestInit): Promise<T> {
  if (hasTauri()) {
    let body: unknown
    if (opts && typeof opts.body === 'string') {
      try {
        body = JSON.parse(opts.body)
      } catch {
        body = undefined
      }
    }
    try {
      const method = ((opts && opts.method) || 'GET').toUpperCase()
      const market = marketFor(pathname)
      const lang = getLocale()
      const run = () => epochApi<T>(pathname, method, body, market, lang, webviewTimeZone() ?? undefined)
      
      return await (method === 'GET' ? sharedGet(pathname, (market ?? '') + '|' + (lang ?? ''), run, false) : run())
    } catch (e) {
      if (isUnauthorized(e)) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
      throw e
    }
  }
  const market = marketFor(pathname)
  const lang = getLocale()
  const run = async (): Promise<T> => {
    const r = await fetch(LAUNCHER_API + pathname, {
      ...opts,
      headers: {
        ...apiHeaders(),
        ...(market ? { 'X-Market': market } : {}),
        ...((opts && (opts.headers as Record<string, string>)) || {}),
      },
    })
    if (!r.ok) {
      const wait = r.headers.get('Retry-After')
      throw new Error('http ' + r.status + (wait && (r.status === 429 || r.status === 503) && /^\d{1,6}$/.test(wait) ? '; Retry-After: ' + wait : ''))
    }
    return r.json()
  }
  return !opts || !opts.method || opts.method.toUpperCase() === 'GET'
    ? opts && opts.headers
      ? hedged(run)
      : sharedGet(pathname, (market ?? '') + '|' + (lang ?? ''), run)
    : run()
}

const SHARED_GET = /^\/(?:hosting|vds)\//
const inflightGets = new Map<string, Promise<unknown>>()
let sessionEpoch = 0


export function forgetSharedGets(): void {
  sessionEpoch++
  inflightGets.clear()
}

const sharedRoute = (pathname: string): boolean => SHARED_GET.test(pathname) || isPolledRoute(pathname, 'GET')


const ownCopy = <T,>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T))


export function sharedGet<T>(pathname: string, variant: string, run: () => Promise<T>, hedge = true): Promise<T> {
  const send = () => (hedge ? hedged(run) : run())
  if (!sharedRoute(pathname)) return send()
  const key = sessionEpoch + '|' + variant + '|' + pathname
  const live = inflightGets.get(key)
  if (live) return (live as Promise<T>).then(ownCopy)
  const p = send().finally(() => inflightGets.delete(key))
  inflightGets.set(key, p)
  return p
}


export const HEDGE_AFTER_MS = 6_000


export function hedged<T>(run: () => Promise<T>, afterMs = HEDGE_AFTER_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false
    let pending = 0
    let timer = 0
    const start = () => {
      pending++
      run().then(
        (v) => {
          if (done) return
          done = true
          clearTimeout(timer)
          resolve(v)
        },
        (e) => {
          pending--
          if (done || pending > 0) return
          done = true
          clearTimeout(timer)
          reject(e)
        },
      )
    }
    timer = setTimeout(() => {
      if (!done) start()
    }, afterMs) as unknown as number
    start()
  })
}

export function openExt(u: string) {
  if (/epoch/i.test(u)) return
  if (hasTauri()) openUrl(u)
  else window.open(u, '_blank')
}
