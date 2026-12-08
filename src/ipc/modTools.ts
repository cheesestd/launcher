

import { invoke, type BisectView, type DiskUsage, type ModDependents } from './commands'


export const modDependents = (profile: string, names: string[]) => invoke<ModDependents[]>('mod_dependents', { profile, names })

export const keepModsOff = (profile: string, names: string[]) => invoke<void>('keep_mods_off', { profile, names })
export const bisectStatus = (profile: string) => invoke<BisectView | null>('bisect_status', { profile })
export const bisectStart = (profile: string) => invoke<BisectView>('bisect_start', { profile })

export const bisectAnswer = (profile: string, crashed: boolean, step: number) => invoke<BisectView>('bisect_answer', { profile, crashed, step })
export const bisectVerify = (profile: string) => invoke<BisectView>('bisect_verify', { profile })

export const bisectFinish = (profile: string, disable: string | null) => invoke<void>('bisect_finish', { profile, disable })

export const diskUsage = () => invoke<DiskUsage>('disk_usage')

export const cleanOldLogs = (profile: string | null) => invoke<number>('clean_old_logs', { profile })
