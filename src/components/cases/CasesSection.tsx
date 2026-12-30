import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { FeedSection } from '../character/FeedSection'
import { SoloShot } from '../character/WearShot'
import { defaultVariant } from '../../lib/cosmeticVariants'
import type { WardrobeItem } from '../../lib/wardrobeCatalog'
import { hasEpochAccount } from '../../lib/api'
import {
  forgetCaseOpening,
  loadCaseContents,
  loadCases,
  loadCaseOpening,
  newCaseRequestId,
  noteCaseOpening,
  readCaseOpening,
  type CaseContents,
  type CaseOpened,
  type CaseView,
} from '../../lib/casesApi'
import { normRarity, RARITY_SHORT, RARITY_TONE } from '../../lib/rarity'
import { showToast } from '../../state/ui'
import { useEconomy } from '../../state/economy'
import { useT } from '../../i18n'
import '../../styles/pixel/cases.css'

const CaseOpening = lazy(() => import('./CaseOpening'))

interface Run {
  view: CaseView
  count: 1 | 10
  requestId: string
  expectedPrice: number
  initial?: CaseOpened
}

function fallbackView(result: CaseOpened): CaseView {
  return {
    id: result.caseId,
    title: result.title || result.caseId,
    price: result.price,
    color: '#8B8B8B',
    image: '/chests/' + result.caseId + '.png',
    odds: [],
    pityLeft: result.pityLeft,
    pity: 0,
    pityFrom: null,
    left: 0,
    total: 0,
    cover: [],
    multi: null,
  }
}

function rarityVars(rarity?: string | null): CSSProperties | undefined {
  const key = normRarity(rarity)
  return key ? ({ ['--case-rar' as string]: RARITY_TONE[key] } as CSSProperties) : undefined
}

