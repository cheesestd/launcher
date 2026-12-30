import { useState, type ReactNode } from 'react'
import { Icon } from '../Icon'
import { OUTFIT_NAME_MAX, OUTFITS_LIMIT, type Outfit } from '../../state/outfits'
import { ItemGrid, ItemTile } from './ItemTile'
import { useT } from '../../i18n'
import { plural } from '../../lib/format'

const things = (n: number, t: (key: string, vars?: Record<string, string | number>) => string) =>
  plural(n, t('{n} вещь', { n }), t('{n} вещи', { n }), t('{n} вещей', { n }))

export function Outfits({
  list,
  activeId,
  busyId,
  art,
  currentArt,
  onSave,
  onWear,
  onRename,
  onRemove,
}: {
  list: Outfit[]
  activeId: string | null
  busyId: string | null
  art: (outfit: Outfit) => ReactNode
  currentArt: ReactNode
  onSave: () => void
  onWear: (outfit: Outfit) => void
  onRename: (id: string, name: string) => void
  onRemove: (outfit: Outfit) => void
}) {
  const t = useT()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const startEdit = (outfit: Outfit) => {
    setEditing(outfit.id)
    setDraft(outfit.name)
  }
  const commit = () => {
    if (editing) onRename(editing, draft)
    setEditing(null)
  }

  return (
    <ItemGrid>
      {list.length < OUTFITS_LIMIT ? (
        <ItemTile
          action
          art={
            <span className="ch-action-art">
              {currentArt}
              <span className="ch-action-plus">
                <Icon id="i-plus" />
              </span>
            </span>
          }
          name={list.length ? t('Новый образ') : t('Сохранить образ')}
          status={t('{n} из {max}', { n: list.length, max: OUTFITS_LIMIT })}
          onClick={onSave}
        />
      ) : null}
      {list.map((outfit) =>
        editing === outfit.id ? (
          <div key={outfit.id} className="sic sic-v on">
            <div className="sic-pick">
              <span className="sic-art">{art(outfit)}</span>
              <span className="sic-name sic-edit-name">
                <input
                  className="ch-look-input"
                  value={draft}
                  maxLength={OUTFIT_NAME_MAX}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commit()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
              </span>
            </div>
            <span className="mk-px-ring sic-ring" aria-hidden="true" />
          </div>
        ) : (
          <div key={outfit.id} className="ch-look-wrap" onDoubleClick={() => startEdit(outfit)}>
            <ItemTile
              art={art(outfit)}
              name={outfit.name}
              on={outfit.id === activeId}
              loading={outfit.id === busyId}
              status={outfit.id === activeId ? t('Надет') : things(outfit.cosmetics.length + 1, t)}
              kind="outfit"
              onClick={busyId ? undefined : () => onWear(outfit)}
              tools={
                <>
                  <button aria-label={t('Переименовать')} data-track="outfit_rename" onClick={() => startEdit(outfit)}>
                    <Icon id="i-edit" />
                  </button>
                  <button aria-label={t('Удалить')} data-track="outfit_remove" onClick={() => onRemove(outfit)}>
                    <Icon id="i-trash" />
                  </button>
                </>
              }
            />
          </div>
        ),
      )}
    </ItemGrid>
  )
}
