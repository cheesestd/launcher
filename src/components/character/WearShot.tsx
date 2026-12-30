import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WardrobeItem } from '../../lib/wardrobeCatalog'

export function WearShot({
  item,
  variant,
  skin,
  slim,
  fallback,
}: {
  item: WardrobeItem
  variant?: string | null
  skin: string
  slim: boolean
  fallback: ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '300px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near || !skin) return
    let alive = true
    setSrc(null)
    void import('../../lib/itemShot')
      .then((module) => module.itemShot(skin, slim, item, variant ?? null))
      .then((url) => {
        if (alive) setSrc(url)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [near, skin, slim, item, variant])

  return <span ref={ref} className="ch-shot">{src ? <img src={src} alt="" draggable={false} /> : fallback}</span>
}

export function SoloShot({
  item,
  variant,
  fallback,
}: {
  item: WardrobeItem
  variant?: string | null
  fallback: ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  const [src, setSrc] = useState<string | null>(null)
  const [loop, setLoop] = useState<{ url: string; frames: number; seconds: number } | null>(null)
  const animated = item.slot === 'EFFECT'

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '300px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let alive = true
    setSrc(null)
    setLoop(null)
    void import('../../lib/itemShot')
      .then(async (module) => {
        if (animated) {
          const shot = await module.itemShotLoop(item, variant ?? null).catch(() => null)
          if (!alive) return
          if (shot) {
            setLoop(shot)
            return
          }
        }
        if (!alive) return
        const url = await module.itemShotSolo(item, variant ?? null).catch(() => null)
        if (alive && url) setSrc(url)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [near, item, variant, animated])

  return (
    <span ref={ref} className={'ch-shot solo' + (loop ? ' is-loop' : '')}>
      {loop ? (
        <span
          className="ch-loop"
          style={{ ['--n' as string]: loop.frames, ['--dur' as string]: loop.seconds + 's' } as CSSProperties}
        >
          <img src={loop.url} alt="" draggable={false} />
        </span>
      ) : src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        fallback
      )}
    </span>
  )
}
