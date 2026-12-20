import { beforeAll, expect, test } from 'bun:test'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const stored = new Map<string, string>()
const storage = {
  getItem: (k: string) => (stored.has(k) ? (stored.get(k) as string) : null),
  setItem: (k: string, v: string) => void stored.set(k, String(v)),
  removeItem: (k: string) => void stored.delete(k),
}

let stills: typeof import('./wallpaper')
let state: typeof import('../state/wallpaper')

beforeAll(async () => {
  const scope = globalThis as unknown as Record<string, unknown>
  scope.__BUNDLED_VIDEOS__ = []
  scope.localStorage = storage
  scope.matchMedia = () => ({ matches: false })
  stored.set('m-wp', 'bg2')
  stored.set('m-wp-mode', 'random')
  stored.set('m-wp-seen', '1')
  stills = await import('./wallpaper')
  state = await import('../state/wallpaper')
})

const publicFile = (path: string) => fileURLToPath(new URL('../../public' + path, import.meta.url))

test('у каждой картинки галереи лежат и превью, и полный кадр', () => {
  for (const s of stills.STILLS) {
    expect(existsSync(publicFile(s.thumb)), s.name + ': без превью плитка в настройках пустая').toBe(true)
    expect(existsSync(publicFile(s.src)), s.name + ': без кадра игрок получит «Фон не открылся»').toBe(true)
    expect(
      statSync(publicFile(s.src)).size,
      s.name + ': кадр во всё окно, превью 480x270 на его месте даёт мыло',
    ).toBeGreaterThan(40_000)
  }
})

test('имена картинок галереи не пересекаются со сценой', () => {
  const ids = stills.STILLS.map((s) => s.id)
  expect(new Set(ids).size, 'две картинки под одним именем — выбрана будет первая').toBe(ids.length)
  for (const reserved of ['pixels', 'custom']) {
    expect(ids, reserved + ' занято: так хранится сцена').not.toContain(reserved)
  }
})

test('основной фон Epoch стоит по умолчанию, а старый выбор «Сцены» разово переносится на него', () => {
  expect(stored.get('m-wp'), 'по умолчанию теперь картинка Epoch, а не пустая сцена').toBe('epoch')
  expect(stored.get('m-wp-mode'), 'случайный фон при запуске тоже остался в прошлом').toBe('fixed')
  expect(state.useWallpaper.getState().wpCur).toBe('epoch')
})

test('какая картинка ложится под сцену', () => {
  const cases: [string, { wpCur: string }, string | null, string][] = [
    ['сцена', { wpCur: 'pixels' }, null, 'сцена в цвет кнопок рисуется без картинки'],
    ['галерея', { wpCur: 'bg5' }, '/lobby/world.webp', 'картинка галереи берётся полным кадром, не превью'],
    ['убранная из галереи', { wpCur: 'bg1' }, null, 'имя, которого в галерее нет, даёт сцену, а не пустой экран'],
    ['старый свой фон', { wpCur: 'custom' }, null, 'свои фоны удалены — показывается сцена'],
  ]
  for (const [name, input, verdict, why] of cases) {
    expect(state.backdropOf(input), name + ': ' + why).toBe(verdict)
  }
})

test('сохранённый выбор фона восстанавливается после отката хранилища', () => {
  const fixed = { wpCur: 'pixels', wpMode: 'fixed' }
  expect(state.restoredPick(fixed, 'bg5'), 'на диске картинка, а вебвью откатилось на сцену — вернуть её').toBe('bg5')
  expect(state.restoredPick({ wpCur: 'bg5', wpMode: 'fixed' }, 'bg5'), 'совпадает — менять нечего').toBeNull()
  expect(state.restoredPick(fixed, null), 'на диске ещё ничего — ничего не трогаем').toBeNull()
  expect(state.restoredPick({ wpCur: 'bg2', wpMode: 'random' }, 'bg5'), 'случайный фон при запуске выбирает сам').toBeNull()
  expect(state.restoredPick(fixed, 'custom'), 'старый свой фон заменяется основным фоном Epoch').toBe('epoch')
})
