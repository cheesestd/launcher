import { clearCache, disableModsNamed, freeDiskSpace, restoreRemovedDeps } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'
import { t } from '../i18n'
import { surfaceLaunchFailure } from './launchHold'
import { uiChoice } from '../state/confirm'
import { showToast } from '../state/ui'
import { classifyLaunchError, diskShortage, type LaunchFix } from './launchFixKind'

export { classifyLaunchError }



export async function offerLaunchFix(profile: string, fix: LaunchFix): Promise<boolean> {
  if (fix.kind === 'dep') return offerDep(profile, fix.pairs)
  return offerDisk(false)
}

async function offerDep(profile: string, pairs: { dep: string; by: string }[]): Promise<boolean> {
  const dep = pairs[0]!.dep
  const by = [...new Set(pairs.map((p) => p.by))]
  const choice = await uiChoice(t('«{dep}» нужен моду «{by}»', { dep, by: by.join(', ') }), {
    title: t('Не хватает мода'),
    confirmLabel: t('Вернуть {dep}', { dep }),
    altLabel: t('Отключить «{title}»', { title: by[0]! }),
    cancelLabel: t('Закрыть'),
    danger: false,
  })
  if (choice === 'yes') {
    const ok = await restoreRemovedDeps(profile).catch(() => false)
    if (!ok) showToast(t('Не удалось вернуть «{dep}»', { dep }), 'error')
    return ok
  }
  if (choice === 'alt') {
    await disableModsNamed(profile, by).catch(() => 0)
    showToast(t('Выключили «{by}»', { by: by.join(', ') }))
    return true
  }
  return false
}





export async function offerDisk(early: boolean, known?: { need: string; free: string }): Promise<boolean> {
  const short = known ?? diskShortage(await freeDiskSpace().catch(() => null)) ?? { need: '2', free: '0' }
  const choice = await uiChoice(t('Нужно {need} ГБ, свободно {free} ГБ', short), {
    title: t('Не хватает места'),
    confirmLabel: t('Очистить кэш'),
    altLabel: early ? t('Всё равно играть') : undefined,
    cancelLabel: t('Закрыть'),
    danger: false,
  })
  if (choice === 'alt') return true
  if (choice !== 'yes') return false
  await clearCache().catch(() => 0)
  showToast(t('Кэш очищен'))
  const left = diskShortage(await freeDiskSpace().catch(() => null))
  if (left) {
    showToast(t('Нужно {need} ГБ, свободно {free} ГБ', left), 'error')
    return false
  }
  return true
}


export async function roomBeforeLaunch(): Promise<boolean> {
  if (!hasTauri()) return true
  const short = diskShortage(await freeDiskSpace().catch(() => null))
  if (!short) return true
  surfaceLaunchFailure()
  return offerDisk(true, short)
}
