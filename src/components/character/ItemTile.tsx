import type { ReactNode } from 'react'
import { Icon } from '../Icon'
import { useT } from '../../i18n'

/** Карточка скина в гардеробе: картинка, название и одна строка статуса. */
export interface ItemTileProps {
  art: ReactNode
  name: string
  /** Строка статуса: «Тонкие руки», «Надето» и т.п. */
  note?: string
  status?: ReactNode
  on?: boolean
  loading?: boolean
  /** Плитка-действие: «Загрузить скин». */
  action?: boolean
  onClick?: () => void
  onRemove?: () => void
  mark?: ReactNode
  /** Внутренние кнопки в углу. */
  tools?: ReactNode
}

export function ItemTile(p: ItemTileProps) {
  const t = useT()
  const status = p.status !== undefined ? p.status : p.on ? t('Надето') : p.note ? <span className="ch-tile-note">{p.note}</span> : null
  return (
    <div className={'ch-tile' + (p.on ? ' on' : '') + (p.action ? ' action' : '')} data-private>
      <button className="ch-tile-hit" data-track={p.action ? 'tile_action' : 'tile'} onClick={p.onClick}>
        <span className="ch-tile-art">
          {p.art}
          {p.loading ? <span className="ch-tile-load" aria-label={t('Надеваем')}></span> : null}
        </span>
        <span className="ch-tile-name">{p.name}</span>
        <span className={'ch-tile-status' + (p.on ? ' on' : p.note && p.status === undefined ? ' note' : '')}>{status}</span>
      </button>
      {p.mark ? <span className="ch-tile-mark">{p.mark}</span> : null}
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
