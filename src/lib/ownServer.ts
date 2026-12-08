import { canonAddr } from './serverAddr'

export const ONEBLOCK_PACK = 'oneblock-metalabs'

/** The OneBlock gate asks our session server whether the player joined, never Mojang's. */
export const requiresEpochAuth = (packSlug: string | null | undefined): boolean => packSlug === ONEBLOCK_PACK

/**
 * Epoch SMP (дуэли по тир-листу) пускает и лицензию, но плагин сразу кикает
 * не-Epoch аккаунт: тир пишется на аккаунт Epoch. Вход туда — только с ним.
 */
export const EPOCH_SMP_ADDR = 'mpvp.epoch.host'
/** Тот же сервер под адресом сайта (epoch.net/tiers): smp.epoch.net. */
const EPOCH_SMP_ADDRS = [EPOCH_SMP_ADDR, 'smp.epoch.net'].map((a) => canonAddr(a))
export const serverNeedsEpochAuth = (addr: string | null | undefined): boolean =>
  !!addr && !!addr.trim() && EPOCH_SMP_ADDRS.includes(canonAddr(addr))

/** OneBlock runs on 1.7.10 through its own client: its address is recognised for live stats only. */
export const OWN_SERVER_ADDR = 'proxy-1.metalabsmc.net:25567'

export const isOwnServerAddr = (addr: string | null | undefined): boolean =>
  !!addr && !!addr.trim() && canonAddr(addr) === canonAddr(OWN_SERVER_ADDR)
