import { describe, expect, test } from 'bun:test'
import { catenaryDrop, garlandLayout, seeded } from './festiveMath'
import { advanceSnow, CAP_TAPER, capProfile, liftHand, makeSnowfall, moveHand, setSurfaces, shakeSnow, SNOW_PLAY, stepSnowfall } from './snowfall'

describe('garland hangs as a chain, evenly and symmetrically', () => {
  test('a span sags by exactly its sag in the middle and not at all at the hooks', () => {
    expect(catenaryDrop(0, 60, 6)).toBeCloseTo(0, 6)
    expect(catenaryDrop(60, 60, 6)).toBeCloseTo(0, 6)
    expect(catenaryDrop(30, 60, 6)).toBeCloseTo(6, 6)
  })

  test('the curve is mirror-symmetric inside a span, so every lamp pair matches', () => {
    for (let x = 0; x <= 30; x++) expect(catenaryDrop(x, 60, 6)).toBeCloseTo(catenaryDrop(60 - x, 60, 6), 6)
  })

  test('both strands get the same length even when the window buttons leave less room on the right', () => {
    const l = garlandLayout({ width: 720, title: { left: 311, right: 409 }, leftWall: 7, rightWall: 640, gap: 12, target: 62 })!
    expect(l).not.toBeNull()
    const leftEnd = l.start + l.spans * l.span
    const rightStart = 2 * l.axis - leftEnd
    const rightEnd = 2 * l.axis - l.start
    expect(leftEnd).toBeLessThanOrEqual(311 - 12 + 1)
    expect(rightStart).toBeGreaterThanOrEqual(409 + 12 - 1)
    expect(l.start).toBeGreaterThanOrEqual(7)
    expect(rightEnd, 'the right strand must stop before the window buttons').toBeLessThanOrEqual(640)
    expect(Number.isInteger(l.span), 'spans are whole cells, so the pixel grid never drifts').toBe(true)
  })

  test('no garland when the title leaves no room for even half a span', () => {
    expect(garlandLayout({ width: 200, title: { left: 60, right: 140 }, leftWall: 7, rightWall: 170, gap: 12, target: 62 })).toBeNull()
  })

  test('the seeded generator repeats, so the night looks the same after a resize', () => {
    const a = seeded(1225)
    const b = seeded(1225)
    for (let i = 0; i < 5; i++) expect(a()).toBe(b())
  })
})

describe('snow settles on buttons', () => {
  test('a cap tapers to nothing at both ends, past the cut corner', () => {
    const cap = capProfile(40, 4)
    expect(cap[0]).toBe(0)
    expect(cap[39]).toBe(0)
    expect(cap[CAP_TAPER]).toBe(4)
    expect(cap[20]).toBe(4)
  })

  test('falling snow piles up on a button top and never above its cap', () => {
    const s = makeSnowfall(200, 160, 1, 7)
    const key = {}
    setSurfaces(s, [{ key, left: 20, right: 180, top: 120 }])
    const before = s.surfaces[0]!.heights.reduce((a, b) => a + b, 0)
    for (let i = 0; i < 4000; i++) stepSnowfall(s, 0.05, i * 50)
    const sf = s.surfaces[0]!
    const after = sf.heights.reduce((a, b) => a + b, 0)
    expect(after).toBeGreaterThan(before)
    for (let i = 0; i < sf.heights.length; i++) expect(sf.heights[i]!).toBeLessThanOrEqual(sf.cap[i]! + 1e-6)
  })

  test('the same button keeps its snow when re-measured in place', () => {
    const s = makeSnowfall(200, 160, 1, 7)
    const key = {}
    setSurfaces(s, [{ key, left: 20, right: 180, top: 120 }])
    const first = s.surfaces[0]!.heights
    setSurfaces(s, [{ key, left: 20, right: 180, top: 120 }])
    expect(s.surfaces[0]!.heights).toBe(first)
  })
})

