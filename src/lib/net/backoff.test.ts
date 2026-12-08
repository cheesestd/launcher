import { expect, test } from 'bun:test'
import {
  BACKOFF_BASE_MS,
  BACKOFF_CAP_MS,
  RARE_AFTER_MS,
  RARE_CAP_MS,
  RARE_FLOOR_MS,
  RECOVERY_SPREAD_MS,
  RETRY_AFTER_MAX_MS,
  type BackoffOptions,
  backoffDelayMs,
  createBackoff,
  OUTAGE_AFTER_FAILURES,
  backoffError,
  createGate,
  isBackoffError,
  isNoInternet,
  isPolledRoute,
  isServerTrouble,
  retryAfterFrom,
} from './backoff'

// failures, options -> pause. The policy every background request of the launcher shares (28.11.2026: an API down
// for 1.5 hours got 1.4-1.7x its usual traffic from launchers retrying sooner than their own rhythm).
const policy: Array<[number, BackoffOptions, number, string]> = [
  [1, { random: () => 0 }, BACKOFF_BASE_MS, 'the floor of the first window is the base itself, never a quick repeat'],
  [1, { random: () => 1 }, 2 * BACKOFF_BASE_MS, 'the first window ends at twice the base'],
  [2, { random: () => 1 }, 4 * BACKOFF_BASE_MS, 'the window doubles with every failure'],
  [3, { random: () => 1 }, 8 * BACKOFF_BASE_MS, 'and keeps doubling'],
  [10, { random: () => 1 }, BACKOFF_CAP_MS, 'until the cap'],
  [1000, { random: () => 1 }, BACKOFF_CAP_MS, 'a huge counter cannot overflow past the cap'],
  [0, { random: () => 0 }, BACKOFF_BASE_MS, 'a broken counter counts as the first failure, not as no pause'],
  [1, { baseMs: 45_000, random: () => 0 }, 45_000, 'a failed beat waits for its regular slot: an outage is never asked faster than a healthy API'],
  [1, { baseMs: 45_000, random: () => 1 }, 90_000, 'and spreads over a whole second beat period'],
  [1, { baseMs: 600_000, random: () => 1 }, 1_200_000, 'a rhythm longer than the cap still gets a window to spread in'],
  [1, { random: () => 0, retryAfterMs: 30_000 }, 30_000, 'Retry-After is a floor'],
  [1, { random: () => 1, retryAfterMs: 30_000 }, 36_000, 'with a spread of its own: everyone told 30 s must not return in the same second'],
  [1, { random: () => 1, retryAfterMs: 1_000 }, 2 * BACKOFF_BASE_MS, 'a short Retry-After does not shorten the backoff'],
  [1, { random: () => 0, retryAfterMs: 9_999_999 }, RETRY_AFTER_MAX_MS, 'a hostile Retry-After cannot freeze polling forever'],
  [1, { random: () => 0, troubleForMs: RARE_AFTER_MS - 1 }, BACKOFF_BASE_MS, 'a short outage keeps the usual windows'],
  [1, { random: () => 0, troubleForMs: RARE_AFTER_MS }, RARE_FLOOR_MS, 'a long outage moves everything to the rare window'],
  [1, { random: () => 1, troubleForMs: RARE_AFTER_MS }, RARE_CAP_MS, 'whose top is the rare cap'],
  [1, { baseMs: 600_000, random: () => 0, troubleForMs: RARE_AFTER_MS }, 600_000, 'a request rarer than the rare floor keeps its own rhythm'],
]

test.each(policy)('backoffDelayMs(%p, %p) -> %p: %s', (failures, opts, want, why) => {
  expect(backoffDelayMs(failures, opts), why).toBe(want)
})

test('пауза случайна во всём окне: лаунчеры, упавшие вместе, расходятся', () => {
  const seen = new Set<number>()
  for (let i = 0; i <= 50; i++) {
    const d = backoffDelayMs(4, { random: () => i / 50 })
    expect(d).toBeGreaterThanOrEqual(BACKOFF_BASE_MS)
    expect(d).toBeLessThanOrEqual(16 * BACKOFF_BASE_MS)
    seen.add(d)
  }
  expect(seen.size, 'a fixed pause would bring a whole wave back together').toBeGreaterThan(40)
})

test('Retry-After достаётся из текста ошибки ядра', () => {
  expect(retryAfterFrom(new Error('http 503; Retry-After: 30'))).toBe(30_000)
  expect(retryAfterFrom('Перегруз; retry-after: 7')).toBe(7_000)
  expect(retryAfterFrom('http 503')).toBeNull()
  expect(retryAfterFrom(undefined)).toBeNull()
})

test('успех сбрасывает счёт ошибок', () => {
  const b = createBackoff({ random: () => 1 })
  expect([b.fail(), b.fail(), b.fail()]).toEqual([6_000, 12_000, 24_000])
  expect(b.failures()).toBe(3)
  b.ok()
  expect(b.failures()).toBe(0)
  expect(b.fail()).toBe(6_000)
  expect(b.fail('http 503; Retry-After: 90')).toBe(108_000)
})

