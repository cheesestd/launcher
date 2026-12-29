import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { SkinStage3D, type StageCosmetic } from '../components/character/SkinStage3D'
import { FeedSection } from '../components/character/FeedSection'
import { ItemGrid, ItemTile } from '../components/character/ItemTile'
import { Outfits } from '../components/character/Outfits'
import { FittingBar, type FitPiece } from '../components/character/FittingBar'
import { WearShot } from '../components/character/WearShot'
import { SectionBar, type Section } from '../components/character/Sections'
import { SkinBody } from '../components/SkinBody'
import { PixelField } from '../components/lobby/PixelField'
import { hasTauri } from '../ipc/tauri'
import {
  deleteTexture,
  listTextures,
  mcTextures,
  msProfile,
  msSetCape,
  msUploadSkin,
  pickTexture,
  saveTexture,
  setLocalSkin,
  setTextureSlim,
  type MsCape,
  type TextureEntry,
} from '../ipc/commands'
import { hasEpochAccount } from '../lib/api'
import {
  ensureCosmeticToken,
  loadServerEquipped,
  loadServerOwned,
  saveServerWardrobe,
  serverCosmetics,
} from '../lib/cosmeticsApi'
import { CAPE_PRESETS, OPEN_CAPE_IDS, type CapePreset } from '../lib/capePresets'
import { localCapeOf, setLocalCape, type LocalCape } from '../lib/localCape'
import { applyAccountCape, applyWardrobeItem, addToWardrobe, bumpLook, gameProfile, loadAccountCapes, loadWardrobe, rememberTexture, removeWardrobeItem, skinTarget, uploadCape, uploadTexture, type AccountCape, type AppliedTexture, type WardrobeItem as StoredSkin } from '../lib/gameProfile'
import { syncLocalLook, toPngBase64 } from '../lib/localLook'
import { nickSkinUrl } from '../lib/characterStage'
import { detectSlimFromUrl, loadImg } from '../lib/skinArms'
import { loadLookSkin } from '../lib/lobbySkin'
import {
  chipHas,
  itemGlow,
  itemGlowAsset,
  itemPreview,
  itemTexture,
  itemTextureAsset,
  loadWardrobeCatalog,
  resolveMaskUrls,
  wardrobeSections,
  type WardrobeItem,
} from '../lib/wardrobeCatalog'
import { pieceCover } from '../lib/cosmeticCover'
import { defaultVariant } from '../lib/cosmeticVariants'
import {
  addOutfit,
  loadOutfits,
  loadWorn,
  OUTFITS_LIMIT,
  removeOutfit,
  renameOutfit,
  sameLook,
  saveOutfits,
  saveWorn,
  type Outfit,
  type WornCosmetic,
} from '../state/outfits'
import { starredFirst, starredIds, toggleStar } from '../state/cosmeticStars'
import { showToast } from '../state/ui'
import { useT } from '../i18n'
import { EPOCH_USER_KEY, getAccount, isEpochKind, useAccounts } from '../state/accounts'
import { SKINS_TAKE_OFF_EVENT, SKINS_UPLOAD_EVENT, useTopBar } from '../state/topbar'
import { UNLOAD_EVENT } from '../lib/window'
import '../styles/pixel/character.css'

interface StageSkin {
  skin: string
  slim: boolean
}

type SkinArms = 'classic' | 'slim'
type FeedSort = 'popular' | 'new'
type SkinChip = 'all' | 'accounts' | 'mine' | 'wardrobe'

const FIRST_PAGE = 24
const PAGE = 24
const CAPE_CELLS = 16
const snapCapePx = (px: number) => Math.max(1, Math.round(px / CAPE_CELLS)) * CAPE_CELLS

const SKIN_UNDO_MS = 7000
const pendingSkinDeletes = new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>()
let skinDeletesOnUnload = false
function laterSkinDelete(key: string, run: () => void): () => void {
  if (!skinDeletesOnUnload) {
    skinDeletesOnUnload = true
    window.addEventListener(UNLOAD_EVENT, () => {
      for (const [k, pending] of pendingSkinDeletes) {
        clearTimeout(pending.timer)
        pendingSkinDeletes.delete(k)
        pending.run()
      }
    })
  }
  const was = pendingSkinDeletes.get(key)
  if (was) clearTimeout(was.timer)
  const timer = setTimeout(() => {
    pendingSkinDeletes.delete(key)
    run()
  }, SKIN_UNDO_MS)
  pendingSkinDeletes.set(key, { timer, run })
  return () => {
    if (pendingSkinDeletes.get(key)?.timer !== timer) return
    clearTimeout(timer)
    pendingSkinDeletes.delete(key)
  }
}