describe('lobby snow pile and snowball', () => {
  const sum = (sf: { heights: Float32Array }) => sf.heights.reduce((a, b) => a + b, 0)
  const scene = (seed = 7, fill?: number, scale = 1) => {
    const s = makeSnowfall(400, 300, scale, seed)
    const key = {}
    const spec = { key, left: 20, right: 380, top: 240, max: SNOW_PLAY.pile.max, empty: true, pile: true }
    setSurfaces(s, [spec])
    const sf = s.surfaces[0]!
    if (fill != null) {
      for (let i = 0; i < sf.heights.length; i++) sf.heights[i] = Math.min(fill, sf.cap[i]!)
    }
    return { s, sf, key, spec }
  }

  test('the pile grows evenly in the first 20 seconds and never exceeds 30 px', () => {
    const { s, sf } = scene()
    for (let i = 0; i < 10 * 60; i++) advanceSnow(s, 1 / 60)
    const inner = () => [...sf.heights.slice(10, -10)]
    const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    const at10 = average(inner())
    for (let i = 0; i < 10 * 60; i++) advanceSnow(s, 1 / 60)
    const at20 = inner()
    const mean20 = average(at20)
    expect(mean20).toBeGreaterThan(at10 * 1.4)
    expect(mean20 * 2).toBeGreaterThan(5)
    expect(Math.max(...sf.heights) * 2).toBeLessThanOrEqual(30 + 1e-4)
    expect(Math.max(...at20) - Math.min(...at20)).toBeLessThan(mean20 * 2.4)
  })

  test('re-measuring, resizing and leaving the lobby keep the pile and the ball in place', () => {
    const { s, sf, spec } = scene()
    for (let i = 0; i < 15 * 60; i++) advanceSnow(s, 1 / 60)
    const before = sum(sf)
    setSurfaces(s, [spec])
    expect(s.surfaces[0]!.heights).toBe(sf.heights)
    expect(sum(s.surfaces[0]!)).toBeCloseTo(before, 4)

    const ball = { x: 20 + 360 * 0.25, y: 240 - 5 - 3, r: 3, vx: 0, vy: 0, angle: 0, sleeping: true }
    const ballY = ball.y
    s.ball = ball
    setSurfaces(s, [{ ...spec, left: 30, right: 330, top: 250 }])
    const resized = s.surfaces[0]!
    expect(sum(resized)).toBeGreaterThan(before * 0.7)
    expect(resized.left).toBe(30)
    expect(s.ball!.x).toBeCloseTo(30 + 300 * 0.25, 5)
    expect(s.ball!.y).toBeCloseTo(ballY + 10, 5)

    const parked = sum(resized)
    setSurfaces(s, [])
    for (let i = 0; i < 60; i++) advanceSnow(s, 1 / 60)
    expect(s.surfaces.length).toBe(0)
    setSurfaces(s, [{ ...spec, left: 30, right: 330, top: 250 }])
    expect(sum(s.surfaces[0]!)).toBeCloseTo(parked, 4)
    expect(s.ball).not.toBeNull()
  })

  test('a snowball from a slow cursor path eats snow, grows and sleeps', () => {
    const { s, sf } = scene(7, 4)
    s.flakes = []
    let t = 0
    const y = sf.top - 4
    moveHand(s, 120, y, t)
    for (let i = 0; i < 12; i++) {
      t += 1 / 60
      moveHand(s, 120 + (i + 1) * 0.4, y, t)
      advanceSnow(s, 1 / 60)
    }
    expect(s.ball).not.toBeNull()
    const r0 = s.ball!.r
    const snow0 = sum(sf)
    for (let i = 0; i < 60; i++) {
      t += 1 / 60
      moveHand(s, 125 + (i + 1) * 0.7, y, t)
      advanceSnow(s, 1 / 60)
    }
    liftHand(s)
    expect(s.ball!.r).toBeGreaterThan(r0 + 0.3)
    expect(sum(sf)).toBeLessThan(snow0 - 10)

    for (let i = 0; i < 300; i++) advanceSnow(s, 1 / 60)
    const b = s.ball!
    expect(b.sleeping).toBe(true)
    const rest = { x: b.x, y: b.y, angle: b.angle }
    for (let i = 0; i < 30; i++) advanceSnow(s, 1 / 60)
    expect([b.x, b.y, b.angle]).toEqual([rest.x, rest.y, rest.angle])

    const col = Math.floor(b.x) - sf.left
    sf.heights[col] = sf.heights[col]! + 0.5
    advanceSnow(s, 1 / 60)
    expect(s.ball!.y).not.toBe(rest.y)
  })

  test('fixed step and the full cursor path give the same push at 30 and 60 fps', () => {
    const run = (fps: number) => {
      const { s, sf } = scene(7, 4)
      s.flakes = []
      s.ball = { x: 200, y: sf.top - 4 - 3, r: 3, vx: 0, vy: 0, angle: 0, sleeping: false }
      let t = 1
      const y = sf.top - 4
      moveHand(s, 180, y, t)
      const frames = Math.round(0.5 * fps)
      for (let i = 0; i < frames; i++) {
        t += 1 / fps
        moveHand(s, 180 + ((i + 1) * 60) / frames, y, t)
        advanceSnow(s, 1 / fps)
      }
      liftHand(s)
      for (let i = 0; i < fps; i++) advanceSnow(s, 1 / fps)
      return { x: s.ball!.x, y: s.ball!.y, r: s.ball!.r }
    }
    const a = run(30)
    const b = run(60)
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.05)
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.05)
    expect(Math.abs(a.r - b.r)).toBeLessThan(0.02)
  })

  test('a fast cursor stroke crosses the ball in one frame and sweeps snow into crumbs', () => {
    const { s, sf } = scene(7, 4)
    s.flakes = []
    s.ball = { x: 200, y: sf.top - 4 - 3, r: 3, vx: 0, vy: 0, angle: 0, sleeping: true }
    const y = sf.top - 4
    moveHand(s, 180, y, 10)
    moveHand(s, 220, y, 10 + 1 / 60)
    advanceSnow(s, 1 / 60)
    expect(s.ball!.vx).toBeGreaterThan(30)

    const sweep = scene(7, 5)
    sweep.s.flakes = []
    const before = sum(sweep.sf)
    moveHand(sweep.s, 60, sweep.sf.top - 5, 20)
    for (let i = 0; i < 10; i++) {
      moveHand(sweep.s, 60 + (i + 1) * 10, sweep.sf.top - 5, 20 + (i + 1) / 60)
      advanceSnow(sweep.s, 1 / 60)
    }
    expect(sum(sweep.sf)).toBeLessThan(before - 20)
    expect(sweep.s.crumbs.length).toBeGreaterThan(0)
    for (let i = 0; i < 240; i++) advanceSnow(sweep.s, 1 / 60)
    expect(sweep.s.crumbs.length).toBeLessThanOrEqual(SNOW_PLAY.crumb.max)

    const lite = scene(7, 5, 0.3)
    lite.s.flakes = []
    moveHand(lite.s, 60, lite.sf.top - 5, 20)
    for (let i = 0; i < 10; i++) {
      moveHand(lite.s, 60 + (i + 1) * 10, lite.sf.top - 5, 20 + (i + 1) / 60)
      advanceSnow(lite.s, 1 / 60)
    }
    expect(lite.s.quality).toBeCloseTo(0.3, 5)
    expect(lite.s.crumbs.length).toBeLessThanOrEqual(Math.max(12, Math.round(SNOW_PLAY.crumb.max * 0.3)))
  })

  test('a heavier ball takes a weaker push and a sleeping ball wakes on touch', () => {
    const push = (r: number) => {
      const { s, sf } = scene(7, 4)
      s.flakes = []
      s.ball = { x: 200, y: sf.top - 4 - r, r, vx: 0, vy: 0, angle: 0, sleeping: true }
      moveHand(s, 185, sf.top - 4, 1)
      moveHand(s, 230, sf.top - 4, 1 + 1 / 60)
      advanceSnow(s, 1 / 60)
      return { vx: s.ball!.vx, sleeping: s.ball!.sleeping, s, sf }
    }
    const small = push(3)
    const big = push(6)
    expect(small.sleeping).toBe(false)
    expect(small.vx).toBeGreaterThan(big.vx * 1.4)
  })

  test('a pause between frames does not run extra fixed steps', () => {
    const { s } = scene()
    const t0 = s.time
    advanceSnow(s, 0.04)
    const t1 = s.time
    expect(t1).toBeCloseTo(t0 + 2 * SNOW_PLAY.step * 1000, 5)
    advanceSnow(s, 0)
    advanceSnow(s, 1 / 300)
    expect(s.time).toBe(t1)
  })

  test('shaking the window scatters the pile and throws the ball away', () => {
    const { s, sf } = scene(7, 4)
    s.flakes = []
    s.ball = { x: 200, y: sf.top - 4 - 3, r: 3, vx: 0, vy: 0, angle: 0, sleeping: true }
    shakeSnow(s, 90, 0, 1.2)
    expect(sum(sf)).toBe(0)
    expect(s.crumbs.length).toBeGreaterThan(10)
    expect(s.ball!.sleeping).toBe(false)
    expect(s.ball!.vx).toBeLessThan(-150)
    expect(s.ball!.vy).toBeLessThan(-50)
    const other = scene(7, 4)
    other.s.flakes = []
    other.s.ball = { x: 200, y: other.sf.top - 4 - 3, r: 3, vx: 0, vy: 0, angle: 0, sleeping: true }
    shakeSnow(other.s, -90, 0, 1.2)
    expect(other.s.ball!.vx).toBeGreaterThan(150)
    for (let i = 0; i < 360; i++) advanceSnow(s, 1 / 60)
    expect(s.ball).toBeNull()
  })

  test('a ball falling off the block leaves the pile in place', () => {
    const { s, sf } = scene(7, 4)
    s.flakes = []
    const before = sum(sf)
    s.ball = { x: sf.right - 4, y: sf.top - 4 - 3, r: 3, vx: 120, vy: 0, angle: 0, sleeping: false }
    for (let i = 0; i < 180; i++) advanceSnow(s, 1 / 60)
    expect(s.ball).toBeNull()
    expect(sum(sf)).toBeGreaterThan(before * 0.7)
    expect(Math.max(...sf.heights)).toBeGreaterThan(2)
  })
})
