export const PL_STAGES = ['Проверка файлов', 'Java', 'Ассеты и библиотеки', 'Запуск игры']

export const REPAIR_STAGES = ['Файлы игры', 'Java', 'Ассеты и библиотеки', 'Моды и контент']

export interface PrelaunchView {
  open: boolean
  stage: number
  pct: number
  mode: 'launch' | 'repair'
  label?: string | null
  msg?: string | null
}


export const prelaunchCounter = (msg?: string | null): string => /\d+\/\d+/.exec(msg ?? '')?.[0] ?? ''

export function prelaunchStageName(pl: Pick<PrelaunchView, 'stage' | 'mode' | 'label'>): string {
  if (pl.label) return pl.label
  const stages = pl.mode === 'repair' ? REPAIR_STAGES : PL_STAGES
  const at = Math.max(0, Math.min(Math.floor(pl.stage) || 0, stages.length - 1))
  return stages[at]!
}

export const prelaunchPct = (pct: number): number => Math.max(0, Math.min(100, Math.round(Number.isFinite(pct) ? pct : 0)))

export interface ButtonProgress {
  stage: string
  pct: number
  count?: string
}

export type PlayButtonState =
  | { kind: 'play' }
  | { kind: 'installing'; stage: string; pct: number; count?: string }
  | { kind: 'updating'; source: 'pack' | 'launcher'; stage: string; pct: number; count?: string }
  | { kind: 'stop'; profile: string }

export interface PlayButtonInput {
  modeKind: 'build' | 'version' | null
  selected: string | null
  running: readonly string[]
  prelaunch: PrelaunchView
  pack?: ButtonProgress | null
  update?: ButtonProgress | null
}





export function playButtonState({ modeKind, selected, running, prelaunch, pack, update }: PlayButtonInput): PlayButtonState {
  if (prelaunch.open) {
    const count = prelaunchCounter(prelaunch.msg)
    return { kind: 'installing', stage: prelaunchStageName(prelaunch), pct: prelaunchPct(prelaunch.pct), ...(count ? { count } : {}) }
  }
  if (modeKind === 'build' && selected && running.includes(selected)) return { kind: 'stop', profile: selected }
  if (modeKind && modeKind !== 'build' && running.length) return { kind: 'stop', profile: running[running.length - 1]! }
  if (pack) {
    return {
      kind: 'updating',
      source: 'pack',
      stage: pack.stage,
      pct: prelaunchPct(pack.pct),
      ...(pack.count ? { count: pack.count } : {}),
    }
  }
  if (update) {
    return {
      kind: 'updating',
      source: 'launcher',
      stage: update.stage,
      pct: prelaunchPct(update.pct),
      ...(update.count ? { count: update.count } : {}),
    }
  }
  return { kind: 'play' }
}
