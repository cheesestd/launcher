import { useEffect, useRef, useState } from 'react'
import { EPOCH_USER_KEY, getAccount, isEpochKind, useAccounts } from '../../state/accounts'
import { useGameNick } from '../../state/gameNick'
import { useHasEpoch } from '../../state/auth'
import { setScreen } from '../../state/ui'
import { useViewPrefs } from '../../state/viewPrefs'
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
import { loadLookSkinFast, type LookSkin } from '../../lib/lobbySkin'
import { LOOK_EVENT } from '../../lib/gameProfile'
import { keptLookSkin, keepLookSkin } from '../../lib/lookCache'
import { localCapeOf } from '../../lib/localCape'
import { detectSlimFromUrl, loadImg } from '../../lib/skinArms'
import { MANNEQUIN_URL } from '../../state/bareSkin'
import { textureSource } from '../../lib/textureSource'
import { mark3dLoaded } from '../../lib/lazy3d'
import { webviewFailure } from '../../lib/webviewHealth'
import { onRenderGate, renderLive } from '../../lib/renderGate'
import { msProfile } from '../../ipc/commands'
import { hasTauri } from '../../ipc/tauri'
import { LOBBY_EMOTES } from '../../lib/lobbyEmotes'
import { readAnimations, type AnimationClip } from '../../lib/cosmeticAnimation'
import { emoteSequence } from '../../lib/emoteSequence'
import { CosmeticEmote } from '../../lib/cosmeticEmote'
import { buildCosmetic } from '../../lib/cosmeticModel'
import { pieceCover } from '../../lib/cosmeticCover'
import { maskedSkinUrl } from '../../lib/skinMask'
import {
  loadCosmeticModel,
  loadWardrobeCatalog,
  modelBody,
  resolveItemAssets,
  resolveMaskUrls,
  type WardrobeItem,
} from '../../lib/wardrobeCatalog'
import { hasParticles, particlesOf, particlesStill } from '../../lib/cosmeticParticleData'
import { wearParticles, type ParticleShow } from '../../lib/cosmeticParticles'
import { duoPair, showPartner } from '../../lib/duoPreview'
import { withDuoClips } from '../../lib/duoModel'
import { liteOn } from '../../lib/liteMode'
import { loadWorn, saveWorn, WARDROBE_EVENT, type WornCosmetic } from '../../state/outfits'
import { emoteShowMs, showPicker } from '../../lib/lobbyShow'
import { Nametag, nametagSpot } from '../character/Nametag'
import { useT } from '../../i18n'
import { loadServerEquipped, serverCosmetics } from '../../lib/cosmeticsApi'
import type { CosmeticAnchorName, SkinAnimation, SkinViewEngine } from '../../vendor/mine3d'


type Look = LookSkin

const BOOT_LOOK: Look = { skin: MANNEQUIN_URL, slim: false, cape: null, slimKnown: true }

/** Last decoded skin picture: a new scene dresses it before the network answers. */
let lastSkin: { nick: string; key: string; src: string; picture: HTMLImageElement } | null = null
/** Engines that already wear a skin (cached or loaded). */
const dressed = new WeakSet<object>()

const PREFETCH_FRESH_MS = 15_000
const EMOTE_GAP_MS = 20_000
let prefetched: { key: string; at: number; look: Promise<Look> } | null = null

if (typeof window !== 'undefined') {
  window.addEventListener(LOOK_EVENT, () => {
    prefetched = null
  })
}

const lookAsk = (nick: string, signedIn: boolean) => nick + '|' + signedIn

type EmoteMood = 'happy' | 'sad' | 'love' | 'angry' | 'think' | 'cool' | 'wow' | 'sleepy'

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

const BUILTIN_MOOD: Record<string, EmoteMood> = {
  wave: 'happy',
  look: 'think',
  cool: 'cool',
  dance: 'happy',
  victory: 'wow',
}

const EMOTE_MOOD: Record<string, EmoteMood> = {
  MOG: 'cool',
  SHE_BUGGING: 'cool',
  KNIGHT_KITTEN: 'cool',
  RUNWAY_WALK: 'cool',
  NELUBOV: 'sad',
  TAKE_PHONE: 'cool',
  MANIAC_DANCE: 'wow',
}

