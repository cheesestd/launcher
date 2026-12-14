


import { hasTauri } from '../ipc/tauri'
import { appVersion, deviceSpecs, diskKind, epochApi, realtimeBeat, rememberBeat, rememberInstallId, setGameTelemetry } from '../ipc/commands'
import { LAUNCHER_API, apiHeaders } from './api'
import { apiGate, createBackoff } from './net/backoff'
import { detectGpu } from './gpu'
import { errorCode, scrubText } from './telemetryPrivacy'
import { classifyError, type ErrorKind } from './errorKind'
import { readPref, writePref } from './prefs'
import { noted } from './noted'

export type TelemetryEventType =
  | 'app_start'
  | 'app_exit'
  | 'game_launch'
  | 'game_exit'
  | 'game_crash'
  | 'build_create'
  | 'build_import'
  | 'build_delete'
  | 'content_install'
  | 'content_update'
  | 'modpack_install'
  | 'screen_view'
  | 'server_join'
  | 'skin_apply'
  | 'account_link'
  | 'hosting_open'
  | 'pvp_client_open'
  | 'hosting_action'
  | 'rating_open'
  | 'store_open'
  | 'pack_buy_click'
  | 'shortfall_shown'
  | 'shortfall_click'
  | 'pack_picker_open'
  | 'pack_bought'
  | 'pay_step_open'
  | 'pay_step_done'
  | 'afford_notice_shown'
  | 'afford_notice_click'
  | 'ui_click'
  | 'impression'
  | 'catalog_search'
  | 'catalog_install'
  | 'mode_open'
  | 'purchase_start'
  | 'purchase_result'
  | 'feedback_send'
  | 'update_applied'
  | 'error'
  | 'perf'
  | 'lag_detected'
  | 'lag_fixed'

interface QueuedEvent {
  type: TelemetryEventType
  data?: Record<string, string | number | boolean>
  durationMs?: number
  ok?: boolean
  
  
  at?: number
  
  appVersion?: string
}

interface Device {
  installId: string
  sessionId: string
  os: string
  osVersion?: string
  arch?: string
  appVersion: string
  locale?: string
  timezone?: string
  cpu?: string
  cpuCores?: number
  cpuThreads?: number
  ramMb?: number
  gpu?: string
  screen?: string
  buildsCount?: number
  modsCount?: number
}

const ID_KEY = 'm-install-id'
const OPT_OUT_KEY = 'm-telemetry-off'
const QUEUE_KEY = 'm-telemetry-queue'
const FORGET_KEY = 'm-telemetry-forget'
const FLUSH_MS = 300_000
const MAX_QUEUE = 200
const TELEMETRY_PATH = '/launcher/telemetry'

export const TELEMETRY_PAUSE_CAP_MS = 30 * 60_000
const BEAT_MIN_MS = 40_000

let device: Device | null = null
let inventory: { buildsCount: number; modsCount: number } | null = null
let queue: QueuedEvent[] = []
let loaded = false

let unstamped: QueuedEvent[] = []
let flushing: Promise<void> | null = null
let flushAgain = false
const sendRetry = createBackoff({ baseMs: FLUSH_MS, capMs: TELEMETRY_PAUSE_CAP_MS })
let pausedUntil = 0
let inited = false
let exitTracked = false
let exitEvent: QueuedEvent | null = null
let timer: number | null = null
let started = 0
let lastBeatAt = 0
let lastBeatStatus: 'idle' | 'playing' | null = null



function isOverlayWindow(): boolean {
  try {
    return typeof location !== 'undefined' && location.hash.replace('#', '').split('?')[0] === 'overlay'
  } catch {
    return false
  }
}

function saveQueue() {
  try {
    if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE)))
    else localStorage.removeItem(QUEUE_KEY)
  } catch {}
}




function ensureLoaded() {
  if (loaded) return
  loaded = true
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    if (!raw) return
    const saved = JSON.parse(raw)
    if (Array.isArray(saved))
      queue = saved
        .filter((e) => e && typeof e.type === 'string')
        .slice(-MAX_QUEUE)
        .concat(queue)
  } catch {}
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'i' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function telemetryEnabled(): boolean {
  return readPref(OPT_OUT_KEY, '0') !== '1'
}


function syncGame(on: boolean) {
  if (!hasTauri()) return
  try {
    void Promise.resolve(setGameTelemetry(on)).catch(() => {})
  } catch {}
}

function forgetPending(): boolean {
  try {
    return localStorage.getItem(FORGET_KEY) === '1'
  } catch {
    return false
  }
}

