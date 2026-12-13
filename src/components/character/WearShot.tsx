import { useEffect, useRef, useState, type ReactNode } from 'react'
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