function emoteMood(name: string, id?: string): EmoteMood {
  const known = id ? EMOTE_MOOD[id] : undefined
  if (known) return known
  const n = name.toLowerCase()
  if (/sad|cry|tear|груст|плач|слез|печал|рыда/.test(n)) return 'sad'
  if (/love|heart|kiss|hug|любов|серд|поцел|обним/.test(n)) return 'love'
  if (/angry|rage|mad|зл|ярост|бешен/.test(n)) return 'angry'
  if (/think|look|hmm|дума|смотр|огляд/.test(n)) return 'think'
  if (/cool|swag|крут|стил/.test(n)) return 'cool'
  if (/sleep|yawn|tired|сон|сп(ит|ать)|зев|устал/.test(n)) return 'sleepy'
  if (/wow|shock|scare|surpr|удив|испуг|шок/.test(n)) return 'wow'
  return 'happy'
}

interface EmoteModel {
  geometry: unknown
  rawAnimations: unknown
  animations: Record<string, AnimationClip>
}

const emoteModels = new Map<string, Promise<EmoteModel | null>>()

function loadEmote(file: string): Promise<EmoteModel | null> {
  const hit = emoteModels.get(file)
  if (hit) return hit
  const task = fetch('/emotes/' + file)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (!j || !j.geometry) return null
      const merged = withDuoClips({ geometry: j.geometry, animations: j.animations })
      const animations = readAnimations(merged.animations)
      return { geometry: j.geometry, rawAnimations: merged.animations, animations } satisfies EmoteModel
    })
    .catch(() => {
      emoteModels.delete(file)
      return null
    })
  emoteModels.set(file, task)
  return task
}

function loadLook(nick: string, signedIn: boolean): Promise<Look> {
  return loadLookSkinFast(nick, signedIn).then((look) => {
    if (look.slimKnown) void keepLookSkin(nick, look)
    return look
  })
}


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


