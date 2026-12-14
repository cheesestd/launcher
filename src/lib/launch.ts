

import { hasTauri } from '../ipc/tauri'
import { cancelLaunch, launchGame, launchProfile, loadProfileSettings, quickPlay, pinServerDat, raiseRunning, runningGames, rememberBeat, setTrayLastBuild, discordPresence as ipcDiscordPresence, openAntivirusSettings, openGameFolder } from '../ipc/commands'
import { listenLaunchProgress } from '../ipc/events'
import type { UnlistenFn } from '../ipc/tauri'
import type { LaunchAuth } from '../ipc/commands'
import { api, hasEpochAccount } from './api'
import { pinAutoAdd } from './autoadd'
import { joinPageUrl } from './invite'
import { beatKey, beatStatus, presenceBeatDue } from './presence'
import { isPresenceTracked, realtimeRpc } from './realtime'
import { PRESENCE_RPC } from './realtimePace'
import { effectiveNick, getAccount, isEpochKind, launchAuthKind, epochGameNick, profileSlug } from '../state/accounts'
import { ensureMsAuth, startMsLogin } from '../state/msLogin'
import { uiChoice, uiConfirm } from '../state/confirm'
import { useProfiles } from '../state/profiles'
import { setVerifiedSeconds } from '../state/playStats'
import { showToast, useUi } from '../state/ui'
import { stopRunningGame, syncRunningGame, useGame } from '../state/game'
import { applyLaunchWindowMode } from './window'
import { setLaunchBusy, surfaceLaunchFailure } from './launchHold'
import { liveBeat, liveBeatPayload, rememberLiveBeat, trackFailure, trackTimed } from './telemetry'
import { launchAttribution } from './uiTrack'
import { failedHost } from './userEnvError'
import { buildTag } from './telemetryPrivacy'
import { launchFailure } from './launchFailure'
import { afterRaise, notLaunched, notLaunchedNotice, prepareLaunch } from './launchPlan'
import { adoptLegacyRam, pendingLegacyRamMb } from './ramPref'
import { rememberPlay } from './recentPlay'
import { requiresEpochAuth, serverNeedsEpochAuth } from './ownServer'
import { publicServerLabel } from './liveServer'
import { NATIVE_NEEDS_EPOCH, isNativeGame } from './nativeGame'
import { claimJoin } from './joinClaim'
import { t, tx } from '../i18n'
import { CORE_LAUNCH_CANCELLED, coreErrorText, mentionsCancel } from './coreErrors'
import { horizonReason } from './horizonError'

import { PL_STAGES } from './launchView'
export { PL_STAGES, REPAIR_STAGES } from './launchView'

const STAGE_IDX: Record<string, number> = { files: 0, assets: 2, java: 1, launch: 3, mod: 0, content: 3, pack: 0 }


const stageLabel = (stage: string | undefined): string | null => (stage === 'pack' ? t('Ключ запуска сборки') : null)

let session: { profile: string; server: string | null; serverName: string | null } | null = null
let sessionAt = 0

export const gameSession = () => session

export function setGameSession(profile: string | null, server?: string | null, serverName?: string | null) {
  session = profile ? { profile, server: server || null, serverName: serverName || null } : null
  sessionAt = profile ? Date.now() : 0
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(profile ? 'mc-started' : 'mc-stopped'))
}


export function updateSessionServer(server: string | null, serverName: string | null) {
  if (!session) return
  if (session.server === server && session.serverName === serverName) return
  session = { ...session, server, serverName }
  heartbeat('playing')
}


export function adoptRunningGame(running: readonly string[]) {
  if (session || launching || !running.length) return
  session = { profile: running[0], server: null, serverName: null }
  sessionAt = Date.now()
  heartbeat()
}


const SESSION_GRACE_MS = 3 * 60 * 1000


