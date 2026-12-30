import { useUi } from '../../state/ui'
import { useEconomy } from '../../state/economy'
import '../../styles/pixel/hubtile.css'
import { useT } from '../../i18n'

export type HubTileKind = 'pass' | 'wardrobe'

const ART: Record<HubTileKind, string> = {
  pass: '/lobby/skins@2x.png',
  wardrobe: '/lobby/capes@2x.png',
}

const SKIN_SEEN_KEY = 'm-skin-seen'
const skinSeen = () => {
  try {
    return localStorage.getItem(SKIN_SEEN_KEY) === '1'
  } catch {
    return true
  }
}

function go(kind: HubTileKind) {
  if (kind === 'pass') {
    useUi.getState().setSkinsTab('shop', 'calendar')
    useUi.getState().setScreen('skins')
    return
  }
  try {
    localStorage.setItem(SKIN_SEEN_KEY, '1')
  } catch {}
  useUi.getState().setSkinsTab('mine')
  useUi.getState().setScreen('skins')
}

export function HubTile({ kind, className }: { kind: HubTileKind; className?: string }) {
  const t = useT()
  const skinNew = kind === 'wardrobe' && !skinSeen()
  const pass = useEconomy((s) => s.pass)
  const claimable = pass?.rewards.filter((cell) => cell.claimable).length ?? 0
  const hot = kind === 'wardrobe' ? skinNew : claimable > 0
  const title = kind === 'pass' ? t('Календарь') : t('Мой скин')
  const passSub = claimable > 0
    ? t('Награда ждёт')
    : pass && pass.streak > 0
      ? t('Серия: {n} дн.', { n: pass.streak })
      : t('Начни серию')
  const sub = kind === 'pass' ? passSub : skinNew ? t('Загрузи свой') : null
  return (
    <button
      type="button"
      className={'ht ht-' + kind + (hot ? ' is-gift' : '') + (className ? ' ' + className : '')}
      data-sound="nav"
      data-track={'tile_' + kind}
      data-section="lobby_tiles"
      onClick={() => go(kind)}
      aria-label={title + (sub ? ': ' + sub : '')}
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
        <b className="ht-title">{title}</b>
        {sub ? <span className="ht-sub">{sub}</span> : null}
      </span>
      {hot ? (
        <span className="ht-gift" aria-hidden="true">
          !
        </span>
      ) : null}
      <span className="px-run-ring" aria-hidden="true" />
    </button>
  )
}
