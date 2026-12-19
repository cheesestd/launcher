import { tauri } from './tauri'
import type { UnlistenFn } from './tauri'


function on<P>(name: string, handler: (payload: P) => void): Promise<UnlistenFn | null> {
  const T = tauri()
  if (!T) return Promise.resolve(null)
  return T.event.listen<P>(name, (e) => handler(e.payload)).catch(() => null)
}

export interface LaunchProgress {
  stage: string
  pct: number
  msg: string
  packPct?: number
}

export function listenLaunchProgress(handler: (p: LaunchProgress) => void): Promise<UnlistenFn | null> {
  return on<LaunchProgress>('launch-progress', handler)
}

export function listenLaunchWarning(handler: (msg: string) => void): Promise<UnlistenFn | null> {
  return on<string>('launch-warning', handler)
}



export interface EarlyWindowNotice {
  profile: string
  mods: string[]
}



export interface ModProblem {
  kind: 'missing_dep' | 'wrong_game'
  file: string
  title: string
  need: string
}
export interface ModProblemsNotice {
  profile: string
  game_version: string
  problems: ModProblem[]
}
export function listenModProblems(handler: (n: ModProblemsNotice) => void): Promise<UnlistenFn | null> {
  return on<ModProblemsNotice>('launch-mod-problems', handler)
}

export interface DepStep {
  id: string
  result: 'installed' | 'refitted' | 'not_found' | 'error' | 'timeout'
  source: string
  ms: number
}
export function listenDepSteps(handler: (steps: DepStep[]) => void): Promise<UnlistenFn | null> {
  return on<DepStep[]>('launch-deps-steps', handler)
}

export function listenEarlyWindow(handler: (n: EarlyWindowNotice) => void): Promise<UnlistenFn | null> {
  return on<EarlyWindowNotice>('launch-early-window', handler)
}

export interface InstallProgress {
  key: string
  title: string
  pct: number
  msg: string
  done: boolean
  error: string
  pausable: boolean
  
  eta?: number
}

export function listenInstallProgress(handler: (p: InstallProgress) => void): Promise<UnlistenFn | null> {
  return on<InstallProgress>('install-progress', handler)
}

export interface ShareProgress {
  profile: string
  done: number
  total: number
}

export function listenShareProgress(handler: (p: ShareProgress) => void): Promise<UnlistenFn | null> {
  return on<ShareProgress>('share-progress', handler)
}

export interface DroppedPack {
  id: number
  name: string
}

export function listenPackDrag(handler: (over: boolean) => void): Promise<UnlistenFn | null> {
  return on<boolean>('pack-drag', handler)
}

export function listenPackDrop(handler: (packs: DroppedPack[]) => void): Promise<UnlistenFn | null> {
  return on<DroppedPack[]>('pack-drop', (p) => handler(p || []))
}


export function listenGameWindow(handler: (profile: string) => void): Promise<UnlistenFn | null> {
  return on<string>('game-window', handler)
}


export function listenGameStuck(handler: (profile: string) => void): Promise<UnlistenFn | null> {
  return on<string>('game-stuck', handler)
}

export function listenGameExit(handler: (profile: string) => void): Promise<UnlistenFn | null> {
  return on<string>('game-exit', handler)
}


export function listenTrayExit(handler: () => void): Promise<UnlistenFn | null> {
  return on('tray-exit', () => handler())
}

export function listenWindowVisibility(handler: (visible: boolean) => void): Promise<UnlistenFn | null> {
  return on<boolean>('window-visibility', handler)
}

export function listenDragDrop(handler: (paths: string[]) => void): Promise<UnlistenFn | null> {
  const T = tauri()
  if (!T || !T.event) return Promise.resolve(null)
  return T.event
    .listen<{ paths?: string[] } | string[]>('tauri://drag-drop', (e) => {
      const p = e.payload as any
      handler((p && (p.paths || p)) || [])
    })
    .catch(() => null)
}


export function listenDragState(handler: (active: boolean) => void): Promise<UnlistenFn | null> {
  const T = tauri()
  if (!T || !T.event) return Promise.resolve(null)
  return Promise.all([
    T.event.listen('tauri://drag-enter', () => handler(true)),
    T.event.listen('tauri://drag-leave', () => handler(false)),
    T.event.listen('tauri://drag-drop', () => handler(false)),
  ])
    .then((subs) => () => subs.forEach((u) => u()))
    .catch(() => null)
}

export function listenHostConsole(handler: (line: string) => void): Promise<UnlistenFn | null> {
  return on<string>('host-console', handler)
}

export interface WorldDownloadProgress {
  phase: 'archiving' | 'downloading'
  received: number
  total: number
}

export function listenHostWorldDownload(handler: (p: WorldDownloadProgress) => void): Promise<UnlistenFn | null> {
  return on<WorldDownloadProgress>('host-world-download', handler)
}



export function listenHostConsoleReplayEnd(handler: () => void): Promise<UnlistenFn | null> {
  return on('host-console-replay-end', () => handler())
}


export function listenGameLog(handler: (lines: string[]) => void): Promise<UnlistenFn | null> {
  return on<string | string[]>('game-log', (p) => handler(Array.isArray(p) ? p : [p]))
}


export function listenGameServer(handler: (addr: string) => void): Promise<UnlistenFn | null> {
  return on<string>('game-server', (p) => handler(p || ''))
}


export interface GameLogBatch {
  seq: number
  lines: string[]
}

export function listenGameLogSeq(handler: (b: GameLogBatch) => void): Promise<UnlistenFn | null> {
  return on<GameLogBatch>('game-log-seq', handler)
}

export function listenGameLogStart(handler: (profile: string) => void): Promise<UnlistenFn | null> {
  return on<string>('game-log-start', handler)
}


export interface GamePerf {
  profile: string
  focused: boolean
  fps: number
  world: boolean
  throttled: boolean
  heapMb: number
  maxMb: number
  gcPct: number
  
  at?: number
}

export function listenGamePerf(handler: (p: GamePerf) => void): Promise<UnlistenFn | null> {
  return on<GamePerf>('game-perf', handler)
}

export interface CrashAction {
  kind: string
  label: string
  arg?: string
  hint?: string
  steps?: string[]
}

export interface CrashInfo {
  profile: string
  reason: string
  tail: string
  culprits?: string[]
  actions?: CrashAction[]
  
  kind?: string
  
  cause?: string
  logFile?: string
  
  modJar?: string
  
  exit?: string
  
  ranS?: number
  
  nativeFrame?: string
}
export interface PackAccessLost {
  profile: string
  message: string
  removed: boolean
}
export function listenPackAccessLost(handler: (info: PackAccessLost) => void): Promise<UnlistenFn | null> {
  return on<PackAccessLost>('pack-access-lost', handler)
}
export function listenGameCrash(handler: (info: CrashInfo) => void): Promise<UnlistenFn | null> {
  return on<CrashInfo>('game-crash', handler)
}

export function listenRealtimeRelay(handler: (payload: unknown) => void): Promise<UnlistenFn | null> {
  return on<unknown>('realtime-relay', handler)
}

