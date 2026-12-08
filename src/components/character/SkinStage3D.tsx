import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { loadMine3d, type Mine3dModule } from '../../lib/mine3d'
import {
  FULL_FILL_Y,
  FULL_OFFSET_Y,
  IDLE_SHOW,
  IDLE_SHOW_FIRST_MAX,
  IDLE_SHOW_FIRST_MIN,
  IDLE_SHOW_GAP_MAX,
  IDLE_SHOW_GAP_MIN,
  EPOCH_LIGHT,
  TURN_PER_PIXEL,
  between,
  releaseEngine,
} from '../../lib/characterStage'
import { headLook } from '../../lib/headLook'
import { onRenderGate, renderLive } from '../../lib/renderGate'
import { textureSource } from '../../lib/textureSource'
import type { SkinViewEngine } from '../../vendor/mine3d'
import { FlatFigure } from './FlatFigure'
import { useT } from '../../i18n'
import { showToast } from '../../state/ui'

/** Сцена скина из гардероба 1:1: сцена, свет, поворот мышью и живые анимации. */
export function SkinStage3D({ texture, slim, on }: { texture: string; slim: boolean; on: boolean }) {
  const t = useT()
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewerRef = useRef<SkinViewEngine | null>(null)
  const dragFrom = useRef<{ x: number; yaw: number } | null>(null)
  const [m3d, setM3d] = useState<Mine3dModule | null>(null)
  const [engineReady, setEngineReady] = useState(0)
  const [modelShown, setModelShown] = useState(false)
  const [viewerAwake, setViewerAwake] = useState(false)
  const [fallback, setFallback] = useState(false)

  const fitViewer = () => {
    const engine = viewerRef.current
    const stage = stageRef.current
    if (!engine || !stage) return
    try {
      const w = stage.clientWidth || 300
      const h = stage.clientHeight || 430
      engine.setSize(w, h)
      const host = stage.parentElement
      host?.style.setProperty('--stage-top', stage.offsetTop + 'px')
      host?.style.setProperty('--stage-h', stage.offsetHeight + 'px')
      engine.fitPlayerToFrame({ fillY: FULL_FILL_Y, offsetY: FULL_OFFSET_Y })
    } catch {
      /* сцена ещё без размера — пересчитает ResizeObserver */
    }
  }

  useEffect(() => {
    if (!on || m3d) return
    let alive = true
    void loadMine3d()
      .then((mod) => alive && setM3d(mod))
      .catch(() => alive && setFallback(true))
    return () => {
      alive = false
    }
  }, [on, m3d])

  // Потерянный контекст WebGL: собираем сцену заново на новом холсте.
  const [glEpoch, setGlEpoch] = useState(0)
  const glTries = useRef(0)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!m3d || !canvas) return
    const onLost = (ev: Event) => {
      ev.preventDefault()
      setModelShown(false)
      setGlEpoch((n) => n + 1)
    }
    canvas.addEventListener('webglcontextlost', onLost)
    let engine: SkinViewEngine
    try {
      engine = new m3d.SkinViewEngine(canvas, {
        autoResize: false,
        autoDetectModel: false,
        transparent: true,
        enableControls: false,
        premultipliedAlpha: true,
      })
    } catch {
      canvas.removeEventListener('webglcontextlost', onLost)
      if (glTries.current < 2) {
        glTries.current++
        const retry = setTimeout(() => setGlEpoch((n) => n + 1), 1500)
        return () => clearTimeout(retry)
      }
      setFallback(true)
      return
    }
    glTries.current = 0
    engine.applyLightSettings(EPOCH_LIGHT)
    engine.setContactShadowVisible(true)
    engine.setCursorFollow(false)
    engine.setPoseHook(headLook(() => dragFrom.current !== null))
    viewerRef.current = engine
    setEngineReady(glEpoch + 1)
    setFallback(false)
    fitViewer()
    engine.start()
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      viewerRef.current = null
      setEngineReady(0)
      releaseEngine(engine)
    }
  }, [m3d, glEpoch])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine) return
    let alive = true
    setFallback(false)
    void textureSource(texture)
      .then((src) => engine.setSkin(src))
      .then(() => {
        if (!alive) return
        fitViewer()
        requestAnimationFrame(() => requestAnimationFrame(() => setModelShown(true)))
      })
      .catch(() => {
        if (!alive) return
        setModelShown(true)
        setFallback(true)
        showToast(t('Скин не прочитался — проверь, что это PNG 64×64'), 'error')
      })
    return () => {
      alive = false
    }
  }, [texture, engineReady])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    engine.setModelType(slim ? m3d.SkinModelType.Slim : m3d.SkinModelType.Classic)
    fitViewer()
  }, [slim, m3d, engineReady])

  // Покой — idle, изредка персонаж играет один из клипов и возвращается.
  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    const rest = () => {
      const e = viewerRef.current
      if (e) e.setAnimation(m3d.createSkinAnimation('idle'))
    }
    engine.setPresentationMode('full')
    rest()
    if (!viewerAwake) return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let bag: number[] = []
    let last = -1
    const nextClip = () => {
      if (!bag.length) {
        bag = IDLE_SHOW.map((_, i) => i)
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          const x = bag[i]
          bag[i] = bag[j]
          bag[j] = x
        }
        if (bag[bag.length - 1] === last) {
          const x = bag[bag.length - 1]
          bag[bag.length - 1] = bag[0]
          bag[0] = x
        }
      }
      last = bag.pop() as number
      return IDLE_SHOW[last]
    }
    const toShow = () => {
      const e = viewerRef.current
      if (!e) return
      const clip = nextClip()
      e.setCursorFollow(false)
      e.setAnimation(m3d.createSkinAnimation(clip.id))
      timer = setTimeout(toRest, clip.ms)
    }
    const toRest = () => {
      rest()
      timer = setTimeout(toShow, between(IDLE_SHOW_GAP_MIN, IDLE_SHOW_GAP_MAX))
    }
    timer = setTimeout(toShow, between(IDLE_SHOW_FIRST_MIN, IDLE_SHOW_FIRST_MAX))
    return () => clearTimeout(timer)
  }, [m3d, engineReady, viewerAwake])

  useEffect(() => {
    if (!engineReady) return
    const stage = stageRef.current
    if (!stage) return
    fitViewer()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fitViewer())
    ro.observe(stage)
    return () => ro.disconnect()
  }, [engineReady, on])

  useEffect(() => {
    if (!engineReady) return
    const setPaused = (v: boolean) => {
      const engine = viewerRef.current
      if (!engine) return
      if (v) engine.stop()
      else engine.start()
      setViewerAwake(!v)
    }
    const sync = () => setPaused(document.hidden || !on || !renderLive())
    document.addEventListener('visibilitychange', sync)
    const offGate = onRenderGate(sync)
    sync()
    return () => {
      document.removeEventListener('visibilitychange', sync)
      offGate()
    }
  }, [engineReady, on])

  const startTurn = (e: ReactPointerEvent<HTMLDivElement>) => {
    const engine = viewerRef.current
    if (!engine || e.button !== 0) return
    dragFrom.current = { x: e.clientX, yaw: engine.playerYaw }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}
  }

  const endTurn = () => {
    dragFrom.current = null
  }

  const turn = (e: ReactPointerEvent<HTMLDivElement>) => {
    const engine = viewerRef.current
    const held = dragFrom.current
    if (engine && held) engine.setPlayerYaw(held.yaw + (e.clientX - held.x) * TURN_PER_PIXEL)
  }

  return (
    <div
      className={'ch-stage' + (modelShown && !fallback ? ' is-ready' : '')}
      id="skinStage"
      ref={stageRef}
      onPointerDown={startTurn}
      onPointerUp={endTurn}
      onPointerCancel={endTurn}
      onPointerMove={turn}
      onPointerLeave={endTurn}
      onDoubleClick={() => {
        viewerRef.current?.setPlayerYaw(0)
        viewerRef.current?.setZoom(1)
      }}
    >
      <div className="skin-aura" aria-hidden="true"></div>
      {fallback ? (
        <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
          <FlatFigure url={texture} slim={slim} height={288} />
        </div>
      ) : (
        <>
          <canvas
            key={glEpoch}
            id="skinCanvas"
            ref={canvasRef}
            style={{
              imageRendering: 'auto',
              opacity: modelShown ? 1 : 0,
              transition: 'opacity var(--m-t-base)',
            }}
          ></canvas>
          {!modelShown ? <span className="skin-loader" aria-label={t('Загружаем модель')}></span> : null}
        </>
      )}
    </div>
  )
}
