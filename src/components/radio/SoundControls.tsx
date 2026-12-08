import { useEffect, useState } from 'react'
import { Icon } from '../Icon'
import { radioOn, useMusic } from '../../state/music'
import { playSound, setSoundMode, soundMode } from '../../lib/sound'
import { useT } from '../../i18n'
import '../../styles/pixel/radio.css'


export function SoundControls() {
  const t = useT()
  const music = useMusic((s) => radioOn(s))
  const toggleMusic = useMusic((s) => s.toggleRadio)
  const [ui, setUi] = useState(() => soundMode() === 'all')

  
  useEffect(() => {
    const sync = () => setUi(soundMode() === 'all')
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [])

  return (
    <>
      <button
        className={'wp-btn radio-btn' + (ui ? ' on' : '')}
        aria-pressed={ui}
        aria-label={ui ? t('Выключить звуки') : t('Включить звуки')}
        data-nosound
        onClick={(e) => {
          e.stopPropagation()
          const next = !ui
          setSoundMode(next ? 'all' : 'notify')
          setUi(next)
          if (next) playSound('click')
        }}
      >
        <Icon id={ui ? 'i-volume' : 'i-mute'} />
        {t('Звуки')}
      </button>
      <button
        className={'wp-btn radio-btn' + (music ? ' on' : '')}
        id="musBtn"
        aria-pressed={music}
        aria-label={music ? t('Выключить музыку') : t('Включить музыку')}
        onClick={(e) => {
          e.stopPropagation()
          toggleMusic()
        }}
      >
        <Icon id={music ? 'i-music' : 'i-music-off'} />
        {t('Музыка')}
        <span className="radio-eq" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </button>
    </>
  )
}
