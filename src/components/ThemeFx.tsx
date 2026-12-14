import type { CSSProperties } from 'react'
import { isStandardTheme, useTheme } from '../lib/theme'
import { useViewPrefs } from '../state/viewPrefs'

interface Bit {
  x: number
  y: number
  s: number
  d: number
  dur: number
  o: number
  kind: 'cube' | 'star' | 'mote'
}

const EMERALD_BITS: Bit[] = [
  { x: 4, y: 16, s: 8, d: 0, dur: 19, o: 0.5, kind: 'cube' },
  { x: 9, y: 62, s: 6, d: 5, dur: 23, o: 0.42, kind: 'mote' },
  { x: 14, y: 34, s: 10, d: 9, dur: 26, o: 0.32, kind: 'cube' },
  { x: 7, y: 84, s: 5, d: 13, dur: 17, o: 0.45, kind: 'mote' },
  { x: 88, y: 20, s: 10, d: 3, dur: 24, o: 0.42, kind: 'cube' },
  { x: 94, y: 52, s: 6, d: 8, dur: 18, o: 0.5, kind: 'mote' },
  { x: 82, y: 74, s: 8, d: 12, dur: 27, o: 0.35, kind: 'cube' },
  { x: 92, y: 88, s: 5, d: 16, dur: 21, o: 0.4, kind: 'mote' },
  { x: 24, y: 12, s: 4, d: 6, dur: 14, o: 0.55, kind: 'star' },
  { x: 70, y: 8, s: 5, d: 11, dur: 16, o: 0.5, kind: 'star' },
  { x: 45, y: 18, s: 4, d: 2, dur: 15, o: 0.35, kind: 'star' },
  { x: 58, y: 80, s: 4, d: 15, dur: 18, o: 0.35, kind: 'star' },
  { x: 35, y: 88, s: 5, d: 7, dur: 17, o: 0.32, kind: 'star' },
  { x: 78, y: 44, s: 4, d: 4, dur: 20, o: 0.35, kind: 'star' },
]

const AMETHYST_BITS: Bit[] = [
  { x: 5, y: 24, s: 4, d: 2, dur: 21, o: 0.5, kind: 'mote' },
  { x: 11, y: 70, s: 6, d: 8, dur: 25, o: 0.4, kind: 'cube' },
  { x: 16, y: 42, s: 4, d: 14, dur: 18, o: 0.42, kind: 'mote' },
  { x: 8, y: 88, s: 5, d: 5, dur: 23, o: 0.32, kind: 'star' },
  { x: 86, y: 28, s: 5, d: 11, dur: 24, o: 0.45, kind: 'mote' },
  { x: 93, y: 58, s: 7, d: 6, dur: 27, o: 0.36, kind: 'cube' },
  { x: 81, y: 78, s: 4, d: 15, dur: 19, o: 0.42, kind: 'mote' },
  { x: 95, y: 86, s: 5, d: 1, dur: 22, o: 0.34, kind: 'star' },
  { x: 28, y: 14, s: 5, d: 9, dur: 16, o: 0.42, kind: 'star' },
  { x: 67, y: 10, s: 4, d: 13, dur: 15, o: 0.38, kind: 'star' },
  { x: 47, y: 16, s: 4, d: 4, dur: 17, o: 0.3, kind: 'mote' },
  { x: 57, y: 86, s: 5, d: 7, dur: 20, o: 0.34, kind: 'star' },
  { x: 34, y: 90, s: 4, d: 12, dur: 18, o: 0.3, kind: 'mote' },
  { x: 76, y: 48, s: 4, d: 3, dur: 22, o: 0.3, kind: 'star' },
]

const INFERNO_BITS: Bit[] = [
  { x: 5, y: 34, s: 5, d: 1, dur: 14, o: 0.55, kind: 'cube' },
  { x: 11, y: 76, s: 4, d: 6, dur: 18, o: 0.45, kind: 'mote' },
  { x: 16, y: 48, s: 5, d: 10, dur: 16, o: 0.35, kind: 'cube' },
  { x: 8, y: 92, s: 4, d: 4, dur: 13, o: 0.55, kind: 'star' },
  { x: 86, y: 30, s: 5, d: 9, dur: 17, o: 0.5, kind: 'cube' },
  { x: 93, y: 64, s: 4, d: 13, dur: 15, o: 0.42, kind: 'mote' },
  { x: 82, y: 82, s: 6, d: 2, dur: 19, o: 0.38, kind: 'cube' },
  { x: 95, y: 88, s: 4, d: 8, dur: 12, o: 0.55, kind: 'mote' },
  { x: 26, y: 16, s: 4, d: 12, dur: 11, o: 0.42, kind: 'star' },
  { x: 70, y: 10, s: 5, d: 5, dur: 13, o: 0.45, kind: 'star' },
  { x: 46, y: 20, s: 4, d: 3, dur: 12, o: 0.32, kind: 'mote' },
  { x: 58, y: 84, s: 4, d: 14, dur: 14, o: 0.38, kind: 'star' },
  { x: 35, y: 90, s: 5, d: 7, dur: 15, o: 0.35, kind: 'mote' },
  { x: 76, y: 46, s: 4, d: 11, dur: 16, o: 0.32, kind: 'cube' },
]

export function ThemeFx() {
  const theme = useTheme((s) => s.theme)
  const bgAnim = useViewPrefs((s) => s.bgAnim)
  const perf = useViewPrefs((s) => s.perf)
  if (isStandardTheme(theme)) return null
  const still = !bgAnim || perf === 'low'
  const bits = theme === 'amethyst' ? AMETHYST_BITS : theme === 'inferno' ? INFERNO_BITS : EMERALD_BITS
  return (
    <div className={`theme-fx theme-fx--${theme}${still ? ' is-still' : ''}`} aria-hidden="true">
      <span className="tf-glow tf-glow-a" />
      <span className="tf-glow tf-glow-b" />
      <span className="tf-grid" />
      <span className="tf-orbit tf-orbit-a" />
      <span className="tf-orbit tf-orbit-b" />
      {theme === 'inferno' ? (
        <>
          <span className="tf-flame tf-flame-a" />
          <span className="tf-flame tf-flame-b" />
        </>
      ) : null}
      {theme === 'amethyst' ? (
        <svg className="tf-bolts" viewBox="0 0 1000 700" preserveAspectRatio="none">
          <polyline
            className="tf-bolt tf-bolt-a"
            points="70,0 96,64 82,72 116,146 99,156 134,238 120,248 152,334"
          />
          <polyline
            className="tf-bolt tf-bolt-b"
            points="934,36 904,108 920,116 884,196 900,206 866,292 878,300 846,372"
          />
          <polyline
            className="tf-bolt tf-bolt-c"
            points="210,524 242,556 228,568 266,600 250,614 292,648"
          />
        </svg>
      ) : null}
      {bits.map((b, i) => (
        <i
          key={i}
          className={`tf-bit tf-bit-${b.kind}`}
          style={
            {
              '--x': b.x + '%',
              '--y': b.y + '%',
              '--s': b.s + 'px',
              '--d': b.d + 's',
              '--dur': b.dur + 's',
              '--o': b.o,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
