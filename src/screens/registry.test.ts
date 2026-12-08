import { describe, expect, it } from 'bun:test'
import type { ScreenId } from '../state/ui'
import { PRELOAD_ORDER, WEAK_PRELOAD, preloadPlan } from './registry'

// Предзагрузка идёт по одному экрану в порядке вероятности захода.
describe('preloadPlan', () => {
  const none = new Set<ScreenId>()

  it('начинает с самых частых экранов и без текущего', () => {
    expect(preloadPlan('play', false, none)).toEqual(['skins', 'settings'])
  })

  it('на слабом ПК — только два следующих', () => {
    expect(preloadPlan('play', true, none)).toEqual(['skins', 'settings'])
    expect(preloadPlan('play', true, none).length).toBe(WEAK_PRELOAD)
  })

  it('уже начатые экраны пропускаются', () => {
    expect(preloadPlan('play', true, new Set<ScreenId>(['skins']))).toEqual(['settings'])
  })

  it('с экрана скинов вперёд идут лобби и настройки', () => {
    expect(preloadPlan('skins', false, none)).toEqual(['play', 'settings'])
  })

  it('в порядке все экраны ровно по разу', () => {
    expect(new Set(PRELOAD_ORDER).size).toBe(PRELOAD_ORDER.length)
    expect(PRELOAD_ORDER).toEqual(['play', 'skins', 'settings'])
  })
})