function setForgetPending(pending: boolean) {
  try {
    if (pending) localStorage.setItem(FORGET_KEY, '1')
    else localStorage.removeItem(FORGET_KEY)
  } catch (e) {
    noted('telemetry-forget')(e)
  }
}

async function postForget(body: { installId: string }): Promise<void> {
  if (hasTauri()) {
    await epochApi('/launcher/telemetry/forget', 'POST', body)
    return
  }
  const res = await fetch(LAUNCHER_API + '/launcher/telemetry/forget', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`forget answered ${res.status}`)
}




export async function forgetSentTelemetry(): Promise<void> {
  if (!forgetPending() || telemetryEnabled()) return
  await (flushing ?? Promise.resolve())
  try {
    await postForget({ installId: installId() })
    if (!telemetryEnabled()) setForgetPending(false)
  } catch (e) {
    noted('telemetry-forget')(e)
  }
}

export function setTelemetryEnabled(on: boolean) {
  writePref(OPT_OUT_KEY, on ? '0' : '1')
  syncGame(on)
  setForgetPending(!on)
  if (!on) {
    queue = []
    unstamped = []
    saveQueue()
    void forgetSentTelemetry()
  }
}

export function installId(): string {
  try {
    const cur = localStorage.getItem(ID_KEY)
    if (cur) return cur
    const next = uuid()
    localStorage.setItem(ID_KEY, next)
    return next
  } catch {
    return uuid()
  }
}

function fallbackOs(): string {
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('win')) return 'windows'
  if (ua.includes('mac')) return 'macos'
  return 'linux'
}

async function initDevice(): Promise<Device> {
  if (device) return device
  const base: Device = {
    installId: installId(),
    sessionId: uuid(),
    os: fallbackOs(),
    appVersion: '0.0.0',
    locale: navigator.language?.slice(0, 16),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone?.slice(0, 64),
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    gpu: detectGpu(),
  }
  if (hasTauri()) {
    if (telemetryEnabled()) void Promise.resolve(rememberInstallId(base.installId)).catch(() => {})
    try {
      base.appVersion = await appVersion()
    } catch {}
    try {
      const s = await deviceSpecs()
      base.os = s.os || base.os
      base.osVersion = s.os_version || undefined
      base.arch = s.arch || undefined
      base.cpu = s.cpu || undefined
      base.cpuCores = s.cpu_cores || undefined
      base.cpuThreads = s.cpu_threads || undefined
      base.ramMb = s.ram_mb || undefined
    } catch {}
  }
  if (inventory) {
    base.buildsCount = inventory.buildsCount
    base.modsCount = inventory.modsCount
  }
  device = base
  for (const e of unstamped) e.appVersion = base.appVersion
  unstamped = []
  return base
}

export function setInventory(buildsCount: number, modsCount: number) {
  inventory = { buildsCount, modsCount }
  if (!device) return
  device.buildsCount = buildsCount
  device.modsCount = modsCount
}



const APPEARANCE = { themePack: '', themeMode: 'dark' } as const



function hasLicense(): boolean {
  try {
    const list: unknown = JSON.parse(localStorage.getItem('m-accounts') || '[]')
    return Array.isArray(list) && list.some((a) => !!a && (a as { kind?: unknown }).kind === 'microsoft')
  } catch {
    return false
  }
}

async function send(events: QueuedEvent[]): Promise<void> {
  const dev = await initDevice()
  const layout = readPref('m-layout', 'lobby') === 'classic' ? 'classic' : 'lobby'
  const payload = { device: { ...dev, ...APPEARANCE, layout, license: hasLicense() }, events }
  if (hasTauri()) {
    await epochApi(TELEMETRY_PATH, 'POST', payload)
    return
  }
  const res = await fetch(LAUNCHER_API + TELEMETRY_PATH, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(payload),
    keepalive: events.length <= 20,
  })
  if (!res.ok) throw new Error('http ' + res.status)
}

const sendPaused = (): boolean => Date.now() < pausedUntil || apiGate.wait(TELEMETRY_PATH) > 0

const trimQueue = () => {
  if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE)
}

async function flushOnce(): Promise<void> {
  ensureLoaded()
  if (!telemetryEnabled() || queue.length === 0 || sendPaused()) return
  const batch = queue.slice(0, 100)
  try {
    await send(batch)
    sendRetry.ok()
    pausedUntil = 0
    apiGate.ok(TELEMETRY_PATH)
    
    const sent = new Set(batch)
    queue = queue.filter((e) => !sent.has(e))
  } catch (e) {
    pausedUntil = Date.now() + sendRetry.fail(e)
    apiGate.fail(TELEMETRY_PATH, e)
  }
  trimQueue()
  saveQueue()
}





