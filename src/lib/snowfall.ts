import { seeded } from './festiveMath'



export type Sprite = readonly (readonly [number, number, number, 0 | 1])[]

const spriteOf = (rows: string[]): Sprite =>
  rows.flatMap((row, y) => [...row].map((c, x) => [x, y, 1, c === '@' ? 1 : 0] as const).filter((_, x) => row[x] !== '.'))


export const FLAKES: readonly { sprite: Sprite; size: number }[] = [
  { sprite: spriteOf(['#']), size: 1 },
  { sprite: spriteOf(['.#.', '#@#', '.#.']), size: 3 },
  { sprite: spriteOf(['#...#', '..#..', '.#@#.', '..#..', '#...#']), size: 5 },
  { sprite: spriteOf(['...#...', '.#.#.#.', '..#@#..', '##@@@##', '..#@#..', '.#.#.#.', '...#...']), size: 7 },
  { sprite: spriteOf(['....#....', '.#..#..#.', '..#.#.#..', '...#@#...', '####@####', '...#@#...', '..#.#.#..', '.#..#..#.', '....#....']), size: 9 },
]

interface Plane {
  
  density: number
  speed: [number, number]
  
  kinds: [number, number][]
  color: string
  core: string
  alpha: number
  wind: number
  sway: number
  lands: boolean
}

export const PLANES: readonly Plane[] = [
  { density: 4, speed: [6, 10], kinds: [[0, 1]], color: '#d6e0fb', core: '#d6e0fb', alpha: 0.8, wind: 0.45, sway: 2, lands: false },
  { density: 2.5, speed: [13, 20], kinds: [[0, 2], [1, 5], [2, 4]], color: '#ffffff', core: '#ffffff', alpha: 1, wind: 0.75, sway: 4, lands: true },
  { density: 0.6, speed: [22, 32], kinds: [[2, 3], [3, 4], [4, 2]], color: '#ffffff', core: '#e6eeff', alpha: 1, wind: 1.1, sway: 7, lands: true },
]

export interface Flake {
  x: number
  y: number
  vy: number
  plane: number
  kind: number
  phase: number
  freq: number
}

export interface SurfaceSpec {
  key: object
  left: number
  right: number
  top: number
  max?: number
  empty?: boolean
  pile?: boolean
}

export interface Surface {
  key: object
  left: number
  right: number
  top: number
  heights: Float32Array
  cap: Float32Array
  max: number
  pile: boolean
}

export interface Snowball {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  angle: number
  sleeping: boolean
}

export interface Crumb {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  size: number
  tone: number
}

export interface HandPoint {
  x: number
  y: number
  t: number
}

export interface Hand {
  x: number
  y: number
  px: number
  py: number
  pt: number
  vx: number
  vy: number
  on: boolean
  path: HandPoint[]
}

export interface Snowfall {
  w: number
  h: number
  flakes: Flake[]
  ground: Float32Array
  groundCap: Float32Array
  surfaces: Surface[]
  ball: Snowball | null
  crumbs: Crumb[]
  hand: Hand
  park: Map<object, Surface>
  dirty: boolean
  rnd: () => number
  quality: number
  time: number
  acc: number
}


export const GROUND_MAX = 6

export const CAP_MAX = 5

export const CAP_TAPER = 3

// Настройки физики кучи, шарика и курсора.
export const SNOW_PLAY = {
  step: 1 / 60,
  maxFrame: 0.05,
  maxSteps: 4,
  pile: {
    max: 15,
    slope: 0.3,
    gain: 1.13,
    settle: 9,
    smooth: 0.35,
    passes: 2,
    spread: 2,
    spreadWidth: 0.25,
    edgeHeight: 0.3,
    edgeMinOver: 0.04,
    edgeChance: 0.2,
    edgeOverChance: 0.3,
  },
  ball: {
    radius: 3,
    maxRadius: 8.5,
    gravity: 150,
    drag: 48,
    friction: 0.7,
    slope: 0.28,
    slopeSpan: 0.75,
    roll: 1,
    airSpin: 0.5,
    airDrag: 0.04,
    edgeDrag: 0.02,
    bounce: 36,
    rebound: 0.08,
    stick: 1.2,
    stickRadius: 0.45,
    substeps: 2,
    maxSpeed: 150,
    push: 95,
    pushGain: 0.82,
    weight: 0.55,
    minPush: 1.5,
    eat: 0.35,
    pack: 0.9,
    carveReach: 0.85,
    spawnEat: 0.35,
    spawnReach: 0.9,
    wake: 0.01,
  },
  hand: {
    radius: 1.8,
    sweep: 110,
    bite: 0.32,
    biteSpeed: 0.0075,
    biteMax: 3.6,
    above: 4,
    below: 2,
    spawnHeight: 0.15,
    minSnow: 0.08,
    mark: 0.42,
    scatter: 32,
    kick: 0.28,
    flick: 7,
    flickRange: 24,
    minDt: 0.004,
    maxDt: 0.05,
    keep: 512,
  },
  crumb: {
    max: 90,
    gravity: 0.85,
    life: 0.9,
    lifeSpan: 1.4,
    size: 0.35,
    tones: 3,
    spreadX: 0.4,
    spreadY: 1.4,
    edgeSpeed: 8,
    edgeSpeedSpan: 16,
    edgeUp: 6,
    off: 6,
    side: 12,
  },
  shake: {
    window: 0.42,
    minSpeed: 120,
    reversals: 2,
    cooldown: 0.55,
    powerMax: 1.6,
    scatter: 0.8,
    maxKick: 220,
    spread: 55,
    spreadX: 0.7,
    lift: 18,
    liftSpan: 52,
    size: 0.35,
    ballVx: 320,
    ballVy: 120,
    ballLift: 120,
  },
} as const

