import { useUi } from '../../state/ui'
import '../../styles/pixel/hubtile.css'
import { useT } from '../../i18n'

export type HubTileKind = 'wardrobe'

const ART: Record<HubTileKind, string> = {
  wardrobe: '/lobby/capes@2x.png',
}

/** Свой скин уже открывали — «!» на «Моём скине» гаснет. */
const SKIN_SEEN_KEY = 'm-skin-seen'
const skinSeen = () => {
  try {
    return localStorage.getItem(SKIN_SEEN_KEY) === '1'
  } catch {
    return true
  }
}

function go() {
  try {
    localStorage.setItem(SKIN_SEEN_KEY, '1')
  } catch {}
  useUi.getState().setScreen('skins')
}

export function HubTile({ kind, className }: { kind: HubTileKind; className?: string }) {
  const t = useT()
  const skinNew = !skinSeen()
  return (
    <button
      type="button"
      className={'ht ht-' + kind + (skinNew ? ' is-gift' : '') + (className ? ' ' + className : '')}
      data-sound="nav"
      data-track={'tile_' + kind}
      data-section="lobby_tiles"
      onClick={go}
      aria-label={t('Мой скин') + (skinNew ? ': ' + t('Загрузи свой') : '')}
    >
      <span className="ht-frame" aria-hidden="true">
        <span className="ht-plate">
          <span className="ht-rays" />
          <span className="ht-edge-t" />
        </span>
      </span>
      <span className="ht-artbox" aria-hidden="true">
        <img className="ht-art" src={ART[kind]} alt="" draggable={false} />
      </span>
      <span className="ht-band">
        <b className="ht-title">{t('Мой скин')}</b>
        {skinNew ? <span className="ht-sub">{t('Загрузи свой')}</span> : null}
      </span>
      {skinNew ? (
        <span className="ht-gift" aria-hidden="true">
          !
        </span>
      ) : null}
      <span className="px-run-ring" aria-hidden="true" />
    </button>
  )
}
