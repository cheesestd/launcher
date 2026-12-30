import { PxIcon } from '../PxIcon'
import { useT } from '../../i18n'

export interface Section {
  key: string
  name: string
  icon: string
  alert?: boolean
}

export function SectionBar({
  sections,
  active,
  onPick,
}: {
  sections: Section[]
  active: string
  onPick: (key: string) => void
}) {
  const t = useT()
  return (
    <div className="wd-bar">
      <span className="mk-px-ring" aria-hidden="true" />
      <div className="wd-chips" role="tablist" aria-label={t('Разделы гардероба')}>
        {sections.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={s.key === active}
            className={'wd-b' + (s.key === active ? ' on' : '')}
            data-sound="nav"
            data-track={'wardrobe_tab_' + s.key}
            onClick={() => onPick(s.key)}
          >
            {s.icon === 'calendar' ? (
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17 3H21C21.5523 3 22 3.44772 22 4V20C22 20.5523 21.5523 21 21 21H3C2.44772 21 2 20.5523 2 20V4C2 3.44772 2.44772 3 3 3H7V1H9V3H15V1H17V3ZM4 9V19H20V9H4ZM6 11H8V13H6V11ZM11 11H13V13H11V11ZM16 11H18V13H16V11Z" />
              </svg>
            ) : (
              <PxIcon name={s.icon} size={18} />
            )}
            <span className="wd-label">{s.name}</span>
            {s.alert ? <i className="ch-slot-alert" aria-label={t('Есть награда')} /> : null}
            <span className="mk-px-ring" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}

export interface Chip {
  key: string
  name: string
  count?: number
}

export function ChipRow({
  chips,
  active,
  onPick,
}: {
  chips: Chip[]
  active: string
  onPick: (key: string) => void
}) {
  if (chips.length < 2) return null
  return (
    <div className="segs ch-chips" role="tablist">
      {chips.map((c) => (
        <button
          key={c.key}
          role="tab"
          aria-selected={c.key === active}
          className={'seg' + (c.key === active ? ' on' : '')}
          data-track={'wardrobe_chip_' + c.key}
          onClick={() => onPick(c.key)}
        >
          {c.name}
          {c.count ? <small>{c.count}</small> : null}
        </button>
      ))}
    </div>
  )
}
