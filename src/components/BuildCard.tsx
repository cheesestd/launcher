import { Icon } from './Icon'
import { BuildIcon } from './playhub/BuildIcon'
import { LOADER_NAME, buildTitle, fmtPlaytime, loaderId, whenText } from '../lib/format'
import { useProfiles } from '../state/profiles'
import { realLaunch } from '../lib/launch'
import { useLobby } from '../state/lobbyMode'
import { useGame } from '../state/game'
import type { PlayStats } from '../ipc/commands'
import { RustBadge } from './build/RustBadge'
import { useT } from '../i18n'

type Profile = ReturnType<typeof useProfiles.getState>['profiles'][number]

export function BuildCard({
  p,
  hours,
  withLast,
}: {
  p: Profile
  hours: PlayStats['builds'][number] | null
  withLast?: boolean
}) {
  const t = useT()
  const selected = useProfiles((s) => s.selected)
  const setSelected = useProfiles((s) => s.setSelected)
  const running = useGame((s) => s.list).includes(p.name)

  const play = () => {
    setSelected(p.name)
    useLobby.getState().pick({ kind: 'build', name: p.name })
    realLaunch(p.name)
  }

  return (
    <button
      className={'card hoverable build-card' + (p.name === selected ? ' selected' : '') + (running ? ' running' : '')}
      data-prof={p.name}
      data-sound="open"
      data-track="build_card"
      data-kind="build"
      data-id={p.name}
      data-src="hub_card"
      data-private
      onClick={play}
    >
      <span className="build-cover" data-nosound aria-label={running ? t('Запустить ещё одну копию') : t('Играть')}>
        <BuildIcon icon={p.icon} name={p.name} size={56} />
        {running ? (
          <span className="build-run">
            <span className="run-dot"></span>
            {t('Запущено')}
          </span>
        ) : null}
        <span className="mini-play" aria-hidden="true">
          <Icon id="i-play" />
        </span>
      </span>
      <span className="build-body">
        <b>{buildTitle(p)}</b>
        <span className="meta">
          {LOADER_NAME(p) + ' · ' + p.version}
          <RustBadge profile={p.name} version={p.version} loader={loaderId(p)} />
        </span>
        {hours ? (
          <span className="meta build-hours">
            <Icon id="i-clock" />
            {fmtPlaytime(hours.seconds) + (withLast && hours.last ? ' · ' + whenText(hours.last) : '')}
          </span>
        ) : null}
      </span>
    </button>
  )
}
