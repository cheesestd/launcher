import type { AppliedTexture } from './gameProfile'

/**
 * Что лаунчер сам только что применил (04.11.2026: «почему скины так долго одеваются»).
 * После «Надеть» лобби перечитывало гардероб, хотя всё только что ушло отсюда же.
 * Подсказка живёт недолго: дальше снова служба, чтобы смена на сайте или с другого ПК не терялась.
 */

/** Сколько подсказка годна, мс. */
export const HINT_FRESH_MS = 30_000

export interface LookHint {
  /** Аккаунт, на котором надели. */
  who: string
  at: number
  /** Активный скин и руки после применения. */
  texture?: AppliedTexture
}

let hint: LookHint | null = null

const fresh = (h: LookHint | null, who: string, now: number): h is LookHint => !!h && h.who === who && now - h.at <= HINT_FRESH_MS

/** Подсказка этого аккаунта, пока свежа; иначе null — образ читается со службы. */
export function lookHint(who: string, now = Date.now()): LookHint | null {
  return fresh(hint, who, now) ? hint : null
}

/** Скин после применения. */
export function noteTexture(texture: AppliedTexture, who: string, now = Date.now()): void {
  hint = { who, at: now, texture }
}

/** Забыть подсказку этого аккаунта. */
export function forgetLook(who: string, now = Date.now()): void {
  if (fresh(hint, who, now)) hint = null
}

/** Только для тестов. */
export function _resetLookHint(): void {
  hint = null
}
