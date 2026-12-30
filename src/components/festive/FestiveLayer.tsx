import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { liteOn } from '../../lib/liteMode'
import '../../styles/pixel/festive.css'
import { currentDeviceTier, currentSceneFpsCap } from '../../lib/deviceTier'
import { festiveActive, useFestive, type FestiveScene } from '../../lib/festiveStore'
import { useSnowOn } from '../../lib/festiveSnow'
import { garlandLayout } from '../../lib/festiveMath'
import { GARLAND_CELL, GARLAND_ROWS, buildGarland, drawBulbs, drawGlow, type GarlandArt } from '../../lib/garland'
import { onRenderGate, renderLive } from '../../lib/renderGate'
import { advanceSnow, burst, drawDrifts, drawFlakes, drawSnowPlay, drawSparks, liftHand, makeSnowfall, moveHand, setSurfaces, shakeSnow, SNOW_PLAY, stepSparks, type Snowfall, type Spark } from '../../lib/snowfall'
import { tauri } from '../../ipc/tauri'
import { FestiveSound } from './FestiveSound'

const SNOW_CELL = 2

const GARLAND_FPS = 24

const DRIFT_MS = 200

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches


function useFrames(draw: (t: number, dt: number) => void, fps: number, deps: unknown[]) {
  useEffect(() => {
    const still = reduced()
    const frameMs = 1000 / fps
    let raf = 0
    let last = 0
    let blurred = false
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      if (last && t - last < frameMs - 1) return
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0
      last = t
      draw(t, dt)
    }
    const start = () => {
      if (raf || still || blurred || !renderLive()) return
      last = 0
      raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }
    const onBlur = () => {
      blurred = true
      stop()
    }
    const onFocus = () => {
      blurred = false
      start()
    }
    draw(performance.now(), 0)
    start()
    const off = onRenderGate(() => (renderLive() ? start() : stop()))
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      off()
      stop()
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, deps)
}



const LOBBY_ROW_KEY = {}

function measureSurfaces() {
  if (document.documentElement.hasAttribute('data-stage-page')) return []
  const row = document.querySelector('.lobby-row')
  if (!(row instanceof HTMLElement)) return []
  const r = row.getBoundingClientRect()
  if (r.width < 80 || r.height < 24 || r.top < 52 || r.top > window.innerHeight - 8) return []
  return [
    {
      key: LOBBY_ROW_KEY,
      left: Math.ceil((r.left + 4) / SNOW_CELL),
      right: Math.floor((r.right - 4) / SNOW_CELL),
      top: Math.round(r.top / SNOW_CELL),
      max: SNOW_PLAY.pile.max,
      empty: true,
      pile: true,
    },
  ]
}

