import { RECS_UID_KEY, dayIndex, hashStr } from '../../lib/recsMix'

/**
 * Баннер справа в лобби: только Discord и Telegram.
 */
export type PromoSlide = 'discord' | 'telegram'

export const PROMO_ORDER: PromoSlide[] = ['discord', 'telegram']
/** Слайд держится 7 секунд; наведение держит. */
export const PROMO_ROTATE_MS = 7_000

/** Отдельное вечное приглашение лаунчера: по числу входов видно, сколько привёл баннер. */
export const DISCORD_INVITE = 'https://discord.gg/7BBZ42Fek'
/** Канал Epoch в Telegram: баннер зовёт подписаться. */
export const TELEGRAM_CHAT = 'https://t.me/siiam96'
/** The English channel: outside the Russian market the slide leads here, and the shop reward stays with the Russian one. */
export const TELEGRAM_CHAT_EN = 'https://t.me/siiam96'

export const telegramChat = (ruContent: boolean) => (ruContent ? TELEGRAM_CHAT : TELEGRAM_CHAT_EN)

/** Слайды карусели: только два чата. */
export function promoSlides(): PromoSlide[] {
  return PROMO_ORDER
}

/** С какого слайда начать: у каждого игрока свой день — так все слайды получают показы поровну. */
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

/** Заморожено при первом вызове: полночь или перерисовка не меняют слайд под курсором. */
export function promoSeed(): { day: number; salt: number } {
  if (seed) return seed
  let uid = 'anon'
  try {
    uid = localStorage.getItem(RECS_UID_KEY) || 'anon'
  } catch {}
  seed = { day: dayIndex(), salt: hashStr(uid) }
  return seed
}
