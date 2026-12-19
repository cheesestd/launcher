import { afterEach, describe, expect, mock, test } from 'bun:test'

const store: Record<string, string> = {}
mock.module('./prefs', () => ({
  readPref: (k: string, d: string) => (k in store ? store[k] : d),
  writePref: (k: string, v: string) => {
    store[k] = v
  },
  hydratePrefs: async () => {},
}))

const { isThemeId, normalizeTheme, storedTheme, THEME_KEY } = await import('./theme')

afterEach(() => {
  for (const k of Object.keys(store)) delete store[k]
})

describe('launcher designs', () => {
  test('brass is used until a design is chosen', () => {
    expect(storedTheme()).toBe('brass')
  })
  test('a known design survives a restart', () => {
    store[THEME_KEY] = 'emerald'
    expect(storedTheme()).toBe('emerald')
    store[THEME_KEY] = 'amethyst'
    expect(storedTheme()).toBe('amethyst')
    store[THEME_KEY] = 'inferno'
    expect(storedTheme()).toBe('inferno')
    store[THEME_KEY] = 'pink'
    expect(storedTheme()).toBe('pink')
    store[THEME_KEY] = 'copper'
    expect(storedTheme()).toBe('copper')
  })
  test('older saved choices keep working', () => {
    expect(normalizeTheme('default')).toBe('brass')
    store['m-accent'] = JSON.stringify({ id: 'copper', c: '#C4794F' })
    expect(storedTheme()).toBe('copper')
    store[THEME_KEY] = 'emerald'
    expect(storedTheme()).toBe('emerald')
  })
  test('an unknown or broken value falls back to brass', () => {
    for (const bad of ['neon', 'constructor', 'EMERALD']) {
      store[THEME_KEY] = bad
      expect(storedTheme()).toBe('brass')
      expect(isThemeId(bad)).toBe(false)
    }
    expect(normalizeTheme(null)).toBe('brass')
    expect(normalizeTheme('emerald')).toBe('emerald')
  })
})
