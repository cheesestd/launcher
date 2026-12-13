

import { create } from 'zustand'
import { hasTauri } from '../ipc/tauri'
import { epochLoginPoll, openUrl } from '../ipc/commands'
import { EPOCH_USER_KEY, useAccounts } from './accounts'
import { resetGameNick } from './gameNick'
import { showToast } from './ui'
import { enterApp } from '../lib/session'
import { refreshSessionState } from '../lib/secure'
import { copyText } from '../lib/clipboard'
import { copyLink } from '../lib/links'
import { api } from '../lib/api'
import { flushTelemetry, track, trackFailure } from '../lib/telemetry'
import { markEpochEver, epochEver } from './onboarding'
import { firstRunState, gameStepDue, hasGameAccount, startGameStep } from './firstRun'
import { apiErrorText, isTransientApiError } from '../lib/apiError'
import { loginPollDelayMs, pokeGate, readLoginChannel } from '../lib/realtimePace'
import { watchLoginChannel, type LoginWatch } from '../lib/loginRealtime'
import { withInviteRef } from '../lib/referrals'
const checkOfflineEntry = () => import('../lib/offlineEntry').then((m) => m.checkOfflineEntry())
import { t, useI18n } from '../i18n'

interface LauncherInit {
  deviceCode: string
  userCode: string
  verifyUrl: string
  expiresInSec: number
  intervalSec: number
}

type LauncherUser = { id: string; email: string; nickname: string | null } | null | undefined

interface LoginState {
  webLabel: string
  webBusy: boolean
  hintShown: boolean
  hintText: string
  userCode: string
  verifyUrl: string
  
  done: number
  set: (patch: Partial<LoginState>) => void
}

const idleLabel = (): string => t('Войти через аккаунт Epoch')




const manualHint = (): string => t('Подтверди код на странице Epoch. Не открылась — зайди на auth.cheesestd.xyz/launcher и введи код там.')

export const useLogin = create<LoginState>((set) => ({
  webLabel: idleLabel(),
  webBusy: false,
  hintShown: false,
  hintText: '',
  userCode: '',
  verifyUrl: '',
  done: 0,
  set: (patch) => set(patch as LoginState),
}))


useI18n.subscribe(() => {
  if (!useLogin.getState().webBusy) useLogin.getState().set({ webLabel: idleLabel() })
})

const openUrlAnywhere = (url: string) => {
  if (hasTauri()) openUrl(url)
  else window.open(url, '_blank')
}

let pollTimer: ReturnType<typeof setTimeout> | null = null
let loginWatch: LoginWatch | null = null
let loginFlow = 0






let issued: { init: LauncherInit; deadline: number } | null = null

const REUSE_MARGIN_MS = 30_000

function reusableInit(): LauncherInit | null {
  if (!issued) return null
  if (Date.now() > issued.deadline - REUSE_MARGIN_MS) {
    issued = null
    return null
  }
  return issued.init
}

function resetLogin(hint?: string, dropCode = false) {
  if (dropCode) issued = null
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
  loginFlow += 1
  loginWatch?.stop()
  loginWatch = null
  useLogin.getState().set({
    webBusy: false,
    webLabel: idleLabel(),
    userCode: '',
    verifyUrl: '',
    hintShown: !!hint,
    hintText: hint || '',
  })
}

function nickFromUser(user: LauncherUser): string {
  if (!user) return 'Epoch'
  if (user.nickname) return user.nickname
  const local = (user.email || '').split('@')[0]
  return local || 'Epoch'
}



function adoptUser(user: LauncherUser) {
  const id = (user && user.id) || ''
  const prev = localStorage.getItem(EPOCH_USER_KEY) || ''
  if (prev && prev !== id) resetGameNick()
  if (id) localStorage.setItem(EPOCH_USER_KEY, id)
  else localStorage.removeItem(EPOCH_USER_KEY)
}



function loginStartError(e: unknown): string {
  const text = String(e)
  if (text.includes('429') || text.toLowerCase().includes('too many')) {
    return t('Слишком много попыток входа подряд. Подожди пару минут и нажми «Войти» ещё раз.')
  }
  return apiErrorText(e, t('Не удалось начать вход'))
}

export function cancelWebLogin() {
  resetLogin()
}

export function copyVerifyLink() {
  void copyLink(useLogin.getState().verifyUrl)
}

export async function copyUserCode() {
  const code = useLogin.getState().userCode
  if (!code) {
    showToast(t('Код ещё не пришёл — подожди пару секунд'))
    return
  }
  showToast((await copyText(code)) ? t('Код скопирован: {code}', { code }) : t('Скопируй код вручную: {code}', { code }), code ? undefined : 'error')
}

