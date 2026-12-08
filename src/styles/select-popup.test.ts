import { expect, test } from 'bun:test'

const kit = await Bun.file(new URL('./02-kit.css', import.meta.url)).text()

const ruleBody = (selector: string): string => {
  const at = kit.indexOf(selector + '{')
  expect(at, selector + ': правило пропало из кита — пин смотрит не туда').toBeGreaterThan(-1)
  return kit.slice(at + selector.length + 1, kit.indexOf('}', at))
}

const zIndex = (selector: string): number => {
  const found = /z-index:(-?\d+)/.exec(ruleBody(selector))
  expect(found, selector + ': z-index пропал — попап и модалка снова спорят вслепую').not.toBeNull()
  return Number(found![1])
}





test('выпадающий список селекта стоит фиксированно', () => {
  const body = ruleBody('.m-select-pop')
  expect(body, 'попап вернулся в поток карточки — его снова закроют соседние карточки').toContain(
    'position:fixed',
  )
  expect(body, 'жёсткие top/left перебьют посчитанную позицию портала').not.toContain('top:')
  expect(body, 'жёсткие top/left перебьют посчитанную позицию портала').not.toContain('left:')
})



test('попап селекта выше подложки модалки', () => {
  expect(
    zIndex('.m-select-pop'),
    'подложка модалки перекрыла список — выбрать в модалке снова нельзя',
  ).toBeGreaterThan(zIndex('.modal-bg'))
})
