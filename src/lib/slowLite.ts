

export const SLOW_LITE_KEY = 'm-slow-lite-since'
export const SLOW_LITE_TTL_MS = 7 * 24 * 3600 * 1000


export const STUTTER_GRACE_MS = 15_000


export function slowLite(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(SLOW_LITE_KEY) || 0) || 0
    return at > 0 && now - at < SLOW_LITE_TTL_MS
  } catch {
    return false
  }
}