const pickKind = (p: Plane, r: number): number => {
  const total = p.kinds.reduce((s, [, w]) => s + w, 0)
  let roll = r * total
  for (const [k, w] of p.kinds) {
    roll -= w
    if (roll < 0) return k
  }
  return p.kinds[0]![0]
}

function makeFlake(s: Snowfall, plane: number, top: boolean): Flake {
  const p = PLANES[plane]!
  const r = s.rnd
  return {
    x: r() * s.w,
    y: top ? -10 - r() * s.h * 0.15 : r() * s.h,
    vy: p.speed[0] + r() * (p.speed[1] - p.speed[0]),
    plane,
    kind: pickKind(p, r()),
    phase: r() * Math.PI * 2,
    freq: 0.5 + r() * 0.9,
  }
}


export function capProfile(width: number, max: number): Float32Array {
  const cap = new Float32Array(Math.max(0, width))
  for (let i = 0; i < width; i++) {
    const edge = Math.min(i, width - 1 - i)
    cap[i] = edge < CAP_TAPER ? Math.min(max, edge) : max
  }
  return cap
}

export function makeSnowfall(w: number, h: number, scale = 1, seed = 31): Snowfall {
  const s: Snowfall = {
    w,
    h,
    flakes: [],
    ground: new Float32Array(w),
    groundCap: new Float32Array(w),
    surfaces: [],
    ball: null,
    crumbs: [],
    hand: { x: 0, y: 0, px: 0, py: 0, pt: 0, vx: 0, vy: 0, on: false, path: [] },
    park: new Map(),
    dirty: true,
    rnd: seeded(seed),
    quality: Math.max(0.2, Math.min(1, scale)),
    time: 0,
    acc: 0,
  }
  const area = (w * h) / 10000
  PLANES.forEach((p, i) => {
    const n = Math.round(p.density * area * scale)
    for (let k = 0; k < n; k++) s.flakes.push(makeFlake(s, i, false))
  })
  const a = s.rnd() * 6.28
  for (let x = 0; x < w; x++) {
    const hill = 0.6 + 0.25 * Math.sin(x / 41 + a) + 0.15 * Math.sin(x / 13 + a * 2)
    s.groundCap[x] = Math.max(2, GROUND_MAX * hill)
    s.ground[x] = s.groundCap[x]! * 0.55
  }
  return s
}


export function setSurfaces(s: Snowfall, next: SurfaceSpec[]) {
  const old = new Map(s.surfaces.map((x) => [x.key, x]))
  const used = new Set<object>()
  s.surfaces = next.map((n) => {
    const left = Math.round(n.left)
    const right = Math.round(n.right)
    const width = Math.max(0, right - left)
    const top = Math.round(n.top)
    const max = n.max ?? (width > 50 ? CAP_MAX : CAP_MAX - 1)
    const pileFlag = !!n.pile
    const prev = old.get(n.key) ?? s.park.get(n.key)
    if (prev) {
      s.park.delete(n.key)
      used.add(n.key)
      const oldWidth = prev.heights.length
      const cap = width === oldWidth && prev.max === max ? prev.cap : capProfile(width, max)
      let heights = prev.heights
      if (width !== oldWidth) {
        const resized = new Float32Array(width)
        for (let i = 0; i < width && oldWidth > 0; i++) {
          const at = ((i + 0.5) * oldWidth) / width - 0.5
          const a = Math.max(0, Math.min(oldWidth - 1, Math.floor(at)))
          const b = Math.min(oldWidth - 1, a + 1)
          const f = Math.max(0, Math.min(1, at - a))
          resized[i] = Math.min(cap[i]!, heights[a]! * (1 - f) + heights[b]! * f)
        }
        heights = resized
      } else if (prev.max !== max) {
        for (let i = 0; i < width; i++) heights[i] = Math.min(heights[i]!, cap[i]!)
      }
      if (s.ball && prev.pile) {
        const fx = (s.ball.x - prev.left) / Math.max(1, oldWidth)
        if (width !== oldWidth) s.ball.x = left + Math.max(0, Math.min(1, fx)) * width
        else s.ball.x += left - prev.left
        s.ball.y += top - prev.top
      }
      if (prev.left !== left || prev.top !== top || width !== oldWidth) s.dirty = true
      prev.left = left
      prev.right = right
      prev.top = top
      prev.heights = heights
      prev.cap = cap
      prev.max = max
      prev.pile = pileFlag
      return prev
    }
    s.dirty = true
    const cap = capProfile(width, max)
    const heights = new Float32Array(width)
    if (!n.empty) {
      for (let i = 0; i < width; i++) {
        heights[i] = cap[i]! * (0.78 + 0.14 * Math.sin(i / 4.3 + n.left) + 0.08 * Math.sin(i / 1.7))
      }
    }
    used.add(n.key)
    return { key: n.key, left, right, top, heights, cap, max, pile: pileFlag }
  })
  for (const sf of old.values()) {
    if (!used.has(sf.key)) s.park.set(sf.key, sf)
  }
  if (old.size !== s.surfaces.length) s.dirty = true
}