export function flushTelemetry(): Promise<void> {
  if (flushing) {
    flushAgain = true
    return flushing
  }
  flushing = (async () => {
    try {
      do {
        flushAgain = false
        await flushOnce()
      } while (flushAgain && queue.length > 0 && telemetryEnabled() && !sendPaused())
    } finally {
      flushing = null
    }
  })()
  return flushing
}

export type LiveBeatPayload = {
  installId: string
  status: 'idle' | 'playing'
  os?: string
  appVersion?: string
  locale?: string
  timezone?: string
  build?: string
  mc?: string
  server?: string
}


export async function liveBeatPayload(
  status: 'idle' | 'playing',
  meta?: { build?: string | null; mc?: string | null; server?: string | null },
  force = false,
): Promise<LiveBeatPayload | null> {
  if (!telemetryEnabled()) return null
  const now = Date.now()
  if (!force && status === lastBeatStatus && now - lastBeatAt < BEAT_MIN_MS) return null
  lastBeatAt = now
  lastBeatStatus = status
  return liveBeatBody(status, meta)
}

async function liveBeatBody(
  status: 'idle' | 'playing',
  meta?: { build?: string | null; mc?: string | null; server?: string | null },
): Promise<LiveBeatPayload> {
  const dev = await initDevice()
  return {
    installId: dev.installId,
    status,
    os: dev.os,
    appVersion: dev.appVersion,
    locale: dev.locale,
    timezone: dev.timezone,
    build: (meta && meta.build) || undefined,
    mc: (meta && meta.mc) || undefined,
    server: (meta && meta.server) || undefined,
  }
}


export async function rememberLiveBeat(
  status: 'idle' | 'playing',
  meta?: { build?: string | null; mc?: string | null; server?: string | null },
): Promise<void> {
  if (!hasTauri() || !telemetryEnabled()) return
  await rememberBeat('/launcher/heartbeat', await liveBeatBody(status, meta))
}


export async function realtimeClientInfo(): Promise<{ installId: string | null; version: string; os: string }> {
  const dev = await initDevice()
  return { installId: telemetryEnabled() ? dev.installId : null, version: dev.appVersion, os: dev.os }
}


async function socketBeat(body: LiveBeatPayload): Promise<boolean> {
  let outcome: Awaited<ReturnType<typeof realtimeBeat>>
  try {
    outcome = await realtimeBeat(body)
  } catch {
    return false
  }
  if (outcome === 'http') return false
  void Promise.resolve(rememberBeat('/launcher/heartbeat', body)).catch(noted('telemetry-beat'))
  return true
}

export async function liveBeat(
  status: 'idle' | 'playing',
  meta?: { build?: string | null; mc?: string | null; server?: string | null },
  force = false,
): Promise<void> {
  if (hasTauri() && telemetryEnabled() && (await socketBeat(await liveBeatBody(status, meta)))) return
  const payload = await liveBeatPayload(status, meta, force)
  if (!payload) return
  if (hasTauri()) {
    void Promise.resolve(rememberBeat('/launcher/heartbeat', payload)).catch(noted('telemetry-beat'))
    
    if (apiGate.wait('/launcher/heartbeat') > 0) return
    try {
      await epochApi('/launcher/heartbeat', 'POST', payload)
      apiGate.ok('/launcher/heartbeat')
    } catch (e) {
      apiGate.fail('/launcher/heartbeat', e)
    }
    return
  }
  try {
    await fetch(LAUNCHER_API + '/launcher/heartbeat', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(payload),
    })
  } catch {}
}

// Ручная отправка лога: попадает в телеметрию как событие ошибки.
export function sendLogReport(excerpt: string) {
  track('error', { message: excerpt.slice(-4000), where: 'manual_log' })
  void flushTelemetry()
}

export function track(
  type: TelemetryEventType,
  data?: Record<string, string | number | boolean>,
  extra?: { durationMs?: number; ok?: boolean },
) {
  push(type, data, extra)
}

function push(
  type: TelemetryEventType,
  data?: Record<string, string | number | boolean>,
  extra?: { durationMs?: number; ok?: boolean },
): QueuedEvent | null {
  if (!telemetryEnabled() || isOverlayWindow()) return null
  ensureLoaded()
  
  if (data)
    data = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? scrubText(v) : v]))
  const ev: QueuedEvent = { type, data, durationMs: extra?.durationMs, ok: extra?.ok, at: Date.now() }
  if (device) ev.appVersion = device.appVersion
  else unstamped.push(ev)
  queue.push(ev)
  
  trimQueue()
  saveQueue()
  if (queue.length >= MAX_QUEUE) void flushTelemetry()
  return ev
}

