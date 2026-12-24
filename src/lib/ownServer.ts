import { canonAddr } from './serverAddr'

export const ONEBLOCK_PACK = 'oneblock-metalabs'


export const requiresEpochAuth = (packSlug: string | null | undefined): boolean => packSlug === ONEBLOCK_PACK


export const EPOCH_SMP_ADDR = 'mpvp.epoch.host'

const EPOCH_SMP_ADDRS = [EPOCH_SMP_ADDR, 'smp.epoch.net'].map((a) => canonAddr(a))
export const serverNeedsEpochAuth = (addr: string | null | undefined): boolean =>
  !!addr && !!addr.trim() && EPOCH_SMP_ADDRS.includes(canonAddr(addr))


export const OWN_SERVER_ADDR = 'proxy-1.metalabsmc.net:25567'

export const isOwnServerAddr = (addr: string | null | undefined): boolean =>
  !!addr && !!addr.trim() && canonAddr(addr) === canonAddr(OWN_SERVER_ADDR)

export const MANAGED_SERVER_ADDR = '45.93.200.58:25565'

export const isManagedServerAddr = (addr: string | null | undefined): boolean =>
  !!addr && !!addr.trim() && canonAddr(addr) === canonAddr(MANAGED_SERVER_ADDR)
