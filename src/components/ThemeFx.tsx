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

export function ThemeFx() {
  const theme = useTheme((s) => s.theme)
  const bgAnim = useViewPrefs((s) => s.bgAnim)
  const perf = useViewPrefs((s) => s.perf)
  if (isStandardTheme(theme)) return null
  const still = !bgAnim || perf === 'low'
  return (
    <div className={`theme-fx theme-fx--${theme}${still ? ' is-still' : ''}`} aria-hidden="true">
      <span className="tf-glow tf-glow-a" />
      <span className="tf-glow tf-glow-b" />
      <span className="tf-grid" />
      <span className="tf-orbit tf-orbit-a" />
      <span className="tf-orbit tf-orbit-b" />
      {EMERALD_BITS.map((b, i) => (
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
