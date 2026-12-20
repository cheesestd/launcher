import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dropBootSplash } from './boot'




test('заставка снимается, когда она есть в документе', () => {
  let removed = false
  const doc = { getElementById: () => ({ remove: () => (removed = true) }) as unknown as HTMLElement }
  dropBootSplash(doc)
  expect(removed).toBe(true)
})

test('документ без заставки не роняет запуск', () => {
  expect(() => dropBootSplash({ getElementById: () => null })).not.toThrow()
})

test('заставка непрозрачна на весь экран — снимать её обязательно', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  expect(html, 'index.html больше не подключает заставку').toContain('/boot.css')
  const css = readFileSync(new URL('../../public/boot.css', import.meta.url), 'utf8')
  const rule = /#boot\{([^}]*)\}/.exec(css)?.[1] ?? ''
  expect(rule).toContain('top:0;right:0;bottom:0;left:0')
  expect(rule, 'WebKit of Safari 13 (macOS 10.13) drops `inset` and paints the splash in the corner').not.toContain('inset')
  expect(rule).toMatch(/background:#[0-9a-f]{3,6}/i)
})
