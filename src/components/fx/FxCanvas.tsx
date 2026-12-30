import { useEffect, useRef } from 'react'
import { defaultFigure } from './fxFigure'
import { addSlot, hoverSlot, removeSlot } from './fxPlayer'
import { sceneFor } from './fxScenes'
import type { FxKind } from './fxKind'

const loops = new Map<string, number>()

function fullLoop(key: string, loop: number, size: number, g: CanvasRenderingContext2D, draw: (t: number, now: number) => void): number {
  const known = loops.get(key)
  if (known) return known
  let end = loop
  for (const step = loop / 24; end > loop / 3; end -= step) {
    draw(end - 1, 0)
    const pixels = g.getImageData(0, 0, size, size).data
    let solid = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! > 120) solid++
    if (solid >= 60) break
  }
  loops.set(key, end)
  return end
}

export interface FxCanvasProps {
  kind: FxKind
  style: string
  big?: boolean
  bare?: boolean
}

export function FxCanvas({ kind, style, big = false, bare = false }: FxCanvasProps) {
  const lo = useRef<HTMLCanvasElement>(null)
  const hi = useRef<HTMLCanvasElement>(null)
  const scene = sceneFor(kind, style)

  useEffect(() => {
    const cv = lo.current
    const g = cv?.getContext('2d', { willReadFrequently: true })
    if (!cv || !g) return
    const hg = scene.text ? (hi.current?.getContext('2d') ?? null) : null
    const view = scene.view
    const fig = bare ? { ...defaultFigure(), blank: true } : defaultFigure()
    const draw = (t: number, now: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.imageSmoothingEnabled = false
      g.clearRect(0, 0, view.size, view.size)
      g.setTransform(1, 0, 0, 1, -view.x, -view.y)
      scene.draw({ g, hi: hg, t, now, fig })
    }
    const slot = addSlot(
      cv,
      big,
      big || !scene.loop ? scene.loop : fullLoop(kind + ':' + style, scene.loop, view.size, g, draw),
      scene.peak,
      draw,
    )
    const host = big ? null : (cv.closest('[data-fx-hover]') ?? cv.parentElement)
    const enter = () => hoverSlot(slot, true)
    const leave = () => hoverSlot(slot, false)
    host?.addEventListener('pointerenter', enter)
    host?.addEventListener('pointerleave', leave)
    host?.addEventListener('focusin', enter)
    host?.addEventListener('focusout', leave)
    return () => {
      removeSlot(cv)
      host?.removeEventListener('pointerenter', enter)
      host?.removeEventListener('pointerleave', leave)
      host?.removeEventListener('focusin', enter)
      host?.removeEventListener('focusout', leave)
    }
  }, [scene, big, bare])

  const hiSize = big ? 768 : 384
  return (
    <>
      <canvas ref={lo} className="fx-canvas" width={scene.view.size} height={scene.view.size} aria-hidden="true" />
      {scene.text ? <canvas ref={hi} className="fx-canvas fx-text" width={hiSize} height={hiSize} aria-hidden="true" /> : null}
    </>
  )
}

export default FxCanvas