async function pngSha256(url: string): Promise<string> {
  const b64 = await toPngBase64(url)
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  if (!globalThis.crypto?.subtle) return ''
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Cape back face: UV (1,1) sized 10x16 on the standard 64x32 cape texture.
function CapePreview({ url, h: askedH = 64 }: { url: string; h?: number }) {
  const h = snapCapePx(askedH)
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const [imageScale, setImageScale] = useState(1)
  useEffect(() => {
    let alive = true
    setFailed(false)
    setImageScale(1)
    void loadImg(url)
      .then((img) => {
        const cv = ref.current
        if (!alive || !cv) return
        const ctx = cv.getContext('2d')
        if (!ctx) return
        const scaleX = img.width / 64
        const scaleY = img.height / 32
        const scale = Math.max(1, Math.min(scaleX, scaleY))
        const width = Math.max(1, Math.round(10 * scaleX))
        const height = Math.max(1, Math.round(16 * scaleY))
        cv.width = width
        cv.height = height
        ctx.imageSmoothingEnabled = scale <= 1
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(img, scaleX, scaleY, 10 * scaleX, 16 * scaleY, 0, 0, width, height)
        setImageScale(scale)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [url])
  if (failed)
    return (
      <span
        style={{
          width: (h * 10) / 16 + 'px',
          height: h + 'px',
          borderRadius: '4px',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--m-inset)',
          color: 'var(--m-fg-faint)',
        }}
      >
        <Icon id="i-image" />
      </span>
    )
  return (
    <canvas
      ref={ref}
      style={{
        width: (h * 10) / 16 + 'px',
        height: h + 'px',
        imageRendering: imageScale > 1 ? 'auto' : 'pixelated',
        display: 'block',
        borderRadius: '4px',
      }}
    />
  )
}

function LoadMore({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const more = useRef(onMore)
  more.current = onMore
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const box = el.closest('.ch-panel') as HTMLElement | null
    const root = box && /(auto|scroll)/.test(getComputedStyle(box).overflowY) ? box : null
    const cut = Math.ceil((root ? root.clientHeight : window.innerHeight) / 2)
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) more.current()
      },
      { root, rootMargin: '-' + cut + 'px 0px 600px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return <div ref={ref} className="ch-tail" aria-hidden="true" />
}

function cosmeticSign(slot: string): string {
  if (slot === 'EMOTE') return 'i-smile'
  if (slot === 'EFFECT') return 'i-zap'
  if (slot === 'PET') return 'i-paw'
  if (slot === 'HAT' || slot === 'HEAD' || slot === 'EARS') return 'i-hat'
  if (slot === 'WINGS' || slot === 'BACK' || slot === 'CAPE') return 'i-wings'
  return 'i-shirt'
}

function CosmeticArt({ item, variant, className }: { item: WardrobeItem; variant?: string | null; className?: string }) {
  const src = itemPreview(item, variant)
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  if (!src || failed) {
    return (
      <span className="cosmetic-sign">
        <Icon id={cosmeticSign(item.slot)} />
      </span>
    )
  }
  return (
    <img
      className={className}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{ maxWidth: '100%', maxHeight: '100%', imageRendering: 'pixelated' }}
    />
  )
}

const OUTFIT_YAW = [-0.9, 0.7, -0.35, 1.0, -0.6, 0.35]
const OUTFIT_TONE = [
  'var(--m-rarity-rare)',
  'var(--m-rarity-epic)',
  'var(--m-rarity-legendary)',
  'var(--m-accent)',
  'var(--m-rarity-mythic)',
  'var(--m-rarity-uncommon)',
]

export function Skins({ on }: { on: boolean }) {
  const t = useT()
  const { list, active } = useAccounts()
  const acc = getAccount()
  const accountId = active || acc?.id || 'guest'
  const epochUserId = localStorage.getItem(EPOCH_USER_KEY) || ''
  const [stage, setStage] = useState<StageSkin | null>(null)
  const [picked, setPicked] = useState<string>('')
  const [query, setQuery] = useState('')
  const [skinChip, setSkinChip] = useState<SkinChip>('all')
  const [cosmeticQuery, setCosmeticQuery] = useState('')
  const [feedSort, setFeedSort] = useState<FeedSort>('popular')
  const [section, setSection] = useState('looks')
  const [chipBy, setChipBy] = useState<Record<string, string>>({})
  const [shownBy, setShownBy] = useState<Record<string, number>>({})
  const [stars, setStars] = useState<string[]>(() => starredIds())
  const [mySkins, setMySkins] = useState<TextureEntry[]>([])
  const [wardrobe, setWardrobe] = useState<StoredSkin[]>([])
  const [accountTex, setAccountTex] = useState<Record<string, { skin: string; slim?: boolean; cape?: string | null }>>({})
  const [msCapes, setMsCapes] = useState<MsCape[]>([])
  const [msLocalCape, setMsLocalCape] = useState<LocalCape | null>(null)
  const [accountCapes, setAccountCapes] = useState<AccountCape[]>([])
  const [accountCapesLoaded, setAccountCapesLoaded] = useState(false)
  const [capeBusy, setCapeBusy] = useState<string | null>(null)
  const [capeHashes, setCapeHashes] = useState<Record<string, string>>({})
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadArms, setUploadArms] = useState<SkinArms | null>(null)
  const [catalog, setCatalog] = useState<WardrobeItem[]>([])
  const [catalogFailed, setCatalogFailed] = useState(false)
  const [worn, setWorn] = useState<WornCosmetic[]>(() => loadWorn(accountId))
  const [owned, setOwned] = useState<Set<string>>(() => new Set())
  const [fitting, setFitting] = useState<WornCosmetic[]>([])
  const [outfits, setOutfits] = useState<Outfit[]>(() => loadOutfits(accountId))
  const [outfitBusy, setOutfitBusy] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const pickSkinRef = useRef<() => void>(() => {})
  const takeOffAllRef = useRef<() => void>(() => {})
  const spyQuiet = useRef(0)

  useEffect(() => {
    const up = () => pickSkinRef.current()
    const off = () => takeOffAllRef.current()
    window.addEventListener(SKINS_UPLOAD_EVENT, up)
    window.addEventListener(SKINS_TAKE_OFF_EVENT, off)
    return () => {
      window.removeEventListener(SKINS_UPLOAD_EVENT, up)
      window.removeEventListener(SKINS_TAKE_OFF_EVENT, off)
      useTopBar.getState().setSkinsWorn(false)
    }
  }, [])

  useEffect(() => {
    void listTextures('skins')
      .then(setMySkins)
      .catch(() => undefined)
    void loadWardrobe()
      .then((w) => setWardrobe(w.items.filter((i) => i.kind === 'skin')))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let alive = true
    void loadWardrobeCatalog()
      .then((items) => {
        if (alive) setCatalog(items)
      })
      .catch(() => {
        if (alive) setCatalogFailed(true)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const nextOutfits = loadOutfits(accountId)
    setOutfits(nextOutfits)
    saveOutfits(accountId, nextOutfits)
    if (!serverCosmetics()) {
      const nextWorn = loadWorn(accountId)
      setWorn(nextWorn)
      saveWorn(accountId, nextWorn)
      setOwned(new Set())
      return
    }
    setWorn([])
    saveWorn(accountId, [])
    setOwned(new Set())
    if (!hasEpochAccount()) return

    void ensureCosmeticToken()
    if (!epochUserId) return

    let alive = true
    void loadServerOwned()
      .then((answer) => {
        if (!alive) return
        const restricted = new Set(Object.keys(answer.variants || {}))
        const flags = new Set<string>()
        for (const id of answer.items || []) {
          if (!restricted.has(id)) {
            flags.add(id)
            continue
          }
          for (const variant of answer.variants?.[id] || []) flags.add(id + '~' + variant)
        }
        setOwned(flags)
      })
      .catch(() => {
        if (alive) setOwned(new Set())
      })
    void loadServerEquipped(epochUserId)
      .then((players) => {
        if (!alive) return
        const list = (Object.values(players)[0] || []).map((entry) => ({
          id: entry.id,
          slot: entry.slot,
          variant: entry.variant ?? undefined,
        }))
        setWorn(list)
        saveWorn(accountId, list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [accountId, epochUserId])

  useEffect(() => {
    return () => {
      void import('../lib/itemShot')
        .then((module) => module.releaseItemShotEngine())
        .catch(() => undefined)
    }
  }, [])

  const accountsKey = list.map((a) => [a.id, a.kind, a.uuid || '', a.nick].join(':')).join('|')
  useEffect(() => {
    if (!hasTauri()) return
    let alive = true
    const current = useAccounts.getState().list
    const epoch = hasEpochAccount() ? gameProfile().catch(() => null) : Promise.resolve(null)
    for (const a of current) {
      if (a.kind === 'microsoft') {
        void mcTextures(a.uuid || a.nick)
          .then((tex) => {
            if (!alive || !tex.skin) return
            setAccountTex((now) => ({
              ...now,
              [a.id]: { skin: tex.skin as string, slim: !!tex.slim, cape: tex.cape ?? null },
            }))
          })
          .catch(() => undefined)
      } else if (a.kind === 'epoch' || a.kind === 'tg') {
        void epoch.then((profile) => {
          if (!alive || !profile?.skinUrl) return
          setAccountTex((now) => ({
            ...now,
            [a.id]: { skin: profile.skinUrl as string, slim: profile.model === 'slim', cape: profile.capeUrl ?? null },
          }))
        })
      }
    }
    return () => {
      alive = false
    }
  }, [accountsKey])

  useEffect(() => {
    let alive = true
    void Promise.all(
      CAPE_PRESETS.map(async (preset) => {
        try {
          return [preset.id, await pngSha256(preset.url)] as const
        } catch {
          return [preset.id, ''] as const
        }
      }),
    ).then((pairs) => {
      if (!alive) return
      setCapeHashes(Object.fromEntries(pairs.filter(([, hash]) => !!hash)))
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const a = getAccount()
    if (!hasTauri() || !a || a.kind !== 'microsoft') {
      setMsCapes([])
      return
    }
    let alive = true
    void msProfile(a.id)
      .then((profile) => {
        if (alive) setMsCapes(profile.capes || [])
      })
      .catch(() => {
        if (alive) setMsCapes([])
      })
    return () => {
      alive = false
    }
  }, [acc?.id, acc?.kind, active])

  useEffect(() => {
    const a = getAccount()
    setMsLocalCape(a && a.kind === 'microsoft' ? localCapeOf(a.id) : null)
  }, [acc?.id, acc?.kind, active])

  const capeFeedActive = section === 'cape'
  useEffect(() => {
    if (!hasEpochAccount() || !epochUserId) {
      setAccountCapes([])
      setAccountCapesLoaded(false)
      return
    }
    let alive = true
    setAccountCapesLoaded(false)
    void loadAccountCapes()
      .then((answer) => {
        if (!alive) return
        setAccountCapes(answer.items || [])
        setAccountCapesLoaded(true)
      })
      .catch(() => {
        if (!alive) return
        setAccountCapes([])
        setAccountCapesLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [accountId, epochUserId, on, capeFeedActive])

  useEffect(() => {
    const a = getAccount()
    if (!accountCapesLoaded || !a || a.kind !== 'microsoft' || !msLocalCape) return
    if (!/\/launcher\/capes\//i.test(msLocalCape.url)) return
    if (accountCapes.some((cape) => cape.url === msLocalCape.url)) return
    setLocalCape(a.id, null)
    setMsLocalCape(null)
    setAccountTex((now) => ({
      ...now,
      [a.id]: {
        skin: now[a.id]?.skin || stage?.skin || nickSkinUrl(a.nick),
        slim: now[a.id]?.slim ?? stage?.slim,
        cape: null,
      },
    }))
  }, [accountCapes, accountCapesLoaded, msLocalCape, acc?.id, acc?.kind])

  useEffect(() => {
    const tex = acc ? accountTex[acc.id] : null
    if (!tex?.skin || picked !== 'acc:' + acc?.id) return
    setStage((prev) => (prev?.skin === tex.skin ? prev : { skin: tex.skin, slim: !!tex.slim }))
  }, [accountTex, acc?.id, picked])

  useEffect(() => {
    if (!acc?.nick) {
      setStage({ skin: nickSkinUrl('MHF_Steve'), slim: false })
      return
    }
    let alive = true
    void loadLookSkin(acc.nick, hasEpochAccount())
      .then((look) => {
        if (!alive) return
        setStage({ skin: look.skin, slim: look.slim })
        setPicked('acc:' + acc.id)
      })
      .catch(() => {
        if (!alive) return
        setStage({ skin: nickSkinUrl(acc.nick), slim: false })
        setPicked('acc:' + acc.id)
      })
    return () => {
      alive = false
    }
  }, [acc?.id, acc?.nick])

  const isOwned = (item: WardrobeItem, variant?: string | null): boolean => {
    if (!serverCosmetics()) return true
    if (item.access === 'FREE') return true
    if (!variant) {
      if (owned.has(item.id)) return true
      const prefix = item.id + '~'
      for (const code of owned) {
        if (code.startsWith(prefix)) return true
      }
      return false
    }
    return owned.has(item.id) || owned.has(item.id + '~' + variant)
  }

  const keepWorn = (next: WornCosmetic[]) => {
    setWorn(next)
    saveWorn(accountId, next)
    if (!serverCosmetics() || !hasEpochAccount()) return
    void saveServerWardrobe(
      next.map((entry) => ({ id: entry.id, slot: entry.slot, variant: entry.variant ?? null })),
    )
      .then((answer) => {
        if (!answer.ok) showToast(t('Не всё надето: часть вещей не открыта'), 'error')
      })
      .catch(() => showToast(t('Не удалось сохранить гардероб'), 'error'))
  }

  const keepOutfits = (next: Outfit[]) => {
    setOutfits(next)
    saveOutfits(accountId, next)
  }

  const byId = useMemo(() => new Map(catalog.map((item) => [item.id, item])), [catalog])
  const wornItems = useMemo(
    () =>
      worn
        .map((entry) => ({ worn: entry, item: byId.get(entry.id) }))
        .filter((entry): entry is { worn: WornCosmetic; item: WardrobeItem } => !!entry.item && !entry.item.development),
    [worn, byId],
  )
  const fittingItems = useMemo(
    () =>
      fitting
        .map((entry) => ({ worn: entry, item: byId.get(entry.id) }))
        .filter((entry): entry is { worn: WornCosmetic; item: WardrobeItem } => !!entry.item && !entry.item.development),
    [fitting, byId],
  )
  const previewItems = useMemo(
    () => [
      ...wornItems.filter(({ worn: entry }) => !fittingItems.some(({ worn: fit }) => fit.slot === entry.slot)),
      ...fittingItems,
    ],
    [wornItems, fittingItems],
  )
  const [skinMasks, setSkinMasks] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    void resolveMaskUrls(
      previewItems.map(({ item }) => item),
      stage?.slim ?? false,
    ).then((urls) => {
      if (alive) setSkinMasks(urls)
    })
    return () => {
      alive = false
    }
  }, [previewItems, stage?.slim])
  const stageCosmetics = useMemo<StageCosmetic[]>(
    () =>
      previewItems.map(({ worn: entry, item }) => ({
        key: item.id,
        slot: item.slot,
        model: item.model,
        modelFile: item.modelFile,
        modelAsset: item.modelAsset,
        textureUrl: itemTexture(item, entry.variant),
        textureAsset: itemTextureAsset(item, entry.variant),
        glowUrl: itemGlow(item, entry.variant),
        glowAsset: itemGlowAsset(item, entry.variant),
        animation: item.animation,
        cover: pieceCover(
          previewItems.map(({ item: other }) => other),
          item,
        ),
      })),
    [previewItems],
  )

  const applySkin = (skin: string, slim: boolean, name: string): Promise<AppliedTexture | null> =>
    toPngBase64(skin).then(async (png) => {
      if (hasTauri()) {
        const localCapePng = msLocalCape?.url ? await toPngBase64(msLocalCape.url).catch(() => '') : ''
        await setLocalSkin(png, localCapePng, slim).catch(() => undefined)
      }
      const target = skinTarget()
      const current = getAccount()
      const epochTarget = hasEpochAccount() && target !== 'license'
      const msTarget = hasTauri() && current?.kind === 'microsoft' && target !== 'epoch'
      let applied: AppliedTexture | null = null
      let uploadedSkin: string | null = null
      let done = 0
      let lastError: unknown = null
      if (epochTarget) {
        try {
          applied = await uploadTexture('skin', png, slim, name)
          done++
        } catch (error) {
          lastError = error
        }
      }
      if (msTarget && current) {
        try {
          const uploaded = await msUploadSkin(current.id, png, slim)
          done++
          uploadedSkin = uploaded?.skin || 'data:image/png;base64,' + png
          if (!applied) {
            applied = rememberTexture({
              skinUrl: uploadedSkin,
              capeUrl: null,
              model: slim ? 'slim' : 'classic',
            })
          }
        } catch (error) {
          lastError = error
        }
      }
      if ((epochTarget || msTarget) && done === 0) throw lastError
      if (current) {
        const nextSkin = applied?.skinUrl || uploadedSkin
        if (nextSkin) {
          setAccountTex((now) => ({
            ...now,
            [current.id]: { skin: nextSkin, slim, cape: now[current.id]?.cape ?? null },
          }))
        }
      }
      return applied
    })

  const wear = (skin: string, slim: boolean, name: string) => {
    setStage({ skin, slim })
    void applySkin(skin, slim, name)
      .then((applied) => {
        if (applied?.skinUrl) setStage({ skin: applied.skinUrl, slim })
        showToast(t('Скин «{name}» надет', { name }))
      })
      .catch(() => showToast(t('Не удалось надеть скин'), 'error'))
  }

  const rememberCapeLook = (capeUrl: string | null) => {
    if (stage?.skin) {
      rememberTexture({ skinUrl: stage.skin, capeUrl, model: stage.slim ? 'slim' : 'classic' })
    } else {
      bumpLook(true)
    }
  }

  const applyMsCape = async (cape: MsCape | null) => {
    const account = getAccount()
    if (!account || account.kind !== 'microsoft' || !hasTauri() || capeBusy) return
    setCapeBusy(cape?.id || 'none')
    try {
      await msSetCape(account.id, cape?.id || '')
      setLocalCape(account.id, null)
      setMsLocalCape(null)
      const profile = await msProfile(account.id).catch(() => null)
      const next = profile?.capes || msCapes.map((item) => ({ ...item, active: !!cape && item.id === cape.id }))
      setMsCapes(next)
      const activeUrl = next.find((item) => item.active)?.url || null
      setAccountTex((now) => ({
        ...now,
        [account.id]: {
          skin: now[account.id]?.skin || stage?.skin || nickSkinUrl(account.nick),
          slim: now[account.id]?.slim ?? stage?.slim,
          cape: activeUrl,
        },
      }))
      rememberCapeLook(activeUrl)
      if (stage?.skin) void syncLocalLook(stage.skin, activeUrl, stage.slim).catch(() => undefined)
      showToast(cape ? t('Плащ «{name}» надет', { name: cape.alias || t('Плащ') }) : t('Плащ снят'))
    } catch (error) {
      showToast(t('Не удалось сменить: {error}', { error: String(error) }), 'error')
    } finally {
      setCapeBusy(null)
    }
  }

  const applyMsLocalCape = async (preset: CapePreset) => {
    const account = getAccount()
    if (!account || account.kind !== 'microsoft' || !hasTauri() || capeBusy) return
    if (!OPEN_CAPE_IDS.has(preset.id)) return
    setCapeBusy(preset.id)
    try {
      const next: LocalCape = { url: preset.url, name: t(preset.name) }
      setLocalCape(account.id, next)
      setMsLocalCape(next)
      setAccountTex((now) => ({
        ...now,
        [account.id]: {
          skin: now[account.id]?.skin || stage?.skin || nickSkinUrl(account.nick),
          slim: now[account.id]?.slim ?? stage?.slim ?? false,
          cape: preset.url,
        },
      }))
      rememberCapeLook(preset.url)
      if (stage?.skin) void syncLocalLook(stage.skin, preset.url, stage.slim).catch(() => undefined)
      showToast(t('Плащ «{name}» надет', { name: t(preset.name) }))
    } finally {
      setCapeBusy(null)
    }
  }

  const setGrantedActive = (activeId: string | null) => {
    setAccountCapes((now) => now.map((cape) => ({ ...cape, active: cape.id === activeId })))
  }

  const applyMsGrantedCape = async (cape: AccountCape) => {
    const account = getAccount()
    if (!account || account.kind !== 'microsoft' || !hasTauri() || capeBusy) return
    setCapeBusy(cape.id)
    try {
      const next: LocalCape = { url: cape.url, name: cape.name }
      setLocalCape(account.id, next)
      setMsLocalCape(next)
      setAccountTex((now) => ({
        ...now,
        [account.id]: {
          skin: now[account.id]?.skin || stage?.skin || nickSkinUrl(account.nick),
          slim: now[account.id]?.slim ?? stage?.slim ?? false,
          cape: cape.url,
        },
      }))
      rememberCapeLook(cape.url)
      if (stage?.skin) void syncLocalLook(stage.skin, cape.url, stage.slim).catch(() => undefined)
      try {
        await applyAccountCape(cape.id)
        setGrantedActive(cape.id)
      } catch (error) {
        showToast(t('Не удалось сменить: {error}', { error: String(error) }), 'error')
        return
      }
      showToast(t('Плащ «{name}» надет', { name: cape.name }))
    } finally {
      setCapeBusy(null)
    }
  }

  const saveEpochCape = async (id: string, name: string, data: string | null) => {
    const account = getAccount()
    if (!account || !isEpochKind(account.kind) || !hasEpochAccount() || capeBusy) return
    setCapeBusy(id)
    try {
      const applied = await uploadCape(data)
      setGrantedActive(null)
      setAccountTex((now) => ({
        ...now,
        [account.id]: {
          skin: now[account.id]?.skin || applied.skinUrl || stage?.skin || nickSkinUrl(account.nick),
          slim: now[account.id]?.slim ?? stage?.slim,
          cape: applied.capeUrl,
        },
      }))
      showToast(data ? t('Плащ «{name}» надет', { name }) : t('Плащ снят'))
    } catch (error) {
      showToast(t('Не удалось сменить: {error}', { error: String(error) }), 'error')
    } finally {
      setCapeBusy(null)
    }
  }

  const applyGrantedCape = async (cape: AccountCape) => {
    const account = getAccount()
    if (!account || !isEpochKind(account.kind) || !hasEpochAccount() || capeBusy) return
    setCapeBusy(cape.id)
    try {
      const applied = await applyAccountCape(cape.id)
      setGrantedActive(cape.id)
      setAccountTex((now) => ({
        ...now,
        [account.id]: {
          skin: now[account.id]?.skin || applied.skinUrl || stage?.skin || nickSkinUrl(account.nick),
          slim: now[account.id]?.slim ?? stage?.slim,
          cape: applied.capeUrl,
        },
      }))
      showToast(t('Плащ «{name}» надет', { name: cape.name }))
    } catch (error) {
      showToast(t('Не удалось сменить: {error}', { error: String(error) }), 'error')
    } finally {
      setCapeBusy(null)
    }
  }

  const applyEpochCape = async (preset: CapePreset | null) => {
    if (!preset) return saveEpochCape('none', '', null)
    let data: string
    try {
      data = await toPngBase64(preset.url)
    } catch (error) {
      showToast(t('Не удалось сменить: {error}', { error: String(error) }), 'error')
      return
    }
    await saveEpochCape(preset.id, t(preset.name), data)
  }

  const chooseAccount = (id: string, nick: string) => {
    const tex = accountTex[id]
    if (id === acc?.id) {
      setPicked('acc:' + id)
      if (tex?.skin) {
        setStage({ skin: tex.skin, slim: !!tex.slim })
        return
      }
      void loadLookSkin(nick, hasEpochAccount())
        .then((look) => setStage({ skin: look.skin, slim: look.slim }))
        .catch(() => setStage({ skin: nickSkinUrl(nick), slim: false }))
      return
    }
    const skin = tex?.skin || nickSkinUrl(nick)
    setPicked('acc:' + id)
    setStage({ skin, slim: tex?.slim ?? false })
    if (tex?.slim !== undefined) {
      wear(skin, tex.slim, nick)
      return
    }
    void detectSlimFromUrl(skin)
      .then((slim) => {
        setStage((now) => (now && now.skin === skin ? { skin, slim } : now))
        wear(skin, slim, nick)
      })
      .catch(() => undefined)
  }

  const chooseMy = (entry: TextureEntry) => {
    setPicked('my:' + entry.file)
    wear(entry.data, entry.slim, entry.name)
  }

  const chooseWardrobe = (item: StoredSkin) => {
    setPicked('w:' + item.id)
    setStage({ skin: item.url, slim: item.model === 'slim' })
    if (!hasEpochAccount()) return
    void applyWardrobeItem(item.id)
      .then(() => showToast(t('Скин «{name}» надет', { name: item.name })))
      .catch(() => showToast(t('Не удалось надеть скин'), 'error'))
  }

  const accept = async (name: string, data: string, model: SkinArms | null) => {
    if (!data.startsWith('data:image/png')) {
      showToast(t('Нужен PNG-скин'), 'error')
      return
    }
    let slim = model === 'slim'
    if (!model) {
      try {
        slim = await detectSlimFromUrl(data)
      } catch {}
    }
    if (hasTauri()) {
      try {
        let next = await saveTexture('skins', name, data, slim)
        if (model && next[0]) next = await setTextureSlim('skins', next[0].file, slim, true)
        setMySkins(next)
        if (hasEpochAccount()) {
          await addToWardrobe({ kind: 'skin', name, pngBase64: await toPngBase64(data), slim }).catch(() => undefined)
          void loadWardrobe()
            .then((w) => setWardrobe(w.items.filter((i) => i.kind === 'skin')))
            .catch(() => undefined)
        }
        const entry = next.find((x) => x.name === name) || next[0]
        if (entry) chooseMy(entry)
      } catch {
        showToast(t('Скин не сохранился'), 'error')
      }
    } else {
      const entry: TextureEntry = { file: 'local:' + name, name, data, slim, slimManual: !!model }
      setMySkins((now) => [entry, ...now])
      chooseMy(entry)
    }
  }

  const upload = (file: File, model: SkinArms | null) => {
    if (!/\.png$/i.test(file.name)) {
      showToast(t('Нужен PNG-скин'), 'error')
      return
    }
    setUploadOpen(false)
    setUploadArms(null)
    const reader = new FileReader()
    reader.onload = () => {
      void accept(file.name.replace(/\.png$/i, ''), String(reader.result || ''), model)
    }
    reader.readAsDataURL(file)
  }

  const openPicker = () => {
    const arms = uploadArms
    if (!hasTauri()) {
      fileRef.current?.click()
      return
    }
    void pickTexture()
      .then((picked) => {
        if (!picked) return
        setUploadOpen(false)
        setUploadArms(null)
        void accept(picked.name.replace(/\.png$/i, ''), picked.data, arms)
      })
      .catch(() => showToast(t('Не удалось загрузить скин'), 'error'))
  }
  pickSkinRef.current = openPicker

  const resetSkinPreview = () => {
    const current = getAccount()
    if (!current?.nick) {
      setPicked('')
      setStage({ skin: nickSkinUrl('MHF_Steve'), slim: false })
      return
    }
    setPicked('acc:' + current.id)
    void loadLookSkin(current.nick, hasEpochAccount())
      .then((look) => setStage({ skin: look.skin, slim: look.slim }))
      .catch(() => setStage({ skin: nickSkinUrl(current.nick), slim: false }))
  }

  const removeWardrobeSkin = (item: StoredSkin) => {
    const at = wardrobe.findIndex((entry) => entry.id === item.id)
    if (at < 0) return
    const wasPicked = picked === 'w:' + item.id
    setWardrobe((now) => now.filter((entry) => entry.id !== item.id))
    if (wasPicked) resetSkinPreview()
    const undo = laterSkinDelete('w:' + item.id, () => {
      void removeWardrobeItem(item.id).catch((error) => {
        showToast(t('Скин не удалился'), 'error')
        void loadWardrobe()
          .then((w) => setWardrobe(w.items.filter((i) => i.kind === 'skin')))
          .catch(() => undefined)
        console.warn('[skins] wardrobe delete', error)
      })
    })
    showToast(t('Скин «{name}» удалён', { name: item.name }), undefined, undefined, {
      label: t('Отменить'),
      run: () => {
        undo()
        setWardrobe((now) => (now.some((entry) => entry.id === item.id) ? now : [...now.slice(0, at), item, ...now.slice(at)]))
      },
    })
  }

  const removeMySkin = (target: TextureEntry) => {
    const at = mySkins.findIndex((entry) => entry.file === target.file)
    if (at < 0) return
    const wasPicked = picked === 'my:' + target.file
    setMySkins((now) => now.filter((entry) => entry.file !== target.file))
    if (wasPicked) resetSkinPreview()
    const undo = laterSkinDelete('m:' + target.file, () => {
      if (!hasTauri()) return
      void deleteTexture('skins', target.file)
        .then(setMySkins)
        .catch((error) => showToast(t('Не удалось удалить: {error}', { error: String(error) }), 'error'))
    })
    showToast(t('Скин «{name}» удалён', { name: target.name }), undefined, undefined, {
      label: t('Отменить'),
      run: () => {
        undo()
        setMySkins((now) => (now.some((entry) => entry.file === target.file) ? now : [...now.slice(0, at), target, ...now.slice(at)]))
      },
    })
  }

  const toggleCosmetic = (item: WardrobeItem) => {
    if (item.slot === 'CAPE') return
    if (item.development) {
      showToast(t('В разработке...'))
      return
    }
    const defaultTone = item.variants.length
      ? item.variants.find((tone) => isOwned(item, tone.name)) || defaultVariant(item.variants)
      : null
    const wornEntry = worn.find((entry) => entry.id === item.id)
    if (wornEntry) {
      keepWorn(worn.filter((entry) => entry !== wornEntry))
      showToast(t('Снято'))
      return
    }
    const locked = !isOwned(item, defaultTone?.name)
    if (locked || fitting.some((entry) => entry.id === item.id)) {
      if (locked && !fitting.some((entry) => entry.id === item.id)) showToast(t('Предпросмотр: вещь недоступна'))
      setFitting((now) =>
        now.some((entry) => entry.id === item.id)
          ? now.filter((entry) => entry.id !== item.id)
          : [...now.filter((entry) => entry.slot !== item.slot), { id: item.id, slot: item.slot, variant: defaultTone?.name }],
      )
      return
    }
    if (item.variants.length > 1) {
      setFitting((now) => [
        ...now.filter((entry) => entry.slot !== item.slot),
        { id: item.id, slot: item.slot, variant: defaultTone?.name },
      ])
      return
    }
    keepWorn([
      ...worn.filter((entry) => entry.slot !== item.slot && entry.id !== item.id),
      { id: item.id, slot: item.slot, variant: defaultTone?.name },
    ])
    setFitting((now) => now.filter((entry) => entry.slot !== item.slot))
    showToast(t('Надето'))
  }

  const takeOff = (slots: string[]) => {
    const drop = new Set(slots)
    const hadWorn = worn.some((entry) => drop.has(entry.slot))
    if (hadWorn) {
      keepWorn(worn.filter((entry) => !drop.has(entry.slot)))
      showToast(t('Снято'))
    }
    setFitting((now) => now.filter((entry) => !drop.has(entry.slot)))
  }

  const wearFitting = () => {
    if (!fittingItems.length) return
    const ready = fittingItems.filter(({ worn: entry, item }) => isOwned(item, entry.variant))
    if (!ready.length) {
      showToast(t('Ни одна вещь не открыта'), 'error')
      return
    }
    const next = [
      ...worn.filter((entry) => !ready.some(({ worn: fit }) => fit.slot === entry.slot)),
      ...ready.map(({ worn: entry }) => entry),
    ]
    keepWorn(next)
    setFitting([])
    showToast(t('Надето'))
  }

  const toneOf = (id: string, tone: string) => {
    setFitting((now) => now.map((entry) => (entry.id === id ? { ...entry, variant: tone } : entry)))
  }

  const currentLook = (): Outfit | null => {
    if (!stage) return null
    return {
      id: '',
      name: '',
      skin: { url: stage.skin, slim: stage.slim },
      cosmetics: wornItems.map(({ worn: entry }) => entry),
    }
  }
  const activeOutfit = currentLook() ? outfits.find((outfit) => sameLook(outfit, currentLook() as Outfit))?.id ?? null : null

  const wearOutfit = (outfit: Outfit) => {
    if (outfitBusy) return
    setOutfitBusy(outfit.id)
    setStage({ skin: outfit.skin.url, slim: outfit.skin.slim })
    keepWorn(
      outfit.cosmetics.filter((entry) => {
        const item = byId.get(entry.id)
        return !!item && !item.development && isOwned(item, entry.variant)
      }),
    )
    void applySkin(outfit.skin.url, outfit.skin.slim, outfit.name)
      .then((applied) => {
        if (applied?.skinUrl) setStage({ skin: applied.skinUrl, slim: outfit.skin.slim })
        showToast(t('Образ «{name}» надет', { name: outfit.name }))
      })
      .catch(() => showToast(t('Не удалось надеть скин'), 'error'))
      .finally(() => setOutfitBusy(null))
  }

  const saveOutfit = () => {
    const same = outfits.find((outfit) => outfit.id === activeOutfit)
    if (same) {
      showToast(t('Это «{name}». Надень другое — и сохрани', { name: same.name }))
      return
    }
    if (outfits.length >= OUTFITS_LIMIT) {
      showToast(t('Больше {n} образов не сохранить', { n: OUTFITS_LIMIT }), 'error')
      return
    }
    if (!stage) return
    const next = addOutfit(outfits, {
      skin: { url: stage.skin, slim: stage.slim },
      cosmetics: wornItems.map(({ worn: entry }) => entry),
    })
    keepOutfits(next)
    showToast(t('Образ сохранён'))
  }

  const dropOutfit = (outfit: Outfit) => {
    keepOutfits(removeOutfit(outfits, outfit.id))
    showToast(t('Образ «{name}» удалён', { name: outfit.name }))
  }

  const sections = useMemo(() => wardrobeSections(catalog, t), [catalog, t])
  const sectionList: Section[] = [
    { key: 'looks', name: t('Образы'), icon: 'ws-looks' },
    { key: 'skin', name: t('Скины'), icon: 'ws-skin' },
    { key: 'cape', name: t('Плащи'), icon: 'ws-cape' },
    ...sections.map((entry) => ({ key: entry.key, name: entry.name, icon: entry.icon })),
  ]

  const pickSection = (key: string) => {
    setSection(key)
    if (key === 'skin') setQuery('')
    const panel = panelRef.current
    const el = document.getElementById('ch-feed-' + key)
    if (!panel || !el) return
    const sticky = panel.querySelector('.ch-sticky') as HTMLElement | null
    const offset = (sticky?.getBoundingClientRect().height ?? 0) + 8
    const top = el.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - offset
    spyQuiet.current = Date.now() + 900
    // Мгновенный переход не даёт промежуточным ленивым секциям изменить
    // раскладку и увести прокрутку в соседнюю категорию.
    panel.scrollTo({ top: Math.max(0, top), behavior: 'auto' })
  }

  useEffect(() => {
    if (!on) return
    const panel = panelRef.current
    if (!panel || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < spyQuiet.current) return
        const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (!top) return
        const key = (top.target as HTMLElement).dataset.feed?.replace('ch-feed-', '')
        if (key) setSection((now) => (now === key ? now : key))
      },
      { root: panel, rootMargin: '-150px 0px -55% 0px', threshold: 0 },
    )
    for (const el of panel.querySelectorAll<HTMLElement>('.ch-feed-sec')) io.observe(el)
    return () => io.disconnect()
  }, [on, catalog, sections])

  const cosmeticNorm = cosmeticQuery.trim().toLowerCase()
  const cosmeticPool = useMemo(() => catalog.filter((item) => item.slot !== 'EMOTE' && item.slot !== 'CAPE'), [catalog])

  const order = (items: WardrobeItem[]) => {
    const kept = cosmeticNorm ? items.filter((item) => item.name.toLowerCase().includes(cosmeticNorm)) : items
    const sorted =
      feedSort === 'new'
        ? kept.slice().sort((a, b) => (b.releasedAt || '').localeCompare(a.releasedAt || ''))
        : kept.slice().sort((a, b) => b.sales30d - a.sales30d)
    const withStars = starredFirst(sorted, (item) => item.id, stars)
    const unlocked = withStars.filter((item) => isOwned(item))
    const locked = withStars.filter((item) => !isOwned(item))
    return [...unlocked, ...locked]
  }

  const feedBlocks = useMemo(() => {
    const rest = sections.map((sec) => {
      const picked = chipBy['feed:' + sec.key] ?? '*'
      const def = sec.chips.find((chip) => chip.key === picked)
      const own = cosmeticPool.filter((item) => sec.chips.some((chip) => chipHas(chip, item)))
      return {
        key: sec.key,
        name: sec.name,
        chips: [
          { key: '*', name: t('Все'), count: own.length },
          ...sec.chips.map((chip) => ({
            key: chip.key,
            name: chip.name,
            count: cosmeticPool.filter((item) => chipHas(chip, item)).length,
          })),
        ],
        chip: def ? picked : '*',
        slots: sec.chips.flatMap((chip) => chip.slots),
        list: order(def ? own.filter((item) => chipHas(def, item)) : own),
      }
    })
    return rest
  }, [cosmeticPool, sections, chipBy, cosmeticNorm, feedSort, stars, owned, t])

  const shownIn = (key: string) => shownBy[key] ?? FIRST_PAGE
  const showMoreIn = (key: string) => setShownBy((now) => ({ ...now, [key]: (now[key] ?? FIRST_PAGE) + PAGE }))

  const q = query.trim().toLowerCase()
  const accountSkins = list.filter((a) => !q || a.nick.toLowerCase().includes(q))
  const mine = mySkins.filter((skin) => !q || skin.name.toLowerCase().includes(q))
  const savedSkins = wardrobe.filter((skin) => !q || skin.name.toLowerCase().includes(q))

  const cosmeticTile = (item: WardrobeItem): ReactNode => {
    const entry = worn.find((worn) => worn.id === item.id)
    const trying = !item.development && !entry && fitting.some((fit) => fit.id === item.id)
    const variant = entry?.variant ?? fitting.find((fit) => fit.id === item.id)?.variant
    const locked = item.development || (serverCosmetics() && !isOwned(item, variant))
    return (
      <ItemTile
        key={item.id}
        art={
          item.development || !stage ? (
            <CosmeticArt item={item} variant={variant} />
          ) : (
            <WearShot
              item={item}
              variant={variant}
              skin={stage.skin}
              slim={stage.slim}
              fallback={<CosmeticArt item={item} variant={variant} />}
            />
          )
        }
        name={item.name}
        rarity={item.rarity}
        locked={locked}
        status={item.development ? t('В разработке...') : locked ? t('Недоступно') : undefined}
        on={!!entry}
        trying={trying}
        track={entry ? 'item_take_off' : trying ? 'item_try_on' : 'item_wear'}
        kind="item"
        itemId={item.id}
        onClick={() => toggleCosmetic(item)}
        star={{ on: stars.includes(item.id), toggle: () => setStars(toggleStar(item.id)) }}
      />
    )
  }

  const outfitArt = (outfit: Outfit) => {
    const at = Math.max(0, outfits.findIndex((entry) => entry.id === outfit.id))
    const yaw = OUTFIT_YAW[at % OUTFIT_YAW.length]
    const tone = OUTFIT_TONE[at % OUTFIT_TONE.length]
    const items = outfit.cosmetics
      .map((entry) => ({ worn: entry, item: byId.get(entry.id) }))
      .filter((entry): entry is { worn: WornCosmetic; item: WardrobeItem } => !!entry.item && !entry.item.development)
      .slice(0, 4)
    return (
      <span className="ch-look-art" style={{ '--look-tone': tone } as CSSProperties}>
        <SkinBody url={outfit.skin.url} model={outfit.skin.slim ? 'slim' : 'default'} height={112} yaw={yaw} />
        {items.length ? (
          <span className="ch-look-items">
            {items.map(({ worn: entry, item }) => (
              <span key={entry.slot + ':' + item.id} className="ch-look-item">
                <CosmeticArt item={item} variant={entry.variant} />
              </span>
            ))}
          </span>
        ) : null}
      </span>
    )
  }

  const currentArt = currentLook() ? outfitArt(currentLook() as Outfit) : (
    <span className="cosmetic-sign">
      <Icon id="i-shirt" />
    </span>
  )

  const searchBox = (placeholder: string, value: string, set: (value: string) => void) => (
    <div className="input sm ch-search">
      <Icon id="i-search" />
      <input placeholder={placeholder} value={value} onChange={(event) => set(event.target.value)} />
      {value ? (
        <button className="ch-search-x" aria-label={t('Очистить')} onClick={() => set('')}>
          <Icon id="i-x" />
        </button>
      ) : null}
    </div>
  )

  const skinChips = [
    { key: 'all', name: t('Все') },
    { key: 'accounts', name: t('Аккаунты') },
    { key: 'mine', name: t('Мои') },
    { key: 'wardrobe', name: t('Гардероб') },
  ]

  const grantByPreset = useMemo(() => {
    const map = new Map<string, AccountCape>()
    for (const cape of accountCapes) {
      if (cape.source === 'preset' && cape.presetId) map.set(cape.presetId, cape)
    }
    return map
  }, [accountCapes])
  const customAccountCapes = useMemo(
    () => accountCapes.filter((cape) => cape.source === 'custom'),
    [accountCapes],
  )

  const activeCapeUrl = acc
    ? acc.kind === 'microsoft'
      ? msLocalCape?.url ?? accountTex[acc.id]?.cape ?? msCapes.find((item) => item.active)?.url ?? null
      : accountTex[acc.id]?.cape ?? null
    : null
  const activeCapeHash = activeCapeUrl?.match(/\/cape\/([a-f0-9]{64})\.png/)?.[1] || ''

  takeOffAllRef.current = () => {
    if (activeCapeUrl && acc) {
      if (acc.kind === 'microsoft') void applyMsCape(null)
      else if (isEpochKind(acc.kind)) void applyEpochCape(null)
    }
    const slots = [...new Set([...worn, ...fitting].map((entry) => entry.slot))]
    if (slots.length) takeOff(slots)
  }
  const canTakeOff = worn.length > 0 || fitting.length > 0 || !!activeCapeUrl
  useEffect(() => {
    useTopBar.getState().setSkinsWorn(canTakeOff)
  }, [canTakeOff])

  const capePanel = (
    <FeedSection id="ch-feed-cape" title={t('Плащи')} height={260}>
      {() => {
        if (!acc) {
          return <div className="ch-nothing">{t('Войди в аккаунт Epoch, чтобы надеть плащ')}</div>
        }
        if (acc.kind === 'microsoft') {
          if (!hasTauri()) {
            return <div className="ch-nothing">{t('Доступно в приложении')}</div>
          }
          const activeMsCape = msCapes.find((cape) => cape.active)
          const texOf = (url: string | null | undefined) => /\/texture\/([0-9a-f]{40,})/i.exec(url || '')?.[1]?.toLowerCase() || ''
          const ownedByTexture = new Map<string, MsCape>()
          for (const cape of msCapes) {
            const key = texOf(cape.url)
            if (key) ownedByTexture.set(key, cape)
          }
          const entries = CAPE_PRESETS.map((preset) => {
            const ownedCape = preset.texture ? ownedByTexture.get(preset.texture) : undefined
            const open = OPEN_CAPE_IDS.has(preset.id)
            const grant = grantByPreset.get(preset.id)
            const active = msLocalCape?.url
              ? msLocalCape.url === preset.url || (!!grant && msLocalCape.url === grant.url)
              : !!ownedCape?.active || (!!grant?.active && !ownedCape)
            return {
              preset,
              ownedCape,
              owned: !!ownedCape,
              open,
              grant,
              active,
              available: !!ownedCape || open || !!grant,
            }
          })
          const available = entries.filter((entry) => entry.available)
          const ordered =
            available.length > 0 && available.length < entries.length
              ? [...available, ...entries.filter((entry) => !entry.available)]
              : entries
          const renderPreset = ({
            preset,
            ownedCape,
            owned,
            open,
            grant,
            active,
            available: canUse,
          }: (typeof entries)[number]) => (
            <ItemTile
              key={preset.id}
              art={<CapePreview url={preset.url} h={128} />}
              name={t(preset.name)}
              locked={!canUse}
              status={
                active ? (
                  <span className="ch-tile-account">{t('Выбрано')}</span>
                ) : owned || grant ? (
                  <span className="ch-tile-account">{t('На аккаунте')}</span>
                ) : open ? undefined : (
                  <span className="ch-tile-soon">{t('Скоро...')}</span>
                )
              }
              on={active}
              loading={capeBusy === (ownedCape?.id ?? grant?.id ?? preset.id)}
              onClick={
                ownedCape
                  ? () => void applyMsCape(ownedCape)
                  : grant
                    ? () => void applyMsGrantedCape(grant)
                    : open
                      ? () => void applyMsLocalCape(preset)
                      : undefined
              }
            />
          )
          return (
            <>
              {!msCapes.length ? <div className="ch-nothing">{t('Плащи не загрузились')}</div> : null}
              <ItemGrid>
                <ItemTile
                  action
                  art={<span className="ch-upload-art brush"><Icon id="i-x" /></span>}
                  name={t('Без')}
                  on={!msLocalCape && !activeMsCape}
                  onClick={() => void applyMsCape(null)}
                />
                {ordered.filter((entry) => entry.available).map(renderPreset)}
                {customAccountCapes.map((cape) => {
                  const active = msLocalCape ? msLocalCape.url === cape.url : cape.active
                  return (
                    <ItemTile
                      key={cape.id}
                      art={<CapePreview url={cape.url} h={128} />}
                      name={cape.name}
                      status={
                        active ? (
                          <span className="ch-tile-account">{t('Выбрано')}</span>
                        ) : (
                          <span className="ch-tile-account">{t('На аккаунте')}</span>
                        )
                      }
                      on={active}
                      loading={capeBusy === cape.id}
                      onClick={() => void applyMsGrantedCape(cape)}
                    />
                  )
                })}
                {ordered.filter((entry) => !entry.available).map(renderPreset)}
              </ItemGrid>
            </>
          )
        }
        if (isEpochKind(acc.kind)) {
          const entries = CAPE_PRESETS.map((preset) => {
            const active = !!capeHashes[preset.id] && activeCapeHash === capeHashes[preset.id]
            const open = OPEN_CAPE_IDS.has(preset.id)
            const grant = grantByPreset.get(preset.id)
            const owned = !!grant || open
            return { preset, active, open, grant, owned, available: active || owned }
          })
          const available = entries.filter((entry) => entry.available)
          const ordered =
            available.length > 0 && available.length < entries.length
              ? [...available, ...entries.filter((entry) => !entry.available)]
              : entries
          const renderPreset = ({
            preset,
            active,
            open,
            grant,
            available: canUse,
          }: (typeof entries)[number]) => (
            <ItemTile
              key={preset.id}
              art={<CapePreview url={preset.url} h={128} />}
              name={t(preset.name)}
              locked={!canUse}
              status={
                active ? (
                  <span className="ch-tile-account">{t('Выбрано')}</span>
                ) : grant ? (
                  <span className="ch-tile-account">{t('На аккаунте')}</span>
                ) : open ? undefined : (
                  <span className="ch-tile-soon">{t('Скоро...')}</span>
                )
              }
              on={active}
              loading={capeBusy === (grant?.id ?? preset.id)}
              onClick={
                grant
                  ? () => void applyGrantedCape(grant)
                  : open
                    ? () => void applyEpochCape(preset)
                    : undefined
              }
            />
          )
          return (
            <ItemGrid>
              <ItemTile
                action
                art={<span className="ch-upload-art brush"><Icon id="i-x" /></span>}
                name={t('Без')}
                on={!activeCapeHash}
                onClick={() => void applyEpochCape(null)}
              />
              {ordered.filter((entry) => entry.available).map(renderPreset)}
              {customAccountCapes.map((cape) => (
                <ItemTile
                  key={cape.id}
                  art={<CapePreview url={cape.url} h={128} />}
                  name={cape.name}
                  status={
                    cape.active ? (
                      <span className="ch-tile-account">{t('Выбрано')}</span>
                    ) : (
                      <span className="ch-tile-account">{t('На аккаунте')}</span>
                    )
                  }
                  on={cape.active}
                  loading={capeBusy === cape.id}
                  onClick={() => void applyGrantedCape(cape)}
                />
              ))}
              {ordered.filter((entry) => !entry.available).map(renderPreset)}
              <ItemTile
                action
                locked
                art={<span className="ch-upload-art brush"><Icon id="i-upload" /></span>}
                name={t('Загрузить плащ')}
                status={<span className="ch-tile-soon">{t('Скоро...')}</span>}
              />
            </ItemGrid>
          )
        }
        return <div className="ch-nothing">{t('Войди в аккаунт Epoch, чтобы надеть плащ')}</div>
      }}
    </FeedSection>
  )

  const skinPanel = (
    <FeedSection
      id="ch-feed-skin"
      title={t('Скины')}
      chips={skinChips}
      chip={skinChip}
      onChip={(key) => setSkinChip(key as SkinChip)}
      height={420}
    >
      {() => (
        <>
          <div className="ch-bar">{searchBox(t('Ник или название…'), query, setQuery)}</div>
          {uploadOpen ? (
            <div className="ch-import">
              <div className="segs">
                {([['classic', t('Классическая')], ['slim', t('Узкая')]] as [SkinArms, string][]).map(([key, label]) => (
                  <button key={key} className={'seg' + (uploadArms === key ? ' on' : '')} onClick={() => setUploadArms(key)}>
                    {label}
                  </button>
                ))}
              </div>
              <button
                className="btn sm ghost"
                onClick={() => {
                  setUploadOpen(false)
                  setUploadArms(null)
                }}
              >
                {t('Отмена')}
              </button>
              <button className="btn sm primary" onClick={openPicker}>
                <Icon id="i-upload" />
                {t('Выбрать PNG')}
              </button>
            </div>
          ) : null}
          <ItemGrid>
            {(skinChip === 'all' || skinChip === 'accounts') && accountSkins.map((a) => {
              const self = a.id === acc?.id
              const tex = accountTex[a.id]
              const url = tex?.skin || (self && stage ? stage.skin : nickSkinUrl(a.nick))
              const slim = tex?.slim ?? (self && stage ? stage.slim : undefined)
              return (
                <ItemTile
                  key={a.id}
                  art={<SkinBody url={url} model={slim === undefined ? 'auto-detect' : slim ? 'slim' : 'default'} />}
                  name={a.nick}
                  status={a.id === active ? t('Надето') : t('Скин аккаунта')}
                  on={picked === 'acc:' + a.id}
                  mark={a.id === active ? <Icon id="i-user" /> : undefined}
                  onClick={() => chooseAccount(a.id, a.nick)}
                />
              )
            })}

            {(skinChip === 'all' || skinChip === 'mine') && mine.map((skin) => (
              <ItemTile
                key={skin.file}
                art={<SkinBody url={skin.data} model={skin.slim ? 'slim' : 'default'} />}
                name={skin.name}
                note={skin.slim ? t('Тонкие руки') : t('Классические руки')}
                on={picked === 'my:' + skin.file}
                onClick={() => chooseMy(skin)}
                onRemove={() => removeMySkin(skin)}
              />
            ))}

            {(skinChip === 'all' || skinChip === 'wardrobe') && savedSkins.map((skin) => (
              <ItemTile
                key={skin.id}
                art={<SkinBody url={skin.url} model={skin.model === 'slim' ? 'slim' : 'default'} />}
                name={skin.name}
                note={skin.model === 'slim' ? t('Тонкие руки') : t('Классические руки')}
                on={picked === 'w:' + skin.id}
                onClick={() => chooseWardrobe(skin)}
                onRemove={() => removeWardrobeSkin(skin)}
              />
            ))}

            <ItemTile
              action
              art={
                <span className="ch-upload-art brush">
                  <Icon id="i-upload" />
                </span>
              }
              name={t('Загрузить скин')}
              status="PNG"
              onClick={() => setUploadOpen(true)}
            />
          </ItemGrid>
        </>
      )}
    </FeedSection>
  )

  return (
    <section className={'screen' + (on ? ' on' : '')} id="s-skins">
      <div className="ch-grid">
        <div className="ch-center">
          <div className="ch-stage-bg" aria-hidden="true" style={{ top: 0, height: '100%' }}>
            <PixelField on={on} />
          </div>
          {stage ? (
            <SkinStage3D
              texture={stage.skin}
              slim={stage.slim}
              on={on}
              cape={activeCapeUrl}
              cosmetics={stageCosmetics}
              emote={null}
              skinMasks={skinMasks}
            />
          ) : (
            <div className="ch-stage">
              <div className="skin-aura" aria-hidden="true"></div>
              <span className="skin-loader" aria-label={t('Загружаем модель')}></span>
            </div>
          )}
          <FittingBar
            pieces={fittingItems.map(
              ({ worn: entry, item }): FitPiece => ({
                id: item.id,
                name: item.name,
                slot: item.slot,
                art: <CosmeticArt item={item} variant={entry.variant} />,
                note: isOwned(item, entry.variant) ? undefined : t('Недоступно'),
                tone: entry.variant,
                tones: item.variants.length
                  ? item.variants.map((tone) => ({ name: tone.name, color: tone.color, title: tone.title }))
                  : undefined,
              }),
            )}
            canWear={fittingItems.some(({ worn: entry, item }) => isOwned(item, entry.variant))}
            onPick={(id) => {
              const item = fittingItems.find((entry) => entry.item.id === id)?.item
              if (!item) return
              const sec = sections.find((entry) => entry.chips.some((chip) => chip.slots.includes(item.slot)))
              if (!sec) return
              const chip = sec.chips.find((entry) => entry.slots.includes(item.slot))
              if (chip) setChipBy((now) => ({ ...now, ['feed:' + sec.key]: chip.key }))
              pickSection(sec.key)
            }}
            onRemove={(id) => setFitting((now) => now.filter((entry) => entry.id !== id))}
            onTone={toneOf}
            onClear={() => setFitting([])}
            onWear={wearFitting}
          />
        </div>

        <div className="ch-panel" ref={panelRef}>
          {!catalog.length ? (
            <p className="faint-note" style={{ padding: '12px 16px 0' }}>
              {t('Косметика пока отключена: каталог и гардероб появятся, когда её включат на сервере. Скины и образы работают.')}
            </p>
          ) : null}
          <div className="ch-sticky">
            <SectionBar sections={sectionList} active={section} onPick={pickSection} />
            <div className="ch-feed-tools">
              {searchBox(t('Поиск'), cosmeticQuery, setCosmeticQuery)}
              <div className="segs ch-sort" role="tablist" aria-label={t('Сортировка')}>
                {(['popular', 'new'] as FeedSort[]).map((key) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={feedSort === key}
                    className={'seg' + (feedSort === key ? ' on' : '')}
                    data-track={'wardrobe_sort_' + key}
                    onClick={() => setFeedSort(key)}
                  >
                    {key === 'popular' ? t('Популярные') : t('Новое')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="ch-feed">
            <FeedSection id="ch-feed-looks" title={t('Образы')} height={300}>
              {() => (
                <Outfits
                  list={outfits}
                  activeId={activeOutfit}
                  busyId={outfitBusy}
                  art={outfitArt}
                  currentArt={currentArt}
                  onSave={saveOutfit}
                  onWear={wearOutfit}
                  onRename={(id, name) => keepOutfits(renameOutfit(outfits, id, name))}
                  onRemove={dropOutfit}
                />
              )}
            </FeedSection>

            {skinPanel}

            {capePanel}

            {catalogFailed ? (
              <div className="ch-nothing">{t('Косметика не загрузилась')}</div>
            ) : !catalog.length ? (
              <div className="ch-nothing">{t('Загружаем…')}</div>
            ) : (
              feedBlocks.map((block) => {
                const count = shownIn('feed:' + block.key)
                const off = block.slots.some(
                  (slot) => worn.some((entry) => entry.slot === slot) || fitting.some((entry) => entry.slot === slot),
                )
                return (
                  <FeedSection
                    key={block.key}
                    id={'ch-feed-' + block.key}
                    title={block.name}
                    chips={block.chips}
                    chip={block.chip}
                    onChip={
                      block.chips.length > 1
                        ? (key) => setChipBy((now) => ({ ...now, ['feed:' + block.key]: key }))
                        : undefined
                    }
                    height={Math.min(24, block.list.length) * 52 + 40}
                    tools={
                      off ? (
                        <button className="btn sm secondary" data-track="take_off_section" onClick={() => takeOff(block.slots)}>
                          <Icon id="i-x" /> {t('Снять')}
                        </button>
                      ) : null
                    }
                  >
                    {() => (
                      <>
                        <ItemGrid>{block.list.slice(0, count).map(cosmeticTile)}</ItemGrid>
                        {block.list.length > count ? <LoadMore key={block.key + ':' + count} onMore={() => showMoreIn('feed:' + block.key)} /> : null}
                        {!block.list.length ? <div className="ch-nothing">{cosmeticNorm ? t('Ничего не нашли') : t('Пусто')}</div> : null}
                      </>
                    )}
                  </FeedSection>
                )
              })
            )}
          </div>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          const arms = uploadArms
          event.target.value = ''
          if (file) upload(file, arms)
        }}
      />
    </section>
  )
}