export async function reconcileGameSession(): Promise<void> {
  if (!session || launching) return
  
  
  if (!hasTauri()) {
    setGameSession(null)
    heartbeat('lobby')
    return
  }
  if (Date.now() - sessionAt < SESSION_GRACE_MS) return
  try {
    const list = (await runningGames()) || []
    useGame.getState().setList(list)
    if (!list.length) {
      setGameSession(null)
      heartbeat('lobby')
    }
  } catch {}
}

export const discordEnabled = () => localStorage.getItem('m-discord') !== '0'


export async function discordPresence(status?: string, server?: string | null): Promise<string> {
  if (!hasTauri() || !discordEnabled()) return ''
  const playing = status === 'playing'
  const nick = (getAccount() || { nick: '' }).nick || ''
  const build = session ? session.profile : ''
  const pack = build ? useProfiles.getState().profiles.find((p) => p.name === build) : undefined
  const label = build || ''
  
  const icon = pack && pack.icon && pack.icon.startsWith('https://') ? pack.icon : ''
  
  const details = playing ? (label ? `Playing · ${label}` : 'In game') : 'In launcher'
  const addr = (session && session.server) || ''
  const place = (session && (session.serverName || session.server)) || server || ''
  const state = playing && place ? `Server: ${place}` : nick ? `Nick: ${nick}` : 'Epoch Launcher'
  
  
  const joinUrl = playing && addr ? joinPageUrl(addr, (session && session.serverName) || null, pack && pack.version) : ''
  return ipcDiscordPresence(details, state, playing, icon, label, joinUrl, profileSlug())
    .then((st) => (st && st.userId) || '')
    .catch(() => '')
}


const PRESENCE_WAIT_MS = 2000





function gameNick(): string {
  const acc = getAccount()
  return acc && acc.nick ? effectiveNick() : ''
}

let sentBeat: string | null = null
let sendingBeat: string | null = null


function rememberTrayBuild(profile: string) {
  if (!hasTauri() || !profile) return
  void Promise.resolve(setTrayLastBuild(profile)).catch((e) => console.warn('[launch] tray build was not remembered', e))
}

export function heartbeat(status?: string, server?: string | null) {
  const beat = beatStatus(status, !!session, hasTauri())
  if (beat === 'playing' && session && (!status || status === 'lobby'))
    server = session.serverName || session.server
  const playing = beat === 'playing'
  
  
  
  
  const presence = Promise.race([
    discordPresence(beat, server),
    new Promise<string>((resolve) => setTimeout(() => resolve(''), PRESENCE_WAIT_MS)),
  ])
  const build = (playing && session && session.profile) || null
  const pack = build ? useProfiles.getState().profiles.find((p) => p.name === build) : undefined
  
  const slug = build && hasTauri() ? loadProfileSettings(build).catch(() => null) : Promise.resolve(null)
  const liveMeta = slug.then((st) => ({
    build: buildTag(build, st?.catalogPackSlug || st?.modpackSlug),
    mc: (pack && pack.version) || null,
    
    server: playing && session ? publicServerLabel(session.server, server || session.serverName, []) : null,
  }))
  const catalogPack = slug.then((st) => (st?.catalogPackSlug || '').trim() || null)
  const liveStatus = playing ? 'playing' : 'idle'
  if (!hasEpochAccount()) {
    void liveMeta.then((meta) => liveBeat(liveStatus, meta))
    return
  }
  
  
  void Promise.all([presence, liveMeta, catalogPack])
    .then(async ([discordUserId, meta, catalogSlug]) => {
      const state = {
        status: beat,
        server: (playing && (server || (session && (session.serverName || session.server)))) || null,
        serverIp: (playing && session && session.server) || null,
        build: (playing && session && session.profile) || null,
        gameNick: (playing && gameNick()) || null,
        catalogPack: (playing && catalogSlug) || null,
        discordUserId: discordUserId || null,
      }
      
      
      if (hasTauri()) void Promise.resolve(rememberBeat('/friends/presence/heartbeat', state)).catch((e) => console.warn('[launch] presence beat was not handed to the core', e))
      void rememberLiveBeat(liveStatus, meta).catch((e) => console.warn('[launch] online beat was not handed to the core', e))
      const key = beatKey(state)
      if (!presenceBeatDue(isPresenceTracked(), key, sentBeat, sendingBeat)) return
      sendingBeat = key
      try {
        const telemetry = await liveBeatPayload(liveStatus, meta).catch(() => null)
        const body = { ...state, ...(telemetry ? { telemetry } : {}) }
        const r = await presenceOverSocket(body).catch(() =>
          api('/friends/presence/heartbeat', { method: 'POST', body: JSON.stringify(body) }),
        )
        sentBeat = key
        setVerifiedSeconds((r as { verifiedSeconds?: number | null })?.verifiedSeconds ?? null)
      } finally {
        if (sendingBeat === key) sendingBeat = null
      }
    })
    .catch(() => {})
}


