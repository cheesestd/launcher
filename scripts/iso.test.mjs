import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertVolumeName, readVolumeIds } from './lib/iso.mjs'

const SECTOR_SIZE = 2048
const FIRST_DESCRIPTOR = 16

function descriptor(type, name) {
  const sector = Buffer.alloc(SECTOR_SIZE, 0)
  sector[0] = type
  sector.write('CD001', 1, 'latin1')
  if (type === 1) {
    sector.fill(0x20, 40, 72)
    sector.write(name, 40, 'latin1')
  } else if (type === 2) {
    const ucs2 = Buffer.from(name, 'utf16le')
    ucs2.swap16()
    for (let i = 40; i < 72; i += 2) {
      sector[i] = 0x20
      sector[i + 1] = 0x00
    }
    ucs2.copy(sector, 40, 0, Math.min(ucs2.length, 32))
  }
  return sector
}

function image(descriptors) {
  const dir = mkdtempSync(join(tmpdir(), 'iso-'))
  const path = join(dir, 'image.img')
  const head = Buffer.alloc(FIRST_DESCRIPTOR * SECTOR_SIZE, 0)
  const body = Buffer.concat([...descriptors, descriptor(255, '')])
  writeFileSync(path, Buffer.concat([head, body]))
  return { path, dir }
}

                                                                              
                                                                           
describe('assertVolumeName', () => {
  test('имя во всех дескрипторах совпадает — пропускает', () => {
    const { path, dir } = image([descriptor(1, 'Epoch Launcher 1.0.97 ARM')])
    try {
      expect(readVolumeIds(path)).toEqual([{ descriptor: 'ISO9660', id: 'Epoch Launcher 1.0.97 ARM' }])
      expect(() => assertVolumeName(path, 'Epoch Launcher 1.0.97 ARM')).not.toThrow()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('Joliet обрезал имя до 16 символов — валит сборку', () => {
    const { path, dir } = image([
      descriptor(1, 'Epoch Launcher 1.0.97 ARM'),
      descriptor(2, 'Epoch Launcher'),
    ])
    try {
      expect(() => assertVolumeName(path, 'Epoch Launcher 1.0.97 ARM')).toThrow(/Joliet «Epoch Launcher»/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('файл без дескрипторов тома — не образ', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iso-'))
    const path = join(dir, 'empty.img')
    try {
      writeFileSync(path, Buffer.alloc(FIRST_DESCRIPTOR * SECTOR_SIZE + SECTOR_SIZE, 0))
      expect(() => assertVolumeName(path, 'что угодно')).toThrow(/не образ ISO9660/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
