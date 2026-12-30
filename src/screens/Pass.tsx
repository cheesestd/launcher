import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import { Icon } from '../components/Icon'
import { PxIcon } from '../components/PxIcon'
import { hasEpochAccount } from '../lib/api'
import { ensureCosmeticToken } from '../lib/cosmeticsApi'
import type { PassCell, PassCosmetic } from '../lib/economyApi'
import { normRarity, RARITY_TONE } from '../lib/rarity'
import { useEconomy } from '../state/economy'
import { showToast } from '../state/ui'
import { intlTag, useT } from '../i18n'
import '../styles/pixel/pass.css'

const MSK_MS = 3 * 3600 * 1000
const DAY_MS = 24 * 3600 * 1000

const nextDayAt = (now: number): number => (Math.floor((now + MSK_MS) / DAY_MS) + 1) * DAY_MS - MSK_MS

const pad2 = (n: number) => String(n).padStart(2, '0')

function timerText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(s / 3600) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60)
}

function SeasonScene() {
  return (
    <span className="bp-scene" aria-hidden="true">
      {['sky', 'clouds', 'peaks', 'hills', 'snow-far', 'near', 'snow-near'].map((name) => (
        <i key={name} className={'bp-w ' + name} />
      ))}
    </span>
  )
}

const sceneOf = (e: RPointerEvent<HTMLDivElement>) => e.currentTarget.querySelector<HTMLElement>('.bp-scene')

const parallax = (e: RPointerEvent<HTMLDivElement>) => {
  if (e.pointerType !== 'mouse') return
  const scene = sceneOf(e)
  if (!scene) return
  const r = e.currentTarget.getBoundingClientRect()
  scene.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3))
  scene.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3))
}

const parallaxOff = (e: RPointerEvent<HTMLDivElement>) => {
  const scene = sceneOf(e)
  scene?.style.setProperty('--mx', '0')
  scene?.style.setProperty('--my', '0')
}

type RailEdge = { l: boolean; r: boolean }

function railEdges(el: HTMLElement, slack: number): RailEdge {
  const fromStart = Math.abs(el.scrollLeft)
  return { l: fromStart > slack, r: fromStart < el.scrollWidth - el.clientWidth - slack }
}

function cellsAhead(el: HTMLElement): number {
  const cells = el.firstElementChild?.children
  if (!cells?.length) return 0
  const view = el.getBoundingClientRect()
  const rtl = getComputedStyle(el).direction === 'rtl'
  let n = 0
  for (const cell of cells) {
    const box = cell.getBoundingClientRect()
    if (rtl ? box.left < view.left - 4 : box.right > view.right + 4) n++
  }
  return n
}

function pageRail(el: HTMLElement, dir: 1 | -1, step: number) {
  const inline = getComputedStyle(el).direction === 'rtl' ? -1 : 1
  el.scrollBy({ left: dir * inline * step, behavior: 'smooth' })
}

