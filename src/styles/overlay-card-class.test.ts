import { expect, test } from 'bun:test'

const css = await Bun.file(new URL('./05-media.css', import.meta.url)).text()
const screen = await Bun.file(new URL('../screens/Overlay.tsx', import.meta.url)).text()

const KINDS = ['msg', 'online', 'play']

const modifierPrefix = (): string => {
  const m = screen.match(/'ov-card (ov-[a-z-]*?)' \+ \(m\.kind \|\| 'msg'\)/)
  expect(m?.[1], 'карточка оверлея больше не клеит класс из вида сообщения — пин смотрит не туда').toBeString()
  return m![1]
}

const soleClassRule = (cls: string): boolean =>
  new RegExp('(^|[},])\\s*\\.' + cls + '\\s*[,{]', 'm').test(css)







test('модификатор вида карточки не совпадает ни с одним самостоятельным классом', () => {
  const prefix = modifierPrefix()
  for (const kind of KINDS) {
    const cls = prefix + kind
    expect(
      soleClassRule(cls),
      `.${cls} объявлен в стилях как самостоятельный класс: он перебьёт .ov-card и разберёт карточку`,
    ).toBe(false)
  }
})



test('акценты видов привязаны к карточке', () => {
  const prefix = modifierPrefix()
  for (const kind of ['online', 'play']) {
    expect(css, `акцент вида ${kind} потерял связку с .ov-card`).toContain(`.ov-card.${prefix}${kind}{`)
  }
})



test('карточка оверлея остаётся горизонтальной плашкой', () => {
  const at = css.search(/^\.ov-card\{/m)
  expect(at, 'правило .ov-card пропало — пин смотрит не туда').toBeGreaterThan(-1)
  const body = css.slice(at, css.indexOf('}', at))
  expect(body, 'карточка перестала быть флекс-строкой: голова уедет над текстом').toContain('display:flex')
  expect(body, 'карточка потеряла непрозрачную кайму: под ней будет видно чужое окно').toContain('background:#000')
  expect(css, 'стопка карточек потеряла фиксированную ширину').toContain('.ov-cards{position:absolute')
})



test('карточка оверлея — пиксельная плашка меню', () => {
  const at = css.search(/^\.ov-card\{/m)
  const body = css.slice(at, css.indexOf('}', at))
  expect(body, 'карточка снова скруглена: это старый вид, не наш пиксельный').not.toContain('border-radius')
  expect(body, 'карточка потеряла ступенчатые углы').toContain('clip-path:var(--px-5)')
  expect(css, 'у плашки нет сплошного тёмного фона под текстом').toMatch(/\.ov-card::before\{[^}]*background:#1b1c1f/)
  expect(screen, 'полоска времени снова сплошная: сегменты тают по одному').toContain('ov-card-ttl')
  expect(screen, 'полоска времени снова сплошная: сегменты тают по одному').toContain('TTL_SEGMENTS')
})
