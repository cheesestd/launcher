import { useEffect, useRef, useState } from 'react'
import { getAccount, useAccounts } from '../../state/accounts'
import { useHasEpoch } from '../../state/auth'
import { setScreen } from '../../state/ui'
import { useViewPrefs } from '../../state/viewPrefs'
import { useLiteMode } from '../../lib/liteMode'
import { loadMine3d, type Mine3dModule } from '../../lib/mine3d'
import {
  EPOCH_LIGHT,
  IDLE_SHOW,
  TURN_PER_PIXEL,
  between,
  lobbyFrame,
  lobbyHitBox,
  nickSkinUrl,
  paintStill,
  releaseEngine,
  tagBox,
} from '../../lib/characterStage'
import { stageGeom } from '../../lib/lobbyStill'
import { headLook } from '../../lib/headLook'
import { loadLookSkin, type LookSkin } from '../../lib/lobbySkin'
import { keptLookSkin, keepLookSkin } from '../../lib/lookCache'
import { textureSource } from '../../lib/textureSource'
import { mark3dLoaded } from '../../lib/lazy3d'
import { webviewFailure } from '../../lib/webviewHealth'
import { onRenderGate, renderLive } from '../../lib/renderGate'
import { Nametag, nametagSpot } from '../character/Nametag'
import { useT } from '../../i18n'
import type { SkinViewEngine } from '../../vendor/mine3d'

/** Скин лобби: только сам скин и тип рук, без косметики и эмоций из магазина. */
type Look = LookSkin

const PREFETCH_FRESH_MS = 15_000
let prefetched: { key: string; at: number; look: Promise<Look> } | null = null

const lookAsk = (nick: string, signedIn: boolean) => nick + '|' + signedIn

function loadLook(nick: string, signedIn: boolean): Promise<Look> {
  return loadLookSkin(nick, signedIn).then((look) => {
    void keepLookSkin(nick, look)
    return look
  })
}

/** Начать грузить скин, пока сцена ещё не собрана (первый кадр лобби, LobbyFigure). */
export function prefetchLobbyLook(nick: string, signedIn: boolean): void {
  const key = lookAsk(nick, signedIn)
  if (prefetched?.key !== key || Date.now() - prefetched.at > PREFETCH_FRESH_MS) {
    prefetched = { key, at: Date.now(), look: loadLook(nick, signedIn) }
  }
}

function takeLook(nick: string, signedIn: boolean): Promise<Look> {
  const p = prefetched
  prefetched = null
  return p && p.key === lookAsk(nick, signedIn) && Date.now() - p.at <= PREFETCH_FRESH_MS ? p.look : loadLook(nick, signedIn)
}

/**
 * Персонаж главного экрана. Скин, лёгкая idle-анимация, поворот мышью и ник.
 * Косметика, плащи, эмоции и витрина магазина сюда больше не входят.
 */