export const windAt = (t: number) => 3 + 6 * Math.sin(t / 6100) + 3.5 * Math.sin(t / 2300 + 1.3)

function pile(heights: Float32Array, cap: Float32Array, from: number, to: number, gain: number) {
  for (let x = Math.max(0, from); x <= Math.min(heights.length - 1, to); x++) heights[x] = Math.min(cap[x]!, heights[x]! + gain)
}


function settle(h: Float32Array) {
  for (let x = 1; x < h.length; x++) {
    const d = h[x]! - h[x - 1]!
    if (d > 1.5 || d < -1.5) {
      const step = d > 0 ? 0.25 : -0.25
      h[x] = h[x]! - step
      h[x - 1] = h[x - 1]! + step
    }
  }
}


function dropPile(s: Snowfall, sf: Surface, col: number, size: number) {
  const n = sf.heights.length
  const reach = Math.max(1, Math.round(Math.max(size * SNOW_PLAY.pile.spread, n * SNOW_PLAY.pile.spreadWidth)))
  const vol = size * size * SNOW_PLAY.pile.gain
  let sum = 0
  for (let k = -reach; k <= reach; k++) sum += 1 - Math.abs(k) / (reach + 1)
  for (let k = -reach; k <= reach; k++) {
    const i = col + k
    if (i < 0 || i >= n) continue
    const w = 1 - Math.abs(k) / (reach + 1)
    sf.heights[i] = Math.min(sf.cap[i]!, (sf.heights[i] ?? 0) + (vol * w) / sum)
  }
  s.dirty = true
}

function flowPair(h: Float32Array, i: number, k: number) {
  const d = h[i]! - h[i + 1]!
  if (Math.abs(d) < 1e-5) return
  const over = Math.abs(d) - SNOW_PLAY.pile.slope
  const m = Math.max(0, over) * 0.5 * k + Math.abs(d) * SNOW_PLAY.pile.smooth * k
  if (m <= 0) return
  const move = Math.sign(d) * Math.min(Math.abs(d) * 0.5, m)
  h[i] = h[i]! - move
  h[i + 1] = h[i + 1]! + move
}

function settlePile(s: Snowfall, sf: Surface, dt: number) {
  const h = sf.heights
  const n = h.length
  if (n < 2) return
  const k = 1 - Math.exp(-SNOW_PLAY.pile.settle * dt)
  for (let pass = 0; pass < SNOW_PLAY.pile.passes; pass++) {
    if (pass % 2 === 0) for (let i = 0; i < n - 1; i++) flowPair(h, i, k)
    else for (let i = n - 2; i >= 0; i--) flowPair(h, i, k)
  }
  for (let i = 0; i < n; i++) {
    const edge = i === 0 || i === n - 1
    const cap = edge ? Math.min(SNOW_PLAY.pile.edgeHeight, sf.cap[i]!) : sf.cap[i]!
    if (h[i]! > cap) {
      const over = h[i]! - cap
      h[i] = cap
      if (edge && over > SNOW_PLAY.pile.edgeMinOver && s.crumbs.length < crumbLimit(s) && s.rnd() < (SNOW_PLAY.pile.edgeChance + over * SNOW_PLAY.pile.edgeOverChance) * s.quality) {
        const right = i === n - 1
        spawnCrumb(
          s,
          sf.left + (right ? i + 0.2 : 0.8),
          sf.top - cap,
          (right ? 1 : -1) * (SNOW_PLAY.crumb.edgeSpeed + s.rnd() * SNOW_PLAY.crumb.edgeSpeedSpan),
          -s.rnd() * SNOW_PLAY.crumb.edgeUp,
          1,
        )
      }
    }
    if (h[i]! < 0) h[i] = 0
  }
}

function pileHeight(sf: Surface, x: number): number {
  const i = Math.floor(x) - sf.left
  if (i < 0 || i >= sf.heights.length) return 0
  return sf.heights[i]!
}