async function presenceOverSocket(body: unknown): Promise<unknown> {
  if (!isPresenceTracked()) throw new Error('no socket presence')
  return realtimeRpc(PRESENCE_RPC, body)
}


export function beatAfterReconnect() {
  sentBeat = null
  heartbeat('lobby')
}


export function ramMbFor(profile: string): number {
  const legacy = pendingLegacyRamMb(profile)
  if (legacy) void adoptLegacyRam(profile)
  return legacy
}




async function resolveAuth(profile: string | null, server?: string | null): Promise<{ nick: string; auth: LaunchAuth }> {
  const acc = getAccount()
  const offline: { nick: string; auth: LaunchAuth } = { nick: effectiveNick(), auth: { kind: 'offline' } }
  const native = isNativeGame(useProfiles.getState().profiles.find((p) => p.name === profile))
  const smp = serverNeedsEpochAuth(server)
  const epochOnly = native || smp || (await profileNeedsEpochAuth(profile))
  const kind = launchAuthKind(acc, hasEpochAccount(), epochOnly, epochGameNick())
  if (epochOnly) {
    const where = smp ? 'Epoch SMP' : 'OneBlock'
    if (kind !== 'epoch')
      throw new Error(native ? t(NATIVE_NEEDS_EPOCH) : t('{where} пускает только с аккаунтом Epoch: войди в Epoch и нажми «Играть» ещё раз', { where }))
    if (!native && acc && !isEpochKind(acc.kind)) showToast(t('{where}: заходим с аккаунтом Epoch', { where }))
    return epochAuth(offline.nick)
  }
  
  if (acc && kind === 'microsoft') {
    const ms = await ensureMsAuth(acc)
    if (ms) return { nick: acc.nick, auth: { kind: 'microsoft', accountId: ms.id, uuid: ms.uuid, xuid: ms.xuid } }
    const relogin = await uiChoice(
      t('Вход по лицензии Microsoft истёк — сессия Minecraft больше не действует. Онлайн-серверы такой запуск не примут: игра скажет «Вы не вошли в свой аккаунт Minecraft». Войти заново?'),
      {
        title: t('Лицензия не подтверждена'),
        confirmLabel: t('Войти заново'),
        cancelLabel: t('Играть офлайн'),
        danger: false,
      },
    )
    if (relogin === 'yes') {
      void startMsLogin()
      throw new Error(t('Вход по лицензии Microsoft истёк — подтверди аккаунт и запусти игру снова'))
    }
    if (relogin === 'dismiss') throw new Error(CANCELLED_TEXT)
    showToast(t('Играем офлайн: онлайн-серверы ответят «Вы не вошли в свой аккаунт Minecraft»'))
    return offline
  }
  if (kind !== 'epoch') return offline
  return epochAuth(offline.nick)
}


async function epochAuth(nick: string): Promise<{ nick: string; auth: LaunchAuth }> {
  return { nick, auth: { kind: 'epoch' } }
}