function useRail(focus: unknown, step: number, focusSel: string) {
  const ref = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState<RailEdge>({ l: false, r: false })
  const [ahead, setAhead] = useState(0)

  const sync = () => {
    const el = ref.current
    if (!el) return
    const e = railEdges(el, 2)
    setEdge((was) => (was.l === e.l && was.r === e.r ? was : e))
    setAhead(cellsAhead(el))
  }

  useLayoutEffect(() => {
    const el = ref.current
    const now = focusSel ? el?.querySelector<HTMLElement>(focusSel) : null
    if (el && now) {
      const to = now.offsetLeft + now.offsetWidth / 2 - el.clientWidth / 2
      const parent = now.parentElement
      const first = parent?.firstElementChild as HTMLElement | null
      if (parent && first) {
        const starts = [...parent.children].map((c) => (c as HTMLElement).offsetLeft - first.offsetLeft)
        el.scrollLeft = starts.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a), 0)
      }
    }
    sync()
  }, [focus])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let x0 = 0
    let s0 = 0
    let id = -1
    let moved = false
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      id = e.pointerId
      x0 = e.clientX
      s0 = el.scrollLeft
      moved = false
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      const dx = e.clientX - x0
      if (!moved && Math.abs(dx) < 5) return
      if (!moved) {
        moved = true
        el.setPointerCapture(id)
        el.classList.add('drag')
      }
      el.scrollLeft = s0 - dx
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = -1
      el.classList.remove('drag')
    }
    const click = (e: MouseEvent) => {
      if (!moved) return
      moved = false
      e.stopPropagation()
      e.preventDefault()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('click', click, true)
    el.addEventListener('scroll', sync, { passive: true })
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    size?.observe(el)
    return () => {
      size?.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('click', click, true)
      el.removeEventListener('scroll', sync)
    }
  }, [])

  const page = (dir: 1 | -1) => {
    const el = ref.current
    if (!el) return
    const cell = el.querySelector<HTMLElement>(':scope > * > *')
    const w = cell ? cell.offsetWidth + 8 : 160
    pageRail(el, dir, step || w * Math.max(1, Math.floor(el.clientWidth / w) - 1))
  }

  return { ref, edge, page, ahead }
}

type Glow = 'rare' | 'epic' | 'legend'

function glowOf(rarity: string | null | undefined, main: boolean): Glow | undefined {
  if (main) return 'legend'
  const r = (rarity || '').toUpperCase()
  if (r === 'LEGENDARY' || r === 'MYTHIC' || r === 'RELIC') return 'legend'
  if (r === 'EPIC') return 'epic'
  if (r === 'RARE' || r === 'UNCOMMON') return 'rare'
  return undefined
}

type CellState = 'ready' | 'claimed' | 'locked'

const stateOf = (cell: PassCell): CellState => (cell.claimed ? 'claimed' : cell.claimable ? 'ready' : 'locked')

const MANNEQUIN = /(?:^|\/)[A-Z0-9]+_[A-Z0-9_]+_CAPE\b/i
const SOLO_SLOTS = new Set(['CAPE', 'BACK', 'WINGS', 'PET'])

