import { useEffect, useState } from 'react'
import { GRAPHICS_PRESETS_PUBLIC } from '../lib/graphicsRelease'
import { setGlobalChoice } from '../lib/gfxPresets'
import { readPref, writePref } from '../lib/prefs'
import { showToast, useUi } from '../state/ui'
import { gfxKeepCurrent, gfxUnchosenBuilds } from '../ipc/commands'
import { trackGfxPreset } from '../lib/telemetry'
import { PxIcon } from './PxIcon'
import { useT } from '../i18n'

const INTRO_KEY = 'm-gfx-intro'

export function PresetBanner() {
  const t = useT()
  const logged = useUi((s) => s.logged)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!logged || !GRAPHICS_PRESETS_PUBLIC) return
    if (readPref(INTRO_KEY, '') !== '') return
    let alive = true
    setGlobalChoice('auto')
    void gfxUnchosenBuilds()
      .then((list) => {
        if (!alive || !Array.isArray(list) || list.length === 0) return
        setOpen(true)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [logged])

  if (!open || !logged) return null

  const keep = () => {
    writePref(INTRO_KEY, 'keep')
    setOpen(false)
    trackGfxPreset('auto', { action: 'keep_current' })
    void gfxKeepCurrent().catch((e) => console.warn('[gfx] keep current', e))
    showToast(t('Оставили нынешние настройки'))
  }

  const choose = () => {
    writePref(INTRO_KEY, 'presets')
    setOpen(false)
    trackGfxPreset('auto', { action: 'open_presets' })
    useUi.getState().openSettings('game')
  }

  return (
    <div className="modal-bg open vis" style={{ zIndex: 980 }}>
      <div className="modal gfx-intro-modal" role="dialog" aria-modal="true" aria-labelledby="gfxIntroTitle">
        <div className="gfx-intro-head">
          <span className="gfx-intro-icon" aria-hidden="true">
            <PxIcon name="zap" size={30} />
          </span>
          <h3 id="gfxIntroTitle">{t('Пресеты графики')}</h3>
        </div>
        <div className="sub">
          {t('Сейчас выбрано «Авто». Твои нынешние настройки игры не тронуты — можно оставить их или выбрать пресет.')}
        </div>
        <div className="gfx-intro-actions">
          <button className="btn sm secondary" onClick={keep}>
            {t('Оставить')}
          </button>
          <button className="btn sm primary" onClick={choose}>
            {t('Выбрать пресеты')}
          </button>
        </div>
      </div>
    </div>
  )
}
