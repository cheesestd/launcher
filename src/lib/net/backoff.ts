



export const BACKOFF_BASE_MS = 3_000
export const BACKOFF_CAP_MS = 120_000

export const RETRY_AFTER_MAX_MS = 300_000

export const RETRY_AFTER_SPREAD = 0.2

export const RARE_AFTER_MS = 5 * 60_000
export const RARE_FLOOR_MS = 2 * 60_000
export const RARE_CAP_MS = 10 * 60_000

export const RECOVERY_SPREAD_MS = 30_000

export interface BackoffOptions {
  
  baseMs?: number
  capMs?: number
  
  retryAfterMs?: number | null
  
  troubleForMs?: number
  random?: () => number
}


export function backoffDelayMs(failures: number, opts: BackoffOptions = {}): number {
  const random = opts.random ?? Math.random
  const n = Math.max(1, Math.floor(failures) || 1)
  const rare = (opts.troubleForMs ?? 0) >= RARE_AFTER_MS
  const base = Math.max(1, opts.baseMs ?? BACKOFF_BASE_MS)
  const floor = rare ? Math.max(base, RARE_FLOOR_MS) : base
  const cap = Math.max(opts.capMs ?? BACKOFF_CAP_MS, 2 * floor, rare ? RARE_CAP_MS : 0)
  const ceiling = rare ? cap : Math.min(cap, floor * 2 ** Math.min(n, 30))
  const jittered = floor + random() * (ceiling - floor)
  const asked = Math.min(RETRY_AFTER_MAX_MS, Math.max(0, opts.retryAfterMs ?? 0))
  const server = asked > 0 ? asked * (1 + RETRY_AFTER_SPREAD * random()) : 0
  return Math.round(Math.max(jittered, server))
}

const RETRY_AFTER = /;\s*Retry-After:\s*(\d{1,6})/i


export function retryAfterFrom(err: unknown): number | null {
  const m = RETRY_AFTER.exec(err instanceof Error ? err.message : String(err))
  if (!m) return null
  const sec = Number(m[1])
  return Number.isFinite(sec) ? Math.min(RETRY_AFTER_MAX_MS, sec * 1000) : null
}

const errorText = (err: unknown): string =>
  (err instanceof Error ? err.message : String(err)).replace(/^error:\s*/i, '').trim()

const STATUS = /^http (\d{3})\b\s*:?\s*/i
const RETRY_AFTER_TAIL = /;\s*Retry-After:\s*\d{1,6}\s*$/i


export function isServerTrouble(err: unknown): boolean {
  const text = errorText(err)
  if (/^unauthorized$/i.test(text)) return false
  if (/refresh-unavailable/i.test(text)) return true
  const status = STATUS.exec(text)
  
  if (!status) return true
  const code = Number(status[1])
  if (code >= 500 || code === 429 || code === 408) return true
  return code === 403 && !text.slice(status[0].length).replace(RETRY_AFTER_TAIL, '').trim()
}

const NETWORK = /нет связи|error sending request|connection (?:refused|reset|closed|aborted)|timed out|deadline has elapsed|failed to fetch|networkerror|load failed/i
const NO_ROUTE = /dns|failed to lookup|resolve|os error (?:10050|10051|10065|11001|11004)|network is unreachable|no route to host|failed to fetch|networkerror|load failed/i

export function isNoInternet(err: unknown): boolean {
  const text = errorText(err)
  return NETWORK.test(text) && NO_ROUTE.test(text)
}

const BACKOFF_TEXT = /^backoff: retry in \d+s$/i

export const backoffError = (waitMs: number): Error => new Error('backoff: retry in ' + Math.ceil(waitMs / 1000) + 's')

export const isBackoffError = (err: unknown): boolean => BACKOFF_TEXT.test(errorText(err))

export interface Backoff {
  
  fail: (err?: unknown) => number
  
  ok: () => void
  failures: () => number
}

