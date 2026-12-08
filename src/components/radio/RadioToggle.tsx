import { Icon } from '../Icon'
import { radioOn, useMusic } from '../../state/music'
import { useT } from '../../i18n'
import '../../styles/pixel/radio.css'


export function RadioToggle() {
  const t = useT()
  const on = useMusic((s) => radioOn(s))
  const toggle = useMusic((s) => s.toggleRadio)
  return (
    <button
      className={'wp-btn radio-btn' + (on ? ' on' : '')}
      id="musBtn"
      aria-pressed={on}
      aria-label={on ? t('Выключить радио') : t('Включить радио')}
      onClick={(e) => {
        e.stopPropagation()
        toggle()
      }}
    >
      <Icon id={on ? 'i-music' : 'i-music-off'} />
      {t('Радио')}
      <span className="radio-eq" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  )
}