export function LobbyCharacter({
  on,
  onShown,
  onHidden,
}: {
  on: boolean
  /** Фигура одета и показана — снимок-заглушка (LobbyFigure) можно убирать. */
  onShown?: () => void
  /** Показанной 3D-фигуры больше нет — нужна заглушка. */
  onHidden?: () => void
}) {
  const t = useT()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<SkinViewEngine | null>(null)
  const activeId = useAccounts((s) => s.active)
  const signedIn = useHasEpoch()
  const charAnim = useViewPrefs((s) => s.charAnim)
  const lite = useLiteMode()
  const [m3d, setM3d] = useState<Mine3dModule | null>(null)
  const [look, setLook] = useState<Look | null>(null)
  const [ready, setReady] = useState(0)
  const [glEpoch, setGlEpoch] = useState(0)
  const [visible, setVisible] = useState(false)
  const [awake, setAwake] = useState(false)
  const [tag, setTag] = useState<{ x: number; y: number } | null>(null)
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const pressAt = useRef<{ x: number; y: number } | null>(null)
  const bodyNdc = useRef<{ minX: number; maxX: number; minY: number; maxY: number } | null>(null)
  const pausedRef = useRef(false)
  const onShownRef = useRef(onShown)
  onShownRef.current = onShown
  const onHiddenRef = useRef(onHidden)
  onHiddenRef.current = onHidden
  const onRef = useRef(on)
  onRef.current = on

  const nick = (getAccount() || { nick: '' }).nick || 'MHF_Steve'

  useEffect(() => {
    let alive = true
    // Кэш — только для первого кадра; затем обязательно спрашиваем свежий скин,
    // иначе старый Alex из прошлого запуска оставался навсегда.
    void keptLookSkin(nick).then((kept) => {
      if (alive && kept) setLook((prev) => prev ?? kept)
    })
    void takeLook(nick, signedIn).then((l) => alive && setLook(l))
    return () => {
      alive = false
    }
  }, [nick, signedIn, activeId])

  useEffect(() => {
    if (m3d) return
    let alive = true
    webviewFailure()
      .then(() => loadMine3d())
      .then((mod) => {
        if (!mod) return
        mark3dLoaded()
        if (alive) setM3d(mod)
      })
      .catch((e) => console.error('[lobby] 3d', e))
    return () => {
      alive = false
    }
  }, [m3d])

  const fit = () => {
    const engine = viewerRef.current
    const stage = stageRef.current
    if (!engine || !stage || !stage.isConnected) return
    try {
      const g = stageGeom(stage)
      const w = g.w || 300
      const h = g.h || 430
      engine.setSize(w, h)
      const r = engine.fitPlayerToFrame(lobbyFrame(h, g.top, g.scene || h))
      if (r) {
        setTag(nametagSpot(tagBox(r), w, h))
        bodyNdc.current = r.ndc
      }
      if (pausedRef.current) paintStill(engine)
    } catch {}
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!m3d || !canvas) return
    const onLost = (ev: Event) => {
      ev.preventDefault()
      setVisible(false)
      onHiddenRef.current?.()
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
      onHiddenRef.current?.()
      return
    }
    engine.applyLightSettings(EPOCH_LIGHT)
    engine.setContactShadowVisible(true)
    engine.setCursorFollow(false)
    engine.setPoseHook(headLook(() => false))
    engine.setPresentationMode('full')
    engine.setSoloFrame(true)
    viewerRef.current = engine
    setReady(glEpoch + 1)
    fit()
    engine.start()
    if (import.meta.env.DEV) (window as unknown as { __lobbyEngine?: SkinViewEngine }).__lobbyEngine = engine
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      viewerRef.current = null
      if (import.meta.env.DEV) {
        const w = window as unknown as { __lobbyEngine?: SkinViewEngine }
        if (w.__lobbyEngine === engine) delete w.__lobbyEngine
      }
      setReady(0)
      setVisible(false)
      onHiddenRef.current?.()
      releaseEngine(engine)
    }
  }, [m3d, glEpoch])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d || !look) return
    let alive = true
    engine.setModelType(look.slim ? m3d.SkinModelType.Slim : m3d.SkinModelType.Classic)
    void textureSource(look.skin)
      .catch(() => nickSkinUrl(nick))
      .then((src) => engine.setSkin(src))
      .catch(() => engine.setSkin(nickSkinUrl(nick)).catch(() => {}))
      .then(() => {
        if (!alive) return
        engine.clearCape()
        fit()
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!alive) return
            setVisible(true)
            onShownRef.current?.()
          }),
        )
      })
    return () => {
      alive = false
    }
  }, [look, ready, m3d, nick])

  // Покой — idle; изредка встроенная анимация и возврат в покой. Без эмоций из магазина.
  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    const rest = () => viewerRef.current?.setAnimation(m3d.createSkinAnimation('idle'))
    rest()
    engine.setPresentationMode('full')
    if (!awake || !on || lite || !charAnim) return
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
      e.setAnimation(m3d.createSkinAnimation(clip.id))
      timer = setTimeout(toRest, clip.ms)
    }
    const toRest = () => {
      rest()
      timer = setTimeout(toShow, between(2500, 5000))
    }
    timer = setTimeout(toShow, between(1200, 2500))
    return () => clearTimeout(timer)
  }, [m3d, ready, awake, on, lite, charAnim])

  useEffect(() => {
    if (!ready) return
    const stage = stageRef.current
    if (!stage) return
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fit())
    ro.observe(stage)
    return () => ro.disconnect()
  }, [ready, on])

  useEffect(() => {
    if (!ready) return
    const setPaused = (v: boolean) => {
      const engine = viewerRef.current
      if (!engine) return
      pausedRef.current = v
      if (v) engine.stop()
      else engine.start()
      setAwake(!v)
    }
    const sync = () => setPaused(document.hidden || !on || !renderLive())
    document.addEventListener('visibilitychange', sync)
    const offGate = onRenderGate(sync)
    sync()
    return () => {
      document.removeEventListener('visibilitychange', sync)
      offGate()
    }
  }, [ready, on])

  return (
    <div
      ref={stageRef}
      className={'lobby-char' + (visible ? ' shown' : '')}
      onPointerDown={(e) => {
        const engine = viewerRef.current
        if (!engine || e.button !== 0) return
        drag.current = { x: e.clientX, yaw: engine.playerYaw }
        pressAt.current = { x: e.clientX, y: e.clientY }
        e.currentTarget.style.cursor = 'grabbing'
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {}
      }}
      onPointerMove={(e) => {
        const engine = viewerRef.current
        const held = drag.current
        if (engine && held) {
          engine.setPlayerYaw(held.yaw + (e.clientX - held.x) * TURN_PER_PIXEL)
          if (pausedRef.current) paintStill(engine)
          return
        }
        const stage = stageRef.current
        const ndc = bodyNdc.current
        if (!stage || !ndc) return
        const rect = stage.getBoundingClientRect()
        const box = lobbyHitBox(ndc, rect.width, rect.height)
        const x = e.clientX - rect.left
        const y = e.clientY - rect.top
        stage.style.cursor =
          x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height ? 'pointer' : 'grab'
      }}
      onPointerUp={(e) => {
        drag.current = null
        e.currentTarget.style.cursor = 'grab'
        const p = pressAt.current
        pressAt.current = null
        if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 6) return
        const stage = stageRef.current
        const ndc = bodyNdc.current
        if (!stage || !ndc) return
        const rect = stage.getBoundingClientRect()
        const box = lobbyHitBox(ndc, rect.width, rect.height)
        const x = e.clientX - rect.left
        const y = e.clientY - rect.top
        if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) setScreen('skins')
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <canvas key={glEpoch} ref={canvasRef} aria-label={t('Персонаж {nick}', { nick })} />
      <span className="lobby-tag-follow">
        <Nametag nick={nick} at={visible ? tag : null} />
      </span>
    </div>
  )
}
