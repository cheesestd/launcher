import { describe, expect, test } from 'bun:test'
import { isDayZero } from './retention'

describe('первый день', () => {
  test('без запусков — первый день', () => {
    expect(isDayZero({ loaded: true, total_seconds: 0, sessions: 0 }, false)).toBe(true)
  })

  test('пока статистика не загрузилась, первый день не включаем', () => {
    expect(isDayZero({ loaded: false, total_seconds: 0, sessions: 0 }, false)).toBe(false)
  })

  test('запуск или подготовка выключают первый день', () => {
    expect(isDayZero({ loaded: true, total_seconds: 0, sessions: 0 }, true)).toBe(false)
    expect(isDayZero({ loaded: true, total_seconds: 40, sessions: 1 }, false)).toBe(false)
  })
})
