import { beforeEach, expect, test } from 'bun:test'
import { resetScreenOpen, screenClicked, screenPainted } from './screenOpen'

beforeEach(() => resetScreenOpen())

test('the time is from the click to the first frame of the new screen', () => {
  screenClicked('skins', 'play', 1000)
  expect(screenPainted('skins', 1180)).toEqual({ screen: 'skins', from: 'play', ms: 180, visit: 'first' })
})

test('the second visit to a screen is marked as a repeat, so cold and warm opens are told apart', () => {
  screenClicked('skins', 'play', 0)
  expect(screenPainted('skins', 400)?.visit).toBe('first')
  screenClicked('play', 'skins', 1000)
  screenPainted('play', 1100)
  screenClicked('skins', 'play', 2000)
  expect(screenPainted('skins', 2060), 'the chunk is loaded now; this is the number that shows the render itself').toEqual({
    screen: 'skins',
    from: 'play',
    ms: 60,
    visit: 'repeat',
  })
})

test('the screen the session starts on counts as visited but is never reported', () => {
  expect(screenPainted('play', 500), 'nobody clicked to get here').toBeNull()
  screenClicked('settings', 'play', 1000)
  screenPainted('settings', 1050)
  screenClicked('play', 'settings', 2000)
  expect(screenPainted('play', 2030)?.visit, 'the lobby was seen at the start').toBe('repeat')
})

test('the paint of another screen does not steal a click that is still waiting', () => {
  screenClicked('skins', 'play', 0)
  expect(screenPainted('settings', 100), 'a different screen is not what was clicked').toBeNull()
  expect(screenPainted('skins', 200)?.ms, 'the click is still the skins one').toBe(200)
})

test('a second click replaces the first: only the screen that really opened is measured', () => {
  screenClicked('skins', 'play', 0)
  screenClicked('settings', 'play', 120)
  expect(screenPainted('skins', 300), 'the first transition was interrupted').toBeNull()
  expect(screenPainted('settings', 300)?.ms).toBe(180)
})

test('a click older than fifteen seconds is not a measurement of the screen', () => {
  screenClicked('settings', 'play', 0)
  expect(screenPainted('settings', 16_000)).toBeNull()
})

test('a jump to the screen already open starts nothing', () => {
  screenClicked('play', 'play', 0)
  expect(screenPainted('play', 50)).toBeNull()
})

test('a restless session sends at most sixty openings', () => {
  let sent = 0
  for (let i = 0; i < 100; i++) {
    screenClicked(i % 2 ? 'play' : 'settings', i % 2 ? 'settings' : 'play', i * 10)
    if (screenPainted(i % 2 ? 'play' : 'settings', i * 10 + 5)) sent += 1
  }
  expect(sent).toBe(60)
})
