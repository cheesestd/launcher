/// Share of the machine left for the system, the launcher and everything open
/// next to them.
export const RAM_RESERVE_RATIO = 0.25

/// Floor of that share: on a small machine a quarter is not enough for Windows.
export const RAM_RESERVE_MIN_GB = 2

/// Above this a larger heap stops helping, even on the biggest packs.
export const RAM_MAX_GB = 32

/**
 * Ceiling of the memory slider for this machine.
 */
export function maxRamGb(totalRamMb: number): number {
  if (!totalRamMb) return RAM_MAX_GB
  const totalGb = Math.round(totalRamMb / 1024)
  const reserve = Math.max(RAM_RESERVE_MIN_GB, totalGb * RAM_RESERVE_RATIO)
  return Math.max(1, Math.min(RAM_MAX_GB, Math.floor(totalGb - reserve)))
}

/** Recommended heap for the heavy managed pack; never above what this machine can spare. */
export function recommendedRamGb(ramMax: number): number {
  return Math.min(8, Math.max(1, Math.round(ramMax)))
}

/** Choices for the memory picker: 0 means automatic, then every whole gigabyte up to the ceiling. */
export function ramChoices(ramMax: number): number[] {
  const top = Math.max(1, Math.round(ramMax))
  return [0, ...Array.from({ length: top }, (_, i) => i + 1)]
}
