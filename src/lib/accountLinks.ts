import { api, hasEpochAccount } from './api'
import { isEpochKind, useAccounts, type Account } from '../state/accounts'

type LinkKind = 'epoch' | 'microsoft' | 'offline'

interface LinkPayload {
  kind: LinkKind
  nick: string
  uuid?: string
}

const PENDING_KEY = 'm-account-links-pending'

const kindOf = (account: Account): LinkKind | null => {
  if (isEpochKind(account.kind)) return 'epoch'
  if (account.kind === 'microsoft') return 'microsoft'
  if (account.kind === 'offline') return 'offline'
  return null
}

const payloadOf = (account: Account): LinkPayload | null => {
  const kind = kindOf(account)
  if (!kind || !account.nick.trim()) return null
  const uuid = kind === 'microsoft' ? account.uuid : undefined
  return { kind, nick: account.nick.trim(), ...(uuid ? { uuid } : {}) }
}

const keyOf = (payload: LinkPayload): string =>
  [payload.kind, payload.kind === 'offline' ? payload.nick : payload.uuid || payload.nick].join('|')

const readPending = (): LinkPayload[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]')
    return Array.isArray(raw)
      ? raw.filter((item): item is LinkPayload =>
          !!item && typeof item.kind === 'string' && typeof item.nick === 'string')
      : []
  } catch {
    return []
  }
}

const writePending = (list: LinkPayload[]): void => {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list))
    else localStorage.removeItem(PENDING_KEY)
  } catch {
    void 0
  }
}

let syncing = false
let syncAgain = false

async function flushLinks(): Promise<void> {
  if (syncing) {
    syncAgain = true
    return
  }
  syncing = true
  try {
    do {
      syncAgain = false
      if (!hasEpochAccount()) return
      const pending = new Map<string, LinkPayload>()
      for (const item of readPending()) pending.set(keyOf(item), item)
      for (const account of useAccounts.getState().list) {
        const payload = payloadOf(account)
        if (payload) pending.set(keyOf(payload), payload)
      }
      if (!pending.size) break
      const failed: LinkPayload[] = []
      for (const payload of pending.values()) {
        try {
          await api('/launcher/accounts/link', {
            method: 'POST',
            body: JSON.stringify(payload),
          })
        } catch {
          failed.push(payload)
        }
      }
      writePending(failed)
    } while (syncAgain && hasEpochAccount())
  } finally {
    syncing = false
  }
}

export function syncAccountLinks(): void {
  if (!hasEpochAccount()) return
  void flushLinks().catch(() => undefined)
}

export function linkAccount(account: Account): void {
  if (!hasEpochAccount()) return
  const payload = payloadOf(account)
  if (!payload) return
  const pending = readPending()
  if (!pending.some((item) => keyOf(item) === keyOf(payload))) {
    pending.push(payload)
    writePending(pending)
  }
  syncAccountLinks()
}