function openAuthPage(url: string, register: boolean) {
  if (!register) return openUrlAnywhere(withInviteRef(url))
  try {
    const target = new URL(url)
    target.searchParams.set('register', '1')
    return openUrlAnywhere(withInviteRef(target.toString()))
  } catch {
    return openUrlAnywhere(withInviteRef(url))
  }
}

export async function startWebLogin(reopen = false, register = false) {
  const s = useLogin.getState()
  if (s.webBusy) {
    if (reopen && s.verifyUrl) openAuthPage(s.verifyUrl, register)
    return
  }
  if (!hasTauri()) {
    showToast(t('Вход через аккаунт Epoch доступен только в приложении лаунчера'), 'error')
    return
  }
  s.set({ webBusy: true, webLabel: t('Ждём подтверждения…') })
  const flow = loginFlow
  let init: LauncherInit
  const reused = reusableInit()
  if (reused) {
    init = reused
  } else {
    try {
      init = await api<LauncherInit>('/auth/launcher/init', {
        method: 'POST',
        body: JSON.stringify({ clientName: 'Epoch Launcher' }),
      })
    } catch (e) {
      if (flow !== loginFlow) return
      resetLogin()
      trackFailure('login', e, { provider: 'epoch', step: 'init' })
      showToast(loginStartError(e), 'error')
      if (isTransientApiError(e)) void checkOfflineEntry()
      return
    }
    issued = { init, deadline: Date.now() + Math.max(60, init.expiresInSec) * 1000 }
    
    if (flow !== loginFlow) return
  }

  
  useLogin.getState().set({
    userCode: init.userCode,
    verifyUrl: init.verifyUrl,
    hintShown: true,
    hintText: manualHint(),
  })
  openAuthPage(init.verifyUrl, register)
  void copyText(init.userCode).then((copied) => {
    if (!copied || useLogin.getState().userCode !== init.userCode) return
    useLogin.getState().set({ hintText: t('Код скопирован. {hint}', { hint: manualHint() }) })
  })

  const deadline = issued ? issued.deadline : Date.now() + Math.max(60, init.expiresInSec) * 1000
  const intervalMs = Math.max(2, init.intervalSec || 3) * 1000
  let polling = false
  const schedule = () => {
    if (pollTimer) clearTimeout(pollTimer)
    pollTimer = setTimeout(() => void poll(), loginPollDelayMs(!!loginWatch?.subscribed(), intervalMs))
  }
  
  const gate = pokeGate(
    () => polling,
    () => {
      if (flow !== loginFlow) return
      if (pollTimer) clearTimeout(pollTimer)
      void poll()
    },
  )

  const poll = async () => {
    if (Date.now() > deadline) {
      resetLogin(t('Время вышло — нажми «Войти» ещё раз.'), true)
      return
    }
    let r
    polling = true
    try {
      r = await epochLoginPoll(init.deviceCode)
    } catch (e) {
      polling = false
      if (flow !== loginFlow) return
      if (isTransientApiError(e)) {
        pollTimer = setTimeout(() => void poll(), intervalMs)
        return
      }
      const reason = apiErrorText(e, t('Не удалось сохранить вход'))
      trackFailure('login', e, { provider: 'epoch', step: 'poll' })
      resetLogin(reason, true)
      showToast(reason, 'error')
      return
    }
    if (r.status === 'ok') {
      const nick = nickFromUser(r.user)
      adoptUser(r.user)
      
      await refreshSessionState(3)
      const returning = epochEver()
      markEpochEver()
      useAccounts.getState().add({ nick, kind: 'epoch' })
      resetLogin(undefined, true)
      useLogin.getState().set({ done: useLogin.getState().done + 1 })
      if (gameStepDue({ returning, state: firstRunState(), hasGame: hasGameAccount() })) startGameStep()
      else enterApp()
      track('account_link', { kind: 'epoch' })
      void flushTelemetry()
      showToast(t('Вход выполнен: {nick}', { nick }))
      return
    }
    if (flow !== loginFlow) return
    if (r.status === 'denied') {
      resetLogin(t('Вход отклонён на сайте.'), true)
      showToast(t('Вход отклонён'))
      return
    }
    if (r.status === 'expired') {
      resetLogin(t('Код устарел — нажми «Войти» ещё раз.'), true)
      return
    }
    polling = false
    const channel = readLoginChannel(r.channel)
    if (channel && !loginWatch)
      loginWatch = watchLoginChannel(channel, gate.poke, () => {
        if (flow === loginFlow && !polling) schedule()
      })
    if (gate.take()) {
      void poll()
      return
    }
    schedule()
  }

  pollTimer = setTimeout(() => void poll(), intervalMs)
}
