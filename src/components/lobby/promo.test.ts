import { expect, test } from 'bun:test'
import { DISCORD_INVITE, TELEGRAM_CHAT, TELEGRAM_CHAT_EN, promoAt, promoSlides, promoStart, telegramChat } from './promo'

test('the carousel has only Discord and Telegram', () => {
  expect(promoSlides()).toEqual(['discord', 'telegram'])
})

test('the Discord banner opens the current invite', () => {
  expect(DISCORD_INVITE).toBe('https://discord.gg/3NphZ8B4s4')
})

test('outside the Russian market Telegram leads to the English channel', () => {
  expect(telegramChat(false), 'an English player is sent to the English channel, not the Russian one').toBe(TELEGRAM_CHAT_EN)
  expect(telegramChat(true), 'the Russian market keeps the channel the shop reward checks').toBe(TELEGRAM_CHAT)
})

test('rotation walks every slide and wraps', () => {
  const s = promoSlides()
  const seen = Array.from({ length: s.length * 2 }, (_, i) => promoAt(s, 3, i))
  expect(new Set(seen).size).toBe(s.length)
  expect(promoAt(s, 3, s.length)).toBe(promoAt(s, 3, 0))
  expect(promoAt([], 0, 5)).toBeNull()
  expect(promoAt(s, 0, Number.NaN)).toBe(s[0]!)
})

test('start is spread by day and player, never out of range', () => {
  for (let day = 0; day < 20; day++) for (const salt of [0, 1, 7, 123456789]) {
    const i = promoStart(2, day, salt)
    expect(i).toBeGreaterThanOrEqual(0)
    expect(i).toBeLessThan(2)
  }
  expect(promoStart(2, 1, 0)).not.toBe(promoStart(2, 2, 0))
  expect(promoStart(0, 1, 1)).toBe(0)
})