export function LobbyCharacter({
  on,
  onShown,
  onHidden,
}: {
  on: boolean
  
  onShown?: () => void
  
  onHidden?: () => void
}) {
  const t = useT()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<SkinViewEngine | null>(null)
  const activeId = useAccounts((s) => s.active)
  const signedIn = useHasEpoch()
  const profileKey = useGameNick((s) => [s.skinUrl, s.capeUrl, s.model, s.skinReady ? '1' : '0'].join('|'))
  const prevProfileKey = useRef(profileKey)
  const charAnim = useViewPrefs((s) => s.charAnim)
  const msCape = useViewPrefs((s) => s.msCape)
  const [m3d, setM3d] = useState<Mine3dModule | null>(null)
  const [look, setLook] = useState<Look>(BOOT_LOOK)
  const [ready, setReady] = useState(0)
  const [glEpoch, setGlEpoch] = useState(0)
  const [visible, setVisible] = useState(false)
  const [awake, setAwake] = useState(false)
  const [wardrobeTick, setWardrobeTick] = useState(0)
  const [wardrobeSynced, setWardrobeSynced] = useState(false)
  const [lookTick, setLookTick] = useState(0)
  const [tag, setTag] = useState<{ x: number; y: number } | null>(null)
  const tagRef = useRef<{ x: number; y: number } | null>(null)
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const pressAt = useRef<{ x: number; y: number } | null>(null)
  const bodyNdc = useRef<{ minX: number; maxX: number; minY: number; maxY: number } | null>(null)
  const pausedRef = useRef(false)
  const capeSeq = useRef(0)
  const onShownRef = useRef(onShown)
  onShownRef.current = onShown
  const onHiddenRef = useRef(onHidden)
  onHiddenRef.current = onHidden
  const onRef = useRef(on)
  onRef.current = on

  const nick = (getAccount() || { nick: '' }).nick || 'MHF_Steve'
  const epochAcc = isEpochKind((getAccount() || { kind: '' }).kind)

  useEffect(() => {
    let alive = true
    const refineSlim = (real: Look) => {
      if (real.slimKnown) return
      void detectSlimFromUrl(real.skin)
        .catch(() => false)
        .then((slim) => {
          if (!alive) return
          const known: Look = { ...real, slim: real.slim || slim, slimKnown: true }
          setLook((cur) => (cur === BOOT_LOOK ? cur : cur.skin === real.skin ? { ...cur, slim: cur.slim || slim, slimKnown: true } : cur))
          void keepLookSkin(nick, known)
        })
    }
    if (!lookTick && !epochAcc) {
      void keptLookSkin(nick).then((kept) => {
        if (!alive || !kept) return
        setLook((prev) => (prev === BOOT_LOOK ? { ...kept, slimKnown: true } : prev))
      })
    }
    void takeLook(nick, signedIn)
      .then((real) => {
        if (!alive) return
        setLook(real)
        refineSlim(real)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [nick, signedIn, activeId, lookTick, epochAcc])

  useEffect(() => {
    const ping = () => {
      prefetched = null
      lastSkin = null
      setLookTick((n) => n + 1)
    }
    window.addEventListener(LOOK_EVENT, ping)
    return () => window.removeEventListener(LOOK_EVENT, ping)
  }, [])

  useEffect(() => {
    if (prevProfileKey.current === profileKey) return
    prevProfileKey.current = profileKey
    prefetched = null
    lastSkin = null
    setLookTick((n) => n + 1)
  }, [profileKey])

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
        const spot = nametagSpot(tagBox(r), w, h)
        tagRef.current = spot
        setTag(spot)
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
    // Камера смотрит с азимута (-0.58, 0.78), поэтому сцену доворачиваем
    // к ней лицом, иначе персонаж стоит вполоборота.
    engine.setStageYaw(Math.atan2(-0.58, 0.78))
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
    const key = look.skin + '|' + (look.slim ? 'slim' : 'classic')
    engine.setModelType(look.slim ? m3d.SkinModelType.Slim : m3d.SkinModelType.Classic)
    const reveal = () => {
      if (!alive) return
      fit()
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!alive) return
          setVisible(true)
          onShownRef.current?.()
        }),
      )
    }
    const kept = !dressed.has(engine) && lastSkin && lastSkin.nick === nick ? lastSkin : null
    const wearing: Promise<string | null> = kept
      ? engine.setSkin(kept.picture).then(
          () => {
            if (!alive) return null
            dressed.add(engine)
            if (kept.key === key) reveal()
            return kept.src
          },
          () => null,
        )
      : Promise.resolve(null)
    if (kept && look.skin === MANNEQUIN_URL) {
      void wearing.then((worn) => {
        if (!alive) return
        if (worn) {
          dressed.add(engine)
          reveal()
          return
        }
        void textureSource(MANNEQUIN_URL)
          .then((src) => engine.setSkin(src))
          .then(() => {
            if (!alive) return
            dressed.add(engine)
            reveal()
          })
          .catch(() => {})
      })
      return () => {
        alive = false
      }
    }
    void textureSource(look.skin)
      .catch(() => nickSkinUrl(nick))
      .then((src) => wearing.then((worn) => ({ src, worn })))
      .then(({ src, worn }) => {
        if (!alive) return
        if (worn === src) {
          dressed.add(engine)
          reveal()
          return
        }
        return loadImg(src)
          .then((picture) => engine.setSkin(picture).then(() => picture))
          .catch(() => engine.setSkin(src).then(() => null))
          .then((picture) => {
            if (!alive) return
            dressed.add(engine)
            if (picture) lastSkin = { nick, key, src, picture }
            reveal()
          })
          .catch(() => {
            if (!alive) return
            if (dressed.has(engine)) {
              reveal()
              return
            }
            return loadImg(nickSkinUrl(nick))
              .then((picture) => engine.setSkin(picture).then(() => picture))
              .then((picture) => {
                if (!alive) return
                dressed.add(engine)
                lastSkin = { nick, key, src: nickSkinUrl(nick), picture }
                reveal()
              })
              .catch(() => reveal())
          })
      })
      .catch(() => {
        if (alive) reveal()
      })
    return () => {
      alive = false
    }
  }, [look, ready, m3d, nick])

  useEffect(() => {
    const ping = () => setWardrobeTick((n) => n + 1)
    window.addEventListener(WARDROBE_EVENT, ping)
    return () => window.removeEventListener(WARDROBE_EVENT, ping)
  }, [])

  // Сервер — источник правды для надетой косметики. Старый локальный кэш
  // (например, от dev-лаунчера или снятых предметов) не должен висеть на персонаже.
  useEffect(() => {
    if (!serverCosmetics()) {
      setWardrobeSynced(true)
      return
    }
    let alive = true
    const epochUserId = localStorage.getItem(EPOCH_USER_KEY) || ''
    if (!signedIn || !epochUserId) {
      saveWorn(activeId || '', [])
      setWardrobeSynced(true)
      return
    }
    setWardrobeSynced(false)
    void loadServerEquipped(epochUserId)
      .then((players) => {
        if (!alive) return
        const list = (Object.values(players)[0] || []).map((entry) => ({
          id: entry.id,
          slot: entry.slot,
          variant: entry.variant ?? undefined,
        }))
        saveWorn(activeId || '', list)
        setWardrobeSynced(true)
      })
      .catch(() => {
        if (!alive) return
        saveWorn(activeId || '', [])
        setWardrobeSynced(true)
      })
    return () => {
      alive = false
    }
  }, [activeId, signedIn])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d || !ready || !visible) return
    let alive = true
    let token = 0
    const shows: ParticleShow[] = []
    const apply = async () => {
      const mine = ++token
      if (!serverCosmetics() || !wardrobeSynced) {
        engine.clearCosmetics()
        return
      }
      const worn = loadWorn(activeId || '')
      if (!worn.length) {
        if (!alive || mine !== token) return
        engine.clearCosmetics()
        return
      }
      const catalog = await loadWardrobeCatalog().catch(() => [] as WardrobeItem[])
      if (!alive || mine !== token) return
      const byId = new Map(catalog.map((item) => [item.id, item]))
      const resolved = worn
        .map((entry) => ({ worn: entry, item: byId.get(entry.id) }))
        .filter((entry): entry is { worn: WornCosmetic; item: WardrobeItem } => !!entry.item)
      engine.clearCosmetics()
      if (!resolved.length) return
      const attach = engine as unknown as { attachCosmetic(anchor: CosmeticAnchorName, object: unknown): void }
      const outfit = resolved.map((entry) => entry.item)
      if (look?.skin) {
        const skin = look.skin
        const slimSkin = look.slim
        void (async () => {
          const masks = await resolveMaskUrls(outfit, slimSkin)
          const url = await maskedSkinUrl(skin, masks, slimSkin)
          if (!alive || mine !== token) return
          const src = await textureSource(url).catch(() => url)
          if (!alive || mine !== token) return
          await engine.setSkin(src).catch(() => undefined)
        })()
      }
      for (const { worn: entry, item } of resolved) {
        const file = await loadCosmeticModel(item.modelFile, item.modelAsset)
        if (!alive || mine !== token) return
        const body = modelBody(file, look?.slim ?? false)
        if (!body) continue
        const { textureUrl, glowUrl } = await resolveItemAssets(item, entry.variant)
        if (!alive || mine !== token) return
        try {
          const pieces = buildCosmetic(
            body,
            textureUrl,
            item.slot,
            file?.animations,
            item.animation || undefined,
            undefined,
            pieceCover(outfit, item),
            glowUrl,
          )
          for (const piece of pieces) attach.attachCosmetic(piece.anchor as unknown as CosmeticAnchorName, piece.object)
        } catch {
                                                                           
        }
        if (hasParticles(item.slot) && item.model) {
          void particlesOf(item.model).then((raw) => {
            if (!alive || !raw) return
            const show = wearParticles(
              raw,
              body,
              textureUrl,
              item.animation || undefined,
              { still: particlesStill(liteOn()) },
              (anchor, object) => attach.attachCosmetic(anchor as unknown as CosmeticAnchorName, object),
            )
            if (show) shows.push(show)
          })
        }
      }
    }
    void apply()
    return () => {
      alive = false
      for (const show of shows) show.dispose()
      try {
        engine.clearCosmetics()
      } catch {}
    }
  }, [m3d, ready, visible, activeId, look?.skin, look?.slim, wardrobeTick, wardrobeSynced])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !ready || !visible) return
    const seq = ++capeSeq.current
    let alive = true
    const apply = async (source: string | null) => {
      if (!alive || seq !== capeSeq.current) return
      if (!source) {
        engine.clearCape()
        return
      }
      let picture: HTMLImageElement | null = null
      try {
        picture = await loadImg(source)
      } catch {
        picture = null
      }
      if (!alive || seq !== capeSeq.current) return
      if (!picture) {
        engine.clearCape()
        return
      }
      try {
        // Decoded image allows setCape to swap the texture synchronously, so a
        // slower stale request can never clear a newer cape.
        await engine.setCape(picture)
      } catch {
        if (alive && seq === capeSeq.current) engine.clearCape()
      }
    }
    const acc = getAccount()
    if (!acc || acc.kind !== 'microsoft' || !hasTauri() || !msCape) {
      void apply(look?.cape || null)
      return () => {
        alive = false
      }
    }
    const local = localCapeOf(acc.id)
    if (local?.url) {
      void apply(local.url)
      return () => {
        alive = false
      }
    }
    void msProfile(acc.id)
      .then((profile) => {
        if (!alive || seq !== capeSeq.current) return
        const cape = profile.capes?.find((item) => item.active && item.url)?.url || null
        void apply(cape)
      })
      .catch(() => {
        if (alive && seq === capeSeq.current) engine.clearCape()
      })
    return () => {
      alive = false
    }
  }, [ready, visible, activeId, nick, look, wardrobeTick, msCape])

  useEffect(() => {
    const engine = viewerRef.current
    if (!engine || !m3d) return
    const rest = () => viewerRef.current?.setAnimation(m3d.createSkinAnimation('idle'))
    rest()
    engine.setPresentationMode('full')
    if (!awake || !on || !charAnim) return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let props: ReturnType<typeof buildCosmetic> = []
    const next = showPicker(LOBBY_EMOTES, null)
    const dropProps = () => {
      const e = viewerRef.current
      void e?.setPartner(null).catch(() => undefined)
      const bag = viewerRef.current as unknown as { _cosmetics?: { object: unknown }[] } | null
      for (const piece of props) {
        piece.object.parent?.remove(piece.object)
        piece.object.traverse((node: unknown) => {
          const geometry = (node as { geometry?: { dispose(): void } }).geometry
          geometry?.dispose()
        })
      }
      if (bag && Array.isArray(bag._cosmetics)) {
        const gone = new Set<unknown>(props.map((piece) => piece.object))
        bag._cosmetics = bag._cosmetics.filter((worn) => !gone.has(worn.object))
      }
      props = []
    }
    const announce = (mood: EmoteMood) => {
      window.dispatchEvent(
        new CustomEvent('lobby-emote', {
          detail: { mood, head: tagRef.current },
        }),
      )
    }
    const builtin = () => {
      const e = viewerRef.current
      if (!e) return
      const clip = IDLE_SHOW[Math.floor(Math.random() * IDLE_SHOW.length)]
      if (!clip) return
      announce(BUILTIN_MOOD[clip.id] || 'happy')
      e.setAnimation(m3d.createSkinAnimation(clip.id))
      timer = setTimeout(toRest, clip.ms)
    }
    const toShow = async () => {
      if (!alive) return
      const e = viewerRef.current
      if (!e) return
      const item = next()
      if (!item) return builtin()
      const model = await loadEmote(item.file)
      if (!alive) return
      const chosen = model?.animations[item.animation] || null
      const pair = model ? duoPair(item.id, model.animations, chosen) : null
      const sequence = pair ? pair.sequence : model ? emoteSequence(model.animations, chosen) : null
      if (!model || !sequence) return builtin()
      announce(emoteMood(item.name, item.id))
      try {
        const playing = pair ? pair.playing : pinned(new CosmeticEmote(sequence, model.geometry))
        e.setAnimation(playing as unknown as SkinAnimation)
        if (item.texture) {
          const built = buildCosmetic(model.geometry, item.texture, 'EMOTE', model.rawAnimations, item.animation, {
            sequence,
            clock: () => playing.progress,
          })
          const attach = e as unknown as { attachCosmetic(anchor: CosmeticAnchorName, object: unknown): void }
          for (const piece of built) {
            attach.attachCosmetic(piece.anchor as unknown as CosmeticAnchorName, piece.object)
            props.push(piece)
          }
        }
        if (pair) void showPartner(e, pair, () => alive).catch(() => undefined)
      } catch {
        dropProps()
        return builtin()
      }
      timer = setTimeout(toRest, emoteShowMs(sequence.intro?.length ?? 0, sequence.main.length))
    }
    const toRest = () => {
      dropProps()
      rest()
      if (!alive) return
      timer = setTimeout(toShow, EMOTE_GAP_MS)
    }
    timer = setTimeout(toShow, between(1200, 2500))
    return () => {
      alive = false
      clearTimeout(timer)
      dropProps()
    }
  }, [m3d, ready, awake, on, charAnim])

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