export function createBackoff(opts: Omit<BackoffOptions, 'retryAfterMs' | 'troubleForMs'> = {}): Backoff {
  let failures = 0
  return {
    fail: (err) => {
      failures++
      return backoffDelayMs(failures, { ...opts, retryAfterMs: retryAfterFrom(err) })
    },
    ok: () => {
      failures = 0
    },
    failures: () => failures,
  }
}

interface BackgroundRoute {
  method: 'GET' | 'POST'
  path: RegExp
  
  everyMs: number
}

const exact = (path: string) => new RegExp('^' + path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')
const route = (method: BackgroundRoute['method'], path: string | RegExp, everyMs: number): BackgroundRoute => ({
  method,
  path: typeof path === 'string' ? exact(path) : path,
  everyMs,
})


const BACKGROUND_ROUTES: readonly BackgroundRoute[] = [
  route('POST', '/friends/presence/heartbeat', 45_000),
  route('POST', '/launcher/heartbeat', 40_000),
  route('POST', '/launcher/telemetry', 300_000),
  route('GET', '/realtime/token', 60_000),
]

const routeKey = (pathname: string): string => pathname.split('?')[0]!


function backgroundRoute(pathname: string, method?: string): BackgroundRoute | undefined {
  const path = routeKey(pathname)
  const verb = method?.toUpperCase()
  return BACKGROUND_ROUTES.find((r) => (!verb || r.method === verb) && r.path.test(path))
}

export const isPolledRoute = (pathname: string, method?: string): boolean => !!backgroundRoute(pathname, method)

export type Outage = 'offline' | 'down'


export const OUTAGE_AFTER_FAILURES = 2

export interface Gate {
  
  wait: (pathname: string, now?: number) => number
  fail: (pathname: string, err: unknown, now?: number, method?: string) => void
  ok: (pathname: string, now?: number) => void
  outage: () => Outage | null
  
  troubleForMs: (now?: number) => number
  subscribe: (listener: () => void) => () => void
}


export function createGate(random: () => number = () => Math.random()): Gate {
  const state = new Map<string, { until: number; failures: number }>()
  const listeners = new Set<() => void>()
  let failuresInRow = 0
  let troubleSince: number | null = null
  let lastKind: Outage | null = null
  let shown: Outage | null = null
  const publish = () => {
    const next = failuresInRow >= OUTAGE_AFTER_FAILURES ? lastKind : null
    if (next === shown) return
    shown = next
    for (const listener of [...listeners]) listener()
  }
  const troubleFor = (now: number) => (troubleSince === null ? 0 : Math.max(0, now - troubleSince))
  return {
    wait: (pathname, now = Date.now()) => {
      const s = state.get(routeKey(pathname))
      return s && s.until > now ? s.until - now : 0
    },
    fail: (pathname, err, now = Date.now(), method) => {
      const bg = backgroundRoute(pathname, method)
      if (!bg || !isServerTrouble(err)) return
      const k = routeKey(pathname)
      const s = state.get(k) ?? { until: 0, failures: 0 }
      s.failures++
      if (troubleSince === null) troubleSince = now
      s.until =
        now +
        backoffDelayMs(s.failures, { baseMs: bg.everyMs, retryAfterMs: retryAfterFrom(err), troubleForMs: troubleFor(now), random })
      state.set(k, s)
      failuresInRow++
      lastKind = isNoInternet(err) ? 'offline' : 'down'
      publish()
    },
    ok: (pathname, now = Date.now()) => {
      state.delete(routeKey(pathname))
      
      
      if (troubleFor(now) >= RARE_AFTER_MS) {
        for (const s of state.values()) s.until = Math.min(s.until, now + Math.round(random() * RECOVERY_SPREAD_MS))
      }
      troubleSince = null
      failuresInRow = 0
      lastKind = null
      publish()
    },
    outage: () => shown,
    troubleForMs: (now = Date.now()) => troubleFor(now),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export const apiGate: Gate = createGate()
