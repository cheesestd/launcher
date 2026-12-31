import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../Icon'
import { SkinStage3D, type StageCosmetic, type StageEmote } from '../character/SkinStage3D'
import { SoloShot } from '../character/WearShot'
import {
  forgetCaseOpening,
  openCase,
  type CaseItemRef,
  type CaseOpened,
  type CaseReward,
  type CaseView,
} from '../../lib/casesApi'
import { defaultVariant } from '../../lib/cosmeticVariants'
import { pieceCover } from '../../lib/cosmeticCover'
import { nickSkinUrl } from '../../lib/characterStage'
import { REEL_CDN, reelFor, reelUrl, type ReelSeg } from '../../lib/caseReels'
import { Beat } from '../../lib/caseBeat'
import { context as audioContext, Sound as FilmSound } from '../../lib/caseSound'
import { normRarity, RARITY_ORDER, RARITY_SHORT, RARITY_TONE } from '../../lib/rarity'
import {
  itemGlow,
  itemGlowAsset,
  itemTexture,
  itemTextureAsset,
  type WardrobeItem,
} from '../../lib/wardrobeCatalog'
import { playSound, soundEnabled, soundVolume } from '../../lib/sound'
import { showToast } from '../../state/ui'
import { useEconomy } from '../../state/economy'
import { useT } from '../../i18n'

const HITS_ONE = 3
const HITS_TEN = 3
const BURST_MS = 580
const ROW_SHOW_MS = 920
const ARM_MS = 900
const IDLE_FIRST_MS = 2300
const IDLE_NEXT_MS = 900
const SPARKS = 18

const STAGE_ART: Record<string, string> = {
  newyear: '/chests/stage-newyear.webp',
  emotes: '/chests/stage-emotes.webp',
  wings: '/chests/stage-wings.webp',
  starter: '/chests/stage-starter.webp',
  pets: '/chests/stage-pets.webp',
  mythic: '/chests/stage-mythic.webp',
  capes: '/chests/stage-capes.webp',
  effects: '/chests/stage-effects.webp',
  hats: '/chests/stage-hats.webp',
  shards: '/chests/stage-shards.webp',
  shards_small: '/chests/stage-starter.webp',
}

type Phase = 'play' | 'burst' | 'reveal' | 'grid'

function stageCosmeticOf(item: WardrobeItem, variant: string | null): StageCosmetic {
  return {
    key: item.id,
    slot: item.slot,
    model: item.model,
    modelFile: item.modelFile,
    modelAsset: item.modelAsset,
    textureUrl: itemTexture(item, variant),
    textureAsset: itemTextureAsset(item, variant),
    previewUrl: item.previewUrl ?? null,
    glowUrl: itemGlow(item, variant),
    glowAsset: itemGlowAsset(item, variant),
    animation: item.animation,
    cover: pieceCover([item], item),
  }
}

function stageEmoteOf(item: WardrobeItem, variant: string | null, nonce: number): StageEmote {
  return {
    nonce,
    id: item.id,
    modelFile: item.modelFile,
    modelAsset: item.modelAsset,
    textureUrl: itemTexture(item, variant),
    textureAsset: itemTextureAsset(item, variant),
    glowUrl: itemGlow(item, variant),
    glowAsset: itemGlowAsset(item, variant),
    animation: item.animation,
  }
}

function sparksOf(seed: number): CSSProperties[] {
  return Array.from({ length: SPARKS }, (_, index) => {
    const angle = (index * 360) / SPARKS + ((seed * 29 + index * 17) % 24) - 12
    const dist = 120 + ((seed * 53 + index * 37) % 190)
    const size = 5 + ((index * 13 + seed * 7) % 9)
    return {
      ['--a' as string]: angle + 'deg',
      ['--d' as string]: dist + 'px',
      ['--s' as string]: size + 'px',
      animationDelay: `${(index % 5) * 14}ms`,
    } as CSSProperties
  })
}

