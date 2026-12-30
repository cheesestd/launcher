import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../Icon'
import { normRarity, RARITY_SHORT, RARITY_TONE } from '../../lib/rarity'
import { useT } from '../../i18n'

export interface ItemTileProps {
  art: ReactNode
  name: string
  note?: string
  rarity?: string | null
  locked?: boolean
  on?: boolean
  trying?: boolean
  loading?: boolean
  status?: ReactNode
  onClick?: () => void
  onRemove?: () => void
  star?: { on: boolean; toggle: () => void }
  mark?: ReactNode
  tools?: ReactNode
  action?: boolean
  track?: string
  kind?: string
  itemId?: string
  onEnter?: () => void
  onLeave?: () => void
  actionLabel?: string
  onAction?: () => void
  actionDisabled?: boolean
  actionSecondary?: boolean
  buy?: {
    amount: number
    label: string
    canAfford: boolean
    busy?: boolean
    onBuy: () => void
  }
}

export function ItemTile(p: ItemTileProps) {
  const t = useT()
  const rarity = normRarity(p.rarity)
  const tone = rarity ? RARITY_TONE[rarity] : undefined
  const style = tone
    ? ({ '--sic-tone': tone, '--sic-solid': tone, '--rar': tone } as CSSProperties)
    : undefined
  const hasAct = Boolean(p.buy || (p.actionLabel && p.onAction) || p.status !== undefined || p.note !== undefined || p.on || p.trying)
  const clickable = Boolean(p.onClick)
  const cls =
    'sic sic-v' +
    (hasAct ? ' has-act' : '') +
    (p.on ? ' worn' : '') +
    (p.trying ? ' on' : '') +
    (p.action ? ' is-action' : '') +
    (clickable || p.onAction || p.buy ? ' is-press' : '')
  const statusTone = p.locked ? ' lock' : p.on ? ' on' : p.trying ? ' try' : ''

  let act: ReactNode = null
  if (p.buy) {
    act = (
      <button
        type="button"
        className={'btn sm secondary sic-buy' + (p.buy.canAfford ? '' : ' no')}
        disabled={Boolean(p.buy.busy)}
        aria-label={p.buy.busy ? t('Покупаем…') : p.buy.canAfford ? t('Купить') : p.buy.label}
        title={p.buy.canAfford ? undefined : p.buy.label}
        onClick={(event) => {
          event.stopPropagation()
          p.buy?.onBuy()
        }}
      >
        {p.buy.busy ? (
          t('Покупаем…')
        ) : (
          <>
            <img src="/currency/ruby.png" alt="" />
            <b>{p.buy.amount}</b>
          </>
        )}
      </button>
    )
  } else if (p.actionLabel && p.onAction) {
    act = (
      <button
        type="button"
        className={'btn sm ' + (p.actionSecondary ? 'secondary' : 'primary wear-on')}
        disabled={p.actionDisabled}
        data-track={p.track ? p.track + '_act' : undefined}
        onClick={(event) => {
          event.stopPropagation()
          p.onAction?.()
        }}
      >
        {p.actionSecondary ? null : <Icon id="i-check" />}
        {p.actionLabel}
      </button>
    )
  } else if (p.status !== undefined) {
    act = <span className={'sic-status' + statusTone}>{p.status}</span>
  } else if (p.note !== undefined) {
    act = (
      <span className={'sic-status' + statusTone}>
        <span className="ch-tile-note">{p.note}</span>
      </span>
    )
  } else if (p.on) {
    act = <span className="sic-status on">{t('Надето')}</span>
  } else if (p.trying) {
    act = <span className="sic-status try">{t(p.loading ? 'Надеваем…' : 'Примерка')}</span>
  }

  return (
    <div
      className={cls}
      style={style}
      data-rar={rarity}
      data-private
      data-kind={p.kind}
      data-id={p.itemId}
      onPointerEnter={p.onEnter}
      onPointerLeave={p.onLeave}
    >
      <button
        type="button"
        className="sic-pick"
        data-track={p.track || (p.action ? 'tile_action' : 'tile')}
        aria-label={p.name}
        aria-pressed={p.on || p.trying || undefined}
        onClick={p.onClick}
      >
        <span className="sic-art">
          {p.art}
          {p.loading ? <span className="sic-load" aria-label={t('Надеваем')} /> : null}
          {p.locked ? (
            <span className="sic-lock" aria-hidden="true">
              <Icon id="i-lock" />
            </span>
          ) : null}
        </span>
        <span className="sic-name">{p.name}</span>
        {rarity ? (
          <span className="sic-rar">
            <span className="rar-plate" data-rar={rarity} style={{ ['--rar' as string]: tone } as CSSProperties}>
              {RARITY_SHORT[rarity]}
            </span>
          </span>
        ) : null}
      </button>
      {act ? <div className="sic-act">{act}</div> : null}
      {p.mark ? <span className="ch-tile-mark sic-mark">{p.mark}</span> : null}
      {p.star ? (
        <button
          type="button"
          className={'ch-tile-star sic-star' + (p.star.on ? ' on' : '')}
          aria-label={p.star.on ? t('Убрать из избранного') : t('В избранное')}
          data-track={p.star.on ? 'star_off' : 'star_on'}
          onClick={p.star.toggle}
        >
          <Icon id="i-star" />
        </button>
      ) : null}
      {p.tools ? <span className="ch-tile-tools sic-tools">{p.tools}</span> : null}
      {p.onRemove ? (
        <button
          type="button"
          className="ch-tile-del sic-del"
          aria-label={t('Удалить')}
          data-track="remove"
          onClick={p.onRemove}
        >
          <Icon id="i-trash" />
        </button>
      ) : null}
      <span className="mk-px-ring sic-ring" aria-hidden="true" />
    </div>
  )
}

export function ItemGrid({ children }: { children: ReactNode }) {
  return <div className="si-grid">{children}</div>
}
