import { useT } from '../i18n'
import { THEMES, useTheme } from '../lib/theme'

export function ThemePicker() {
  const t = useT()
  const theme = useTheme((s) => s.theme)
  const setTheme = useTheme((s) => s.setTheme)
  return (
    <div className="s2-swatches" id="accentSwatches" role="radiogroup" aria-label={t('Тема оформления')}>
      {THEMES.map((item) => (
        <button
          key={item.id}
          type="button"
          role="radio"
          aria-checked={theme === item.id}
          data-acc={item.id}
          aria-label={t(item.name)}
          title={t(item.name)}
          className={'s2-sw' + (theme === item.id ? ' on' : '')}
          style={{ background: item.swatch }}
          onClick={() => setTheme(item.id)}
        ></button>
      ))}
    </div>
  )
}