function Snow({ scene }: { scene: FestiveScene }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const flakesRef = useRef<HTMLCanvasElement>(null)
  
  const [host, setHost] = useState<Element | null>(null)
  useEffect(() => {
    
    const look = () => {
      if (document.hidden) return
      setHost(
        document.querySelector('.welcome') ??
          document.querySelector('.instance-page .inst-live') ??
          document.querySelector('.hero-live'),
      )
    }
    look()
    const id = setInterval(look, 500)
    return () => clearInterval(id)
  }, [])
  const state = useRef<{ s: Snowfall | null; drifts: HTMLCanvasElement | null; sparks: Spark[]; nextBurst: number; measured: number; driftAt: number; playDrawn: boolean }>({
    s: null,
    drifts: null,
    sparks: [],
    nextBurst: 0,
    measured: 0,
    driftAt: -Infinity,
    playDrawn: false,
  })
  const shakeState = useRef({ x: 0, y: 0, t: 0, ready: false, dirX: 0, dirY: 0, marks: [] as number[], cool: -1 })
  const movedEvent = useRef(false)

  const feedMove = (x: number, y: number, t: number) => {
    const m = shakeState.current
    if (!m.ready) {
      m.ready = true
      m.x = x
      m.y = y
      m.t = t
      return
    }
    const dt = t - m.t
    if (dt <= 0) return
    const dx = x - m.x
    const dy = y - m.y
    m.x = x
    m.y = y
    m.t = t
    if (dt > 0.18) {
      m.dirX = 0
      m.dirY = 0
      m.marks.length = 0
    }
    const vx = dx / dt
    const vy = dy / dt
    const speed = Math.hypot(vx, vy)
    if (speed < SNOW_PLAY.shake.minSpeed) return
    let flip = false
    if (Math.abs(vx) >= SNOW_PLAY.shake.minSpeed) {
      const d = Math.sign(vx)
      if (m.dirX && m.dirX !== d) flip = true
      m.dirX = d
    }
    if (Math.abs(vy) >= SNOW_PLAY.shake.minSpeed) {
      const d = Math.sign(vy)
      if (m.dirY && m.dirY !== d) flip = true
      m.dirY = d
    }
    if (!flip) return
    m.marks.push(t)
    m.marks = m.marks.filter((at) => t - at <= SNOW_PLAY.shake.window)
    if (m.marks.length < SNOW_PLAY.shake.reversals || t < m.cool) return
    const s = state.current.s
    if (s) shakeSnow(s, vx, vy, 1 + Math.min(SNOW_PLAY.shake.powerMax - 1, Math.max(0, speed / SNOW_PLAY.shake.minSpeed - 1) * 0.5))
    m.cool = t + SNOW_PLAY.shake.cooldown
    m.marks.length = 0
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = state.current.s
      if (s) moveHand(s, e.clientX / SNOW_CELL, e.clientY / SNOW_CELL, performance.now() / 1000)
    }
    const away = () => {
      const s = state.current.s
      if (s) liftHand(s)
    }
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) away()
    }
    const hidden = () => {
      if (document.hidden) away()
    }
    let offMoved: (() => void) | undefined
    const win = tauri()?.window?.getCurrentWindow() as unknown as
      | { onMoved?: (handler: (event: { payload: { x: number; y: number } }) => void) => Promise<() => void> }
      | undefined
    if (win?.onMoved) {
      movedEvent.current = true
      void win
        .onMoved((event) => {
          const dpr = window.devicePixelRatio || 1
          feedMove(event.payload.x / dpr / SNOW_CELL, event.payload.y / dpr / SNOW_CELL, performance.now() / 1000)
        })
        .then((off) => {
          offMoved = off
        })
        .catch(() => {
          movedEvent.current = false
        })
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerout', out)
    window.addEventListener('blur', away)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      offMoved?.()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('blur', away)
      document.removeEventListener('visibilitychange', hidden)
      away()
    }
  }, [])

  useFrames(
    (t, dt) => {
      const canvas = ref.current
      if (!canvas || document.hidden) return
      const st = state.current
      const w = Math.max(1, Math.floor(canvas.clientWidth / SNOW_CELL))
      const h = Math.max(1, Math.floor(canvas.clientHeight / SNOW_CELL))
      if (!st.s || st.s.w !== w || st.s.h !== h) {
        canvas.width = w * SNOW_CELL
        canvas.height = h * SNOW_CELL
        const tier = currentDeviceTier()
        const prev = st.s
        const next = makeSnowfall(w, h, (tier === 'low' ? 0.55 : tier === 'mid' ? 0.8 : 1) * (liteOn() ? 0.45 : 1))
        if (prev) {
          next.surfaces = prev.surfaces
          next.park = prev.park
          next.ball = prev.ball
          next.crumbs = prev.crumbs
          next.hand = prev.hand
          next.time = prev.time
          next.acc = 0
        }
        st.s = next
        setSurfaces(st.s, measureSurfaces())
        st.drifts = document.createElement('canvas')
        st.drifts.width = w
        st.drifts.height = h
        st.driftAt = -Infinity
        st.playDrawn = false
      }
      const s = st.s
      const g = canvas.getContext('2d')
      if (!g) return
      g.setTransform(SNOW_CELL, 0, 0, SNOW_CELL, 0, 0)
      g.imageSmoothingEnabled = false
      
      const hasRow = !!document.querySelector('.lobby-row')
      if (!hasRow) {
        if (s.surfaces.length) {
          setSurfaces(s, [])
          st.driftAt = -Infinity
        }
      } else if (t - st.measured > 300 || !s.surfaces.some((entry) => entry.pile)) {
        st.measured = t
        const hadPile = s.surfaces.some((entry) => entry.pile)
        setSurfaces(s, measureSurfaces())
        if (!hadPile) st.driftAt = -Infinity
      }
      advanceSnow(s, dt)
      if (!movedEvent.current) feedMove(window.screenX / SNOW_CELL, window.screenY / SNOW_CELL, t / 1000)
      const fireworks = scene === 'newyear'
      const leftover = !fireworks && st.sparks.length > 0
      if (leftover) st.sparks.length = 0
      const driftDue = s.dirty && !!st.drifts && t - st.driftAt >= DRIFT_MS
      if (driftDue && st.drifts) {
        drawDrifts(st.drifts.getContext('2d')!, s)
        s.dirty = false
        st.driftAt = t
      }
      const playLive = s.surfaces.some((entry) => entry.pile) && (!!s.ball || s.crumbs.length > 0)
      if (driftDue || fireworks || leftover || playLive || st.playDrawn) {
        g.clearRect(0, 0, w, h)
        if (st.drifts) g.drawImage(st.drifts, 0, 0)
        if (playLive) drawSnowPlay(g, s)
        st.playDrawn = playLive
        if (fireworks) {
          if (t > st.nextBurst) {
            burst(st.sparks, w, h, s.rnd)
            st.nextBurst = t + 900 + s.rnd() * 1500
          }
          stepSparks(st.sparks, dt)
          drawSparks(g, st.sparks)
        }
      }
      const fc = flakesRef.current
      const fg = fc?.getContext('2d')
      if (fc && fg) {
        if (fc.width !== w || fc.height !== h) {
          fc.width = w
          fc.height = h
        }
        fg.clearRect(0, 0, w, h)
        drawFlakes(fg, s)
      }
    },
    currentSceneFpsCap(),
    [scene],
  )

  const flakes = <canvas ref={flakesRef} className="fx-snow fx-flakes" aria-hidden="true" />
  return (
    <>
      {}
      {host ? createPortal(flakes, host) : null}
      <canvas ref={ref} className="fx-snow" />
    </>
  )
}


