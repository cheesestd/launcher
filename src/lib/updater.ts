import { check, type Update } from '@tauri-apps/plugin-updater'
import { exit, relaunch } from '@tauri-apps/plugin-process'
import { hasTauri, tauri } from '../ipc/tauri'
import { isFlatpak } from '../ipc/commands'
import { readPref } from './prefs'
import { showToast } from '../state/ui'
import { useUpdate } from '../state/update'
import { reportError } from './crash'
import { cancelAppExit, track, trackAppExit, trackFailure } from './telemetry'
import { CheckBackoff, FailureSeries, isCriticalRelease } from './updatePolicy'
import { t, tx } from '../i18n'


export interface UpdateInfo {
  version: string
  notes: string
  install: () => Promise<void>
}

const FLATPAK_UPDATE_COMMAND = 'flatpak update net.epoch.launcher'

let pending: UpdateInfo | null = null
let current: Update | null = null
let downloading: Promise<void> | null = null
let downloaded = false
let installing = false
let busyProbe: () => boolean = () => false

const backoff = new CheckBackoff()
const series = new FailureSeries()
let lastCheckMs = 0

export const pendingUpdate = () => pending
export const updateReady = () => downloaded && !!current

export function __resetUpdaterForTests() {
  pending = null
  current = null
  downloading = null
  downloaded = false
  installing = false
  lastCheckMs = 0
}

export function setUpdateBusyProbe(fn: () => boolean) {
  busyProbe = fn
}

const updatesAllowed = () => hasTauri() && !import.meta.env.DEV

async function managedOutside(): Promise<boolean> {
  return updatesAllowed() && (await isFlatpak().catch(() => false))
}

function updateFailed(where: string, e: unknown) {
  cancelAppExit()
  backoff.failed()
  if (!series.first()) return
  track('perf', { what: 'update_check', where: 'page', step: where }, { durationMs: lastCheckMs, ok: false })
  void reportError(where, e)
  trackFailure('updater', e, { step: where })
}

function checkWorked(ms: number, found: boolean, critical: boolean) {
  backoff.worked()
  series.ended()
  track('perf', { what: 'update_check', where: 'plugin', found, ...(critical ? { critical: true } : {}) }, {
    durationMs: Math.round(ms),
    ok: true,
  })
}

const PLUGIN_CHECK_TIMEOUT_MS = 20_000

async function timedCheck(): Promise<Update | null> {
  const t0 = performance.now()
  try {
    const upd = await check({ timeout: PLUGIN_CHECK_TIMEOUT_MS })
    lastCheckMs = Math.round(performance.now() - t0)
    checkWorked(lastCheckMs, !!upd, !!upd && isCriticalRelease(upd.rawJson))
    return upd
  } catch (e) {
    lastCheckMs = Math.round(performance.now() - t0)
    throw e
  }
}

const CHECK_RETRY_PAUSE_MS = 1500

async function checkWithRetry(): Promise<Update | null> {
  try {
    return await timedCheck()
  } catch (e) {
    console.warn('[updater] the check failed, trying once more', e)
    await new Promise((res) => setTimeout(res, CHECK_RETRY_PAUSE_MS))
    return timedCheck()
  }
}

const QUIET_FIRST_MS = 15_000
const QUIET_POLL_MS = 10_000

function afterQuiet(run: () => void) {
  const attempt = () => {
    if (busyProbe()) setTimeout(attempt, QUIET_POLL_MS)
    else run()
  }
  setTimeout(attempt, QUIET_FIRST_MS)
}

function remember(upd: Update) {
  if (current && current.version === upd.version && (downloaded || downloading)) return
  current = upd
  downloading = null
  downloaded = false
  useUpdate.getState().set({ version: upd.version, staged: false, downloading: false, pct: 0, manual: false, failed: false })
  pending = { version: upd.version, notes: upd.body || '', install: async () => applyUpdate() }
}

function ensureDownloaded(): Promise<Update> {
  if (!current) return Promise.reject(new Error(t('нет обновления')))
  const upd = current
  if (downloaded) return Promise.resolve(upd)
  if (!downloading) {
    let total = 0
    let got = 0
    useUpdate.getState().set({ downloading: true, failed: false, pct: 0 })
    downloading = upd
      .download((event) => {
        if (event.event === 'Started') total = event.data.contentLength || 0
        else if (event.event === 'Progress') {
          got += event.data.chunkLength || 0
          if (total) useUpdate.getState().set({ pct: Math.min(99, Math.round((got / total) * 100)) })
        }
      })
      .then(() => {
        downloaded = true
        useUpdate.getState().set({ staged: true, failed: false, downloading: false, pct: 100 })
      })
      .catch((e) => {
        downloading = null
        useUpdate.getState().set({ downloading: false, failed: true, pct: 0 })
        throw e
      })
  }
  return downloading.then(() => upd)
}

async function quit(): Promise<void> {
  trackAppExit()
  try {
    await exit(0)
  } catch {
    const T = tauri()
    const w = hasTauri() && T && T.window ? T.window.getCurrentWindow() : null
    if (w && w.destroy) await w.destroy().catch(() => {})
  }
}

export function betaChannel(): boolean {
  return readPref('m-beta', '') === '1'
}

export async function installUpdateOnExit(): Promise<boolean> {
  if (installing) return false
  if (!downloaded || !current) return false
  installing = true
  useUpdate.getState().set({ busy: true })
  showToast(t('Ставим обновление {version}…', { version: useUpdate.getState().version || '' }))
  try {
    await current.install({ restartAfterInstall: false })
  } catch (e) {
    updateFailed('updater', e)
    installing = false
    useUpdate.getState().set({ busy: false, failed: true })
    return false
  }
  await quit()
  return true
}

