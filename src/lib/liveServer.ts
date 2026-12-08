
import { isOwnServerAddr, serverNeedsEpochAuth } from './ownServer'

const key = (ip: string) =>
  (ip || '')
    .trim()
    .toLowerCase()
    .replace(/:25565$/, '')

const OUR_HOSTS = /(^|\.)(epoch\.net|epoch\.host|mcru\.me)(:\d+)?$/


export function publicServerLabel(
  addr: string | null | undefined,
  name: string | null | undefined,
  rated: readonly { slug?: string | null; ip?: string | null }[],
): string | null {
  const k = key(addr || '')
  if (!k) return null
  const ours = isOwnServerAddr(addr) || serverNeedsEpochAuth(addr) || OUR_HOSTS.test(k)
  if (!ours && !rated.some((s) => s.slug && key(s.ip || '') === k)) return null
  return (name || addr || '').slice(0, 64) || null
}
