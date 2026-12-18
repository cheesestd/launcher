import { expect, test } from 'bun:test'
import { RAM_MAX_GB, maxRamGb, ramChoices, recommendedRamGb } from './ram'

test('the memory ceiling leaves a share for the system', () => {
  expect(maxRamGb(0)).toBe(RAM_MAX_GB)
  expect(maxRamGb(8 * 1024)).toBe(6)
  expect(maxRamGb(16 * 1024)).toBe(12)
  expect(maxRamGb(32 * 1024)).toBe(24)
  expect(maxRamGb(128 * 1024)).toBe(RAM_MAX_GB)
})

test('the memory picker offers auto and every whole gigabyte up to the ceiling', () => {
  expect(ramChoices(4)).toEqual([0, 1, 2, 3, 4])
  expect(ramChoices(0)).toEqual([0, 1])
})

test('the recommendation stays within the ceiling and targets the pack need', () => {
  expect(recommendedRamGb(12)).toBe(8)
  expect(recommendedRamGb(6)).toBe(6)
  expect(recommendedRamGb(1)).toBe(1)
})
