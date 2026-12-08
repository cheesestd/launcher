/**
 * Первый день: лаунчер стоит, а игра ни разу не запускалась. Тогда на главной
 * одна сборка и одна большая «Играть» вместо каталога.
 */
export function isDayZero(
  stats: { loaded: boolean; total_seconds: number; sessions: number },
  busy: boolean,
): boolean {
  return stats.loaded && !busy && stats.total_seconds <= 0 && stats.sessions <= 0
}
