import { RECS_UID_KEY, dayIndex, hashStr } from '../../lib/recsMix'


export type PromoSlide = 'discord' | 'telegram'

export const PROMO_ORDER: PromoSlide[] = ['discord', 'telegram']

export const PROMO_ROTATE_MS = 7_000


export const DISCORD_INVITE = 'https://discord.gg/3NphZ8B4s4'

export const TELEGRAM_CHAT = 'https://t.me/epochmc'

export const TELEGRAM_CHAT_EN = 'https://t.me/epochmc'

export const telegramChat = (ruContent: boolean) => (ruContent ? TELEGRAM_CHAT : TELEGRAM_CHAT_EN)


export function promoSlides(): PromoSlide[] {
  return PROMO_ORDER
}


export function promoStart(count: number, day: number, salt: number): number {
  if (count <= 0 || !Number.isFinite(day) || !Number.isFinite(salt)) return 0
  return (((Math.floor(day) + Math.floor(salt)) % count) + count) % count
}

export function promoAt(slides: PromoSlide[], start: number, step: number): PromoSlide | null {
  if (!slides.length) return null
  const n = slides.length
  const i = (((Math.floor(start) + Math.floor(Number.isFinite(step) ? step : 0)) % n) + n) % n
  return slides[i] ?? null
}

let seed: { day: number; salt: number } | null = null


export function promoSeed(): { day: number; salt: number } {
  if (seed) return seed
  let uid = 'anon'
  try {
    uid = localStorage.getItem(RECS_UID_KEY) || 'anon'
  } catch {}
  seed = { day: dayIndex(), salt: hashStr(uid) }
  return seed
}
