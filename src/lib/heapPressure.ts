const HIGH_PCT = 70
const ROUTINE_MS = 3_600_000


export function heapEventDue(pct: number, msSinceLast: number, highSent: boolean): 'high' | 'routine' | null {
  if (pct >= HIGH_PCT && !highSent) return 'high'
  if (msSinceLast >= ROUTINE_MS) return 'routine'
  return null
}