async function profileNeedsEpochAuth(profile: string | null): Promise<boolean> {
  if (!profile || !hasTauri()) return false
  const st = await loadProfileSettings(profile).catch(() => null)
  return !!st && (requiresEpochAuth(st.catalogPackSlug) || requiresEpochAuth(st.modpackSlug))
}


const ANTIVIRUS_BLOCK = /антивирус/i

async function explainAntivirusBlock(raw: string) {
  const defender = /Microsoft Defender/.test(raw)
  const choice = await uiChoice(coreErrorText(raw), {
    title: t('Антивирус мешает запуску'),
    confirmLabel: defender ? t('Открыть защиту Windows') : t('Открыть папку игры'),
    cancelLabel: t('Закрыть'),
    danger: false,
  })
  if (choice !== 'yes' || !hasTauri()) return
  if (defender) await openAntivirusSettings().catch(() => openGameFolder())
  else await openGameFolder()
}

export function showLaunchError(e: unknown) {
  const msg = String(e && (e as Error).message ? (e as Error).message : e).replace(/^Error:\s*/, '')
  
  if (/^Запуск отменён/.test(msg)) return
  surfaceLaunchFailure()
  if (ANTIVIRUS_BLOCK.test(msg)) {
    void explainAntivirusBlock(msg)
    return
  }
  showToast(/лиценз/i.test(msg) ? msg : t('Ошибка запуска: {error}', { error: tx(msg) }), 'error')
}

let launching = false
const setLaunching = (next: boolean) => {
  launching = next
  setLaunchBusy(next)
}


export const launchInProgress = () => launching

let cancelEpoch = 0
const CANCELLED_TEXT = CORE_LAUNCH_CANCELLED


export const JOIN_SKIPPED = 'launch-skipped'

export const joinStarted = (res: unknown) => res !== JOIN_SKIPPED

const RELAUNCH_SAME_KEY = 'relaunch-same-build'
const RELAUNCH_OTHER_KEY = 'relaunch-other-build'



function confirmSecondCopy(profile: string): Promise<boolean> {
  const list = useGame.getState().list
  if (!list.length) return Promise.resolve(true)
  const same = list.includes(profile)
  return uiConfirm(
    same
      ? t('Сборка «{name}» уже запущена. Вторая копия будет писать в те же миры — одиночный мир может испортиться. Запустить ещё раз?', { name: profile })
      : t('Уже запущена сборка «{running}». Запустить ещё и «{name}»? Игры поделят память компьютера.', { running: list[0] ?? '', name: profile }),
    {
      title: t('Игра уже запущена'),
      confirmLabel: t('Запустить ещё раз'),
      cancelLabel: t('Не запускать'),
      danger: same,
      rememberKey: same ? RELAUNCH_SAME_KEY : RELAUNCH_OTHER_KEY,
      rememberLabel: t('Больше не спрашивать'),
    },
  )
}

export function joinWithAuth(
  profile: string,
  world: string | null,
  server: string | null,
  serverName?: string | null,
  opts?: { confirmed?: boolean },
) {
  if (launching) {
    showToast(t('Игра уже запускается'))
    return Promise.resolve(JOIN_SKIPPED)
  }
  const running = useGame.getState().list
  
  if (!opts?.confirmed && running.length && !running.includes(profile))
    return confirmSecondCopy(profile).then((ok) => (ok ? doJoin(profile, world, server, serverName) : JOIN_SKIPPED))
  return doJoin(profile, world, server, serverName)
}