export function stepSnowfall(s: Snowfall, dt: number, t: number) {
  const wind = windAt(t)
  for (const f of s.flakes) {
    const p = PLANES[f.plane]!
    const prevY = f.y
    f.y += f.vy * dt
    f.x += (wind * p.wind + Math.sin((t / 1000) * f.freq + f.phase) * p.sway) * dt
    if (f.x < -10) f.x += s.w + 20
    else if (f.x > s.w + 10) f.x -= s.w + 20
    const size = FLAKES[f.kind]!.size
    const bottom = f.y + size
    if (p.lands) {
      const cx = Math.floor(f.x + size / 2)
      let landed = false
      for (const sf of s.surfaces) {
        const line = sf.top - Math.floor(sf.heights[cx - sf.left] ?? 0)
        if (cx >= sf.left && cx < sf.right && prevY + size <= line && bottom >= line) {
          if (sf.pile) dropPile(s, sf, cx - sf.left, size)
          else pile(sf.heights, sf.cap, cx - sf.left - 1, cx - sf.left + 1, 0.18 * (size > 3 ? 1.6 : 1))
          s.dirty = true
          landed = true
          break
        }
      }
      if (landed) {
        Object.assign(f, makeFlake(s, f.plane, true))
        continue
      }
    }
    const col = Math.min(s.w - 1, Math.max(0, Math.floor(f.x)))
    if (bottom >= s.h - (s.ground[col] ?? 0)) {
      if (p.lands) pile(s.ground, s.groundCap, col - 1, col + size, 0.12)
      s.dirty = true
      Object.assign(f, makeFlake(s, f.plane, true))
    }
  }
  settle(s.ground)
  
  const melt = 0.15 * dt
  for (let x = 0; x < s.w; x++) if (s.ground[x]! > s.groundCap[x]! * 0.98) s.ground[x] = s.ground[x]! - melt
  for (const sf of s.surfaces) {
    if (sf.pile) {
      settlePile(s, sf, dt)
      continue
    }
    for (let i = 0; i < sf.heights.length; i++) if (sf.heights[i]! > sf.cap[i]! * 0.9) sf.heights[i] = sf.heights[i]! - melt * 0.3
  }
  stepPlay(s, dt)
}


export function advanceSnow(s: Snowfall, dt: number) {
  if (!(dt > 0)) {
    s.acc = 0
    return
  }
  s.acc += Math.min(dt, SNOW_PLAY.maxFrame)
  let steps = Math.floor(s.acc / SNOW_PLAY.step)
  if (steps <= 0) return
  if (steps > SNOW_PLAY.maxSteps) {
    steps = SNOW_PLAY.maxSteps
    s.acc = 0
  } else {
    s.acc -= steps * SNOW_PLAY.step
  }
  const chunks = splitHandPath(s, steps)
  for (let i = 0; i < steps; i++) {
    s.hand.path = chunks[i]!
    stepSnowfall(s, SNOW_PLAY.step, s.time)
    s.time += SNOW_PLAY.step * 1000
  }
}

function crumbLimit(s: Snowfall): number {
  return Math.max(12, Math.round(SNOW_PLAY.crumb.max * s.quality))
}

function spawnCrumb(s: Snowfall, x: number, y: number, vx: number, vy: number, size = s.rnd() < SNOW_PLAY.crumb.size ? 2 : 1) {
  if (s.crumbs.length >= crumbLimit(s)) return
  s.crumbs.push({
    x,
    y,
    vx,
    vy,
    life: SNOW_PLAY.crumb.life + s.rnd() * SNOW_PLAY.crumb.lifeSpan,
    size,
    tone: Math.floor(s.rnd() * SNOW_PLAY.crumb.tones),
  })
}

function nowSeconds(): number {
  return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000
}

export function moveHand(s: Snowfall, x: number, y: number, t = nowSeconds()) {
  const h = s.hand
  if (!h.on) {
    h.on = true
    h.px = x
    h.py = y
    h.x = x
    h.y = y
    h.pt = t
    h.vx = 0
    h.vy = 0
    h.path.length = 0
    return
  }
  if (h.x === x && h.y === y) return
  h.path.push({ x, y, t })
  if (h.path.length > SNOW_PLAY.hand.keep) h.path.splice(0, h.path.length - SNOW_PLAY.hand.keep)
  h.x = x
  h.y = y
}

export function liftHand(s: Snowfall) {
  const h = s.hand
  h.on = false
  h.vx = 0
  h.vy = 0
  h.path.length = 0
  h.px = h.x
  h.py = h.y
}

function splitHandPath(s: Snowfall, parts: number): HandPoint[][] {
  const h = s.hand
  const chunks: HandPoint[][] = Array.from({ length: parts }, () => [])
  if (!h.on || !h.path.length) return chunks
  const pts: HandPoint[] = [{ x: h.px, y: h.py, t: h.pt }, ...h.path]
  const dist = new Float64Array(pts.length)
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!
    const b = pts[i]!
    total += Math.hypot(b.x - a.x, b.y - a.y)
    dist[i] = total
  }
  if (total < 1e-4) {
    h.pt = pts[pts.length - 1]!.t
    h.path = []
    return chunks
  }
  const at = (d: number): HandPoint => {
    let lo = 0
    while (lo < pts.length - 2 && dist[lo + 1]! < d) lo++
    const a = pts[lo]!
    const b = pts[lo + 1]!
    const span = dist[lo + 1]! - dist[lo]!
    const f = span > 0 ? Math.max(0, Math.min(1, (d - dist[lo]!) / span)) : 0
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, t: a.t + (b.t - a.t) * f }
  }
  for (let k = 0; k < parts; k++) {
    const from = (total * k) / parts
    const to = (total * (k + 1)) / parts
    const chunk = chunks[k]!
    for (let i = 1; i < pts.length; i++) {
      if (dist[i]! > from + 1e-6 && dist[i]! <= to + 1e-6) chunk.push({ ...pts[i]! })
    }
    const end = at(to)
    const last = chunk[chunk.length - 1]
    if (!last || Math.hypot(last.x - end.x, last.y - end.y) > 1e-5) chunk.push(end)
    else last.t = end.t
  }
  return chunks
}

