import { useState } from 'react'
import { Icon } from './Icon'
import { APP_ICONS, chosenIcon, pickAppIcon } from '../lib/appIcon'
import type { AppIconId } from '../lib/appIcon'
import { useT } from '../i18n'
import '../styles/pixel/appicon.css'

export function AppIconPicker() {
  const t = useT()
  const [picked, setPicked] = useState<AppIconId>(() => chosenIcon())
  const pick = (id: AppIconId) => {
    setPicked(id)
    void pickAppIcon(id)
  }
  return (
    <div className="ico-grid" role="radiogroup" aria-label={t('Иконка приложения')}>
      {APP_ICONS.map((i) => (
        <button
          key={i.id}
          type="button"
          role="radio"
          aria-checked={picked === i.id}
          className={'ico-tile' + (picked === i.id ? ' on' : '')}
          onClick={() => pick(i.id)}
        >
          <span className="ico-pic">
            <img src={i.src} alt="" draggable={false} />
          </span>
          <b>{i.name}</b>
          <small>
            {picked === i.id ? (
              <>
                <Icon id="i-check" />
                {t('Выбрана')}
              </>
            ) : null}
          </small>
        </button>
      ))}
    </div>
  )
}