export interface CaseOpeningProps {
  view: CaseView
  count: 1 | 10
  requestId: string
  expectedPrice: number
  initial?: CaseOpened
  onClose: () => void
  onAgain: (count: 1 | 10) => void
  onWear?: (code: string) => void
  stageSkin?: { skin: string; slim: boolean } | null
  itemOf?: (code: string) => WardrobeItem | undefined
}

export default function CaseOpening({
  view,
  count,
  requestId,
  expectedPrice,
  initial,
  onClose,
  onAgain,
  onWear,
  stageSkin,
  itemOf,
}: CaseOpeningProps) {
  const t = useT()
  const [result, setResult] = useState<CaseOpened | null>(initial ?? null)
  const [phase, setPhase] = useState<Phase>(() =>
    initial ? (count === 10 ? 'grid' : 'reveal') : 'play',
  )
  const [hits, setHits] = useState(0)
  const [hitKey, setHitKey] = useState(0)
  const [burstKey, setBurstKey] = useState(0)
  const [at, setAt] = useState(0)
  const [worn, setWorn] = useState<Record<string, boolean>>({})
  const [armed, setArmed] = useState(false)
  const [stageFailed, setStageFailed] = useState(false)
  const [videoOk, setVideoOk] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const [videoAttempt, setVideoAttempt] = useState(0)
  const skipped = useRef(false)
  const alive = useRef(true)
  const lastAct = useRef(performance.now())
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<{ sound: FilmSound | null; beat: Beat | null } | null>(null)
  const hitsRef = useRef(0)
  const resultRef = useRef<CaseOpened | null>(initial ?? null)
  const phaseRef = useRef<Phase>(initial ? (count === 10 ? 'grid' : 'reveal') : 'play')
  const skipRef = useRef(false)
  const needed = count === 10 ? HITS_TEN : HITS_ONE
  const reel = useMemo(() => reelFor(view.id), [view.id])
  const videoMode = Boolean(reel) && !initial && !videoFailed
  const opens = result?.opens ?? []
  const sequence = useMemo(() => {
    const rank = (open: CaseOpened['opens'][number]) =>
      RARITY_ORDER.indexOf(normRarity(open.rewards[0]?.item?.rarity ?? open.rarity) ?? 'COMMON')
    return opens
      .map((open, index) => ({ open, index }))
      .sort((a, b) => rank(a.open) - rank(b.open) || a.index - b.index)
      .map((entry) => entry.open)
  }, [opens])
  const gridOpens = useMemo(() => [...sequence].reverse(), [sequence])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    if (phase === 'grid') audioRef.current?.sound?.hush(120)
  }, [phase])

  useEffect(() => {
    hitsRef.current = hits
  }, [hits])

  useEffect(() => {
    resultRef.current = result
  }, [result])

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    if (!reel || initial || videoFailed) return
    if (!soundEnabled()) return
    const ac = audioContext()
    if (!ac) return
    void ac.resume().catch(() => undefined)
    const volume = Math.max(0, Math.min(1, soundVolume() / 100))
    const pack = { fps: reel.fps, segs: reel.segs, sound: reel.sound }
    const sound = new FilmSound(pack, REEL_CDN, ac, volume)
    const beat = new Beat(ac, volume)
    audioRef.current = { sound, beat }
    return () => {
      sound.dispose()
      beat.dispose()
      audioRef.current = null
    }
  }, [reel, initial, videoFailed])

  useEffect(() => {
    if (!reel || initial || videoFailed) return
    const video = videoRef.current
    if (!video) return
    let stopped = false
    let raf = 0
    let seg: ReelSeg | null = null
    let applied = 0
    let revealed = false
    let segTicked = false
    const segOf = (name: string) => reel.segs.find((entry) => entry.name === name) ?? null
    const levelOf = () =>
      Math.max(0, RARITY_ORDER.indexOf(normRarity(resultRef.current?.best) ?? 'COMMON'))
    const go = (name: string, frame?: number) => {
      const next = segOf(name)
      if (!next) return
      const audio = audioRef.current
      if (seg && seg.name !== name) {
        if (name === 'boom') audio?.sound?.hush(30)
        else audio?.sound?.leave(seg.name)
      }
      seg = next
      segTicked = false
      const t = (frame ?? next.from) / reel.fps
      try {
        if (Math.abs(video.currentTime - t) > 0.03) video.currentTime = t
      } catch {}
      const playing = video.play()
      if (playing && typeof playing.catch === 'function') playing.catch(() => undefined)
    }
    const loop = () => {
      if (stopped) return
      if (phaseRef.current === 'grid') return
      const cur = seg
      if (!cur) return
      if (skipRef.current && cur.name !== 'rest' && cur.name !== 'boom') {
        applied = Math.max(applied, 3)
        audioRef.current?.sound?.jump(0.45)
        go('rest')
        raf = requestAnimationFrame(loop)
        return
      }
      if (video.seeking || video.readyState < 2) {
        raf = requestAnimationFrame(loop)
        return
      }
      const frame = video.currentTime * reel.fps
      const ac = audioContext()
      const lead = ac ? Math.max(0, Math.min(0.15, (ac.outputLatency || ac.baseLatency || 0) - 1 / 60)) : 0
      const t = Math.max(0, (frame - cur.from) / reel.fps)
      if (!segTicked) {
        segTicked = true
        if (cur.name === 'hit1') audioRef.current?.beat?.blow(0, 0.2)
        else if (cur.name === 'hit2') audioRef.current?.beat?.blow(1, 0.6)
        else if (cur.name === 'charge') audioRef.current?.beat?.blow(2, 1)
        else if (cur.name === 'boom') audioRef.current?.beat?.burst(levelOf())
      }
      audioRef.current?.sound?.tick(cur.name, t + lead)
      if (cur.name.startsWith('wait')) {
        if (!skipRef.current && hitsRef.current > applied) {
          applied += 1
          if (applied >= 3) {
            audioRef.current?.beat?.jump(levelOf())
            go('charge')
          } else {
            go(applied === 1 ? 'hit1' : 'hit2')
          }
          raf = requestAnimationFrame(loop)
          return
        }
        if (frame >= cur.to - 0.5) {
          try {
            video.currentTime = cur.from / reel.fps
          } catch {}
        }
      } else if (cur.name === 'rest') {
        if (!revealed && resultRef.current) {
          revealed = true
          if (skipRef.current && count === 10) setPhase('grid')
          else {
            setAt(0)
            setPhase('reveal')
          }
        }
        if (frame >= cur.to - 0.5) {
          try {
            video.currentTime = cur.from / reel.fps
          } catch {}
        }
      } else if (frame >= cur.to - 0.5) {
        if (cur.name === 'intro') go('wait0')
        else if (cur.name === 'hit1') go('wait1')
        else if (cur.name === 'hit2') go('wait2')
        else if (cur.name === 'charge') go('boom')
        else if (cur.name === 'boom') go('rest')
        else go('rest')
      }
      raf = requestAnimationFrame(loop)
    }
    const start = () => {
      if (stopped || seg) return
      if (skipRef.current) {
        applied = 3
        go('rest')
      } else if (hitsRef.current >= 3) {
        applied = 2
        go('wait2')
      } else if (hitsRef.current === 2) {
        applied = 1
        go('wait1')
      } else if (hitsRef.current === 1) {
        applied = 0
        go('wait0')
      } else {
        go('intro')
      }
      raf = requestAnimationFrame(loop)
    }
    const onMeta = () => start()
    const onError = () => {
      if (!stopped) setVideoFailed(true)
    }
    if (video.readyState >= 1) start()
    else video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('error', onError)
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('error', onError)
      try {
        video.pause()
      } catch {}
    }
  }, [reel, initial, videoFailed, videoAttempt, count])

  useEffect(() => {
    if (initial) return
    void openCase(view.id, requestId, count, expectedPrice)
      .then((answer) => {
        if (!alive.current) return
        useEconomy.getState().setBalance(answer.balance)
        setResult(answer)
      })
      .catch((error) => {
        if (!alive.current) return
        const reason = String(error)
        if (/http 4\d\d/.test(reason) || reason === 'unauthorized') forgetCaseOpening(requestId)
        if (reason.includes('402')) showToast(t('Не хватает рубинов'), 'error')
        else if (reason.includes('409')) showToast(t('Цена изменилась, обнови список ящиков'), 'error')
        else if (reason === 'unauthorized' || /http 401/.test(reason)) showToast(t('Войди в аккаунт Epoch'), 'error')
        else showToast(t('Не удалось открыть ящик'), 'error')
        onClose()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hit = useCallback(() => {
    if (phase !== 'play' || hits >= needed) return
    lastAct.current = performance.now()
    const next = hits + 1
    setHits(next)
    setHitKey((key) => key + 1)
    if (videoMode) {
      audioRef.current?.sound?.wake()
    } else {
      playSound(next === needed ? 'chest_crack' : 'chest_hit')
    }
  }, [phase, hits, needed, videoMode])

  useEffect(() => {
    if (phase !== 'play' || hits >= needed) return
    let stopped = false
    let timer = 0
    const loop = () => {
      if (stopped) return
      const idle = performance.now() - lastAct.current
      if (idle >= (hits === 0 ? IDLE_FIRST_MS : IDLE_NEXT_MS)) hit()
      timer = window.setTimeout(loop, 150)
    }
    timer = window.setTimeout(loop, 150)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [phase, hits, needed, hit])

  useEffect(() => {
    if (videoMode) return
    if (phase !== 'play' || !result || hits < needed) return
    playSound('chest_open')
    setBurstKey((key) => key + 1)
    setPhase('burst')
  }, [phase, result, hits, needed, videoMode])

  useEffect(() => {
    if (phase !== 'burst') return
    const timer = window.setTimeout(() => {
      if (!alive.current) return
      setAt(0)
      setPhase('reveal')
    }, BURST_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  useEffect(() => {
    if (phase !== 'reveal' || count !== 10 || !result) return
    if (at >= sequence.length - 1) {
      const timer = window.setTimeout(() => {
        if (alive.current) setPhase('grid')
      }, ROW_SHOW_MS + 120)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      if (alive.current) setAt((index) => index + 1)
    }, ROW_SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [phase, count, at, sequence.length, result])

  useEffect(() => {
    if (phase !== 'reveal' && phase !== 'grid') return
    setArmed(false)
    const timer = window.setTimeout(() => {
      if (alive.current) setArmed(true)
    }, ARM_MS)
    return () => window.clearTimeout(timer)
  }, [phase, at])

  useEffect(() => {
    if (!result || phase !== 'reveal') return
    const reward = count === 10 ? sequence[at]?.rewards[0] : sequence[0]?.rewards[0]
    const rarity = normRarity(reward?.item?.rarity ?? result.best)
    if (videoMode) {
      const level = Math.max(0, RARITY_ORDER.indexOf(rarity ?? 'COMMON'))
      audioRef.current?.beat?.motif(level)
      return
    }
    if (count === 10) playSound('chest_card')
    else if (rarity === 'LEGENDARY' || rarity === 'MYTHIC' || rarity === 'RELIC') playSound('chest_gold')
    else if (rarity === 'EPIC') playSound('chest_epic')
    else if (rarity === 'RARE') playSound('chest_rare')
    else playSound('success')
  }, [phase, at, result, count, sequence, videoMode])

  useEffect(() => {
    if (phase === 'grid' || (phase === 'reveal' && count === 1)) forgetCaseOpening(requestId)
  }, [phase, count, requestId])

  const skip = () => {
    if (phase === 'play') {
      skipped.current = true
      skipRef.current = true
      lastAct.current = performance.now()
      audioRef.current?.sound?.wake()
      if (hits < needed) {
        setHits(needed)
        setHitKey((key) => key + 1)
        if (!videoMode) playSound('chest_crack')
      }
      return
    }
    if (phase === 'burst') return
    if (phase === 'reveal') {
      if (count === 10) setPhase('grid')
      else onClose()
    }
  }

  const advance = () => {
    if (phase !== 'reveal' || count !== 10 || !result) return
    if (at < sequence.length - 1) setAt((index) => index + 1)
    else setPhase('grid')
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (phase === 'reveal' && count === 1) onClose()
        else if (phase === 'reveal' && count === 10) setPhase('grid')
        else if (phase === 'grid') onClose()
        else skip()
        return
      }
      if (event.key !== ' ' && event.key !== 'Enter') return
      if (target && target.closest('button')) return
      if (phase === 'play') {
        event.preventDefault()
        hit()
      } else if (phase === 'reveal' && count === 10) {
        event.preventDefault()
        advance()
      } else if (phase === 'burst') {
        event.preventDefault()
        skip()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const wear = (item: CaseItemRef) => {
    if (worn[item.code]) return
    setWorn((now) => ({ ...now, [item.code]: true }))
    onWear?.(item.code)
    playSound('success')
  }

  const nextPrice = count === 10 ? view.multi?.price ?? view.price * 10 : view.price
  const currentReward: CaseReward | undefined =
    phase === 'reveal'
      ? count === 10
        ? sequence[Math.min(at, Math.max(0, sequence.length - 1))]?.rewards[0]
        : sequence[0]?.rewards[0]
      : undefined
  const currentItem = currentReward?.item ?? null
  const currentRarity = normRarity(currentItem?.rarity ?? (count === 1 ? result?.best : null))
  const currentCatalog = currentItem ? itemOf?.(currentItem.code) : undefined
  const variant = currentCatalog?.variants.length
    ? defaultVariant(currentCatalog.variants)?.name ?? null
    : null
  const skin = stageSkin?.skin || nickSkinUrl('MHF_Steve')
  const slim = stageSkin?.slim ?? false
  const isEmote = !!currentCatalog && currentCatalog.slot === 'EMOTE'
  const emote = currentCatalog && isEmote ? stageEmoteOf(currentCatalog, variant, at + 1) : null
  const cosmetics = useMemo(
    () => (currentCatalog && !isEmote ? [stageCosmeticOf(currentCatalog, variant)] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentCatalog, variant, isEmote],
  )
  const totalRubies = useMemo(
    () => opens.reduce((sum, open) => sum + (open.rewards[0]?.dup ? open.rewards[0]?.amount ?? 0 : 0), 0),
    [opens],
  )
  const rt = currentRarity ? RARITY_TONE[currentRarity] : view.color
  const burstSparks = useMemo(() => (phase === 'burst' ? sparksOf(burstKey) : []), [phase, burstKey])
  const stageArt = STAGE_ART[view.id] ?? ''
  const showFilm = Boolean(stageArt) && !stageFailed

  const onScenePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('button')) return
    if (phase === 'play') hit()
    else if (phase === 'reveal' && count === 10) advance()
  }

  return createPortal(
    <div
      className={'cst is-' + phase}
      style={{ ['--ct' as string]: view.color, ['--rt' as string]: rt, ['--heat' as string]: Math.min(1, hits / needed) } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={view.title}
      onPointerDown={onScenePointerDown}
    >
      <div className="cst-bg" aria-hidden="true" />
      {phase !== 'grid' ? <div className="cst-rays" aria-hidden="true" /> : null}

      <button
        type="button"
        className="cst-x"
        aria-label={t('Закрыть')}
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
      >
        <Icon id="i-x" />
      </button>

      {phase !== 'grid' && videoMode && reel ? (
        <div
          className={
            'cst-video-layer' +
            (phase === 'reveal' ? ' is-rest' : '') +
            (videoOk ? ' is-on' : '') +
            (phase === 'burst' ? ' is-burst' : !videoOk && hits > 0 ? ' is-hit' : '')
          }
        >
          {stageArt ? (
            <img
              className="cst-film-poster"
              key={`poster-${hitKey}-${burstKey}`}
              src={stageArt}
              alt=""
              draggable={false}
              onError={() => setStageFailed(true)}
            />
          ) : null}
          <video
            ref={videoRef}
            key={`reel-${videoAttempt}`}
            className="cst-film-video"
            src={reelUrl(reel) + (videoAttempt ? `?r=${videoAttempt}` : '')}
            muted
            playsInline
            preload="auto"
            onLoadedData={() => setVideoOk(true)}
            onError={() => {
              if (videoAttempt < 1) {
                setVideoOk(false)
                setVideoAttempt((n) => n + 1)
                return
              }
              setVideoFailed(true)
            }}
          />
          <span className="cst-film-shade" aria-hidden="true" />
        </div>
      ) : null}

      {!videoMode && (phase === 'play' || phase === 'burst') ? (
        <div className="cst-stage">
          {showFilm ? (
            <div className={'cst-film' + (phase === 'burst' ? ' is-burst' : hits > 0 ? ' is-hit' : '')}>
              <img
                key={`${hitKey}-${burstKey}`}
                src={stageArt}
                alt=""
                draggable={false}
                onError={() => setStageFailed(true)}
              />
              <span className="cst-film-shade" aria-hidden="true" />
            </div>
          ) : (
            <div className="cst-chest-wrap">
              <img
                key={`${hitKey}-${burstKey}`}
                className={'cst-chest' + (phase === 'burst' ? ' is-burst' : hits > 0 ? ' is-hit' : '')}
                src={view.image}
                alt=""
                draggable={false}
              />
            </div>
          )}
          {phase === 'burst' ? (
            <div key={burstKey} className="cst-burst" aria-hidden="true">
              <span className="cst-flash" />
              {burstSparks.map((style, index) => (
                <i key={index} className="cst-spark" style={style} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {phase === 'play' && hits < needed ? <span className="cst-turn">{t('Жми!')}</span> : null}
      {phase === 'play' && hits >= needed && !result ? <span className="cst-hint">{t('Открываем…')}</span> : null}

      {phase === 'reveal' ? (
        <div className="cst-hero">
          <div className="cst-glow" aria-hidden="true" />
          {currentCatalog ? (
            <SkinStage3D
              texture={skin}
              slim={slim}
              on
              cosmetics={cosmetics}
              emote={emote}
              skinMasks={[]}
            />
          ) : currentItem?.preview ? (
            <div className="cst-fallback" key={`fallback-${at}`}>
              <img src={currentItem.preview} alt="" draggable={false} />
            </div>
          ) : currentReward ? (
            <div className="cst-fallback is-coins" key={`coins-${at}`}>
              <img src="/currency/ruby.png" alt="" draggable={false} />
            </div>
          ) : null}

          {currentReward ? (
            <div className="cst-say" key={`say-${count}-${at}`}>
              {currentItem && currentRarity ? (
                <>
                  <span className="cst-rar" data-rar={currentRarity}>
                    {RARITY_SHORT[currentRarity]}
                  </span>
                  <b className="cst-name">{currentItem.name}</b>
                  {currentReward.dup ? (
                    <span className="cst-dup">
                      <span className="cst-note">{t('Уже есть у тебя')}</span>
                      {currentReward.amount ? (
                        <span className="cst-coins">
                          <img src="/currency/ruby.png" alt="" />+{currentReward.amount}
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="cst-own">
                      <Icon id="i-check" /> {t('Твоё')}
                    </span>
                  )}
                </>
              ) : (
                <span className="cst-coins is-big">
                  <img src="/currency/ruby.png" alt="" />+{currentReward.amount ?? 0}
                </span>
              )}
              {count === 1 ? (
                <div className="cst-acts">
                  {currentItem && !currentReward.dup && onWear ? (
                    <button
                      type="button"
                      className="btn lg primary cst-wear"
                      disabled={!!worn[currentItem.code]}
                      onClick={() => wear(currentItem)}
                    >
                      <Icon id={worn[currentItem.code] ? 'i-check' : 'i-shirt'} />
                      {worn[currentItem.code] ? t('Надето') : t('Надеть')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={
                      'btn lg cst-again ' +
                      (currentItem && !currentReward.dup && onWear ? 'secondary' : 'primary')
                    }
                    disabled={!armed}
                    onClick={() => onAgain(count)}
                  >
                    {t('Открыть ещё за')} <img src="/currency/ruby.png" alt="" /> {nextPrice}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {phase === 'reveal' && count === 10 ? (
        <span className="cst-count">
          {Math.min(sequence.length, at + 1)} / {sequence.length}
        </span>
      ) : null}

      {phase === 'grid' && result ? (
        <div className="cst-grid-view">
          <h3 className="cst-grid-title">{t('Награды')}</h3>
          {totalRubies > 0 ? (
            <span className="cst-grid-total">
              <span className="cst-coins">
                <img src="/currency/ruby.png" alt="" />+{totalRubies}
              </span>
            </span>
          ) : null}
          <div className="cst-grid">
            {gridOpens.map((open, index) => {
              const reward = open.rewards[0]
              const item = reward?.item ?? null
              const rarity = normRarity(item?.rarity)
              const catalog = item ? itemOf?.(item.code) : undefined
              const tone = rarity ? RARITY_TONE[rarity] : 'var(--m-rarity-common)'
              const itemVariant = catalog?.variants.length
                ? defaultVariant(catalog.variants)?.name ?? null
                : null
              const preview = item?.preview ? (
                <img loading="lazy" src={item.preview} alt="" draggable={false} />
              ) : (
                <img src="/currency/ruby.png" alt="" draggable={false} />
              )
              return (
                <div
                  key={index}
                  className="cst-grid-card"
                  style={{ ['--rt' as string]: tone, animationDelay: `${Math.min(index, 9) * 35}ms` } as CSSProperties}
                  data-rar={rarity}
                >
                  <span className="cst-grid-art">
                    {catalog ? (
                      <SoloShot item={catalog} variant={itemVariant} fallback={preview} />
                    ) : (
                      preview
                    )}
                  </span>
                  <div className="cst-grid-body">
                    <b className="cst-grid-name">{item?.name ?? t('{n} рубинов', { n: reward?.amount ?? 0 })}</b>
                    {rarity ? (
                      <span className="rar-plate" data-rar={rarity}>
                        {RARITY_SHORT[rarity]}
                      </span>
                    ) : (
                      <span className="cst-grid-rar-empty" aria-hidden="true" />
                    )}
                  </div>
                  <div className="cst-grid-foot">
                    {reward?.dup ? (
                      <span className="cst-grid-dup">
                        {t('Уже есть')} <b>+{reward.amount ?? 0}</b>
                        <img src="/currency/ruby.png" alt="" />
                      </span>
                    ) : item && onWear ? (
                      <button
                        type="button"
                        className="btn sm secondary cst-grid-wear"
                        disabled={!!worn[item.code]}
                        onClick={() => wear(item)}
                      >
                        {worn[item.code] ? t('Надето') : t('Надеть')}
                      </button>
                    ) : item ? (
                      <span className="cst-grid-own">
                        <Icon id="i-check" /> {t('Твоё')}
                      </span>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="cst-acts cst-grid-actions">
            <button
              type="button"
              className="btn lg primary cst-again"
              disabled={!armed}
              onClick={() => onAgain(count)}
            >
              {t('Открыть ещё за')} <img src="/currency/ruby.png" alt="" /> {nextPrice}
            </button>
            <button type="button" className="btn lg secondary" onClick={onClose}>
              {t('Готово')}
            </button>
          </div>
        </div>
      ) : null}

      {phase === 'play' || phase === 'burst' || (phase === 'reveal' && count === 10) ? (
        <button
          type="button"
          className="cst-skip"
          onClick={(event) => {
            event.stopPropagation()
            skip()
          }}
        >
          {t('Пропустить')}
        </button>
      ) : null}
    </div>,
    document.body,
  )
}