function overPile(sf: Surface, x: number, y: number): boolean {
  const i = Math.floor(x) - sf.left
  if (i < 0 || i >= sf.heights.length) return false
  const h = sf.heights[i]!
  if (h < SNOW_PLAY.hand.spawnHeight) return false
  const surf = sf.top - h
  return y >= surf - SNOW_PLAY.hand.above && y <= sf.top + SNOW_PLAY.hand.below
}

function eatAt(s: Snowfall, sf: Surface, cx: number, radius: number, volume: number): number {
  const n = sf.heights.length
  const i0 = Math.max(0, Math.floor(cx - radius) - sf.left)
  const i1 = Math.min(n - 1, Math.ceil(cx + radius) - sf.left)
  let sum = 0
  for (let i = i0; i <= i1; i++) {
    const dx = Math.abs(sf.left + i + 0.5 - cx)
    if (dx <= radius) sum += radius - dx
  }
  if (sum <= 0) return 0
  let taken = 0
  for (let i = i0; i <= i1; i++) {
    const dx = Math.abs(sf.left + i + 0.5 - cx)
    if (dx > radius) continue
    const take = Math.min(sf.heights[i]!, (volume * (radius - dx)) / sum)
    sf.heights[i] = sf.heights[i]! - take
    taken += take
  }
  if (taken > 0) s.dirty = true
  return taken
}

function spawnBall(s: Snowfall, sf: Surface, x: number) {
  const r = SNOW_PLAY.ball.radius
  const min = sf.left + r
  const max = sf.right - r
  const cx = min > max ? (sf.left + sf.right) / 2 : Math.max(min, Math.min(max, x))
  if (pileHeight(sf, cx) < SNOW_PLAY.hand.spawnHeight) return
  eatAt(s, sf, cx, r * SNOW_PLAY.ball.spawnReach, Math.PI * r * r * SNOW_PLAY.ball.spawnEat)
  s.ball = { x: cx, y: sf.top - pileHeight(sf, cx) - r, r, vx: 0, vy: 0, angle: 0, sleeping: false }
}

interface HandSeg {
  x0: number
  y0: number
  x1: number
  y1: number
  vx: number
  vy: number
  speed: number
}

function pathPilePoint(sf: Surface, seg: HandSeg): { x: number; y: number } | null {
  const len = Math.hypot(seg.x1 - seg.x0, seg.y1 - seg.y0)
  const n = Math.max(1, Math.min(64, Math.ceil(len)))
  for (let k = 0; k <= n; k++) {
    const f = k / n
    const x = seg.x0 + (seg.x1 - seg.x0) * f
    const y = seg.y0 + (seg.y1 - seg.y0) * f
    if (overPile(sf, x, y)) return { x, y }
  }
  return null
}

function pushBall(s: Snowfall, seg: HandSeg): boolean {
  const ball = s.ball!
  const dx = seg.x1 - seg.x0
  const dy = seg.y1 - seg.y0
  const len2 = dx * dx + dy * dy
  const u = len2 > 0 ? Math.max(0, Math.min(1, ((ball.x - seg.x0) * dx + (ball.y - seg.y0) * dy) / len2)) : 0
  const nx = ball.x - (seg.x0 + dx * u)
  const ny = ball.y - (seg.y0 + dy * u)
  const reach = ball.r + SNOW_PLAY.hand.radius
  if (nx * nx + ny * ny > reach * reach) return false
  ball.sleeping = false
  if (seg.speed < SNOW_PLAY.ball.minPush) return true
  const ux = seg.vx / seg.speed
  const uy = seg.vy / seg.speed
  const rel = (seg.vx - ball.vx) * ux + (seg.vy - ball.vy) * uy
  if (rel <= 0) return true
  const weight = 1 + Math.max(0, ball.r - SNOW_PLAY.ball.radius) * SNOW_PLAY.ball.weight
  const kick = Math.min(rel, SNOW_PLAY.ball.push) * (SNOW_PLAY.ball.pushGain / weight)
  ball.vx += ux * kick
  ball.vy += uy * kick
  const sp = Math.hypot(ball.vx, ball.vy)
  if (sp > SNOW_PLAY.ball.maxSpeed) {
    ball.vx = (ball.vx / sp) * SNOW_PLAY.ball.maxSpeed
    ball.vy = (ball.vy / sp) * SNOW_PLAY.ball.maxSpeed
  }
  return true
}

