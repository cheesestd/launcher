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
import { derivedCapeTexture, loadCosmeticModel, modelBody } from '../../lib/wardrobeCatalog'
import { cosmeticAssetUrl } from '../../lib/cosmeticsAssets'
import { maskedSkinUrl } from '../../lib/skinMask'
import { readAnimations } from '../../lib/cosmeticAnimation'
import { buildCosmetic, type CosmeticPiece } from '../../lib/cosmeticModel'
import { CosmeticEmote, emoteClip } from '../../lib/cosmeticEmote'
import { emoteSequence } from '../../lib/emoteSequence'
import { emoteShowMs } from '../../lib/lobbyShow'
import { hasParticles, particlesOf, particlesStill } from '../../lib/cosmeticParticleData'
import { wearParticles, type ParticleShow } from '../../lib/cosmeticParticles'
import { duoPair, showPartner } from '../../lib/duoPreview'
import { withDuoClips } from '../../lib/duoModel'
import { liteOn } from '../../lib/liteMode'
import type { PieceCover } from '../../lib/cosmeticCover'
import type { CosmeticAnchorName, SkinAnimation, SkinViewEngine } from '../../vendor/mine3d'
import { FlatFigure } from './FlatFigure'
import { useT } from '../../i18n'
import { showToast } from '../../state/ui'

export interface StageCosmetic {
  key: string
  slot: string
  model?: string | null
  modelFile: string
  modelAsset?: string | null
  textureUrl: string
  textureAsset?: string | null
  previewUrl?: string | null
  glowUrl?: string
  glowAsset?: string | null
  animation?: string | null
  cover?: PieceCover
}

export interface StageEmote {
  nonce: number
  id: string
  modelFile: string
  modelAsset?: string | null
  textureUrl: string
  textureAsset?: string | null
  glowUrl?: string
  glowAsset?: string | null
  maskUrl?: string
  animation?: string | null
}

const NO_COSMETICS: StageCosmetic[] = []
const NO_MASKS: string[] = []

function pinned<A extends { update(player: unknown, dt: number): void }>(anim: A): A {
  const step = anim.update.bind(anim)
  anim.update = (player: unknown, dt: number) => {
    step(player, dt)
    const root = player as { position?: { x: number; z: number } }
    if (root.position) {
      root.position.x = 0
      root.position.z = 0
    }
  }
  return anim
}

function dropPieces(engine: SkinViewEngine, pieces: CosmeticPiece[]): void {
  if (!pieces.length) return
  const bag = engine as unknown as { _cosmetics?: { object: unknown }[] }
  for (const piece of pieces) {
    piece.object.parent?.remove(piece.object)
    piece.object.traverse((node: unknown) => {
      const geometry = (node as { geometry?: { dispose(): void } }).geometry
      geometry?.dispose()
    })
  }
  if (Array.isArray(bag._cosmetics)) {
    const gone = new Set<unknown>(pieces.map((piece) => piece.object))
    bag._cosmetics = bag._cosmetics.filter((worn) => !gone.has(worn.object))
  }
  pieces.length = 0
}