function CasesBody({
  onWear,
  onChanged,
  itemOf,
  stageSkin,
}: {
  onWear?: (code: string) => void
  onChanged?: () => void
  itemOf?: (code: string) => WardrobeItem | undefined
  stageSkin?: { skin: string; slim: boolean } | null
}) {
  const t = useT()
  const [cases, setCases] = useState<CaseView[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [look, setLook] = useState<CaseView | null>(null)
  const [contents, setContents] = useState<CaseContents | null>(null)
  const [contentsFailed, setContentsFailed] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const checked = useRef(false)

  const refresh = () => {
    loadCases()
      .then((answer) => {
        setCases(Array.isArray(answer.cases) ? answer.cases : [])
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }

  useEffect(() => {
    refresh()
    if (hasEpochAccount()) {
      const economy = useEconomy.getState()
      if (!economy.play) void economy.refreshPlay()
    }
  }, [])

  useEffect(() => {
    if (!cases || checked.current) return
    checked.current = true
    if (!hasEpochAccount()) return
    const pending = readCaseOpening()
    if (!pending) return
    void loadCaseOpening(pending.requestId)
      .then((answer) => {
        const view = cases.find((item) => item.id === answer.caseId) ?? fallbackView(answer)
        useEconomy.getState().setBalance(answer.balance)
        setRun({ view, count: pending.count, requestId: pending.requestId, expectedPrice: answer.price, initial: answer })
      })
      .catch((error) => {
        const reason = String(error)
        if (/http 4\d\d/.test(reason) || reason === 'unauthorized') forgetCaseOpening(pending.requestId)
      })
  }, [cases])

  useEffect(() => {
    if (!look) return
    setContents(null)
    setContentsFailed(false)
    let alive = true
    void loadCaseContents(look.id)
      .then((answer) => {
        if (alive) setContents(answer)
      })
      .catch(() => {
        if (alive) setContentsFailed(true)
      })
    return () => {
      alive = false
    }
  }, [look])

  useEffect(() => {
    if (!look) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLook(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [look])

  const startOpen = async (view: CaseView, count: 1 | 10) => {
    if (!hasEpochAccount()) {
      showToast(t('Войди в аккаунт Epoch'), 'error')
      return
    }
    const price = count === 10 ? view.multi?.price ?? view.price * 10 : view.price
    const current = useEconomy.getState()
    if (!current.play && !current.pass) await current.refreshPlay()
    const fresh = useEconomy.getState()
    const rubies = fresh.play?.balance ?? fresh.pass?.balance ?? 0
    if (rubies < price) {
      showToast(t('Не хватает рубинов'), 'error')
      return
    }
    const requestId = newCaseRequestId()
    noteCaseOpening(view.id, requestId, count)
    setLook(null)
    setRun({ view, count, requestId, expectedPrice: price })
  }

  const sorted = useMemo(() => cases ?? [], [cases])

  return (
    <>
      <div className="case-grid-wrap">
        {!cases && !failed ? (
          <div className="case-grid" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <span key={index} className="skel case-skel" />
            ))}
          </div>
        ) : failed && !cases ? (
          <div className="ch-nothing">
            {t('Ящики не загрузились')}{' '}
            <button type="button" className="btn sm secondary" onClick={refresh}>
              {t('Повторить')}
            </button>
          </div>
        ) : (
          <div className="case-grid">
            {sorted.map((item) => (
              <button
                key={item.id}
                type="button"
                className="case-card"
                style={{ ['--case-tone' as string]: item.color } as CSSProperties}
                onClick={() => setLook(item)}
              >
                <span className="case-card-art">
                  <img src={item.image} alt="" draggable={false} />
                </span>
                <b className="case-card-title">{item.title}</b>
                <span className="case-card-meta">{t('Осталось {left} из {total}', { left: item.left, total: item.total })}</span>
                <span className="case-card-price">
                  <img src="/currency/ruby.png" alt="" /> {item.price}
                </span>
                <span className="case-card-open">{t('Открыть')}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {look
        ? createPortal(
            <div
              className="case-ov case-modal-ov"
              role="dialog"
              aria-modal="true"
              aria-label={look.title}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setLook(null)
              }}
            >
              <div className="case-dlg" style={{ ['--case-tone' as string]: look.color } as CSSProperties}>
                <button type="button" className="case-ov-x" aria-label={t('Закрыть')} onClick={() => setLook(null)}>
                  ×
                </button>
                <div className="case-dlg-head">
                  <span className="case-dlg-art">
                    <img src={look.image} alt="" draggable={false} />
                  </span>
                  <div className="case-dlg-info">
                    <h3>{look.title}</h3>
                    <p className="case-dlg-left">{t('Осталось {left} из {total}', { left: look.left, total: look.total })}</p>
                    <div className="case-odds">
                      {look.odds.map((row) => {
                        const rarity = normRarity(row.rarity)
                        return (
                          <span key={row.rarity} className="case-odds-row" style={rarityVars(row.rarity)}>
                            <i />
                            {rarity ? RARITY_SHORT[rarity] : row.rarity} · {row.weight}%
                          </span>
                        )
                      })}
                    </div>
                    {look.pity > 0 && look.pityFrom ? (
                      <p className="case-dlg-pity">
                        {t('Гарантия: {rarity} и выше раз в {n} открытий', {
                          rarity: RARITY_SHORT[normRarity(look.pityFrom) ?? 'EPIC'],
                          n: look.pity,
                        })}
                        {look.pityLeft > 0 ? ` · ${t('осталось {n}', { n: look.pityLeft })}` : ''}
                      </p>
                    ) : null}
                  </div>
                </div>
                <h4 className="case-dlg-h">{t('Что может выпасть')}</h4>
                <div className="case-pos-scroll">
                  {contents ? (
                    <div className="case-pos-grid">
                      {contents.items.map((entry) => {
                        const rarity = normRarity(entry.item.rarity)
                        const preview = entry.item.preview ? (
                          <img loading="lazy" src={entry.item.preview} alt="" draggable={false} />
                        ) : null
                        const catalogItem = entry.item.slot === 'EFFECT' ? itemOf?.(entry.item.code) : undefined
                        return (
                          <div
                            key={entry.item.code}
                            className={'case-pos' + (entry.owned ? ' is-owned' : '')}
                            data-rar={rarity}
                            style={rarityVars(entry.item.rarity)}
                            title={entry.item.name}
                          >
                            <span className="case-pos-art">
                              {catalogItem ? (
                                <SoloShot
                                  item={catalogItem}
                                  variant={defaultVariant(catalogItem.variants)?.name ?? null}
                                  fallback={preview}
                                />
                              ) : (
                                preview
                              )}
                            </span>
                            <b>{entry.item.name}</b>
                            <span className="case-pos-note">
                              {entry.owned ? t('Есть') : `${entry.chance.toFixed(2)}%`}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  ) : contentsFailed ? (
                    <div className="ch-nothing">{t('Не удалось загрузить состав')}</div>
                  ) : (
                    <div className="case-pos-grid" aria-hidden="true">
                      {Array.from({ length: 12 }, (_, index) => (
                        <span key={index} className="skel case-pos-skel" />
                      ))}
                    </div>
                  )}
                </div>
                <div className="case-dlg-actions">
                  <button type="button" className="btn primary case-buy" onClick={() => void startOpen(look, 1)}>
                    {t('Открыть за')} <img src="/currency/ruby.png" alt="" /> {look.price}
                  </button>
                  {look.multi ? (
                    <button type="button" className="btn primary case-buy" onClick={() => void startOpen(look, 10)}>
                      {t('Открыть 10 за')} <img src="/currency/ruby.png" alt="" /> {look.multi.price}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {run ? (
        <Suspense fallback={null}>
          <CaseOpening
            key={run.requestId}
            view={run.view}
            count={run.count}
            requestId={run.requestId}
            expectedPrice={run.expectedPrice}
            initial={run.initial}
            onWear={onWear}
            stageSkin={stageSkin}
            itemOf={itemOf}
            onClose={() => {
              setRun(null)
              refresh()
              onChanged?.()
            }}
            onAgain={(count) => void startOpen(run.view, count)}
          />
        </Suspense>
      ) : null}
    </>
  )
}

export function CasesSection({
  onWear,
  onChanged,
  itemOf,
  stageSkin,
}: {
  onWear?: (code: string) => void
  onChanged?: () => void
  itemOf?: (code: string) => WardrobeItem | undefined
  stageSkin?: { skin: string; slim: boolean } | null
}) {
  const t = useT()
  return (
    <FeedSection id="ch-feed-cases" title={t('Сундуки')} height={620}>
      {() => (
        <CasesBody onWear={onWear} onChanged={onChanged} itemOf={itemOf} stageSkin={stageSkin} />
      )}
    </FeedSection>
  )
}
