import type { AppliedTexture } from './gameProfile'




export const HINT_FRESH_MS = 30_000

export interface LookHint {
  
  who: string
  at: number
  
  texture?: AppliedTexture
}

let hint: LookHint | null = null

const fresh = (h: LookHint | null, who: string, now: number): h is LookHint => !!h && h.who === who && now - h.at <= HINT_FRESH_MS


export function lookHint(who: string, now = Date.now()): LookHint | null {
  return fresh(hint, who, now) ? hint : null
}


export function noteTexture(texture: AppliedTexture, who: string, now = Date.now()): void {
  hint = { who, at: now, texture }
}


export function forgetLook(who: string, now = Date.now()): void {
  if (fresh(hint, who, now)) hint = null
}


export function _resetLookHint(): void {
  hint = null
}
