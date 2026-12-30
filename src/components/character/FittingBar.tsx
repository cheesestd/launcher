import type { ReactNode } from 'react'
import { Icon } from '../Icon'
import { useT } from '../../i18n'
import { plural } from '../../lib/format'
import { swatch } from '../../lib/rarity'

export interface FitPiece {
  id: string
  name: string
  slot: string
  art: ReactNode
  note?: string
  loading?: boolean
  tones?: { name: string; color?: string | null; title?: string }[]
  tone?: string
}

export function FittingBar({
  pieces,
  busy,
  canWear = true,
  buy,
  onPick,
  onRemove,
  onTone,
  onClear,
  onWear,
}: {
  pieces: FitPiece[]
  busy?: boolean
  canWear?: boolean
  buy?: { amount: number; label: string; onBuy: () => void } | null
  onPick?: (id: string) => void
  onRemove: (id: string) => void
  onTone: (id: string, tone: string) => void
  onClear: () => void
  onWear: () => void
}) {
  const t = useT()
  if (!pieces.length) return null
  const count = plural(pieces.length, t('{n} вещь', { n: pieces.length }), t('{n} вещи', { n: pieces.length }), t('{n} вещей', { n: pieces.length }))
  return (
    <div className="ch-fit ch-set" aria-label={t('Примерка')} data-section="fitting">
      <div className="ch-set-head">
        <b>{t('Примерка')}</b>
        <small>{count}</small>
        <button className="btn sm ghost" disabled={busy} data-track="fitting_clear" onClick={onClear}>
          {t('Сбросить')}
        </button>
      </div>
      <div className="ch-set-list">
        {pieces.map((piece) => (
          <div key={piece.id} className={'ch-set-item' + (piece.loading ? ' is-loading' : '')}>
            <button
              className="ch-set-art"
              title={piece.name}
              aria-label={piece.name}
              data-track="fitting_piece"
              data-kind="item"
              data-id={piece.id}
              onClick={() => onPick?.(piece.id)}
            >
              {piece.art}
            </button>
            <button className="ch-set-off" aria-label={t('Убрать')} title={t('Убрать')} disabled={busy} data-track="fitting_remove" onClick={() => onRemove(piece.id)}>
              <Icon id="i-x" />
            </button>
            <span className="ch-set-price">{piece.note ?? t('твоя')}</span>
            {(piece.tones?.length ?? 0) > 1 ? (
              <span className="ch-fit-tones">
                {(piece.tones ?? []).map((tone) => (
                  <button
                    key={tone.name}
                    className={'ch-tone' + (piece.tone === tone.name ? ' on' : '')}
                    style={{ background: swatch(tone.color) }}
                    aria-label={tone.title || tone.name}
                    title={tone.title || tone.name}
                    data-track="fitting_tone"
                    onClick={() => onTone(piece.id, tone.name)}
                  />
                ))}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {canWear || buy ? (
        <div className="ch-fit-buy">
          {canWear ? (
            <button className="btn md primary" disabled={busy} data-track="fitting_wear" onClick={onWear}>
              {t('Надеть')}
            </button>
          ) : null}
          {buy ? (
            <button className="btn md secondary" disabled={busy} data-track="fitting_buy" onClick={buy.onBuy}>
              <img src="/currency/ruby.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
              <b>{buy.amount}</b> {buy.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
