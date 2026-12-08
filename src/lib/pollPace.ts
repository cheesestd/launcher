import { backoffDelayMs } from './net/backoff'

export const POLL_BASE_MS = 5_000
export const POLL_SERVER_MAX_MS = 30_000
export const POLL_HIDDEN_MIN_MS = 30_000
export const POLL_FAIL_MAX_MS = 120_000
export const POLL_AFTER_WAIT_MS = 1_000

export const POLL_HELD_MS = 20_000


export function pollIntervalFrom(value: unknown): number {
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) return POLL_BASE_MS
  return Math.min(POLL_SERVER_MAX_MS, Math.max(POLL_BASE_MS, Math.round(ms)))
}


export function pollDelayMs(
  serverMs: number,
  failures: number,
  hidden: boolean,
  random: () => number = Math.random,
  waited = false,
): number {
  if (failures > 0) {
    const regular = hidden ? Math.max(POLL_HIDDEN_MIN_MS, serverMs) : Math.max(POLL_HELD_MS, serverMs)
    return backoffDelayMs(failures, { baseMs: regular, capMs: POLL_FAIL_MAX_MS, random })
  }
  
  
  const base = hidden ? Math.max(POLL_HIDDEN_MIN_MS, serverMs) : waited ? POLL_AFTER_WAIT_MS : serverMs
  const spread = 0.8 + random() * 0.4
  return Math.round(base * spread)
}
