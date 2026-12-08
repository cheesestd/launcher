



import type { Centrifuge } from 'centrifuge'
import { hasTauri } from '../ipc/tauri'
import { getEpochAccount, useAccounts } from '../state/accounts'
import { api, hasEpochAccount } from './api'
import { SECRETS_CHANGED_EVENT } from './secure'
import { realtimeClientInfo } from './telemetry'
import {
  REALTIME_CLIENT_NAME,
  REALTIME_ERROR_RETRY_MS,
  REALTIME_OFF_RETRY_MS,
  RELAY_TOPICS,
  carriesData,
  catchUpDelayMs,
  catchUpListeners,
  needsCatchUp,
  pokeTopic,
  presenceModeAfter,
  presenceRollback,
  readRealtimeGrant,
  realtimeTokenPath,
  type RealtimeGrant,
  type RealtimeTopic,
  type RelayMessage,
  socketPresence,
  type ServerSub,
} from './realtimePace'
import { noted } from './noted'
import { createBackoff } from './net/backoff'

export type { RealtimeTopic } from './realtimePace'

type Handler = () => void
type DataHandler = (data: unknown) => void
type LiveHandler = (live: boolean) => void
type RelaySink = (message: RelayMessage) => void

const handlers = new Map<RealtimeTopic, Set<Handler>>()
const dataHandlers = new Map<RealtimeTopic, Set<DataHandler>>()
const liveHandlers = new Set<LiveHandler>()
const settledHandlers = new Set<Handler>()
const catchUpHandlers = new Set<Handler>()
const presenceHandlers = new Set<LiveHandler>()

let client: Centrifuge | null = null
let owner = ''
let live = false
let presenceMode = false
let subs: ServerSub[] = []
let holders = 0
let generation = 0
let opening = false
let retryTimer: ReturnType<typeof setTimeout> | undefined
let catchUpTimer: ReturnType<typeof setTimeout> | undefined

const errorBackoff = createBackoff({ baseMs: REALTIME_ERROR_RETRY_MS, capMs: 600_000 })
let watching = false
let relay: RelaySink | null = null

function safely(run: () => void) {
  try {
    run()
  } catch (e) {
    console.warn('[realtime] handler failed', e)
  }
}

function setLive(next: boolean) {
  if (!next) subs = []
  if (live === next) return
  live = next
  relay?.({ kind: 'live', live: next })
  liveHandlers.forEach((h) => safely(() => h(next)))
}

function emit(topic: RealtimeTopic) {
  handlers.get(topic)?.forEach((h) => safely(h))
}

function deliver(topic: RealtimeTopic, data: unknown) {
  if (relay && RELAY_TOPICS.includes(topic)) relay({ kind: 'pub', topic, data })
  dataHandlers.get(topic)?.forEach((h) => safely(() => h(data)))
  if (!carriesData(topic, data)) emit(topic)
}

function catchUp() {
  relay?.({ kind: 'catchup' })
  catchUpListeners<Handler>(handlers.values()).forEach((h) => safely(h))
  catchUpHandlers.forEach((h) => safely(h))
}


export function onRealtimeCatchUp(handler: Handler): () => void {
  catchUpHandlers.add(handler)
  return () => void catchUpHandlers.delete(handler)
}

export function onRealtime(topic: RealtimeTopic, handler: Handler): () => void {
  let set = handlers.get(topic)
  if (!set) {
    set = new Set()
    handlers.set(topic, set)
  }
  set.add(handler)
  return () => void handlers.get(topic)?.delete(handler)
}


export function onRealtimeData(topic: RealtimeTopic, handler: DataHandler): () => void {
  let set = dataHandlers.get(topic)
  if (!set) {
    set = new Set()
    dataHandlers.set(topic, set)
  }
  set.add(handler)
  return () => void dataHandlers.get(topic)?.delete(handler)
}

export function isRealtimeLive(): boolean {
  return live
}


export function isPresenceTracked(): boolean {
  return socketPresence(live, presenceMode)
}


export async function realtimeRpc(method: string, data: unknown): Promise<unknown> {
  const c = client
  if (!c || !live) throw new Error('realtime is not live')
  return (await c.rpc(method, data)).data
}


export function onPresenceModeChange(handler: LiveHandler): () => void {
  presenceHandlers.add(handler)
  return () => void presenceHandlers.delete(handler)
}

function setPresenceMode(next: boolean) {
  const before = isPresenceTracked()
  presenceMode = next
  const after = isPresenceTracked()
  if (before !== after) presenceHandlers.forEach((h) => safely(() => h(after)))
}

function applyGrant(grant: RealtimeGrant) {
  setPresenceMode(presenceModeAfter({ kind: 'grant', presence: grant.enabled && grant.presence }))
}

export function onRealtimeLiveChange(handler: LiveHandler): () => void {
  liveHandlers.add(handler)
  return () => void liveHandlers.delete(handler)
}


