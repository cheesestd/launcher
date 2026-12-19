import { expect, test } from 'bun:test'
import { MANAGED_PACK_TITLE, buildTitle } from './format'

const managed = { name: 'Epoch: Brass Horizon', version: '1.20.1', fabric: false, loader: 'forge', pack: 'brasshorizon' }
const custom = { name: 'Моя сборка', version: '1.20.1', fabric: false, loader: 'forge', pack: null }

test('the managed pack shows its own title', () => {
  expect(buildTitle(managed)).toBe(MANAGED_PACK_TITLE)
})

test('other builds show their profile name', () => {
  expect(buildTitle(custom)).toBe('Моя сборка')
})

test('the title depends on the build and cannot be overridden', () => {
  expect(buildTitle({ ...managed, name: 'Другое имя' })).toBe(MANAGED_PACK_TITLE)
  expect(buildTitle({ ...custom, name: 'Другое имя' })).toBe('Другое имя')
  expect(buildTitle(null)).toBe(MANAGED_PACK_TITLE)
})