export async function applyUpdate(): Promise<void> {
  const st = useUpdate.getState()
  if (st.busy || installing) return
  if (await managedOutside()) {
    showToast(t('Обнови лаунчер в магазине приложений или командой: {command}', { command: FLATPAK_UPDATE_COMMAND }))
    return
  }
  if (!current) await autoUpdate()
  if (!current) {
    showToast(t('Обновление недоступно — скачай лаунчер с сайта'), 'error')
    st.set({ failed: true })
    return
  }
  st.set({ busy: true, failed: false })
  try {
    if (!downloaded) showToast(t('Качаем обновление {version}…', { version: st.version || '' }))
    const upd = await ensureDownloaded()
    installing = true
    trackAppExit()
    await upd.install()
    await relaunch()
  } catch (e) {
    installing = false
    st.set({ busy: false, failed: true })
    updateFailed('updater', e)
    showToast(t('Не удалось обновиться: {error}', { error: tx(e) }), 'error')
  }
}

const MANUAL_CHECK_LIMIT_MS = 45_000

export async function checkForUpdate(loud = false): Promise<UpdateInfo | null> {
  if (!loud) return runCheck(() => false)
  let late = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<'late'>((res) => {
    timer = setTimeout(() => res('late'), MANUAL_CHECK_LIMIT_MS)
  })
  const res = await Promise.race([runCheck(() => !late), limit])
  clearTimeout(timer)
  if (res !== 'late') return res
  late = true
  showToast(t('Сервер не ответил вовремя — повтори попытку'), 'error')
  return pending
}

async function runCheck(loud: () => boolean): Promise<UpdateInfo | null> {
  if (!updatesAllowed()) {
    if (loud()) showToast(hasTauri() ? t('В дев-запуске обновления отключены') : t('Обновления доступны в приложении лаунчера'), 'error')
    return null
  }
  if (await managedOutside()) {
    if (loud()) showToast(t('Обнови лаунчер в магазине приложений или командой: {command}', { command: FLATPAK_UPDATE_COMMAND }))
    return null
  }
  try {
    const upd = await timedCheck()
    if (!upd) {
      if (loud()) showToast(t('Установлена последняя версия'))
      return null
    }
    if (!current || current.version !== upd.version) remember(upd)
    void ensureDownloaded().catch((err) => {
      downloading = null
      useUpdate.getState().set({ failed: true })
      updateFailed('updater', err)
    })
    return pending
  } catch (e) {
    updateFailed('updater', e)
    if (loud()) showToast(t('Не удалось проверить обновления: {error}', { error: tx(e) }), 'error')
    return null
  }
}

export async function autoUpdate(): Promise<{ version: string } | null> {
  if (!updatesAllowed() || (await managedOutside())) return null
  if (!backoff.allowed()) return null
  try {
    const upd = await checkWithRetry()
    if (!upd) return null
    remember(upd)
    await ensureDownloaded()
    return { version: upd.version }
  } catch (e) {
    downloading = null
    useUpdate.getState().set({ failed: true })
    updateFailed('updater', e)
    return null
  }
}

export function pollUpdate(): void {
  if (updateReady() || !backoff.allowed()) return
  void autoUpdate()
}

const BOOT_CHECK_TIMEOUT = 5000

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((res) => setTimeout(() => res(null), ms))])
}

let leaveBoot: (() => void) | null = null

export function skipBootUpdate() {
  leaveBoot?.()
}

export async function bootUpdate(): Promise<boolean> {
  if (await managedOutside()) return false
  if (!updatesAllowed()) return false
  const st = useUpdate.getState()
  st.set({ bootPhase: 'checking', bootPct: 0 })
  let upd: Update | null
  try {
    upd = await withTimeout(timedCheck(), BOOT_CHECK_TIMEOUT)
  } catch (e) {
    console.warn('[updater] the check at start failed; the background check takes over', e)
    st.set({ bootPhase: 'idle' })
    void autoUpdate()
    return false
  }
  if (!upd) {
    st.set({ bootPhase: 'idle' })
    return false
  }
  remember(upd)
  if (!isCriticalRelease(upd.rawJson)) {
    st.set({ bootPhase: 'idle' })
    afterQuiet(() =>
      void ensureDownloaded().catch((e) => {
        downloading = null
        useUpdate.getState().set({ failed: true })
        updateFailed('updater-boot', e)
      }),
    )
    return false
  }
  st.set({ bootPhase: 'downloading', version: upd.version, bootPct: 0 })
  try {
    let total = 0
    let got = 0
    let skipped = false
    let releaseSkip: () => void = () => {}
    const skip = new Promise<void>((res) => {
      releaseSkip = res
    })
    leaveBoot = () => {
      skipped = true
      leaveBoot = null
      releaseSkip()
    }
    const fetching = upd
      .download((e) => {
        if (e.event === 'Started') total = e.data.contentLength || 0
        else if (e.event === 'Progress') {
          got += e.data.chunkLength || 0
          if (total) useUpdate.getState().set({ bootPct: Math.min(99, Math.round((got / total) * 100)) })
        }
      })
      .then(() => {
        downloaded = true
      })
    downloading = fetching
    await Promise.race([fetching, skip])
    leaveBoot = null
    if (skipped) {
      fetching.catch((e) => {
        downloading = null
        updateFailed('updater-boot', e)
      })
      st.set({ bootPhase: 'idle' })
      return false
    }
    installing = true
    st.set({ bootPhase: 'installing', bootPct: 100 })
    trackAppExit()
    await upd.install()
    await relaunch()
    return true
  } catch (e) {
    installing = false
    downloading = null
    st.set({ bootPhase: 'idle' })
    updateFailed('updater-boot', e)
    void autoUpdate()
    return false
  }
}
