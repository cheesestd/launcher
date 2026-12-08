import { expect, test } from 'bun:test'

const kit = await Bun.file(new URL('./02-kit.css', import.meta.url)).text()

const ruleBody = (selector: string): string => {
  const at = kit.indexOf(selector + '{')
  expect(at, selector + ': правило пропало из кита — пин смотрит не туда').toBeGreaterThan(-1)
  return kit.slice(at + selector.length + 1, kit.indexOf('}', at))
}






test('окно лаунчера обрезает содержимое без прокрутки', () => {
  const body = ruleBody('.window')
  expect(body, 'окно снова стало прокручиваемым: закрытый чат уведёт интерфейс влево').toContain(
    'overflow:clip',
  )
})



test('закрытый чат стоит за правым краем окна', () => {
  expect(ruleBody('.chat'), 'чат больше не паркуется трансформом — пин выше стоит зря').toContain(
    'translateX(105%)',
  )
})