function doJoin(profile: string, world: string | null, server: string | null, serverName?: string | null) {
  if (launching) {
    showToast(t('Игра уже запускается'))
    return Promise.resolve(JOIN_SKIPPED)
  }
  
  if (!hasTauri()) return Promise.resolve(JOIN_SKIPPED)
  setLaunching(true)
  const before = gameSession()
  setGameSession(profile, server, serverName)
  pinJoinedServer(profile, world ? null : server, serverName)
  heartbeat('playing', serverName || server)
  let stage = 'prepare'
  let unlisten: UnlistenFn | null = null
  let finished = false
  listenLaunchProgress((p) => {
    if (p.stage) stage = String(p.stage).slice(0, 24)
  }).then((u) => {
    if (!u) return
    if (finished) u()
    else unlisten = u
  })
  const stopProgress = () => {
    finished = true
    if (unlisten) unlisten()
    unlisten = null
  }
  const epoch = cancelEpoch
  const clickedAt = performance.now()
  return prepareLaunch({
    freshen: () => Promise.resolve(),
    care: () => Promise.resolve(),
    auth: () => resolveAuth(profile, server),
  })
    .then((a) => {
      if (epoch !== cancelEpoch) throw new Error(CANCELLED_TEXT)
      void claimJoin(server ?? null)
      return quickPlay(profile, a.nick, ramMbFor(profile), world, server, a.auth, Math.round(performance.now() - clickedAt))
    })
    .then((res) => {
      
      const not = notLaunched(res)
      if (not) {
        useGame.getState().addRunning(profile)
        
        if (before && before.profile === profile) setGameSession(before.profile, before.server, before.serverName)
        const say = notLaunchedNotice(not, { running: t('Игра уже запущена'), starting: t('Игра уже запускается') })
        if (say) showToast(say)
        return JOIN_SKIPPED
      }
      useGame.getState().addRunning(profile)
      rememberTrayBuild(profile)
      awaitGameWindow(profile, false)
      rememberPlay(profile, world, server, serverName)
      return res
    })
    .catch((e) => {
      if (epoch !== cancelEpoch) throw e
      setGameSession(null)
      heartbeat('lobby')
      if (String(e).includes(CANCELLED_TEXT)) throw e
      
      const fail = launchFailure(e, stage, [
        [profile, '<build>'],
        [world, '<world>'],
        [serverName, '<server>'],
        [server, '<addr>'],
        [effectiveNick(), '<nick>'],
      ])
      const pr = useProfiles.getState().profiles.find((p) => p.name === profile)
      trackFailure('join', fail.text, {
        stage: fail.stage,
        detail: fail.detail,
        target: world ? 'world' : server ? 'server' : 'build',
        mc: pr?.version,
        loader: pr ? pr.loader || (pr.fabric ? 'fabric' : 'vanilla') : undefined,
      })
      throw e
    })
    .finally(() => {
      stopProgress()
      if (epoch === cancelEpoch) setLaunching(false)
    })
}


function pinJoinedServer(profile: string, server: string | null, serverName?: string | null) {
  if (!server || !hasTauri()) {
    void pinAutoAdd(profile).finally(() => pinHostServer(profile))
    return
  }
  void pinServerDat(profile, serverName || server, server)
    .catch((e) => console.warn('[join] servers.dat', e))
    .finally(() => pinHostServer(profile))
}

export function pinHostServer(profile: string) {
  if (!hasTauri() || !profile) return
  if (isNativeGame(useProfiles.getState().profiles.find((p) => p.name === profile))) return
  try {
    const raw = localStorage.getItem('m-host-pin')
    if (!raw) return
    const { name, addr } = JSON.parse(raw) as { name?: string; addr?: string }
    if (addr) void pinServerDat(profile, name || t('Мой сервер'), addr).catch(() => {})
  } catch {}
}


let waitingWindow = ''

const shownEarly = new Map<string, number>()
const EARLY_WINDOW_MS = 10_000

const closeWaitingCard = (profile: string) => {
  const ui = useUi.getState()
  if (ui.prelaunch.waiting === profile) ui.setPrelaunch({ open: false, waiting: '' })
}


