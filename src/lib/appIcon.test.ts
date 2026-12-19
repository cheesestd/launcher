import { afterEach, describe, expect, mock, test } from 'bun:test'

const store: Record<string, string> = {}
mock.module('./prefs', () => ({
  readPref: (k: string, d: string) => (k in store ? store[k] : d),
  writePref: (k: string, v: string) => {
    store[k] = v
  },
}))
mock.module('../ipc/tauri', () => ({ hasTauri: () => false }))
mock.module('../ipc/commands', () => ({ setAppIcon: () => Promise.resolve() }))
mock.module('../i18n', () => ({ t: (k: string) => k }))

const { APP_ICONS, chosenIcon, isIconId } = await import('./appIcon')

afterEach(() => {
  for (const k of Object.keys(store)) delete store[k]
})

describe('app icons', () => {
  test('default icon is used until the player picks another one', () => {
    expect(chosenIcon()).toBe('default')
  })
  test('the custom icons are present with previews', () => {
    expect(APP_ICONS.map((i) => i.id)).toEqual(['default', 'emerald', 'fire', 'obsidian', 'sakura'])
    for (const i of APP_ICONS) expect(i.src).toBe('/app-icons/' + i.id + '.png')
  })
  test('a chosen icon survives restart and unknown values fall back', () => {
    store['m-app-icon'] = 'obsidian'
    expect(chosenIcon()).toBe('obsidian')
    store['m-app-icon'] = 'unknown'
    expect(chosenIcon()).toBe('default')
    expect(isIconId('fire')).toBe(true)
    expect(isIconId('nope')).toBe(false)
  })
})
