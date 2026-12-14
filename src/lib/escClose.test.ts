import { expect, test } from 'bun:test'
import { modalToClose } from './escClose'

test('Esc закрывает верхнее окно лаунчера', () => {
  expect(modalToClose([{ id: 'accModal', z: 400 }])).toBe('accModal')
})

test('над окном чужой слой — Esc достаётся ему, окно под ним стоит', () => {
  expect(modalToClose([{ id: 'accModal', z: 400 }, { id: '', z: 980 }])).toBeNull()
})

test('ничего не открыто — закрывать нечего', () => {
  expect(modalToClose([])).toBeNull()
})