export function awaitGameWindow(profile: string, card: boolean) {
  const early = shownEarly.get(profile)
  shownEarly.delete(profile)
  if (early && Date.now() - early < EARLY_WINDOW_MS) {
    useUi.getState().setPrelaunch({ open: false, waiting: '' })
    applyLaunchWindowMode()
    return
  }
  // Игра могла упасть раньше, чем мы дошли сюда: тогда карточку не открываем.
  if (!useGame.getState().list.includes(profile)) {
    applyLaunchWindowMode()
    return
  }
  waitingWindow = profile
  if (card) {
    useUi.getState().setPrelaunch({
      open: true,
      stage: PL_STAGES.length - 1,
      pct: 100,
      msg: t('Ждём окно игры: сборка с модами открывается до пары минут'),
      waiting: profile,
    })
  }
}


export function gameWindowShown(profile: string) {
  if (waitingWindow !== profile) {
    shownEarly.set(profile, Date.now())
    return
  }
  waitingWindow = ''
  closeWaitingCard(profile)
  applyLaunchWindowMode()
}


export function gameWindowNever(profile: string) {
  shownEarly.delete(profile)
  if (waitingWindow === profile) waitingWindow = ''
  closeWaitingCard(profile)
}


export function stopWaitingGame(profile: string) {
  gameWindowNever(profile)
  stopRunningGame(profile)
}


export function realLaunch(name: string) {
  if (launching) {
    showToast(t('Игра уже запускается'))
    return
  }
  const running = useGame.getState().list
  if (running.length) {
    const prof = name || useProfiles.getState().selected || 'default'
    
    
    if (running.includes(prof)) {
      void raiseRunning(prof)
        .then((outcome) => {
          const after = afterRaise(outcome, { running: t('Игра уже запущена'), starting: t('Игра уже запускается') })
          if (after.launch) doLaunch(name)
          else if (after.notice) showToast(after.notice)
        })
        .catch(() => doLaunch(name))
      return
    }
    void confirmSecondCopy(prof).then((ok) => {
      if (ok) doLaunch(name)
    })
    return
  }
  launchWithRoom(name)
}

let checkingRoom = false


function launchWithRoom(name: string) {
  if (checkingRoom) return
  checkingRoom = true
  void import('./launchFix')
    .then((m) => m.roomBeforeLaunch())
    .catch(() => true)
    .then((go) => {
      checkingRoom = false
      if (go) doLaunch(name)
    })
}

