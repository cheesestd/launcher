
import { create } from 'zustand'
import { api, hasEpochAccount } from './api'
import { t } from '../i18n'





const PRIVACY_PATH = '/users/me/privacy'

export interface PrivacySettings {
  
  showActivity: boolean
  
  showFriends: boolean
  
  showPlaytime: boolean
  
  showAchievements: boolean
  
  showMarket: boolean
  
  showServers: boolean
}

export type PrivacyFlag = keyof PrivacySettings

export const PRIVACY_FIELDS: PrivacyFlag[] = [
  'showActivity',
  'showServers',
  'showPlaytime',
  'showFriends',
  'showAchievements',
  'showMarket',
]



const DEFAULTS: PrivacySettings = {
  showActivity: true,
  showFriends: true,
  showPlaytime: true,
  showAchievements: true,
  showMarket: true,
  showServers: true,
}

function normalize(raw: unknown): PrivacySettings {
  const o = (raw || {}) as Record<string, unknown>
  const out = { ...DEFAULTS }
  for (const k of PRIVACY_FIELDS) if (o[k] !== undefined) out[k] = o[k] !== false
  return out
}





const MIRROR_KEY = 'm-privacy'

const LEGACY_STATS_KEY = 'm-share-stats'

function readMirror(): PrivacySettings {
  let raw: unknown = null
  try {
    raw = JSON.parse(localStorage.getItem(MIRROR_KEY) || 'null')
  } catch {}
  const base = normalize(raw)
  if (!raw && localStorage.getItem(LEGACY_STATS_KEY) === '0') base.showPlaytime = false
  return base
}

function writeMirror(s: PrivacySettings) {
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify(s))
    
    
    localStorage.setItem(LEGACY_STATS_KEY, s.showPlaytime ? '1' : '0')
  } catch {}
}

interface PrivacyState {
  settings: PrivacySettings
  
  loaded: boolean
  loading: boolean
  error: string
  saving: keyof PrivacySettings | null
  load: (force?: boolean) => Promise<void>
  patch: (part: Partial<PrivacySettings>) => Promise<void>
}

export const usePrivacy = create<PrivacyState>((set, get) => ({
  settings: readMirror(),
  loaded: false,
  loading: false,
  error: '',
  saving: null,
  load: async (force) => {
    if (!hasEpochAccount()) return
    const st = get()
    if (st.loading || (st.loaded && !force)) return
    set({ loading: true, error: '' })
    try {
      const s = normalize(await api<unknown>(PRIVACY_PATH))
      writeMirror(s)
      set({ settings: s, loaded: true, loading: false })
    } catch {
      set({ loading: false, error: t('Не удалось загрузить настройки приватности') })
    }
  },
  
  
  patch: async (part) => {
    if (!hasEpochAccount()) throw new Error(t('нужен аккаунт Epoch'))
    const field = (Object.keys(part)[0] || null) as keyof PrivacySettings | null
    set({ saving: field, error: '' })
    try {
      const s = normalize(await api<unknown>(PRIVACY_PATH, { method: 'PATCH', body: JSON.stringify(part) }))
      writeMirror(s)
      set({ settings: s, loaded: true, saving: null })
    } catch (e) {
      set({ saving: null, error: t('Не удалось сохранить — попробуй ещё раз') })
      throw e
    }
  },
}))

export const loadPrivacy = (force?: boolean) => usePrivacy.getState().load(force)
export const privacySettings = (): PrivacySettings => usePrivacy.getState().settings
