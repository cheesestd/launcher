
import type { Account } from '../state/accounts'


export const WARM_EVERY_MS = 10 * 60 * 1000

export const WARM_QUIET_MS = 2000

export const MS_RENEW_AHEAD_MS = 10 * 60 * 1000

export interface WarmFacts {
  profile: string | null
  now: number
  last: number | undefined
  launching: boolean
  installing: boolean
  hidden: boolean
}


export function warmDue(f: WarmFacts): boolean {
  if (!f.profile || f.launching || f.installing || f.hidden) return false
  return f.last === undefined || f.now - f.last >= WARM_EVERY_MS
}


export function msTokenEndsSoon(a: Pick<Account, 'kind' | 'exp'> | null, now: number): boolean {
  return !!a && a.kind === 'microsoft' && !!a.exp && a.exp > now && a.exp - now < MS_RENEW_AHEAD_MS
}