function doLaunch(name: string) {
  if (launching) {
    showToast(t('Игра уже запускается'))
    return
  }
  setLaunching(true)
  const launchStartedAt = performance.now()
  const sessionBefore = gameSession()
  const setPrelaunch = useUi.getState().setPrelaunch
  const pack = useProfiles.getState().profiles.find((p) => p.name === name)
  const ver = isNativeGame(pack) ? '' : pack ? (pack.version === 'latest' ? t('Minecraft последней версии') : 'Minecraft ' + pack.version) : t('Minecraft последней версии')
  setPrelaunch({ open: true, sub: ver ? name + ' · ' + ver : name, stage: 0, pct: 2, msg: t('Готовимся…'), mode: 'launch' })
  try {
    localStorage.setItem('m-last-' + name, String(Date.now()))
  } catch (e) {
    console.warn('[launch] last-played mark was not saved', e)
  }
  
  
  
  
  if (!hasTauri()) {
    setLaunching(false)
    return
  }
  try {
    setGameSession(name)
    heartbeat('playing')
  } catch {}
  const pinProf = name || useProfiles.getState().selected || ''
  void pinAutoAdd(pinProf).finally(() => pinHostServer(pinProf))
  
  let unlisten: UnlistenFn | null = null
  let finished = false
  const stopProgress = () => {
    finished = true
    if (unlisten) unlisten()
    unlisten = null
  }
  
  let lastStage = 'prepare'
  listenLaunchProgress((p) => {
    if (p.stage) lastStage = String(p.stage).slice(0, 24)
    setPrelaunch({ stage: STAGE_IDX[p.stage] ?? 0, pct: p.pct, msg: p.msg, ...(p.stage ? { label: stageLabel(p.stage) } : {}) })
  }).then((u) => {
    if (!u) return
    if (finished) u()
    else unlisten = u
  })
  const prof = name || useProfiles.getState().selected
  const epoch = cancelEpoch
  
  const inv = prepareLaunch({
    freshen: () => Promise.resolve(),
    care: () => import('./prelaunchCare').then((m) => m.prelaunchCareAndLook(prof || null)),
    auth: () => resolveAuth(prof || null),
  }).then((a) => {
    if (epoch !== cancelEpoch) throw new Error(CANCELLED_TEXT)
    void claimJoin(null)
    const prepMs = Math.round(performance.now() - launchStartedAt)
    return prof
      ? launchProfile(prof, a.nick, ramMbFor(prof), a.auth, prepMs)
      : launchGame('latest', a.nick, false, ramMbFor('default'), a.auth, prepMs)
  })
  const launched = prof ? useProfiles.getState().profiles.find((p) => p.name === prof) : null
  
  
  const launchInfo: Record<string, string> = {
    build: prof ? buildTag(prof) || 'default' : 'default',
    mc: (launched && launched.version) || 'latest',
    loader: (launched && (launched.loader || (launched.fabric ? 'fabric' : 'vanilla'))) || 'vanilla',
    ...launchAttribution('other'),
  }
  
  const packInfo = (): Promise<Record<string, string>> => prof
    ? loadProfileSettings(prof)
        .then((s) => {
          const pack = (s?.catalogPackSlug || '').trim()
          const out: Record<string, string> = {}
          if (pack) out.pack = pack
          if (pack) out.build = buildTag(prof, pack) || 'default'
          if (pack && s?.catalogPackVersion) out.packVersion = s.catalogPackVersion
          if (s?.modpackSlug) out.modpack = s.modpackSlug
          return out
        })
        .catch(() => ({}))
    : Promise.resolve({})
  inv
    .then((res) => {
      
      
      const not = notLaunched(res)
      if (not) {
        stopProgress()
        setPrelaunch({ open: false })
        if (not !== 'starting') useGame.getState().addRunning(prof || 'default')
        
        if (sessionBefore && sessionBefore.profile === name)
          setGameSession(sessionBefore.profile, sessionBefore.server, sessionBefore.serverName)
        const say = notLaunchedNotice(not, { running: t('Игра уже запущена'), starting: t('Игра уже запускается') })
        if (say) showToast(say)
        return
      }
      void packInfo().then((pack) => trackTimed('game_launch', launchStartedAt, { ...launchInfo, ...pack }))
      useGame.getState().addRunning(prof || 'default')
      if (prof) rememberTrayBuild(prof)
      window.dispatchEvent(new Event('epoch-game-started'))
      stopProgress()
      showToast(t('Игра запущена'))
      
      awaitGameWindow(prof || 'default', true)
      
      setTimeout(() => {
        if (!launching) void syncRunningGame()
      }, 3000)
      
      
      setTimeout(() => {
        const ui = useUi.getState()
        if (ui.prelaunch.waiting === (prof || 'default')) {
          ui.setPrelaunch({ open: false, waiting: '' })
          applyLaunchWindowMode()
        }
      }, 90_000)
    })
    .catch((err) => {
      stopProgress()
      
      
      if (epoch !== cancelEpoch) return
      setPrelaunch({ open: false })
      setGameSession(null)
      if (mentionsCancel(err)) return
      const host = failedHost(err)
      const fail = launchFailure(err, lastStage, [
        [prof, '<build>'],
        [effectiveNick(), '<nick>'],
      ])
      
      const failData = { code: fail.code, kind: fail.kind, stage: fail.stage }
      void packInfo().then((pack) => {
        trackTimed('game_launch', launchStartedAt, { ...failData, ...launchInfo, ...pack, ...(host ? { host } : {}) }, false)
        trackFailure('launch', fail.text, {
          stage: fail.stage,
          detail: fail.detail,
          mc: launchInfo.mc,
          loader: launchInfo.loader,
          pack: pack.pack,
        })
      })
      const text = String(err)
      const horizon = prof ? horizonReason(err) : null
      if (horizon && prof) {
        surfaceLaunchFailure()
        void import('./horizon')
          .then((m) => m.javaFallback(prof, horizon, () => realLaunch(prof)))
          .catch(() => showLaunchError(err))
        return
      }
      if (prof) {
        
        void import('./launchFix')
          .then(async (m) => {
            const fix = m.classifyLaunchError(text)
            if (!fix) return showLaunchError(err)
            surfaceLaunchFailure()
            if (await m.offerLaunchFix(prof, fix)) realLaunch(prof)
          })
          .catch(() => showLaunchError(err))
        return
      }
      showLaunchError(err)
    })
    .finally(() => {
      if (epoch === cancelEpoch) setLaunching(false)
    })
}