export function onRealtimeSettled(handler: Handler): () => void {
  settledHandlers.add(handler)
  return () => void settledHandlers.delete(handler)
}


export function setRealtimeRelay(sink: RelaySink | null) {
  relay = sink
  sink?.({ kind: 'live', live })
}


export function injectRealtime(message: RelayMessage) {
  if (message.kind === 'live') setLive(message.live)
  else if (message.kind === 'catchup') catchUp()
  else deliver(message.topic, message.data)
}

function wantedOwner(): string {
  if (!holders || !hasTauri() || !hasEpochAccount()) return ''
  return getEpochAccount()?.id || 'epoch'
}

async function fetchGrant(): Promise<RealtimeGrant> {
  const info = await realtimeClientInfo().catch(() => ({}))
  return readRealtimeGrant(await api(realtimeTokenPath(info)))
}

function teardown() {
  generation += 1
  opening = false
  clearTimeout(retryTimer)
  retryTimer = undefined
  clearTimeout(catchUpTimer)
  catchUpTimer = undefined
  const c = client
  client = null
  owner = ''
  if (c) {
    c.removeAllListeners()
    c.disconnect()
  }
  setLive(false)
  presenceMode = false
}

function retryLater(ms: number) {
  clearTimeout(retryTimer)
  
  retryTimer = setTimeout(() => {
    retryTimer = undefined
    sync()
  }, Math.round(ms * (0.8 + Math.random() * 0.4)))
}

function settle(c: Centrifuge) {
  if (client !== c || !live) return
  if (needsCatchUp(subs)) scheduleCatchUp(c)
  settledHandlers.forEach((h) => safely(h))
}

function scheduleCatchUp(c: Centrifuge) {
  clearTimeout(catchUpTimer)
  catchUpTimer = setTimeout(() => {
    catchUpTimer = undefined
    if (client === c) catchUp()
  }, catchUpDelayMs())
}

async function open(who: string) {
  const mine = ++generation
  opening = true
  owner = who
  
  const libLoad = import('centrifuge')
  libLoad.catch(noted('realtime-lib'))
  let grant: RealtimeGrant
  try {
    grant = await fetchGrant()
    errorBackoff.ok()
  } catch (e) {
    if (mine === generation) {
      opening = false
      retryLater(errorBackoff.fail(e))
    }
    return
  }
  if (mine !== generation) return
  opening = false
  applyGrant(grant)
  if (wantedOwner() !== who) {
    sync()
    return
  }
  if (!grant.enabled) {
    retryLater(REALTIME_OFF_RETRY_MS)
    return
  }
  let lib: typeof import('centrifuge')
  try {
    lib = await libLoad
  } catch {
    if (mine === generation) retryLater(REALTIME_ERROR_RETRY_MS)
    return
  }
  if (mine !== generation) return
  if (wantedOwner() !== who) {
    sync()
    return
  }
  const { Centrifuge, UnauthorizedError } = lib
  const c = new Centrifuge(grant.url, {
    token: grant.token,
    name: REALTIME_CLIENT_NAME,
    getToken: async () => {
      const next = await fetchGrant()
      
      if (client === c) applyGrant(next)
      if (!next.enabled) throw new UnauthorizedError('realtime disabled')
      return next.token
    },
    
    minReconnectDelay: 2_000,
    maxReconnectDelay: 300_000,
  })
  c.on('connected', () => {
    setLive(true)
    
    queueMicrotask(() => settle(c))
  })
  c.on('connecting', () => setLive(false))
  c.on('subscribed', (ctx) => {
    subs = subs.filter((s) => s.channel !== ctx.channel).concat({ channel: ctx.channel, recovered: ctx.recovered })
  })
  c.on('unsubscribed', (ctx) => {
    subs = subs.filter((s) => s.channel !== ctx.channel)
  })
  c.on('disconnected', (ctx) => {
    if (client !== c) return
    client = null
    c.removeAllListeners()
    setLive(false)
    console.warn('[realtime] off:', ctx.reason)
    retryLater(REALTIME_OFF_RETRY_MS)
  })
  c.on('publication', (ctx) => {
    if (presenceRollback(ctx.channel, ctx.data)) {
      setPresenceMode(presenceModeAfter({ kind: 'rollback' }))
      return
    }
    const topic = pokeTopic(ctx.channel, ctx.data)
    if (topic) deliver(topic, ctx.data)
  })
  client = c
  c.connect()
}

function sync() {
  const who = wantedOwner()
  if (!who) {
    teardown()
    return
  }
  if (owner && owner !== who) teardown()
  if (client || opening || retryTimer) return
  void open(who)
}

function watch() {
  if (watching || typeof window === 'undefined') return
  watching = true
  window.addEventListener(SECRETS_CHANGED_EVENT, sync)
  useAccounts.subscribe(sync)
}


export function retainRealtime(): () => void {
  holders += 1
  watch()
  sync()
  let released = false
  return () => {
    if (released) return
    released = true
    holders -= 1
    sync()
  }
}
