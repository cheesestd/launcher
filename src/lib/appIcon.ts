import { hasTauri } from '../ipc/tauri'
import { setAppIcon } from '../ipc/commands'
import { readPref, writePref } from './prefs'
import { t } from '../i18n'

export type AppIconId = 'default' | 'emerald' | 'fire' | 'obsidian' | 'sakura'

export interface AppIconDef {
  id: AppIconId
  name: string
  src: string
}

export const APP_ICONS: readonly AppIconDef[] = [
  { id: 'default', name: 'Epoch', src: '/app-icons/default.png' },
  { id: 'emerald', get name() { return t('Изумруд') }, src: '/app-icons/emerald.png' },
  { id: 'fire', get name() { return t('Пламя') }, src: '/app-icons/fire.png' },
  { id: 'obsidian', get name() { return t('Обсидиан') }, src: '/app-icons/obsidian.png' },
  { id: 'sakura', get name() { return t('Неоновая сакура') }, src: '/app-icons/sakura.png' },
]

export const isIconId = (v: unknown): v is AppIconId => APP_ICONS.some((i) => i.id === v)

export function chosenIcon(): AppIconId {
  const v = readPref('m-app-icon', 'default')
  return isIconId(v) ? v : 'default'
}

export async function applyAppIcon(id: AppIconId): Promise<void> {
  if (!hasTauri()) return
  await setAppIcon(id).catch(() => {})
}

export function pickAppIcon(id: AppIconId) {
  writePref('m-app-icon', id)
  return applyAppIcon(id)
}

/// На каждом старте: macOS возвращает Dock к иконке бандла после перезапуска,
/// а Windows — к иконке из .exe.
export function syncAppIcon(): void {
  const chosen = chosenIcon()
  if (chosen === 'default' || !hasTauri()) return
  void applyAppIcon(chosen)
}