// error text of the core -> is it the service failing (pause and show the outage) or an answer to the request.
const trouble: Array<[unknown, boolean, string]> = [
  ['http 503', true, 'the 28.11 outage: 503 for an hour and a half'],
  ['http 503: Service Unavailable', true, 'a 5xx with a body is still the service failing'],
  ['http 502; Retry-After: 30', true, 'the Retry-After tail does not hide the status'],
  ['http 429', true, 'the limiter asks to slow down'],
  ['http 429: ThrottlerException: Too Many Requests', true, 'the limiter with its body'],
  ['http 408', true, 'the request timed out on the server'],
  ['http 503: refresh-unavailable', true, 'the core could not renew the token: a server failure, not a sign-out'],
  ['refresh-unavailable', true, 'the same word without the status'],
  ['http 403', true, 'a bare 403 is the shield page: the service always names its reason'],
  ['http 403; Retry-After: 60', true, 'the shield with a wait is the shield too'],
  ['нет связи (error sending request — соединение не установилось: проверь брандмауэр, VPN и антивирус)', true, 'no connection at all'],
  [new TypeError('Failed to fetch'), true, 'the browser preview offline'],
  ['operation timed out', true, 'a hung request'],
  ['Сервис перегружен', true, 'unknown text without a status: an extra pause is cheaper than a storm'],
  ['http 401', false, 'a sign-out is not an outage'],
  ['unauthorized', false, 'the core says the session ended'],
  ['Error: unauthorized', false, 'the same after a rejected promise'],
  ['http 404', false, 'a bare 404 is how the service says an unknown code'],
  ['http 404: Party not found', false, 'the /party 404 with its reason is an answer'],
  ['http 400: nickname is too short', false, 'a bad request is the client, not the server'],
  ['http 403: Недостаточно прав', false, 'a 403 with the service reason is a refusal, not the shield'],
  ['http 409: Карточка уже снята', false, 'a conflict with a reason'],
]

test.each(trouble)('isServerTrouble(%p) -> %p: %s', (err, want, why) => {
  expect(isServerTrouble(err), why).toBe(want)
})

// error text -> is it "no internet" (the network never reached us) rather than "Epoch is down".
const noInternet: Array<[unknown, boolean, string]> = [
  ['нет связи (dns error: failed to lookup address information — адрес сервера не определился: проверь DNS, VPN и антивирус)', true, 'the name did not resolve'],
  ['нет связи (A socket operation was attempted to an unreachable network. (os error 10051))', true, 'Windows says the network is unreachable'],
  [new TypeError('Failed to fetch'), true, 'the browser preview offline'],
  ['нет связи (connection refused — соединение не установилось: проверь брандмауэр, VPN и антивирус)', false, 'the internet works, our server refused'],
  ['operation timed out', false, 'a hang is our side until proven otherwise'],
  ['http 503', false, 'the server answered, so the internet works'],
]

test.each(noInternet)('isNoInternet(%p) -> %p: %s', (err, want, why) => {
  expect(isNoInternet(err), why).toBe(want)
})

test('пауза затвора узнаётся, чтобы не показывать игроку «backoff: retry in»', () => {
  expect(isBackoffError(backoffError(4_200))).toBe(true)
  expect(backoffError(4_200).message).toBe('backoff: retry in 5s')
  expect(isBackoffError('Error: backoff: retry in 12s')).toBe(true)
  expect(isBackoffError('http 503')).toBe(false)
})

// method, address -> is it a background route the gate may hold back. Player actions must never wait behind a pause.
const routes: Array<[string, string, boolean, string]> = [
  ['POST', '/launcher/heartbeat', true, 'the online beat'],
  ['POST', '/friends/presence/heartbeat', true, 'the presence beat'],
  ['GET', '/realtime/token?x=1', true, 'the socket token'],
  ['POST', '/launcher/telemetry', true, 'telemetry'],
  ['POST', '/launcher/launch', false, 'a launch is an action'],
  ['GET', '/users/me', false, 'a profile read opened by hand'],
  ['GET', '/catalog/packs', false, 'the catalog is opened by hand'],
]

test.each(routes)('isPolledRoute(%p %p) -> %p: %s', (method, path, want, why) => {
  expect(isPolledRoute(path, method), why).toBe(want)
})

test('без метода адрес узнаётся по пути: ядро и телеметрия зовут затвор с одним адресом', () => {
  expect(isPolledRoute('/launcher/telemetry')).toBe(true)
  expect(isPolledRoute('/users/me')).toBe(true)
  expect(isPolledRoute('/launcher/launch')).toBe(false)
})

test('затвор молчит всю паузу, растёт при повторах и открывается после успеха', () => {
  const g = createGate(() => 1)
  const p = '/launcher/telemetry'
  expect(g.wait(p, 0)).toBe(0)
  g.fail(p, 'http 503', 0)
  expect(g.wait(p, 1_000), 'the first window tops out at twice the route rhythm (15 s)').toBe(29_000)
  expect(g.wait(p + '?x=1', 1_000), 'the query does not open a second door').toBe(29_000)
  expect(g.wait(p, 30_000)).toBe(0)
  g.fail(p, 'http 503', 30_000)
  expect(g.wait(p, 30_000), 'the window doubles').toBe(60_000)
  g.ok(p, 30_000)
  expect(g.wait(p, 30_000)).toBe(0)
  g.fail(p, 'http 503', 30_000)
  expect(g.wait(p, 30_000), 'a success forgets the count').toBe(30_000)
})

