import { beforeEach, expect, test } from 'bun:test'

const created = { id: '', nonce: '', isConnected: false, sheet: null as object | null }
let documentStyles: { nonce: string }[] = []

Object.defineProperty(globalThis, 'document', {
  value: { createElement: () => created, querySelectorAll: () => documentStyles },
  configurable: true,
  writable: true,
})

const { createStyleNode, documentStyleNonce, styleBlocked } = await import('./style-node')

beforeEach(() => {
  created.id = ''
  created.nonce = ''
  created.isConnected = false
  created.sheet = null
  documentStyles = []
})





const cases: { name: string; styles: { nonce: string }[]; want: string }[] = [
  { name: 'нет ни одного нонса — политика без него, узел валиден и так', styles: [{ nonce: '' }], want: '' },
  { name: 'нонс на первом теге — берём его', styles: [{ nonce: 'abc' }], want: 'abc' },
  {
    name: 'первый тег без нонса, второй с ним — пропуск пустого',
    styles: [{ nonce: '' }, { nonce: 'zz' }],
    want: 'zz',
  },
  { name: 'в документе нет тегов стилей', styles: [], want: '' },
]

for (const c of cases) {
  test('нонс документа: ' + c.name, () => {
    documentStyles = c.styles
    expect(documentStyleNonce()).toBe(c.want)
  })
}

test('созданный узел надевает нонс документа', () => {
  documentStyles = [{ nonce: 'n1' }]
  const el = createStyleNode('m-accent-css')
  expect(el.id).toBe('m-accent-css')
  expect(el.nonce).toBe('n1')
})

test('без нонса в документе атрибут не выставляется', () => {
  const el = createStyleNode('m-accent-css')
  expect(el.nonce).toBe('')
})



test('вердикт «заблокирован» только для подключённого узла без stylesheet', () => {
  const el = created as unknown as HTMLStyleElement
  expect(styleBlocked(el)).toBe(false)
  created.isConnected = true
  expect(styleBlocked(el)).toBe(true)
  created.sheet = {}
  expect(styleBlocked(el)).toBe(false)
})