const DISK_KEY = 'm-disk-kind'




export async function reportDiskKind(): Promise<void> {
  if (!hasTauri() || !telemetryEnabled() || isOverlayWindow()) return
  try {
    const dev = await initDevice()
    if (localStorage.getItem(DISK_KEY)?.startsWith(dev.appVersion + ':')) return
    const kind = await diskKind()
    localStorage.setItem(DISK_KEY, dev.appVersion + ':' + kind)
    track('perf', { what: 'disk', kind })
  } catch (e) {
    
    console.warn('[telemetry] disk kind was not reported', e)
  }
}

const EXIT_SURVIVED_MS = 1500



export function trackAppExit(opts?: { maybeCancelled?: boolean; flush?: boolean }) {
  if (exitTracked || !started) return
  const seconds = Math.round((Date.now() - started) / 1000)
  const ev = push('app_exit', {}, { durationMs: seconds * 1000 })
  if (!ev) return
  exitTracked = true
  exitEvent = ev
  if (opts?.flush !== false) void flushTelemetry()
  if (!opts?.maybeCancelled) return
  
  
  
  setTimeout(cancelAppExit, EXIT_SURVIVED_MS)
}



export function cancelAppExit() {
  const ev = exitEvent
  if (!ev || !queue.includes(ev)) return
  queue = queue.filter((e) => e !== ev)
  exitEvent = null
  exitTracked = false
  saveQueue()
}

export function trackTimed(type: TelemetryEventType, startedAt: number, data?: Record<string, string | number | boolean>, ok = true) {
  track(type, data, { durationMs: Math.max(0, Math.round(performance.now() - startedAt)), ok })
}

const FAILURE_REPEAT_MS = 60_000
const failureSeen = new Map<string, number>()


const EXPECTED_FAILURE = /\bunauthorized\b|\bhttp 401\b|не авторизован/i




export function trackFailure(
  where: string,
  err: unknown,
  extra?: Record<string, string | number | boolean | null | undefined>,
): ErrorKind | null {
  const text = errText(err)
  const kind = classifyError(text)
  if (kind === 'cancelled' || EXPECTED_FAILURE.test(text)) return null
  if (!telemetryEnabled()) return kind
  const code = errorCode(text)
  const key = where + '\n' + code
  const now = Date.now()
  const last = failureSeen.get(key)
  if (last !== undefined && now - last < FAILURE_REPEAT_MS) return kind
  failureSeen.set(key, now)
  const data: Record<string, string | number | boolean> = { where, code, kind }
  if (extra) for (const [k, v] of Object.entries(extra)) if (v !== null && v !== undefined && v !== '') data[k] = v
  track('error', data, { ok: false })
  return kind
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string')
    return (err as { message: string }).message
  try {
    return JSON.stringify(err) ?? String(err)
  } catch {
    return String(err)
  }
}


export function __resetTelemetryForTests() {
  queue = []
  loaded = false
  unstamped = []
  flushing = null
  flushAgain = false
  sendRetry.ok()
  pausedUntil = 0
  apiGate.ok(TELEMETRY_PATH)
  inited = false
  exitTracked = false
  exitEvent = null
  started = 0
  device = null
  failureSeen.clear()
}




export async function initTelemetry(bootMs: number, reopened = false): Promise<void> {
  
  try {
    if (!isOverlayWindow() && localStorage.getItem(OPT_OUT_KEY) === '1') writePref(OPT_OUT_KEY, '1')
  } catch (e) {
    console.warn('[telemetry] the old opt-out was not moved to the settings file', e)
  }
  if (!isOverlayWindow()) syncGame(telemetryEnabled())
  if (!isOverlayWindow()) void forgetSentTelemetry()
  if (!telemetryEnabled() || inited || isOverlayWindow()) return
  
  inited = true
  started = Date.now()
  ensureLoaded()
  await initDevice()
  if (reopened) track('perf', { what: 'window_reopen' }, { durationMs: Math.round(bootMs) })
  else track('app_start', {}, { durationMs: Math.round(bootMs) })
  void liveBeat('idle', undefined, true)
  void reportDiskKind()
  if (timer === null) {
    timer = window.setInterval(() => void flushTelemetry(), FLUSH_MS)
  }
  
  
  
  
  window.addEventListener('beforeunload', () => trackAppExit({ maybeCancelled: true, flush: false }))
  window.addEventListener('pagehide', () => {
    trackAppExit()
    void flushTelemetry()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void flushTelemetry()
  })
  void flushTelemetry()
}
