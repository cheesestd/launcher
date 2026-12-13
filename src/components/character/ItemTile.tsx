import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../Icon'
import { normRarity, RARITY_SHORT, RARITY_TONE } from '../../lib/rarity'
import { RarityFx } from './Rarity'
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
}

export function ItemTile(p: ItemTileProps) {
  const t = useT()
  const rarity = normRarity(p.rarity)
  const tone = rarity ? RARITY_TONE[rarity] : undefined
  const text =
    p.status !== undefined
      ? p.status
      : p.on
        ? t('Надето')
        : p.trying
          ? t(p.loading ? 'Надеваем…' : 'Примерка')
          : p.note
            ? <span className="ch-tile-note">{p.note}</span>
            : rarity
              ? (
                  <span
                    className="ch-tile-rar"
                    data-rar={rarity}
                    style={{ ['--rar' as string]: RARITY_TONE[rarity] } as CSSProperties}
                  >
                    {RARITY_SHORT[rarity]}
                  </span>
                )
              : null
  const statusTone = p.on
    ? ' on'
    : p.trying
      ? ' try'
      : p.note && p.status === undefined
        ? p.locked
          ? ' lock'
          : ' note'
        : ''
  return (
    <div
      className={
        'ch-tile' +
        (p.on ? ' on' : '') +
        (p.trying ? ' trying' : '') +
        (p.locked ? ' locked' : '') +
        (p.action ? ' action' : '')
      }
      style={tone ? ({ '--ch-rarity': tone, '--rar': tone } as CSSProperties) : undefined}
      data-rar={rarity}
      data-private
      data-kind={p.kind}
      data-id={p.itemId}
    >
      {rarity ? <RarityFx /> : null}
      <button className="ch-tile-hit" data-track={p.track || (p.action ? 'tile_action' : 'tile')} onClick={p.onClick}>
        <span className="ch-tile-art">
          {p.art}
          {p.loading ? <span className="ch-tile-load" aria-label={t('Надеваем')}></span> : null}
          {p.locked ? (
            <span className="ch-tile-lock" aria-hidden="true">
              <Icon id="i-lock" />
            </span>
          ) : null}
        </span>
        <span className="ch-tile-name">{p.name}</span>
        <span className={'ch-tile-status' + statusTone}>{text}</span>
      </button>
      {p.mark ? <span className="ch-tile-mark">{p.mark}</span> : null}
      {p.star ? (
        <button
          className={'ch-tile-star' + (p.star.on ? ' on' : '')}
          aria-label={p.star.on ? t('Убрать из избранного') : t('В избранное')}
          data-track={p.star.on ? 'star_off' : 'star_on'}
          onClick={p.star.toggle}
        >
          <Icon id="i-star" />
        </button>
      ) : null}
      {p.tools ? <span className="ch-tile-tools">{p.tools}</span> : null}
      {p.onRemove ? (
        <button className="ch-tile-del" aria-label={t('Удалить')} data-track="remove" onClick={p.onRemove}>
          <Icon id="i-trash" />
        </button>
      ) : null}
    </div>
  )
}

export function ItemGrid({ children }: { children: ReactNode }) {
  return <div className="ch-grid-items">{children}</div>
}
