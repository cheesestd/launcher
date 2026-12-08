import { beforeEach, describe, expect, test } from 'bun:test'
import { HINT_FRESH_MS, _resetLookHint, lookHint, noteTexture } from './lookHint'

const texture = { skinUrl: '/skin.png', capeUrl: null, model: 'classic' }

describe('lookHint', () => {
  beforeEach(() => _resetLookHint())

  test('подсказка живёт только для того аккаунта, который применил скин', () => {
    noteTexture(texture, 'a1', 1000)
    expect(lookHint('a1', 1000)).toEqual({ who: 'a1', at: 1000, texture })
    expect(lookHint('a2', 1000)).toBeNull()
  })

  test('через HINT_FRESH_MS подсказка больше не считается свежей', () => {
    noteTexture(texture, 'a1', 1000)
    expect(lookHint('a1', 1000 + HINT_FRESH_MS)).toEqual(expect.objectContaining({ who: 'a1' }))
    expect(lookHint('a1', 1001 + HINT_FRESH_MS)).toBeNull()
  })

  test('новое применение заменяет старую подсказку', () => {
    noteTexture(texture, 'a1', 1000)
    const next = { ...texture, model: 'slim' }
    noteTexture(next, 'a1', 1200)
    expect(lookHint('a1', 1500)?.texture).toEqual(next)
  })
})
