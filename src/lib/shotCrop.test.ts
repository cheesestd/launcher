import { describe, expect, test } from 'bun:test'
import { filterShots, shotAlbums } from './shotFilter'
import { toImageRect } from './shotCrop'

describe('screenshot crop rectangle', () => {
  test('maps the shown rectangle into the image pixels', () => {
    expect(toImageRect({ x: 10, y: 20, w: 100, h: 50 }, 500, 250, 1920, 1080)).toEqual({
      x: 38,
      y: 86,
      width: 384,
      height: 216,
    })
  })

  test('a drag to the left or up still gives a normal rectangle', () => {
    expect(toImageRect({ x: 110, y: 70, w: -100, h: -50 }, 500, 250, 1920, 1080)).toEqual({
      x: 38,
      y: 86,
      width: 384,
      height: 216,
    })
  })

  test('clamps the result to the image bounds', () => {
    expect(toImageRect({ x: 490, y: 240, w: 100, h: 100 }, 500, 250, 1920, 1080)).toEqual({
      x: 1882,
      y: 1037,
      width: 38,
      height: 43,
    })
  })
})

describe('screenshot search and albums', () => {
  const shots = [
    { name: '2026-12-30_10.00.00.png', caption: 'Закат над базой', album: 'База', profile: 'Epoch' },
    { name: '2026-12-30_11.00.00.png', caption: '', album: '', profile: 'Epoch' },
    { name: '2026-12-30_12.00.00.png', caption: 'Ёлка', album: 'База', profile: 'Epoch' },
  ]

  test('albums are unique and sorted', () => {
    expect(shotAlbums(shots)).toEqual(['База'])
  })

  test('filters by album and by words in name, caption or album', () => {
    expect(filterShots(shots, '', 'База').length).toBe(2)
    expect(filterShots(shots, 'елка', '').map((s) => s.name)).toEqual(['2026-12-30_12.00.00.png'])
    expect(filterShots(shots, 'база закат', '').map((s) => s.name)).toEqual(['2026-12-30_10.00.00.png'])
  })
})
