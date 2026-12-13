
import { api, forgetSharedGets, hasEpochAccount } from './api'
import { clearCosmeticAssets } from './cosmeticsAssets'
import { dropCosmeticToken } from './cosmeticsApi'
import { EPOCH_USER_KEY, useAccounts } from '../state/accounts'
import { syncAuth } from '../state/auth'
import { refreshPlayStats } from '../state/playStats'
import { refreshProfiles } from '../state/profiles'
import { refreshGameNick } from '../state/gameNick'
import { showToast, useUi } from '../state/ui'
import { hasTauri } from '../ipc/tauri'
import { epochLogout } from '../ipc/commands'
import { refreshSessionState } from './secure'
import { playSound } from './sound'
import { maybeStartOnboarding } from '../state/onboarding'
import { noteAppRun } from '../state/navHint'
import { loadPrivacy, usePrivacy } from './privacy'
import { track } from './telemetry'
import { errorText } from './errorReport'
import { t } from '../i18n'

export interface EpochProfile {
  nickname?: string
  avatarUrl?: string
}

export let EPOCH_PROFILE: EpochProfile | null = null

export async function loadEpochProfile(): Promise<EpochProfile | null> {
  if (!hasEpochAccount()) return null
  try {
    const me = await api<EpochProfile>('/users/me')
    EPOCH_PROFILE = me
    const { list, save } = useAccounts.getState()
    const i = list.findIndex((x) => x.kind === 'epoch' || x.kind === 'tg')
    if (i >= 0 && me.nickname) {
      const l = list.slice()
      l[i] = { ...l[i], nick: me.nickname }
      save(l)
    }
    return me
  } catch {
    return null
  }
}


export function enterApp(again = false) {
  if (!again) playSound('login')
  forgetSharedGets()
  useUi.getState().setLogged(true)
  syncAuth()
  void refreshProfiles()
  void loadEpochProfile()
  void refreshPlayStats()
  void refreshGameNick()
  if (!again) void maybeStartOnboarding()
  if (!again) noteAppRun()
  
  
  void loadPrivacy(true)
}


function forgetSessionView() {
  forgetSharedGets()
  clearCosmeticAssets()
  dropCosmeticToken()
  EPOCH_PROFILE = null
  localStorage.removeItem(EPOCH_USER_KEY)
  
  
  usePrivacy.setState({ loaded: false, error: '', saving: null })
}


const SIGN_OUT_RECHECK_MS = 3000
const SIGN_OUT_RECHECKS = 5

function recheckSignOut(left: number) {
  void refreshSessionState().then((check) => {
    if (check === 'failed' && left > 0) setTimeout(() => recheckSignOut(left - 1), SIGN_OUT_RECHECK_MS)
  })
}

function dropEpochSession() {
  forgetSessionView()
  if (!hasTauri()) return
  void epochLogout().then(
    () => refreshSessionState(),
    (e: unknown) => {
      showToast(t(errorText(e)), 'error')
      recheckSignOut(SIGN_OUT_RECHECKS)
    },
  )
}


export type LoginReason = 'button' | 'fresh' | 'start-no-session' | 'start-no-account' | 'expired' | 'back-online'


export const noAccountReason = (everSignedIn: boolean): LoginReason => (everSignedIn ? 'start-no-account' : 'fresh')

const UNTRACKED_REASONS: LoginReason[] = ['button', 'fresh']


export function showLogin(reason: LoginReason = 'button') {
  if (!UNTRACKED_REASONS.includes(reason)) track('error', { where: 'session_lost', code: reason }, { ok: false })
  
  
  if (reason === 'expired') {
    forgetSessionView()
    void refreshSessionState()
  }
  useUi.getState().setLogged(false)
  syncAuth()
}


export function signOut() {
  dropEpochSession()
  const acc = useAccounts.getState()
  acc.list
    .filter((a) => a.kind === 'epoch' || a.kind === 'tg')
    .forEach((a) => acc.remove(a.id))
  showLogin()
  track('error', { where: 'session_lost', code: 'user' }, { ok: false })
  void refreshGameNick()
}
