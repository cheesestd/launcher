import type { PlanItem, RepairReport } from '../ipc/commands'
import type { CrashAction, CrashInfo } from '../ipc/events'
import { t } from '../i18n'

const MOD_FIXES: readonly string[] = ['fix-plan', 'add-mod', 'install-deps', 'disable-mod']

export function modFixOf<T extends { kind: string; arg?: string }>(actions: readonly T[] | null | undefined): T | null {
  for (const kind of MOD_FIXES) {
    const hit = (actions ?? []).find((a) => a.kind === kind)
    if (hit) return hit
  }
  return null
}

export function repairChangedFiles(r: Pick<RepairReport, 'restored'>): boolean {
  return r.restored > 0
}

export const NOTHING_TO_REPAIR =
  t('Файлы игры в порядке — эту причину вылета автоматически не убрать. Нажми «Поддержка» или поделись логом')

const LAST_CRASH_KEY = 'm-last-crash'
const LAST_CRASH_TTL = 3 * 86_400_000

export interface SavedCrash {
  at: number
  reason: string
  kind?: string
  culprits?: string[]
  actions: CrashAction[]
}

function readCrashes(): Record<string, SavedCrash> {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_CRASH_KEY) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

function writeCrashes(all: Record<string, SavedCrash>, now: number) {
  try {
    const fresh = Object.entries(all)
      .filter(([, c]) => now - c.at < LAST_CRASH_TTL)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 20)
    localStorage.setItem(LAST_CRASH_KEY, JSON.stringify(Object.fromEntries(fresh)))
  } catch {}
}

export function rememberCrash(info: CrashInfo, now = Date.now()) {
  if (!info?.profile) return
  const all = readCrashes()
  all[info.profile] = {
    at: now,
    reason: (info.reason || '').slice(0, 300),
    ...(info.kind ? { kind: info.kind } : {}),
    ...(info.culprits?.length ? { culprits: info.culprits.slice(0, 8) } : {}),
    actions: (info.actions ?? []).filter((a) => a && typeof a.kind === 'string').slice(0, 8),
  }
  writeCrashes(all, now)
}

export function lastCrash(profile: string, now = Date.now()): SavedCrash | null {
  const c = readCrashes()[profile]
  return c && now - c.at < LAST_CRASH_TTL ? c : null
}

export function forgetCrash(profile: string, before = Infinity, now = Date.now()) {
  const all = readCrashes()
  if (!all[profile] || all[profile].at >= before) return
  delete all[profile]
  writeCrashes(all, now)
}

const FIX_MARK_KEY = 'm-fix-mark'
const FIX_MARK_TTL = 86_400_000

export function markFixApplied(profile: string, kind: string, now = Date.now()) {
  if (!profile || !kind) return
  try {
    const all = JSON.parse(localStorage.getItem(FIX_MARK_KEY) || '{}') || {}
    all[profile] = { kind: kind.slice(0, 24), at: now }
    localStorage.setItem(FIX_MARK_KEY, JSON.stringify(all))
  } catch {}
}

export function fixMark(profile: string, take: boolean, now = Date.now()): string | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(FIX_MARK_KEY) || '{}') || {}
    const m = all[profile]
    if (!m) return undefined
    if (take) {
      delete all[profile]
      localStorage.setItem(FIX_MARK_KEY, JSON.stringify(all))
    }
    return now - m.at < FIX_MARK_TTL && typeof m.kind === 'string' ? m.kind : undefined
  } catch {
    return undefined
  }
}

export function missingDeps(issues: { kind: string; fix: { source: string; project_id: string; version_id: string } | null }[]): PlanItem[] {
  const seen = new Set<string>()
  const out: PlanItem[] = []
  for (const i of issues) {
    if (i.kind !== 'missing' || !i.fix?.project_id) continue
    const key = i.fix.source + ':' + i.fix.project_id
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ source: i.fix.source, project_id: i.fix.project_id, ...(i.fix.version_id ? { version_id: i.fix.version_id } : {}) })
  }
  return out
}

export interface PackRepair {
  done: string[]
  failed: string[]
  unresolved: SavedCrash | null
  files: RepairReport | null
  filesText: string
}

export function packRepairText(r: Pick<PackRepair, 'done' | 'failed' | 'unresolved' | 'filesText'>): string {
  const head = r.done.length ? t('Готово: {list}. Запусти игру', { list: r.done.join('; ') }) : ''
  const fail = r.failed.length ? t('Не вышло: {list}', { list: r.failed.join('; ') }) : ''
  if (head || fail) return [head, fail].filter(Boolean).join('. ')
  if (r.unresolved) return t('Файлы в порядке, а причину вылета автоматом не убрать — Милли разберёт лог')
  return r.filesText || t('Всё на месте: файлы игры сверены по хешам')
}
