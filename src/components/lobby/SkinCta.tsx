import { Icon } from '../Icon'
import { useT } from '../../i18n'
import { useBareSkin } from '../../state/bareSkin'
import { setScreen } from '../../state/ui'


export function SkinCta() {
  const t = useT()
  const bare = useBareSkin((s) => s.bare)
  if (!bare) return null
  return (
    <button className="btn lobby-wardrobe lobby-skin-cta" data-sound="open" data-track="lobby_skin_cta" onClick={() => setScreen('skins')}>
      <Icon id="i-shirt" />
      {t('Сменить скин')}
    </button>
  )
}