function sweepColumn(s: Snowfall, sf: Surface, col: number, clearY: number, seg: HandSeg) {
  const h = sf.heights[col]!
  if (h < SNOW_PLAY.hand.minSnow) return
  const surf = sf.top - h
  if (clearY < surf - SNOW_PLAY.hand.above || clearY > sf.top + SNOW_PLAY.hand.below) return
  sf.heights[col] = h - Math.min(h, Math.min(SNOW_PLAY.hand.biteMax, SNOW_PLAY.hand.bite + seg.speed * SNOW_PLAY.hand.biteSpeed))
  s.dirty = true
  if (s.rnd() < SNOW_PLAY.hand.mark * s.quality) {
    spawnCrumb(
      s,
      sf.left + col + 0.5 + (s.rnd() - 0.5) * SNOW_PLAY.crumb.spreadX,
      surf + s.rnd() * Math.min(SNOW_PLAY.crumb.spreadY, h),
      seg.vx * SNOW_PLAY.hand.kick + (s.rnd() - 0.5) * SNOW_PLAY.hand.scatter,
      seg.vy * SNOW_PLAY.hand.kick - (SNOW_PLAY.hand.flick + s.rnd() * SNOW_PLAY.hand.flickRange),
      s.rnd() < SNOW_PLAY.crumb.size ? 2 : 1,
    )
  }
}

function sweepSnow(s: Snowfall, sf: Surface, seg: HandSeg, done: Set<number>) {
  const minX = Math.min(seg.x0, seg.x1)
  const maxX = Math.max(seg.x0, seg.x1)
  const i0 = Math.max(0, Math.floor(minX) - sf.left)
  const i1 = Math.min(sf.heights.length - 1, Math.floor(maxX) - sf.left)
  for (let i = i0; i <= i1; i++) {
    if (done.has(i)) continue
    const x = sf.left + i + 0.5
    const spanX = seg.x1 - seg.x0
    const u = Math.abs(spanX) > 0.01 ? Math.max(0, Math.min(1, (x - seg.x0) / spanX)) : x >= seg.x0 ? 1 : 0
    const y = seg.y0 + (seg.y1 - seg.y0) * u
    done.add(i)
    sweepColumn(s, sf, i, y, seg)
  }
}

function stepHand(s: Snowfall, sf: Surface) {
  const h = s.hand
  if (!h.on || !h.path.length) {
    h.vx = 0
    h.vy = 0
    return
  }
  const pts = h.path
  h.path = []
  let x0 = h.px
  let y0 = h.py
  let t0 = h.pt
  const segs: HandSeg[] = []
  for (const p of pts) {
    const dx = p.x - x0
    const dy = p.y - y0
    const len = Math.hypot(dx, dy)
    const sdt = Math.max(SNOW_PLAY.hand.minDt, Math.min(SNOW_PLAY.hand.maxDt, p.t - t0))
    if (len > 1e-4) segs.push({ x0, y0, x1: p.x, y1: p.y, vx: dx / sdt, vy: dy / sdt, speed: len / sdt })
    x0 = p.x
    y0 = p.y
    t0 = p.t
  }
  h.px = x0
  h.py = y0
  h.pt = t0
  if (!segs.length) {
    h.vx = 0
    h.vy = 0
    return
  }
  const last = segs[segs.length - 1]!
  h.vx = last.vx
  h.vy = last.vy
  if (!s.ball) {
    for (const seg of segs) {
      const hit = pathPilePoint(sf, seg)
      if (!hit) continue
      spawnBall(s, sf, hit.x)
      break
    }
  }
  const cleared = new Set<number>()
  for (const seg of segs) if (seg.speed > SNOW_PLAY.hand.sweep) sweepSnow(s, sf, seg, cleared)
  if (s.ball) {
    for (const seg of segs) if (pushBall(s, seg)) break
  }
}

function carveBall(s: Snowfall, sf: Surface, ball: Snowball, moved: number) {
  if (moved <= 0) return
  const n = sf.heights.length
  const reach = ball.r * SNOW_PLAY.ball.carveReach
  const i0 = Math.max(0, Math.floor(ball.x - reach) - sf.left)
  const i1 = Math.min(n - 1, Math.ceil(ball.x + reach) - sf.left)
  let eaten = 0
  for (let i = i0; i <= i1; i++) {
    const dx = Math.abs(sf.left + i + 0.5 - ball.x)
    if (dx > reach) continue
    const take = Math.min(sf.heights[i]!, moved * SNOW_PLAY.ball.eat * (1 - dx / reach))
    if (take <= 0) continue
    sf.heights[i] = sf.heights[i]! - take
    eaten += take
  }
  if (eaten <= 0) return
  s.dirty = true
  ball.r = Math.min(SNOW_PLAY.ball.maxRadius, Math.sqrt(ball.r * ball.r + (eaten * SNOW_PLAY.ball.pack) / Math.PI))
}

