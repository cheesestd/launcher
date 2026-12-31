import { describe, expect, test } from 'bun:test'
import {
  buildReleaseManifest,
  findLinuxAssets,
  findMacAssets,
  mergeReleaseManifest,
  parseSums,
  updateReleaseSums,
} from './launcher-manifest.mjs'

const d = (hex) => `sha256:${hex.repeat(64)}`

const releaseAssets = [
  { name: 'Epoch.Launcher_2.3.2_x64-setup.exe', digest: d('a') },
  { name: 'Epoch.Launcher_2.3.2_aarch64.app.tar.gz', digest: d('b'), browser_download_url: 'https://x/aarm' },
  { name: 'Epoch.Launcher_2.3.2_aarch64.app.tar.gz.sig', digest: d('c'), browser_download_url: 'https://x/aarm.sig' },
  { name: 'Epoch.Launcher_2.3.2_x64.app.tar.gz', digest: d('d'), browser_download_url: 'https://x/ax64' },
  { name: 'Epoch.Launcher_2.3.2_x64.app.tar.gz.sig', digest: d('e'), browser_download_url: 'https://x/ax64.sig' },
  { name: 'Epoch.Launcher_2.3.2_aarch64.dmg', digest: d('f') },
]

describe('findMacAssets', () => {
  test('находит архивы и подписи обеих архитектур', () => {
    const found = findMacAssets(releaseAssets, '2.3.2')
    expect(found['darwin-aarch64'].archive.name).toBe('Epoch.Launcher_2.3.2_aarch64.app.tar.gz')
    expect(found['darwin-x86_64'].sig.name).toBe('Epoch.Launcher_2.3.2_x64.app.tar.gz.sig')
  })

  test('без архива или подписи падает', () => {
    expect(() => findMacAssets(releaseAssets.filter((a) => !a.name.includes('_x64.app')), '2.3.2')).toThrow()
    expect(() => findMacAssets(releaseAssets.filter((a) => !a.name.endsWith('.sig')), '2.3.2')).toThrow()
  })
})

const linuxAssets = [
  { name: 'Epoch.Launcher_2.4.2_amd64.AppImage', digest: d('1'), browser_download_url: 'https://x/appimage' },
  { name: 'Epoch.Launcher_2.4.2_amd64.AppImage.sig', digest: d('2'), browser_download_url: 'https://x/appimage.sig' },
  { name: 'Epoch.Launcher_2.4.2_amd64.deb', digest: d('3'), browser_download_url: 'https://x/deb' },
  { name: 'Epoch.Launcher_2.4.2_x86_64.rpm', digest: d('4'), browser_download_url: 'https://x/rpm' },
]

describe('findLinuxAssets', () => {
  test('находит AppImage, подпись и пакеты', () => {
    const found = findLinuxAssets(linuxAssets, '2.4.2')
    expect(found['linux-x86_64'].archive.name).toBe('Epoch.Launcher_2.4.2_amd64.AppImage')
    expect(found['linux-x86_64'].sig.name).toBe('Epoch.Launcher_2.4.2_amd64.AppImage.sig')
    expect(found['linux-x86_64'].extra.map((item) => item.key)).toEqual(['linux-x86_64-deb', 'linux-x86_64-rpm'])
    expect(found['linux-aarch64']).toBeUndefined()
  })

  test('без подписи AppImage падает', () => {
    expect(() => findLinuxAssets(linuxAssets.filter((asset) => !asset.name.endsWith('.sig')), '2.4.2')).toThrow()
  })
})

describe('mergeReleaseManifest', () => {
  test('сохраняет Windows и добавляет macOS', () => {
    const existing = {
      version: '2.3.2',
      notes: 'Epoch Launcher 2.3.2',
      pub_date: '2026-12-27T19:07:30Z',
      platforms: { 'windows-x86_64': { url: 'https://x/setup.exe', signature: 'w', sha256: '1'.repeat(64), delta: { v: 1 } } },
    }
    const merged = mergeReleaseManifest(existing, {
      version: '2.3.2',
      release: { published_at: '2026-12-27T19:07:30Z' },
      platforms: { 'darwin-aarch64': { url: 'https://x/a', signature: 's', sha256: 'b'.repeat(64) } },
    })
    expect(Object.keys(merged.platforms)).toEqual(['windows-x86_64', 'darwin-aarch64'])
    expect(merged.platforms['windows-x86_64'].delta).toEqual({ v: 1 })
    expect(merged.pub_date).toBe('2026-12-27T19:07:30Z')
  })

  test('версия из другого релиза не проходит', () => {
    expect(() =>
      mergeReleaseManifest({ version: '2.3.1', platforms: {} }, { version: '2.3.2', release: {}, platforms: {} }),
    ).toThrow()
  })

  test('выбрасывает записи без подписи обновления из platforms', () => {
    const existing = {
      version: '2.4.3',
      platforms: {
        'windows-x86_64': { url: 'https://x/setup.exe', signature: 'w', sha256: 'a'.repeat(64) },
        'linux-x86_64-deb': { url: 'https://x/app.deb', sha256: 'b'.repeat(64) },
      },
    }
    const merged = mergeReleaseManifest(existing, {
      version: '2.4.3',
      platforms: { 'linux-x86_64': { url: 'https://x/app.AppImage', signature: 'l', sha256: 'c'.repeat(64) } },
      downloads: { 'linux-x86_64-deb': { url: 'https://x/app.deb', sha256: 'b'.repeat(64) } },
    })
    expect(Object.keys(merged.platforms)).toEqual(['windows-x86_64', 'linux-x86_64'])
    expect(merged.downloads['linux-x86_64-deb']).toEqual({ url: 'https://x/app.deb', sha256: 'b'.repeat(64) })
  })

  test('не пропускает платформу без подписи', () => {
    expect(() =>
      mergeReleaseManifest(null, {
        version: '2.4.3',
        platforms: { 'linux-x86_64-rpm': { url: 'https://x/app.rpm', sha256: 'd'.repeat(64) } },
      }),
    ).toThrow()
  })
})

