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
export type PackAction = 'update' | 'verify' | 'repair' | 'reinstall'

export interface PackResult {
  ok: boolean
  cancelled?: boolean
  error?: string
  broken?: number
}

interface PackInstallState {
  status: PackStatus | null
  phase: PackPhase
  action: PackAction | null
  pct: number
  msg: string
  error: string
  broken: number | null
  check: (autoStart?: boolean) => Promise<void>
  update: () => Promise<PackResult>
  removeOldAndUpdate: () => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  cancel: () => Promise<void>
  verify: () => Promise<PackResult>
  repair: () => Promise<PackResult>
  reinstall: () => Promise<PackResult>
}

let unlisten: UnlistenFn | null = null
let doneTimer: ReturnType<typeof setTimeout> | undefined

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

function clearDone() {
  clearTimeout(doneTimer)
  doneTimer = undefined
}

function isCancelled(text: string) {
  return /отмен/i.test(text)
}

export const usePackInstall = create<PackInstallState>((set, get) => {
  const showDone = (msg: string) => {
    clearDone()
    set({ phase: 'done', pct: 100, msg, error: '' })
    doneTimer = setTimeout(() => {
      if (get().phase === 'done') set({ phase: 'idle', pct: 0, msg: '', action: null })
    }, 4000)
  }

  const fail = (e: unknown, action: PackAction): PackResult => {
    const text = String(tx(e))
    if (isCancelled(text)) {
      const hasUpdate = !!get().status?.update
      set({
        phase: hasUpdate ? 'ready' : 'idle',
        pct: 0,
        msg: '',
        error: '',
        action: null,
      })
      return { ok: false, cancelled: true, error: text }
    }
    set({ phase: 'error', error: text, action })
    return { ok: false, error: text }
  }

  const begin = (action: PackAction, msg: string) => {
    clearDone()
    set({ phase: 'downloading', action, pct: 0, msg, error: '' })
  }

  return {
    status: null,
    phase: 'idle',
    action: null,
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
      begin('update', t('Удаляем старую сборку…'))
      try {
        await packDeleteLegacy()
      } catch (e) {
        fail(e, 'update')
        return
      }
      const next = prev ? { ...prev, legacy: false } : prev
      set({ status: next, msg: t('Старая сборка удалена — скачиваем новую…') })
      if (!prev || prev.update) {
        await get().update()
      } else {
        set({ phase: 'idle', pct: 0, msg: '', action: null })
      }
    },

    update: async () => {
      if (!hasTauri()) return { ok: false }
      begin('update', t('Смотрим версию сборки…'))
      await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
      try {
        await packUpdate()
        const status = await packStatus().catch(() => null)
        const version = status?.local_version || status?.version || ''
        if (status) set({ status })
        showDone(version ? t('Сборка обновлена до {version}', { version }) : t('Сборка обновлена'))
        return { ok: true }
      } catch (e) {
        return fail(e, 'update')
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
      const hasUpdate = !!get().status?.update
      set(
        hasUpdate
          ? { phase: 'ready', pct: 0, msg: '', error: '', action: null }
          : { phase: 'idle', pct: 0, msg: '', error: '', action: null },
      )
    },

    verify: async () => {
      if (!hasTauri()) return { ok: false }
      begin('verify', t('Проверяем файлы сборки…'))
      set({ broken: null })
      await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
      try {
        const report = await packVerify()
        set({ broken: report.count })
        const status = await packStatus().catch(() => null)
        if (status) set({ status })
        showDone(report.count ? t('Найдено битых файлов: {n}', { n: report.count }) : t('Все файлы на месте'))
        return { ok: true, broken: report.count }
      } catch (e) {
        return fail(e, 'verify')
      } finally {
        stopWatch()
      }
    },

    repair: async () => {
      if (!hasTauri()) return { ok: false }
      begin('repair', t('Проверяем файлы сборки…'))
      set({ broken: null })
      await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
      try {
        const report = await packVerify()
        set({ broken: report.count })
        if (report.count > 0) {
          set({ phase: 'downloading', pct: 0, msg: t('Готовим переустановку…') })
          await packReinstall()
          const status = await packStatus().catch(() => null)
          if (status) set({ status })
          showDone(t('Сборка переустановлена'))
        } else {
          const status = await packStatus().catch(() => null)
          if (status) set({ status })
          showDone(t('Все файлы на месте'))
        }
        return { ok: true, broken: report.count }
      } catch (e) {
        return fail(e, 'repair')
      } finally {
        stopWatch()
      }
    },

    reinstall: async () => {
      if (!hasTauri()) return { ok: false }
      begin('reinstall', t('Готовим переустановку…'))
      await watch((pct, msg) => set((s) => (s.phase === 'downloading' ? { pct, msg } : s)))
      try {
        await packReinstall()
        const status = await packStatus().catch(() => null)
        if (status) set({ status })
        showDone(t('Сборка переустановлена'))
        return { ok: true }
      } catch (e) {
        return fail(e, 'reinstall')
      } finally {
        stopWatch()
      }
    },
  }
})
