import { lazy, Suspense, useEffect, useState } from 'react'
import { FeedSection } from './FeedSection'
import { ItemGrid, ItemTile } from './ItemTile'
import { hasEpochAccount } from '../../lib/api'
import type { EffectItem } from '../../lib/effectsApi'
import { showToast } from '../../state/ui'
import { useEffects } from '../../state/effects'
import { useEconomy } from '../../state/economy'
import { useT } from '../../i18n'
import '../../styles/pixel/cases.css'

const FxCanvas = lazy(() => import('../fx/FxCanvas'))

function FxArt({ style }: { style: string }) {
  return (
    <span className="sic-fxclip">
      <Suspense fallback={<span className="sic-fx-skel" aria-hidden="true" />}>
        <FxCanvas kind="kill_effect" style={style} />
      </Suspense>
    </span>
  )
}

export function KillFeed({
  mine = false,
  onHoverEffect,
}: {
  mine?: boolean
  onHoverEffect?: (item: EffectItem | null) => void
}) {
  const t = useT()
  const shelves = useEffects((state) => state.shelves)
  const load = useEffects((state) => state.load)
  const balance = useEconomy((state) => state.play?.balance ?? state.pass?.balance ?? 0)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    void load(true)
  }, [load])

  const shelf = shelves?.find((row) => row.kind === 'kill_effect') ?? null
  const all = shelf?.items ?? []
  const items = mine
    ? all.filter((item) => item.owned)
    : all.filter((item) => item.price > 0)

  const buy = async (item: EffectItem) => {
    if (busy) return
    if (!hasEpochAccount()) {
      showToast(t('Войди в аккаунт Epoch'), 'error')
      return
    }
    setBusy(item.code)
    try {
      await useEffects.getState().buy(item.code)
      showToast(t('Куплено: {name}', { name: item.name }))
    } catch (error) {
      const reason = String(error)
      if (reason.includes('402')) showToast(t('Не хватает рубинов'), 'error')
      else if (reason.includes('409')) {
        void useEffects.getState().load(true)
        showToast(t('Этот эффект уже куплен'))
      } else showToast(t('Не удалось купить: {error}', { error: reason }), 'error')
    } finally {
      setBusy('')
    }
  }

  const toggle = async (item: EffectItem) => {
    if (busy) return
    if (!hasEpochAccount()) {
      showToast(t('Войди в аккаунт Epoch'), 'error')
      return
    }
    setBusy(item.code)
    try {
      await useEffects.getState().equip('kill_effect', item.equipped ? null : item.code)
    } catch (error) {
      showToast(t('Не удалось: {error}', { error: String(error) }), 'error')
    } finally {
      setBusy('')
    }
  }

  const count = items.length
  return (
    <FeedSection id="ch-feed-kill" title={t('Убийства')} height={Math.min(24, Math.max(6, count)) * 52 + 40}>
      {() =>
        !shelves ? (
          <ItemGrid>
            {Array.from({ length: 8 }, (_, index) => (
              <span key={index} className="skel sic-skel" aria-hidden="true" />
            ))}
          </ItemGrid>
        ) : count ? (
          <ItemGrid>
            {items.map((item) => {
              const owned = item.owned || item.price <= 0
              return (
                <ItemTile
                  key={item.code}
                  art={<FxArt style={item.style} />}
                  name={item.name}
                  rarity={item.rarity}
                  itemId={item.code}
                  kind="effect"
                  on={item.equipped}
                  actionLabel={owned ? (item.equipped ? t('Снять') : t('Надеть')) : undefined}
                  actionSecondary={item.equipped}
                  actionDisabled={busy === item.code}
                  onAction={owned ? () => void toggle(item) : undefined}
                  onEnter={() => onHoverEffect?.(item)}
                  onLeave={() => onHoverEffect?.(null)}
                  buy={
                    !owned && item.price > 0
                      ? {
                          amount: item.price,
                          label: t('Не хватает рубинов'),
                          canAfford: balance >= item.price,
                          busy: busy === item.code,
                          onBuy: () => void buy(item),
                        }
                      : undefined
                  }
                />
              )
            })}
          </ItemGrid>
        ) : (
          <div className="ch-nothing">{mine ? t('Пока ничего нет') : t('Пусто')}</div>
        )
      }
    </FeedSection>
  )
}