function CosmeticArt({ cosmetic, main }: { cosmetic: PassCosmetic; main: boolean }) {
  const [shot, setShot] = useState<string | null>(null)

  useEffect(() => {
    if (!SOLO_SLOTS.has(cosmetic.slot)) return
    let alive = true
    void ensureCosmeticToken()
      .then(() => import('../lib/wardrobeCatalog'))
      .then((mod) => mod.loadWardrobeCatalog())
      .then((list) => {
        if (!alive) return null
        const item = list.find((entry) => entry.id === cosmetic.id)
        if (!item) return null
        return import('../lib/itemShot').then((mod) => mod.itemShotSolo(item, null))
      })
      .then((url) => {
        if (alive && url) setShot(url)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [cosmetic.id, cosmetic.slot])

  if (shot) return <img className="bp-item-img bp-item-shot" src={shot} alt="" draggable={false} />
  if (cosmetic.preview) {
    return (
      <img
        className="bp-item-img"
        data-cut={MANNEQUIN.test(cosmetic.preview) ? 'head' : undefined}
        src={cosmetic.preview}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    )
  }
  return <PxIcon name="gift" size={main ? 84 : 64} />
}

const rewardLabel = (cell: PassCell, t: (key: string, vars?: Record<string, string | number>) => string): string => {
  const parts: string[] = []
  if (cell.reward.cosmetic) parts.push(cell.reward.cosmetic.name)
  if (cell.reward.rubies > 0) parts.push(t('{n} рубинов', { n: cell.reward.rubies }))
  return parts.join(' + ')
}

function PassCard({
  cell,
  mainCard,
  busy,
  loading,
  onClaim,
}: {
  cell: PassCell
  mainCard: boolean
  busy: boolean
  loading: boolean
  onClaim: (cell: PassCell) => void
}) {
  const t = useT()
  const state = stateOf(cell)
  const cosmetic = cell.reward.cosmetic
  const rubies = cell.reward.rubies
  const rarity = normRarity(cosmetic?.rarity)
  const tone = cosmetic ? (rarity ? RARITY_TONE[rarity] : 'var(--m-rarity-legendary)') : undefined
  const glow = state === 'claimed' ? undefined : cosmetic ? glowOf(cosmetic.rarity, mainCard) : undefined
  const aria = t('День {n}: {what}', { n: cell.cell, what: rewardLabel(cell, t) })
  const showPill = rubies > 0 && (Boolean(cosmetic) || state === 'ready')
  const cls =
    'bp-card free ' +
    state +
    (cosmetic ? ' solo ms' : ' money') +
    (mainCard ? ' is-prize' : '')
  const skin = tone ? ({ ['--ra-tone' as string]: tone } as CSSProperties) : undefined

  const inner = (
    <>
      {mainCard && cosmetic ? <i className="bp-rays" aria-hidden="true" /> : null}
      <span className="bp-art">
        {cosmetic ? (
          <CosmeticArt cosmetic={cosmetic} main={mainCard} />
        ) : (
          <img className="bp-ruby-art" src="/currency/ruby.png" alt="" draggable={false} />
        )}
        {showPill ? (
          <span className="bp-ruby-pill">
            <img src="/currency/ruby.png" alt="" draggable={false} />
            {rubies}
          </span>
        ) : null}
      </span>
      {state === 'ready' ? (
        <b className="bp-take">{loading ? t('Забираем…') : t('Забрать')}</b>
      ) : cosmetic ? (
        <b className="bp-tag word" title={cosmetic.name}>
          {cosmetic.name}
        </b>
      ) : (
        <b className="bp-tag">{rubies}</b>
      )}
      {state === 'locked' ? (
        <span className="bp-mark lock" aria-hidden="true">
          <Icon id="i-lock" />
        </span>
      ) : state === 'claimed' ? (
        <span className="bp-mark got" aria-hidden="true">
          <Icon id="i-check" />
        </span>
      ) : null}
    </>
  )

  const slot = 'bp-slot free ' + state
  if (state === 'ready') {
    return (
      <span className={slot} data-glow={glow}>
        <button
          type="button"
          className={cls}
          style={skin}
          data-cell={cell.cell}
          disabled={busy}
          aria-label={t('Забрать — {what}', { what: aria })}
          data-track="pass_claim"
          onClick={() => onClaim(cell)}
        >
          {inner}
        </button>
      </span>
    )
  }
  return (
    <span className={slot} data-glow={glow}>
      <span className={cls} style={skin} data-cell={cell.cell} aria-label={aria}>
        {inner}
      </span>
    </span>
  )
}

export function Pass({ on, embedded = false }: { on: boolean; embedded?: boolean }) {
  const t = useT()
  const pass = useEconomy((state) => state.pass)
  const loading = useEconomy((state) => state.loadingPass)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!on || !hasEpochAccount()) return
    void useEconomy.getState().enterDay().then((next) => {
      if (next) void useEconomy.getState().refreshPlay()
      else if (!useEconomy.getState().pass) void useEconomy.getState().refreshPass()
    })
  }, [on])

  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [on])

  const claim = async (cell: PassCell) => {
    if (busyId !== null) return
    setBusyId(cell.cell)
    try {
      const result = await useEconomy.getState().claimCell(cell.cell)
      const parts: string[] = []
      if (result.granted.rubies > 0) parts.push(t('{n} рубинов', { n: result.granted.rubies }))
      const item = cell.reward.cosmetic
      if (result.granted.cosmeticId && item) parts.push(item.name)
      if (parts.length) showToast(t('Получено: {what}', { what: parts.join(' + ') }))
    } catch (error) {
      const reason = String(error)
      if (reason.includes('409')) showToast(t('Награда уже получена'), 'error')
      else showToast(t('Не удалось получить награду'), 'error')
      void useEconomy.getState().refreshPass()
    } finally {
      setBusyId(null)
    }
  }

  const claimAll = async () => {
    if (busyId !== null) return
    const ready = useEconomy.getState().pass?.rewards.filter((cell) => cell.claimable) ?? []
    if (!ready.length) return
    setBusyId(-1)
    let rubies = 0
    const items: string[] = []
    let failed = false
    try {
      for (const cell of ready) {
        try {
          const result = await useEconomy.getState().claimCell(cell.cell)
          rubies += result.granted.rubies
          const item = cell.reward.cosmetic
          if (result.granted.cosmeticId && item) items.push(item.name)
        } catch (error) {
          if (!String(error).includes('409')) failed = true
        }
      }
      const parts: string[] = []
      if (rubies > 0) parts.push(t('{n} рубинов', { n: rubies }))
      if (items.length) parts.push(items.join(', '))
      if (parts.length) showToast(t('Получено: {what}', { what: parts.join(' + ') }))
      else if (failed) showToast(t('Не удалось получить награду'), 'error')
    } finally {
      setBusyId(null)
      if (failed) void useEconomy.getState().refreshPass()
    }
  }

  const cells = pass?.rewards ?? []
  const totalCells = pass?.cells ?? 30
  const streak = pass?.streak ?? 0
  const bestStreak = pass?.bestStreak ?? 0
  const balance = pass?.balance ?? 0
  const readyCells = cells.filter((cell) => cell.claimable)
  const claimable = readyCells.length
  const openDays = Math.min(bestStreak, totalCells)
  const complete = bestStreak >= totalCells
  const milestones = new Set(cells.filter((cell) => cell.reward.cosmetic).map((cell) => cell.cell))
  const mainCell = cells.length >= 2 ? cells[cells.length - 1] : null
  const lane = mainCell ? cells.slice(0, -1) : cells
  const nextLocked = cells.find((cell) => !cell.unlocked) ?? null
  const focusN = (readyCells[0] ?? nextLocked ?? cells[cells.length - 1])?.cell ?? 1
  const focusKey = pass ? String(focusN) : 'none'
  const { ref, edge, page, ahead } = useRail(focusKey, 0, '.bp-col.focus')
  const todayN = openDays
  const leftText = timerText(Math.max(0, nextDayAt(now) - now))

  const column = (cell: PassCell) => {
    const cls =
      'bp-col' +
      (cell.cell === focusN ? ' focus' : '') +
      (cell.cell === todayN ? ' today' : '') +
      (cell.unlocked ? ' done' : '') +
      (milestones.has(cell.cell) ? ' ms' : '')
    return (
      <div key={cell.cell} className={cls}>
        <PassCard
          cell={cell}
          mainCard={mainCell?.cell === cell.cell}
          busy={busyId !== null}
          loading={busyId === cell.cell}
          onClaim={(next) => void claim(next)}
        />
        <span className={'bp-node' + (cell.unlocked ? ' done' : '')}>
          <b className="bp-day">{cell.cell}</b>
        </span>
      </div>
    )
  }

  return (
    <div className={embedded ? 'pass-embed' : 'screen' + (on ? ' on' : '')} id={embedded ? undefined : 's-pass'}>
      <div className={embedded ? 'pass-embed-in' : 'pass-wrap'}>
        {!hasEpochAccount() ? (
          <div className="pass-empty">{t('Войди в аккаунт Epoch, чтобы открыть календарь')}</div>
        ) : !pass && loading ? (
          <div className="pass-empty">{t('Загружаем…')}</div>
        ) : !pass ? (
          <div className="pass-empty">{t('Календарь не загрузился')}</div>
        ) : (
          <div className="bp fresh">
            <div className="bp-stage" onPointerMove={parallax} onPointerLeave={parallaxOff}>
              <SeasonScene />
              <div className="bp-main">
                <div className="bp-hero">
                  <div className="bp-hero-main">
                    <span className="bp-kicker">
                      {t('Бесплатный')}
                      {streak > 0 ? (
                        <i className="bp-streak">
                          <Icon id="i-flame" />
                          {streak}
                        </i>
                      ) : null}
                    </span>
                    <h2 className="bp-title">{t('Календарь')}</h2>
                    <div
                      className="bp-progress"
                      aria-label={t('Открыто дней: {n} из {total}', { n: openDays, total: totalCells })}
                    >
                      <b className="bp-progress-n">
                        {openDays}
                        <small>/{totalCells}</small>
                      </b>
                      <span className="bp-bar" style={{ ['--n' as string]: totalCells } as CSSProperties}>
                        {cells.map((cell) => (
                          <i
                            key={cell.cell}
                            className={
                              cell.claimed
                                ? 'got'
                                : cell.claimable
                                  ? 'now'
                                  : milestones.has(cell.cell)
                                    ? 'ms'
                                    : ''
                            }
                          />
                        ))}
                      </span>
                    </div>
                  </div>
                  <div className="bp-hero-cta">
                    {claimable > 0 ? (
                      <button
                        type="button"
                        className="btn lg primary bp-claim"
                        disabled={busyId !== null}
                        data-track="pass_claim_all"
                        onClick={() => void claimAll()}
                      >
                        <PxIcon name="gift" size={24} />
                        {busyId === -1 ? t('Забираем…') : t('Забрать')}
                        {claimable > 1 && busyId !== -1 ? <b className="bp-count">{claimable}</b> : null}
                      </button>
                    ) : (
                      <b className="bp-timer">
                        {complete ? (
                          t('Календарь пройден')
                        ) : (
                          <>
                            <Icon id="i-clock" />
                            {leftText}
                          </>
                        )}
                      </b>
                    )}
                    <div className="bp-plus bp-wallet" aria-label={t('Рубины')} title={t('Рубины')}>
                      <img src="/currency/ruby.png" alt="" draggable={false} />
                      <span>{balance.toLocaleString(intlTag())}</span>
                      <small>{t('Рубины')}</small>
                    </div>
                  </div>
                </div>

                <div className="bp-rail">
                  <div className="bp-legend" aria-hidden="true">
                    <span className="free">
                      <PxIcon name="gift" size={24} />
                    </span>
                  </div>
                  <div className="bp-view">
                    <div className="bp-run">
                      <div className="bp-scroll" ref={ref}>
                        <div className="bp-track">{lane.map(column)}</div>
                      </div>
                      {mainCell ? (
                        <>
                          <span
                            className={'bp-gap' + (ahead ? ' skip' : '') + (mainCell.unlocked ? ' done' : '')}
                            aria-hidden="true"
                          >
                            <i />
                          </span>
                          {column(mainCell)}
                        </>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="bp-arrow l"
                      aria-label={t('Раньше')}
                      disabled={!edge.l}
                      onClick={() => page(-1)}
                    >
                      <Icon id="i-chev-l" />
                    </button>
                    {mainCell ? (
                      ahead ? (
                        <button type="button" className="bp-arrow bp-more" onClick={() => page(1)}>
                          <span aria-hidden="true">
                            <Icon id="i-chev-r" />
                            <Icon id="i-chev-r" />
                            <Icon id="i-chev-r" />
                          </span>
                          {t('Ещё {n}', { n: ahead })}
                        </button>
                      ) : null
                    ) : (
                      <button
                        type="button"
                        className="bp-arrow r"
                        aria-label={t('Дальше')}
                        disabled={!edge.r}
                        onClick={() => page(1)}
                      >
                        <Icon id="i-chev-r" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
