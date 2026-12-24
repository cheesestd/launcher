import { create } from 'zustand'
import { hasTauri } from '../ipc/tauri'
import type { UnlistenFn } from '../ipc/tauri'
import {
  packCancel,
  packDeleteLegacy,
  packPause,
  packReinstall,
  packStatus,
  packUpdate,
  packVerify,
  type PackStatus,
} from '../ipc/commands'
import { listenLaunchProgress } from '../ipc/events'
import { t, tx } from '../i18n'

export type PackPhase = 'idle' | 'checking' | 'ready' | 'downloading' | 'paused' | 'done' | 'error'

interface PackInstallState {
  status: PackStatus | null
  phase: PackPhase
  pct: number
  msg: string
  error: string
  broken: number | null
  check: (autoStart?: boolean) => Promise<void>
  update: () => Promise<void>
  removeOldAndUpdate: () => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  cancel: () => Promise<void>
  verify: () => Promise<void>
  reinstall: () => Promise<void>
}

let unlisten: UnlistenFn | null = null

async function watch(onProgress: (pct: number, msg: string) => void) {
  if (unlisten) return
  unlisten = await listenLaunchProgress((p) => {
    if (p.stage !== 'pack' && p.stage !== 'done') return
    const pct = p.packPct !== undefined ? Number(p.packPct) : Number(p.pct)
    onProgress(Number.isFinite(pct) ? pct : 0, String(p.msg || ''))
  })
}

function stopWatch() {
  if (unlisten) unlisten()
  unlisten = null
}

export const usePackInstall = create<PackInstallState>((set, get) => ({
  status: null,
  phase: 'idle',
  pct: 0,
  msg: '',
  error: '',
  broken: null,

  check: async (autoStart = false) => {
    if (!hasTauri()) return
    set({ phase: 'checking', error: '' })
    try {
      const status = await packStatus()
      set({ status, phase: status.update || status.legacy ? 'ready' : 'idle' })
      if (autoStart && status.update && !status.legacy) await get().update()
    } catch (e) {
      set({ phase: 'idle', error: tx(e) })
    }
  },

  removeOldAndUpdate: async () => {
    if (!hasTauri()) return
    const prev = get().status
    set({ phase: 'downloading', pct: 0, msg: t('Удаляем старую сборку…'), error: '' })
    try {
      await packDeleteLegacy()
    } catch (e) {
      set({ phase: 'error', error: tx(e) })
      return
    }
    const next = prev ? { ...prev, legacy: false } : prev
    set({ status: next, msg: t('Старая сборка удалена — скачиваем новую…') })
    if (!prev || prev.update) {
      await get().update()
    } else {
      set({ phase: 'idle', pct: 0, msg: '' })
    }
  },

  update: async () => {
    if (!hasTauri()) return
    set({ phase: 'downloading', pct: 0, msg: t('Смотрим версию сборки…'), error: '' })
    await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
    try {
      await packUpdate()
      const status = await packStatus().catch(() => null)
      const version = status?.local_version || status?.version || ''
      set({
        status,
        phase: 'done',
        pct: 100,
        msg: version ? t('Сборка обновлена до {version}', { version }) : t('Сборка обновлена'),
      })
      setTimeout(() => {
        if (get().phase === 'done') set({ phase: 'idle', pct: 0, msg: '' })
      }, 4000)
    } catch (e) {
      const text = String(tx(e))
      set({ phase: /отмен/i.test(text) ? 'ready' : 'error', error: text })
    } finally {
      stopWatch()
    }
  },

  pause: async () => {
    if (get().phase !== 'downloading') return
    await packPause(true).catch(() => undefined)
    set({ phase: 'paused', msg: t('Загрузка на паузе') })
  },

  resume: async () => {
    if (get().phase !== 'paused') return
    await packPause(false).catch(() => undefined)
    set({ phase: 'downloading', msg: t('Продолжаем загрузку…') })
  },

  cancel: async () => {
    await packCancel().catch(() => undefined)
    await packPause(false).catch(() => undefined)
    stopWatch()
    set({ phase: 'ready', pct: 0, msg: t('Загрузка отменена') })
  },

  verify: async () => {
    if (!hasTauri()) return
    set({ phase: 'downloading', pct: 0, msg: t('Проверяем файлы сборки…'), error: '', broken: null })
    await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
    try {
      const report = await packVerify()
      set({
        broken: report.count,
        phase: 'done',
        pct: 100,
        msg: report.count
          ? t('Найдено битых файлов: {n}', { n: report.count })
          : t('Все файлы на месте'),
      })
      const status = await packStatus().catch(() => null)
      set({ status })
      setTimeout(() => {
        if (get().phase === 'done') set({ phase: 'idle', pct: 0, msg: '' })
      }, 4000)
    } catch (e) {
      set({ phase: 'error', error: tx(e) })
    } finally {
      stopWatch()
    }
  },

  reinstall: async () => {
    if (!hasTauri()) return
    set({ phase: 'downloading', pct: 0, msg: t('Готовим переустановку…'), error: '' })
    await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
    try {
      await packReinstall()
      set({ phase: 'done', pct: 100, msg: t('Сборка переустановлена') })
      const status = await packStatus().catch(() => null)
      set({ status })
      setTimeout(() => {
        if (get().phase === 'done') set({ phase: 'idle', pct: 0, msg: '' })
      }, 4000)
    } catch (e) {
      const text = String(tx(e))
      set({ phase: 'error', error: text })
    } finally {
      stopWatch()
    }
  },
}))
