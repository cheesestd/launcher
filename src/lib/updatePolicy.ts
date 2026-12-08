




export function isCriticalRelease(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  const doc = raw as { critical?: unknown; platforms?: unknown }
  if (doc.critical === true) return true
  
  const entries = doc.platforms && typeof doc.platforms === 'object' ? Object.values(doc.platforms as object) : []
  return entries.length > 0 && entries.every((e) => !!e && typeof e === 'object' && (e as { critical?: unknown }).critical === true)
}

const MIN = 60_000

const CHECK_EVERY_MS = 30 * MIN
const CHECK_MAX_GAP_MS = 6 * 60 * MIN


export function checkGapMs(failures: number): number {
  if (failures <= 0) return CHECK_EVERY_MS
  return Math.min(CHECK_MAX_GAP_MS, CHECK_EVERY_MS * 2 ** Math.min(failures, 8))
}


export class CheckBackoff {
  private failures = 0
  private notBefore = 0

  allowed(now = Date.now()): boolean {
    return now >= this.notBefore
  }

  failed(now = Date.now()): void {
    this.failures += 1
    this.notBefore = now + checkGapMs(this.failures)
  }

  worked(): void {
    this.failures = 0
    this.notBefore = 0
  }

  get streak(): number {
    return this.failures
  }
}


export class FailureSeries {
  private open = false

  
  first(): boolean {
    const was = this.open
    this.open = true
    return !was
  }

  ended(): void {
    this.open = false
  }
}
