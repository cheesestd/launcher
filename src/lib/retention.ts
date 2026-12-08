
export function isDayZero(
  stats: { loaded: boolean; total_seconds: number; sessions: number },
  busy: boolean,
): boolean {
  return stats.loaded && !busy && stats.total_seconds <= 0 && stats.sessions <= 0
}