let plTimer: ReturnType<typeof setInterval> | null = null


export async function withLaunchPrep<T>(sub: string, work: (wanted: () => boolean) => Promise<T>): Promise<{ value: T } | null> {
  const epoch = cancelEpoch
  const wanted = () => epoch === cancelEpoch
  const setPrelaunch = useUi.getState().setPrelaunch
  setPrelaunch({ open: true, sub, stage: 0, pct: 2, msg: t('Готовимся…'), mode: 'launch' })
  
  let unlisten: UnlistenFn | null = null
  let finished = false
  const stopProgress = () => {
    finished = true
    if (unlisten) unlisten()
    unlisten = null
  }
  
  listenLaunchProgress((p) => {
    if (wanted()) setPrelaunch({ stage: STAGE_IDX[p.stage] ?? 0, pct: p.pct, msg: p.msg, ...(p.stage ? { label: stageLabel(p.stage) } : {}) })
  }).then((u) => {
    if (!u) return
    if (finished) u()
    else unlisten = u
  })
  try {
    const value = await work(wanted)
    return wanted() ? { value } : null
  } finally {
    stopProgress()
    if (wanted()) setPrelaunch({ open: false })
  }
}

export function startPrelaunch(name: string) {
  runPrelaunch(name)
}

function runPrelaunch(name: string) {
  const setPrelaunch = useUi.getState().setPrelaunch
  let stage = 0
  let prog = 0
  setPrelaunch({ open: true, sub: name, stage, pct: prog, msg: null, mode: 'launch' })
  if (plTimer) clearInterval(plTimer)
  plTimer = setInterval(() => {
    prog += Math.random() * 7 + 3
    if (prog >= (stage + 1) * 25) stage = Math.min(stage + 1, 3)
    if (prog >= 100) {
      prog = 100
      stage = 4
      setPrelaunch({ stage, pct: prog })
      if (plTimer) clearInterval(plTimer)
      setTimeout(() => {
        setPrelaunch({ open: false })
        showToast(t('Игра запущена — лаунчер свернётся'))
      }, 900)
      return
    }
    setPrelaunch({ stage, pct: prog })
  }, 260)
}

export function cancelPrelaunch() {
  cancelEpoch++
  if (plTimer) clearInterval(plTimer)
  const ui = useUi.getState()
  
  
  const repair = ui.prelaunch.mode === 'repair'
  if (hasTauri()) cancelLaunch().catch((e) => console.warn('[launch] the core did not confirm the cancel', e))
  if (repair) {
    ui.setPrelaunch({ msg: t('Отменяем…') })
    return
  }
  ui.setPrelaunch({ open: false })
  setLaunching(false)
  showToast(t('Запуск отменён'))
}
