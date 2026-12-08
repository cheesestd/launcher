







export function beatStatus(
  asked: string | undefined,
  hasSession: boolean,
  coreAvailable: boolean,
): 'playing' | 'lobby' {
  if (!coreAvailable) return 'lobby'
  if (asked === 'playing') return 'playing'
  return hasSession && (!asked || asked === 'lobby') ? 'playing' : 'lobby'
}

export interface BeatState {
  status: string
  server: string | null
  serverIp: string | null
  build: string | null
  gameNick: string | null
  catalogPack: string | null
  discordUserId: string | null
}

export function beatKey(s: BeatState): string {
  return JSON.stringify([s.status, s.server, s.serverIp, s.build, s.gameNick, s.catalogPack, s.discordUserId])
}


export function presenceBeatDue(tracked: boolean, key: string, sent: string | null, sending: string | null): boolean {
  if (!tracked) return true
  return key !== sent && key !== sending
}


export const STATS_SYNC_EVERY_MS = 10 * 60_000

export function statsSyncDue(lastAt: number, now: number): boolean {
  return now - lastAt >= STATS_SYNC_EVERY_MS
}