function titlebarBoxes(width: number) {
  const c = GARLAND_CELL
  const title = document.querySelector('.titlebar .tb-center')?.getBoundingClientRect()
  const btns = document.querySelector('.titlebar .tb-btns')?.getBoundingClientRect()
  const mac = !!document.querySelector('.titlebar.mac')
  const vw = width * c
  const t = title && title.width > 0 ? title : { left: vw / 2 - 100, right: vw / 2 + 100 }
  return {
    width,
    title: { left: t.left / c, right: t.right / c },
    leftWall: (mac ? 84 : 14) / c,
    rightWall: (btns && btns.width > 0 ? btns.left - 14 : vw - 14) / c,
    gap: 12,
    target: 62,
  }
}

function Garland() {
  const body = useRef<HTMLCanvasElement>(null)
  const glow = useRef<HTMLCanvasElement>(null)
  const art = useRef<{ key: string; a: GarlandArt | null }>({ key: '', a: null })

  useFrames(
    (t) => {
      const bc = body.current
      const gc = glow.current
      if (!bc || !gc) return
      const width = Math.max(1, Math.floor(window.innerWidth / GARLAND_CELL))
      const boxes = titlebarBoxes(width)
      const key = [width, boxes.title.left, boxes.title.right, boxes.leftWall, boxes.rightWall].map((v) => Math.round(v)).join(',')
      if (art.current.key !== key) {
        const layout = garlandLayout(boxes)
        art.current = { key, a: layout ? buildGarland(layout, width) : null }
        for (const c of [bc, gc]) {
          c.width = width
          c.height = GARLAND_ROWS
          c.style.width = width * GARLAND_CELL + 'px'
          c.style.height = GARLAND_ROWS * GARLAND_CELL + 'px'
        }
      }
      const a = art.current.a
      const bg = bc.getContext('2d')!
      const gg = gc.getContext('2d')!
      bg.clearRect(0, 0, width, GARLAND_ROWS)
      gg.clearRect(0, 0, width, GARLAND_ROWS)
      if (!a) return
      const still = reduced()
      drawGlow(gg, a, t, still)
      bg.drawImage(a.body, 0, 0)
      drawBulbs(bg, a, t, still)
    },
    GARLAND_FPS,
    [],
  )

  return (
    <>
      <canvas ref={glow} className="fx-garland-glow" />
      <canvas ref={body} className="fx-garland" />
    </>
  )
}


export function FestiveLayer() {
  const scene = useFestive(festiveActive)
  const snow = useSnowOn()
  if (!scene) return null
  return (
    <>
      {snow ? (
        <div className="fx-layer fx-back" aria-hidden="true">
          <Snow scene={scene} />
        </div>
      ) : null}
      <div className="fx-layer" aria-hidden="true">
        <Garland />
        <FestiveSound />
      </div>
    </>
  )
}
