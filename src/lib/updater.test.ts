import { beforeEach, describe, expect, mock, test } from 'bun:test'

const realTimeout = globalThis.setTimeout
globalThis.setTimeout = ((fn: () => void, ms?: number) => realTimeout(fn, (ms ?? 0) >= 5000 ? 0 : ms)) as typeof setTimeout
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  configurable: true,
})

const calls = { check: 0, download: 0, install: 0, exit: 0, relaunch: 0 }
let pluginFindsVersion: string | null = '2.0.302'
let pluginHangs = false
let pluginFailsTimes = 0
let critical = false
let downloadImpl: ((cb: (event: { event: string; data: Record<string, number> }) => void) => Promise<void>) | null = null
const reported: unknown[] = []
const toasts: Array<[string, string | undefined]> = []
const pluginCheckOptions: Array<{ timeout?: number } | undefined> = []

mock.module('../ipc/tauri', () => ({ hasTauri: () => true, tauri: () => null }))
mock.module('../ipc/commands', () => ({ isFlatpak: async () => false }))
mock.module('@tauri-apps/plugin-updater', () => ({
  check: async (opts?: { timeout?: number }) => {
    calls.check++
    pluginCheckOptions.push(opts)
    if (pluginFailsTimes > 0) {
      pluginFailsTimes--
      throw new Error('нет сети')
    }
    if (pluginHangs) return new Promise(() => {})
    if (!pluginFindsVersion) return null
    return {
      version: pluginFindsVersion,
      body: '',
      rawJson: critical ? { critical: true } : {},
      download: async (cb?: (event: { event: string; data: Record<string, number> }) => void) => {
        calls.download++
        if (downloadImpl) await downloadImpl(cb ?? (() => {}))
      },
      install: async () => void calls.install++,
    }
  },
}))
mock.module('@tauri-apps/plugin-process', () => ({
  exit: async () => void calls.exit++,
  relaunch: async () => void calls.relaunch++,
}))
mock.module('./prefs', () => ({ readPref: (_k: string, d: string) => d, writePref: () => {}, hydratePrefs: async () => {}, flushPrefs: async () => {} }))
mock.module('../state/ui', () => ({ showToast: (text: string, kind?: string) => void toasts.push([text, kind]) }))
mock.module('./crash', () => ({ reportError: async (_w: string, e: unknown) => void reported.push(e) }))
mock.module('./telemetry', () => ({
  cancelAppExit: () => {},
  track: () => {},
  trackAppExit: () => {},
  trackFailure: () => {},
}))

const U = await import('./updater')
const { useUpdate } = await import('../state/update')
const settle = () => new Promise((r) => realTimeout(r, 30))

beforeEach(() => {
  U.__resetUpdaterForTests()
  useUpdate.setState({ version: null, staged: false, downloading: false, pct: 0, busy: false, manual: false, failed: false, bootPhase: 'idle', bootPct: 0 })
  calls.check = 0
  calls.download = 0
  calls.install = 0
  calls.exit = 0
  calls.relaunch = 0
  pluginFindsVersion = '2.0.302'
  pluginHangs = false
  pluginFailsTimes = 0
  critical = false
  downloadImpl = null
  reported.length = 0
  toasts.length = 0
  pluginCheckOptions.length = 0
})

describe('обновление лаунчера через Tauri updater', () => {
  test('обычная версия скачивается в фоне и ждёт выхода', async () => {
    await U.bootUpdate()
    await settle()
    expect(calls.download).toBe(1)
    expect(calls.install).toBe(0)
    expect(U.updateReady()).toBe(true)
    expect(U.pendingUpdate()?.version).toBe('2.0.302')
    expect(useUpdate.getState().staged).toBe(true)
  })

  test('во время скачивания обновления прогресс идёт на кнопку', async () => {
    let finish: () => void = () => {}
    downloadImpl = (cb) =>
      new Promise<void>((resolve) => {
        cb({ event: 'Started', data: { contentLength: 200 } })
        cb({ event: 'Progress', data: { chunkLength: 50 } })
        finish = resolve
      })
    const pending = U.autoUpdate()
    await settle()
    expect(useUpdate.getState().downloading).toBe(true)
    expect(useUpdate.getState().pct).toBe(25)
    finish()
    await pending
    expect(useUpdate.getState().downloading).toBe(false)
    expect(useUpdate.getState().staged).toBe(true)
    expect(useUpdate.getState().pct).toBe(100)
  })

  test('критичное обновление ставится сразу при запуске', async () => {
    critical = true
    expect(await U.bootUpdate()).toBe(true)
    expect(calls.install).toBe(1)
    expect(calls.relaunch).toBe(1)
  })

  test('выход ставит скачанное обновление без перезапуска', async () => {
    await U.autoUpdate()
    expect(await U.installUpdateOnExit()).toBe(true)
    expect(calls.install).toBe(1)
    expect(calls.exit).toBe(1)
  })

  test('нечего ставить — выход идёт как обычно', async () => {
    expect(await U.installUpdateOnExit()).toBe(false)
    expect(calls.exit).toBe(0)
  })

  test('кнопка «Обновить» ставит обновление и перезапускает лаунчер', async () => {
    await U.checkForUpdate()
    await U.applyUpdate()
    expect(calls.install).toBe(1)
    expect(calls.relaunch).toBe(1)
  })

  test('проверка ограничена таймаутом', async () => {
    await U.checkForUpdate()
    expect(pluginCheckOptions[0]?.timeout).toBeGreaterThan(0)
  })

  test('кнопка «Проверить» отвечает по пределу, даже если проверка повисла', async () => {
    pluginHangs = true
    const res = await U.checkForUpdate(true)
    expect(res).toBeNull()
    expect(toasts[toasts.length - 1]?.[1]).toBe('error')
  })

  test('один обрыв проверки — тихий повтор', async () => {
    pluginFailsTimes = 1
    await U.autoUpdate()
    expect(calls.check).toBe(2)
    expect(reported).toEqual([])
  })

  test('при запуске обрыв проверки не мешает открыть лаунчер', async () => {
    pluginFailsTimes = 1
    expect(await U.bootUpdate()).toBe(false)
    expect(useUpdate.getState().bootPhase).toBe('idle')
  })
})
