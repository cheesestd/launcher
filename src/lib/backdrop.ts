import { ACCENT_EVENT, accentBase } from './accent'

const W = 96
const H = 54
const RIBBONS = [
  { y: 0.5, amp: 0.085, len: 17, v: (2 * Math.PI) / 32, up: 1.7, down: 7.5, a: 0.34, key: 'a' as const },
  { y: 0.6, amp: 0.07, len: 23, v: (2 * Math.PI) / 24, up: 1.4, down: 5.5, a: 0.28, key: 'b' as const },
  { y: 0.41, amp: 0.05, len: 14, v: (2 * Math.PI) / 38, up: 1.1, down: 4, a: 0.17, key: 'c' as const },
]

function hexHue(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? parseInt(m[1], 16) : 0x5ec64d
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (!d) return 210
  let h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return h * 60
}

type Rgb = [number, number, number]

function hsl(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [f(0), f(8), f(4)]
}

function toneFor(accent: string) {
  const h = hexHue(accent)
  const a = hsl(h, 0.62, 0.25)
  const low = hsl(h, 0.62, 0.14)
  const pa = hsl((h + 32) % 360, 0.58, 0.52)
  const pb = hsl((h + 310) % 360, 0.56, 0.58)
  const pc = hsl((h + 32) % 360, 0.58, 0.68)
  return { base: a, low, a: pa, b: pb, c: pc, k: 2.3 }
}

let ctx: CanvasRenderingContext2D | null = null
let img: ImageData | null = null
let tone = toneFor('#e8ae48')
let phase = 9
let timer = 0

const DITHER = Float32Array.from({ length: W * H }, (_, i) => (((i * 7919 + ((i / W) | 0) * 104729) % 97) / 97) - 0.5)
const line = new Float64Array(RIBBONS.length)
const glow = new Float64Array(RIBBONS.length)

function draw() {
  if (!ctx || !img) return
  const d = img.data
  for (let x = 0; x < W; x++) {
    for (let i = 0; i < 3; i++) {
      const r = RIBBONS[i]!
      line[i] = (r.y + Math.sin(x / r.len + phase * r.v) * r.amp + Math.sin(x / (r.len * 0.47) - phase * r.v * 0.6) * r.amp * 0.35) * H
      glow[i] = r.a * tone.k * (0.62 + 0.38 * Math.sin(x / (r.len * 1.7) + phase * r.v * 0.8 + i * 2))
    }
    for (let y = 0; y < H; y++) {
      const v = y / (H - 1)
      let r = tone.base[0] + (tone.low[0] - tone.base[0]) * v
      let g = tone.base[1] + (tone.low[1] - tone.base[1]) * v
      let b = tone.base[2] + (tone.low[2] - tone.base[2]) * v
      for (let i = 0; i < 3; i++) {
        const rib = RIBBONS[i]!
        const q = (y - line[i]!) / (y < line[i]! ? rib.up : rib.down)
        if (q > 3 || q < -3) continue
        const k = Math.min(0.85, glow[i]! * Math.exp(-q * q))
        const c = tone[rib.key]
        r += (c[0] - r) * k
        g += (c[1] - g) * k
        b += (c[2] - b) * k
      }
      const p = (y * W + x) * 4
      const n = DITHER[y * W + x]!
      d[p] = r + n
      d[p + 1] = g + n
      d[p + 2] = b + n
      d[p + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

function tick() {
  if (document.hidden) return
  phase += 0.033
  draw()
}

export function initBackdrop() {
  if (document.getElementById('mo-bg')) return
  const setHue = () => {
    try {
      document.documentElement.style.setProperty('--scene-h', String(Math.round(hexHue(accentBase()))))
    } catch {}
  }
  setHue()
  const host = document.createElement('div')
  host.id = 'mo-bg'
  host.setAttribute('aria-hidden', 'true')
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  cv.className = 'mo-wave'
  host.appendChild(cv)
  ctx = cv.getContext('2d', { alpha: false })
  img = ctx?.createImageData(W, H) ?? null
  tone = toneFor(accentBase())
  draw()
  const place = () => {
    const win = document.getElementById('win')
    if (!win || host.parentElement === win) return
    win.insertBefore(host, win.firstChild)
  }
  place()
  setTimeout(place, 400)
  setTimeout(place, 1500)
  window.addEventListener(ACCENT_EVENT, () => {
    setHue()
    tone = toneFor(accentBase())
    draw()
  })
  window.addEventListener('pointermove', () => {
    if (!timer) timer = window.setInterval(tick, 33)
  }, { passive: true, once: true })
  timer = window.setInterval(tick, 33)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.clearInterval(timer)
    timer = 0
  }
}