describe('updateReleaseSums', () => {
  test('добавляет macOS и обновляет хеш latest.json', () => {
    const existingText =
      'a'.repeat(64) + '  Epoch.Launcher_2.3.2_x64-setup.exe\n' + '1'.repeat(64) + '  latest.json\n'
    const manifestText = '{"version":"2.3.2"}\n'
    const result = updateReleaseSums({ existingText, assets: releaseAssets, manifestText })
    const sums = parseSums(result.text)
    expect(sums.get('Epoch.Launcher_2.3.2_x64-setup.exe')).toBe('a'.repeat(64))
    expect(sums.get('Epoch.Launcher_2.3.2_aarch64.app.tar.gz')).toBe('b'.repeat(64))
    expect(sums.get('Epoch.Launcher_2.3.2_aarch64.dmg')).toBe('f'.repeat(64))
    expect(sums.get('latest.json')).not.toBe('1'.repeat(64))
  })
})

describe('buildReleaseManifest', () => {
  test('собирает записи darwin с подписями и хешами', async () => {
    const existing = { version: '2.3.2', notes: 'Epoch Launcher 2.3.2', pub_date: '2026-12-27T19:07:30Z', platforms: {} }
    const built = await buildReleaseManifest({
      release: { assets: releaseAssets },
      version: '2.3.2',
      existing,
      fetchText: async (url) => (url.endsWith('aarm.sig') ? 'sig-arm\n' : 'sig-x64\n'),
    })
    expect(built.manifest.platforms['darwin-aarch64']).toEqual({
      signature: 'sig-arm',
      url: 'https://x/aarm',
      sha256: 'b'.repeat(64),
    })
    expect(built.manifest.platforms['darwin-x86_64'].signature).toBe('sig-x64')
    expect(built.manifestText.endsWith('\n')).toBe(true)
  })

  test('добавляет Windows по exe и подписи', async () => {
    const assets = [
      { name: 'Epoch.Launcher_2.3.2_x64-setup.exe', digest: d('a'), browser_download_url: 'https://x/win.exe' },
      { name: 'Epoch.Launcher_2.3.2_x64-setup.exe.sig', digest: d('b'), browser_download_url: 'https://x/win.exe.sig' },
    ]
    const built = await buildReleaseManifest({
      release: { assets },
      version: '2.3.2',
      existing: { version: '2.3.2', notes: 'Epoch Launcher 2.3.2', pub_date: '2026-12-27T19:07:30Z', platforms: {} },
      fetchText: async () => 'win-sig\n',
    })
    expect(built.manifest.platforms['windows-x86_64']).toEqual({
      signature: 'win-sig',
      url: 'https://x/win.exe',
      sha256: 'a'.repeat(64),
    })
  })

  test('без digest скачивает архив и считает sha256', async () => {
    const assets = releaseAssets.map((a) =>
      a.name.includes('aarch64.app.tar.gz') && !a.name.endsWith('.sig') ? { ...a, digest: undefined } : a,
    )
    const built = await buildReleaseManifest({
      release: { assets },
      version: '2.3.2',
      existing: null,
      fetchText: async () => 'sig',
      fetchBytes: async () => new TextEncoder().encode('archive-bytes'),
    })
    expect(built.manifest.platforms['darwin-aarch64'].sha256).toHaveLength(64)
  })

  test('добавляет Linux без macOS, когда релиз только Windows и Linux', async () => {
    const existing = {
      version: '2.4.2',
      notes: 'Epoch Launcher 2.4.2',
      pub_date: '2026-12-29T12:09:12Z',
      platforms: { 'windows-x86_64': { url: 'https://x/win.exe', signature: 'w', sha256: 'a'.repeat(64) } },
    }
    const built = await buildReleaseManifest({
      release: { assets: [...linuxAssets] },
      version: '2.4.2',
      existing,
      fetchText: async () => 'linux-signature\n',
    })
    expect(built.manifest.platforms['windows-x86_64'].url).toBe('https://x/win.exe')
    expect(built.manifest.platforms['linux-x86_64']).toEqual({
      signature: 'linux-signature',
      url: 'https://x/appimage',
      sha256: '1'.repeat(64),
    })
    for (const opKey of ['linux-x86_64', 'linux-aarch64']) {
      const entry = built.manifest.platforms[opKey]
      if (entry) {
        expect(typeof entry.signature).toBe('string')
        expect(entry.signature.trim().length).toBeGreaterThan(0)
      }
    }
    expect(built.manifest.platforms['linux-x86_64-deb']).toBeUndefined()
    expect(built.manifest.platforms['linux-x86_64-rpm']).toBeUndefined()
    for (const [key, entry] of Object.entries(built.manifest.platforms)) {
      expect(typeof entry.signature, `${key} must keep an update signature`).toBe('string')
      expect(entry.signature.length).toBeGreaterThan(0)
    }
    expect(built.manifest.downloads['linux-x86_64-deb']).toEqual({ url: 'https://x/deb', sha256: '3'.repeat(64) })
    expect(built.manifest.downloads['linux-x86_64-rpm']).toEqual({ url: 'https://x/rpm', sha256: '4'.repeat(64) })
    expect(built.manifest.platforms['darwin-aarch64']).toBeUndefined()
  })
})