export function SkinStage3D({
  texture,
  slim,
  on,
  cape = null,
  cosmetics = NO_COSMETICS,
  emote = null,
  skinMasks = NO_MASKS,
}: {
  texture: string
  slim: boolean
  on: boolean
  cape?: string | null
  cosmetics?: StageCosmetic[]
  emote?: StageEmote | null
  skinMasks?: string[]
}) {
  const t = useT()
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewerRef = useRef<SkinViewEngine | null>(null)
  const dragFrom = useRef<{ x: number; yaw: number } | null>(null)
  const [m3d, setM3d] = useState<Mine3dModule | null>(null)
  const [engineReady, setEngineReady] = useState(0)
  const [modelShown, setModelShown] = useState(false)
  const [viewerAwake, setViewerAwake] = useState(false)
  const [emotePlaying, setEmotePlaying] = useState(false)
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
    if (import.meta.env.DEV) (window as unknown as { __skinStageEngine?: SkinViewEngine }).__skinStageEngine = engine
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      viewerRef.current = null
      if (import.meta.env.DEV) {
        const shared = window as unknown as { __skinStageEngine?: SkinViewEngine }
        if (shared.__skinStageEngine === engine) delete shared.__skinStageEngine
      }
      setEngineReady(0)
      releaseEngine(engine)
    }
  }, [m3d, glEpoch])

  const emoteMask = emotePlaying && emote?.maskUrl ? [emote.maskUrl] : []
  const activeMasks = emoteMask.length ? [...skinMasks, ...emoteMask] : skinMasks
  const maskKey = activeMasks.join('|')

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine) return
    let alive = true
    setFallback(false)
    void maskedSkinUrl(texture, activeMasks, slim)
      .then((url) => textureSource(url))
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
                                                           
  }, [texture, engineReady, maskKey, slim, emotePlaying])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    engine.setModelType(slim ? m3d.SkinModelType.Slim : m3d.SkinModelType.Classic)
    fitViewer()
  }, [slim, m3d, engineReady])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !engineReady) return
    if (!cape) {
      engine.clearCape()
      return
    }
    let alive = true
    void textureSource(cape)
      .then((src) => {
        if (!alive) return
        return engine.setCape(src)
      })
      .catch(() => {
        if (alive) engine.clearCape()
      })
    return () => {
      alive = false
    }
  }, [cape, engineReady])

  
  const cosmeticKey = cosmetics
    .map(
      (item) =>
        item.key +
        ':' +
        item.slot +
        ':' +
        (item.modelAsset || item.modelFile) +
        ':' +
        (item.textureAsset || item.textureUrl) +
        ':' +
        (item.previewUrl || '') +
        ':' +
        (item.glowAsset || item.glowUrl || '') +
        ':' +
        (item.animation || ''),
    )
    .join('|')

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d || !engineReady) return
    let alive = true
    const built: CosmeticPiece[] = []
    const shows: ParticleShow[] = []
    const still = particlesStill(liteOn())
    const attach = engine as unknown as { attachCosmetic(anchor: CosmeticAnchorName, object: unknown): void }
    engine.clearCosmetics()
    for (const item of cosmetics) {
      void loadCosmeticModel(item.modelFile, item.modelAsset).then(async (file) => {
        if (!alive) return
        const body = modelBody(file, slim)
        if (!body) return
        const [assetTexture, assetGlow] = await Promise.all([
          item.textureAsset ? cosmeticAssetUrl(item.textureAsset) : Promise.resolve(null),
          item.glowAsset ? cosmeticAssetUrl(item.glowAsset) : Promise.resolve(null),
        ])
        if (!alive) return
        const derived = !item.textureAsset && !assetTexture && item.previewUrl ? await derivedCapeTexture(item.previewUrl) : null
        if (!alive) return
        const textureUrl = assetTexture || derived || item.textureUrl
        const glowUrl = assetGlow || item.glowUrl
        try {
          const pieces = buildCosmetic(
            body,
            textureUrl,
            item.slot,
            file?.animations,
            item.animation || undefined,
            undefined,
            item.cover,
            glowUrl,
          )
          for (const piece of pieces) {
            attach.attachCosmetic(piece.anchor as unknown as CosmeticAnchorName, piece.object)
            built.push(piece)
          }
        } catch {
                                                                  
        }
        if (!hasParticles(item.slot) || !item.model) return
        void particlesOf(item.model).then((raw) => {
          if (!alive || !raw) return
          const show = wearParticles(
            raw,
            body,
            textureUrl,
            item.animation || undefined,
            { still },
            (anchor, object) => attach.attachCosmetic(anchor as unknown as CosmeticAnchorName, object),
          )
          if (show) shows.push(show)
        })
      })
    }
    return () => {
      alive = false
      for (const show of shows) show.dispose()
      try {
        engine.clearCosmetics()
      } catch {}
    }
                                                           
  }, [m3d, engineReady, cosmeticKey, slim])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d || !engineReady || !emote) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const props: CosmeticPiece[] = []
    const attach = engine as unknown as { attachCosmetic(anchor: CosmeticAnchorName, object: unknown): void }
    setEmotePlaying(true)
    const stop = () => {
      dropPieces(engine, props)
    }
    void loadCosmeticModel(emote.modelFile, emote.modelAsset).then(async (file) => {
      if (!alive) return
      const body = modelBody(file, slim)
      const merged = withDuoClips(file)
      const animations = readAnimations(merged.animations)
      const chosen = emoteClip(animations, emote.animation || undefined)
      const pair = duoPair(emote.id, animations, chosen)
      const sequence = pair ? pair.sequence : chosen ? emoteSequence(animations, chosen) : null
      if (!sequence || (!pair && !body)) {
        setEmotePlaying(false)
        return
      }
      const [assetTexture, assetGlow] = await Promise.all([
        emote.textureAsset ? cosmeticAssetUrl(emote.textureAsset) : Promise.resolve(null),
        emote.glowAsset ? cosmeticAssetUrl(emote.glowAsset) : Promise.resolve(null),
      ])
      if (!alive) return
      const textureUrl = assetTexture || emote.textureUrl
      const glowUrl = assetGlow || emote.glowUrl
      try {
        const playing = pair ? pair.playing : pinned(new CosmeticEmote(sequence, body))
        engine.setAnimation(playing as unknown as SkinAnimation)
        if (textureUrl) {
          const built = buildCosmetic(
            body,
            textureUrl,
            'EMOTE',
            merged.animations,
            emote.animation || undefined,
            { sequence, clock: () => playing.progress },
            undefined,
            glowUrl,
          )
          for (const piece of built) {
            attach.attachCosmetic(piece.anchor as unknown as CosmeticAnchorName, piece.object)
            props.push(piece)
          }
        }
        if (pair) {
          void showPartner(engine, pair, () => alive)
            .then(() => {
              if (alive) fitViewer()
            })
            .catch(() => {
              if (alive) showToast(t('Второй участник эмоции не загрузился — видна только твоя половина'), 'error')
            })
        }
        timer = setTimeout(() => {
          if (!alive) return
          stop()
          void engine.setPartner(null).catch(() => undefined)
          setEmotePlaying(false)
        }, emoteShowMs(sequence.intro?.length ?? 0, sequence.main.length))
      } catch {
        setEmotePlaying(false)
      }
    })
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      void engine.setPartner(null).catch(() => undefined)
      try {
        stop()
      } catch {}
    }
                                                           
  }, [emote?.nonce, m3d, engineReady])

  
  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    const rest = () => {
      const e = viewerRef.current
      if (e) e.setAnimation(m3d.createSkinAnimation('idle'))
    }
    engine.setPresentationMode('full')
    rest()
    if (!viewerAwake || emotePlaying) return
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
  }, [m3d, engineReady, viewerAwake, emotePlaying])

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