function stepBallOnce(s: Snowfall, ball: Snowball, sf: Surface, dt: number) {
  const B = SNOW_PLAY.ball
  ball.vy += B.gravity * dt
  ball.x += ball.vx * dt
  ball.y += ball.vy * dt
  if (ball.x < sf.left || ball.x > sf.right) {
    ball.vx *= Math.exp(-B.edgeDrag * dt)
    ball.angle += (ball.vx / Math.max(1, ball.r)) * dt * B.airSpin
    return
  }
  const rest = sf.top - pileHeight(sf, ball.x) - ball.r
  const gap = rest - ball.y
  if (gap > 0 && (ball.vy < 0 || gap > Math.max(B.stick, ball.r * B.stickRadius))) {
    ball.vx *= Math.exp(-B.airDrag * dt)
    ball.angle += (ball.vx / Math.max(1, ball.r)) * dt * B.airSpin
    return
  }
  const hit = ball.vy
  ball.y = rest
  ball.vy = hit > B.bounce ? -hit * B.rebound : 0
  if (hit > B.bounce) return
  const slope = (pileHeight(sf, ball.x - B.slopeSpan) - pileHeight(sf, ball.x + B.slopeSpan)) / (B.slopeSpan * 2)
  ball.vx += B.gravity * (slope / (1 + slope * slope)) * B.slope * dt
  const drag = B.drag * dt
  if (Math.abs(ball.vx) <= drag) ball.vx = 0
  else ball.vx -= Math.sign(ball.vx) * drag
  ball.vx *= Math.exp(-B.friction * dt)
  ball.angle += (ball.vx / Math.max(1, ball.r)) * dt * B.roll
  carveBall(s, sf, ball, Math.abs(ball.vx) * dt)
  if (ball.vx === 0 && ball.vy === 0) ball.sleeping = true
}

function stepBall(s: Snowfall, dt: number) {
  const ball = s.ball
  if (!ball) return
  const sf = s.surfaces.find((entry) => entry.pile)
  if (!sf) return
  if (ball.sleeping) {
    const rest = sf.top - pileHeight(sf, ball.x) - ball.r
    if (Math.abs(rest - ball.y) <= SNOW_PLAY.ball.wake) return
    ball.sleeping = false
  }
  const steps = Math.max(1, Math.ceil(dt / (SNOW_PLAY.step / SNOW_PLAY.ball.substeps)))
  const step = dt / steps
  for (let i = 0; i < steps; i++) stepBallOnce(s, ball, sf, step)
  if (ball.y - ball.r > s.h + SNOW_PLAY.crumb.off) s.ball = null
}

function stepCrumbs(s: Snowfall, dt: number) {
  const C = SNOW_PLAY.crumb
  for (let i = s.crumbs.length - 1; i >= 0; i--) {
    const c = s.crumbs[i]!
    c.life -= dt
    c.vy += SNOW_PLAY.ball.gravity * C.gravity * dt
    c.x += c.vx * dt
    c.y += c.vy * dt
    if (c.life <= 0 || c.y > s.h + C.off || c.x < -C.side || c.x > s.w + C.side) s.crumbs.splice(i, 1)
  }
}

function stepPlay(s: Snowfall, dt: number) {
  if (dt <= 0) return
  const sf = s.surfaces.find((entry) => entry.pile)
  if (!sf) {
    const h = s.hand
    const last = h.path[h.path.length - 1]
    if (last) h.pt = last.t
    h.path = []
    h.vx = 0
    h.vy = 0
    h.px = h.x
    h.py = h.y
    return
  }
  stepHand(s, sf)
  stepBall(s, dt)
  stepCrumbs(s, dt)
}

export function shakeSnow(s: Snowfall, vx: number, vy: number, power = 1) {
  const K = SNOW_PLAY.shake
  const speed = Math.hypot(vx, vy)
  const nx = speed > 1e-4 ? -vx / speed : 0
  const ny = speed > 1e-4 ? -vy / speed : 0
  const sf = s.surfaces.find((entry) => entry.pile)
  if (sf) {
    const filled: number[] = []
    for (let i = 0; i < sf.heights.length; i++) if (sf.heights[i]! > 0.03) filled.push(i)
    if (filled.length) {
      s.crumbs.length = 0
      const count = Math.min(filled.length, crumbLimit(s))
      const kick = Math.min(K.maxKick, speed * K.scatter) * power
      for (let k = 0; k < count; k++) {
        const ci = filled[Math.floor(((k + 0.5) * filled.length) / count)]!
        const h = sf.heights[ci]!
        const x = sf.left + ci + 0.5 + (s.rnd() - 0.5) * K.spreadX
        const y = sf.top - h * (0.35 + s.rnd() * 0.65)
        spawnCrumb(
          s,
          x,
          y,
          nx * kick + (s.rnd() - 0.5) * K.spread,
          ny * kick - (K.lift + s.rnd() * K.liftSpan) + (s.rnd() - 0.5) * K.spread * 0.5,
          s.rnd() < K.size ? 2 : 1,
        )
      }
      for (const ci of filled) sf.heights[ci] = 0
      s.dirty = true
    }
  }
  if (!s.ball) return
  const ball = s.ball
  ball.sleeping = false
  const boost = 0.85 + Math.min(0.3, Math.max(0, power - 1) * 0.3)
  const dx = nx !== 0 ? nx : ball.x < (sf ? (sf.left + sf.right) / 2 : 0) ? 1 : -1
  ball.vx = dx * K.ballVx * boost
  ball.vy = ny * K.ballVy * boost - K.ballLift * boost
}

export const SNOW_TONES = { hi: '#ffffff', body: '#e4ecfb', shade: '#b4c3e6', deep: '#8698c9' }


