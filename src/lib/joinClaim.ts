import { api, hasEpochAccount } from './api'
import { getAccount, isEpochKind, epochGameNick, type Account } from '../state/accounts'
import { useGame } from '../state/game'


export const CLAIM_EVERY_MS = 50_000



export function claimsJoin(acc: Account | null, epochSession: boolean, profileNick: string): boolean {
  if (!acc || !epochSession) return false
  if (isEpochKind(acc.kind)) return true
  return acc.kind === 'offline' && !!profileNick && acc.nick === profileNick
}



export function claimHost(raw: string | null | undefined): string {
  const host = String(raw || '').trim().toLowerCase()
  if (!host || host.length > 255 || /\s/.test(host) || !/[a-z0-9]/.test(host)) return ''
  return host
}

let target = ''





export async function claimJoin(server?: string | null): Promise<void> {
  if (server !== undefined) target = claimHost(server)
  if (!target || !claimsJoin(getAccount(), hasEpochAccount(), epochGameNick())) return
  await api('/hosting/auth-fallback/claim', { method: 'POST', body: JSON.stringify({ host: target }) }).catch(() => undefined)
}

export function watchJoinClaims(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null
  const sync = (running: boolean) => {
    if (running && !timer) {
      timer = setInterval(() => void claimJoin(), CLAIM_EVERY_MS)
    } else if (!running && timer) {
      clearInterval(timer)
      timer = null
      target = ''
    }
  }
  sync(useGame.getState().list.length > 0)
  const unsubscribe = useGame.subscribe((s) => sync(s.list.length > 0))
  return () => {
    unsubscribe()
    sync(false)
  }
}