test('затвор не открывает адрес раньше его обычного ритма', () => {
  const g = createGate(() => 0)
  const cases: Array<[string, number, string]> = [
    ['/friends/presence/heartbeat', 45_000, 'a failed beat waits for its next slot'],
    ['/launcher/telemetry', 20_000, 'a held poll returns no sooner than a healthy one would'],
    ['/friends/stats', 600_000, 'a play stats snapshot goes every ten minutes, a failure must not make it every minute'],
    ['/launcher/telemetry', 300_000, 'telemetry keeps its flush period'],
    ['/tiers/state/u1', 10_000, 'a 2.5 s arena poll slows down to the route floor'],
  ]
  for (const [path, want, why] of cases) {
    g.fail(path, 'http 503', 0)
    expect(g.wait(path, 0), why).toBe(want)
  }
})

test('затвор слушает Retry-After и не трогает чужие адреса и 401', () => {
  const g = createGate(() => 0)
  g.fail('/launcher/heartbeat', 'http 429; Retry-After: 45', 0)
  expect(g.wait('/launcher/heartbeat', 0)).toBe(45_000)
  expect(g.wait('/party/shared', 0)).toBe(0)
  g.fail('/launcher/telemetry', 'http 401', 0)
  expect(g.wait('/launcher/telemetry', 0)).toBe(0)
  g.fail('/launcher/launch', 'http 503', 0)
  expect(g.wait('/launcher/launch', 0)).toBe(0)
  g.fail('/users/me', 'http 503', 0, 'POST')
  expect(g.wait('/users/me', 0), 'a failed send does not shut the thread poll').toBe(0)
})

test('долгая авария уводит в редкий режим, первый ответ возвращает адреса вразброс, а не залпом', () => {
  const rolls = [0, 1]
  const g = createGate(() => rolls.shift() ?? 0.5)
  g.fail('/launcher/heartbeat', 'http 503', 0)
  expect(g.troubleForMs(1_000)).toBe(1_000)
  g.fail('/launcher/telemetry', 'http 503', RARE_AFTER_MS)
  expect(g.wait('/launcher/telemetry', RARE_AFTER_MS), 'after five silent minutes the next probe is up to ten minutes away').toBe(RARE_CAP_MS)
  const back = RARE_AFTER_MS + 1_000
  g.ok('/launcher/heartbeat', back)
  expect(g.troubleForMs(back), 'any answer of the service ends the outage').toBe(0)
  expect(g.wait('/launcher/telemetry', back), 'a ten-minute wait is pulled in to a random point of the recovery window').toBe(RECOVERY_SPREAD_MS / 2)
  expect(g.wait('/launcher/heartbeat', back), 'a wait that already ran out stays open').toBe(0)
})

test('короткий сбой не трогает чужие паузы: частичная авария одного адреса не обходит его backoff', () => {
  const g = createGate(() => 1)
  g.fail('/launcher/heartbeat', 'http 503', 0)
  g.ok('/launcher/telemetry', 1_000)
  expect(g.wait('/launcher/heartbeat', 1_000)).toBe(29_000)
})

test('полоса недоступности: одна ошибка — не авария, две подряд — авария, любой ответ снимает', () => {
  const g = createGate(() => 0)
  let changes = 0
  const off = g.subscribe(() => changes++)
  g.fail('/launcher/telemetry', 'http 503', 0)
  expect(g.outage(), 'a lone failed poll is a blip, not a reason for a bar').toBeNull()
  g.fail('/launcher/heartbeat', 'http 503', 0)
  expect(OUTAGE_AFTER_FAILURES).toBe(2)
  expect(g.outage(), 'two background routes failing in a row is an outage').toBe('down')
  g.fail('/realtime/token', 'нет связи (dns error — адрес сервера не определился: проверь DNS, VPN и антивирус)', 0)
  expect(g.outage(), 'the latest failure names the cause').toBe('offline')
  g.ok('/catalog/packs')
  expect(g.outage(), 'any answer of the service hides the bar at once').toBeNull()
  expect(changes, 'listeners hear only real changes').toBe(3)
  off()
  g.fail('/launcher/telemetry', 'http 503', 0)
  g.fail('/launcher/heartbeat', 'http 503', 0)
  expect(changes, 'an unsubscribed listener is not called').toBe(3)
})

test('полоса не загорается от выхода из аккаунта, осмысленного 4xx и не-фоновых адресов', () => {
  const g = createGate(() => 0)
  for (let i = 0; i < 5; i++) {
    g.fail('/launcher/telemetry', 'http 401', 0)
    g.fail('/launcher/heartbeat', 'http 404: Party not found', 0)
    g.fail('/launcher/launch', 'http 503', 0)
  }
  expect(g.outage()).toBeNull()
})


