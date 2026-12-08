

import { hasTauri } from '../ipc/tauri'
import { sessionStatus } from '../ipc/commands'

export const SECRETS_CHANGED_EVENT = 'epoch-secrets-changed'



let epoch = false
const accounts = new Map<string, boolean>()
let readyPromise: Promise<SessionCheck> | null = null


export type SessionCheck = 'ok' | 'failed'

const CHECK_RETRY_MS = [300, 800, 1500]

function announce() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SECRETS_CHANGED_EVENT))
}

export function hasEpochSession(): boolean {
  return epoch
}

export function hasAccountSession(id: string): boolean {
  return !!accounts.get(id)
}

function knownAccountIds(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem('m-accounts') || '[]')
    return Array.isArray(list) ? list.map((a: { id?: string }) => String(a && a.id ? a.id : '')).filter(Boolean) : []
  } catch {
    return []
  }
}


function dropLegacyTokens() {
  localStorage.removeItem('m-token')
  localStorage.removeItem('m-mc-token')
  try {
    const list = JSON.parse(localStorage.getItem('m-accounts') || '[]')
    if (!Array.isArray(list)) return
    const stripped = list.filter((a: { token?: string }) => a && a.token)
    if (!stripped.length) return
    stripped.forEach((a: { token?: string }) => delete a.token)
    localStorage.setItem('m-accounts', JSON.stringify(list))
  } catch {}
}


export async function refreshSessionState(retries = 0): Promise<SessionCheck> {
  if (!hasTauri()) {
    epoch = false
    accounts.clear()
    announce()
    return 'ok'
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const s = await sessionStatus(knownAccountIds())
      epoch = !!s.epoch
      accounts.clear()
      Object.entries(s.accounts || {}).forEach(([id, present]) => accounts.set(id, !!present))
      announce()
      return 'ok'
    } catch (e) {
      if (attempt >= retries) {
        console.warn('[secure] session status is unknown', e)
        return 'failed'
      }
      await new Promise((r) => setTimeout(r, CHECK_RETRY_MS[Math.min(attempt, CHECK_RETRY_MS.length - 1)]))
    }
  }
}

export function initSecrets(): Promise<SessionCheck> {
  if (readyPromise) return readyPromise
  dropLegacyTokens()
  readyPromise = refreshSessionState(CHECK_RETRY_MS.length)
  return readyPromise
}