export function drawDrifts(g: CanvasRenderingContext2D, s: Snowfall) {
  g.clearRect(0, 0, s.w, s.h)
  for (let x = 0; x < s.w; x++) {
    const top = Math.floor(s.ground[x]!)
    if (top <= 0) continue
    g.fillStyle = SNOW_TONES.body
    g.fillRect(x, s.h - top, 1, top)
    g.fillStyle = SNOW_TONES.hi
    g.fillRect(x, s.h - top, 1, 1)
    if (top > 3) {
      g.fillStyle = SNOW_TONES.shade
      g.fillRect(x, s.h - Math.ceil(top * 0.35), 1, Math.ceil(top * 0.35))
    }
  }
  for (const sf of s.surfaces) {
    for (let i = 0; i < sf.heights.length; i++) {
      const hgt = Math.floor(sf.heights[i]!)
      if (hgt <= 0) continue
      const x = sf.left + i
      g.fillStyle = SNOW_TONES.body
      g.fillRect(x, sf.top - hgt, 1, hgt)
      g.fillStyle = SNOW_TONES.hi
      g.fillRect(x, sf.top - hgt, 1, 1)
      if (hgt > 1) {
        g.fillStyle = SNOW_TONES.shade
        g.fillRect(x, sf.top - 1, 1, 1)
      }
    }
  }
}


export function drawFlakes(g: CanvasRenderingContext2D, s: Snowfall) {
  for (let plane = 0; plane < PLANES.length; plane++) {
    const p = PLANES[plane]!
    for (const f of s.flakes) {
      if (f.plane !== plane) continue
      const fx = Math.round(f.x)
      const fy = Math.round(f.y)
      const sp = FLAKES[f.kind]!.sprite
      if (plane === 2) {
        g.globalAlpha = 0.28
        g.fillStyle = '#1b2350'
        for (const [x, y] of sp) g.fillRect(fx + x + 1, fy + y + 1, 1, 1)
      }
      g.globalAlpha = p.alpha
      g.fillStyle = p.color
      for (const [x, y, , core] of sp) if (!core) g.fillRect(fx + x, fy + y, 1, 1)
      g.fillStyle = p.core
      for (const [x, y, , core] of sp) if (core) g.fillRect(fx + x, fy + y, 1, 1)
    }
  }
  g.globalAlpha = 1
}

// Основной холст рисуется в 2× (1 CSS px), поэтому шарик круглее хлопьев.
const BALL_PIXEL = 0.5

export function drawSnowPlay(g: CanvasRenderingContext2D, s: Snowfall) {
  if (!s.surfaces.some((entry) => entry.pile)) return
  for (const c of s.crumbs) {
    g.fillStyle = c.tone === 0 ? SNOW_TONES.hi : c.tone === 1 ? SNOW_TONES.body : SNOW_TONES.shade
    g.fillRect(Math.round(c.x), Math.round(c.y), c.size, c.size)
  }
  const b = s.ball
  if (!b) return
  const q = BALL_PIXEL
  const x0 = Math.round(b.x / q) * q
  const y0 = Math.round(b.y / q) * q
  const r = b.r
  const c2 = Math.cos(2 * b.angle)
  const s2 = Math.sin(2 * b.angle)
  const c3 = Math.cos(3 * b.angle)
  const s3 = Math.sin(3 * b.angle)
  const c5 = Math.cos(5 * b.angle)
  const s5 = Math.sin(5 * b.angle)
  const steps = Math.ceil(r * 1.15 / q)
  g.fillStyle = SNOW_TONES.hi
  for (let iy = -steps; iy <= steps; iy++) {
    for (let ix = -steps; ix <= steps; ix++) {
      const px = (ix + 0.5) * q
      const py = (iy + 0.5) * q
      const d = Math.hypot(px, py)
      const theta = Math.atan2(py, px)
      const wobble =
        1 +
        0.05 * (Math.sin(3 * theta) * c3 - Math.cos(3 * theta) * s3) +
        0.022 * (Math.sin(5 * theta + 0.6) * c5 - Math.cos(5 * theta + 0.6) * s5) +
        0.02 * (Math.sin(2 * theta + 1.1) * c2 - Math.cos(2 * theta + 1.1) * s2)
      if (d > r * wobble) continue
      g.fillRect(x0 + ix * q, y0 + iy * q, q, q)
    }
  }
}

export interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
}

const SPARK_COLORS = ['#ffcf5a', '#ff6a5a', '#fff0c8', '#ff9a4a', '#ff7ab0']


export function burst(sparks: Spark[], w: number, h: number, rnd: () => number) {
  const x = w * (0.15 + rnd() * 0.7)
  const y = h * (0.1 + rnd() * 0.3)
  const color = SPARK_COLORS[Math.floor(rnd() * SPARK_COLORS.length)]!
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2
    const v = 16 + rnd() * 16
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color })
  }
}

export function stepSparks(sparks: Spark[], dt: number) {
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]!
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.vy += 14 * dt
    s.vx *= 0.99
    s.life -= dt * 0.75
    if (s.life <= 0) sparks.splice(i, 1)
  }
}

export function drawSparks(g: CanvasRenderingContext2D, sparks: Spark[]) {
  for (const s of sparks) {
    g.globalAlpha = Math.max(0, s.life)
    g.fillStyle = s.life > 0.7 ? '#ffffff' : s.color
    g.fillRect(Math.round(s.x), Math.round(s.y), 2, 2)
  }
  g.globalAlpha = 1
}
