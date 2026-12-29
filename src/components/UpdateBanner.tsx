import { Icon } from './Icon'
import { useUpdate } from '../state/update'
import { useT } from '../i18n'

export function UpdateBanner() {
  const t = useT()
  const version = useUpdate((s) => s.version)
  const staged = useUpdate((s) => s.staged)
  const downloading = useUpdate((s) => s.downloading)
  const busy = useUpdate((s) => s.busy)
  const failed = useUpdate((s) => s.failed)
  if (!version || downloading || busy) return null
  if (!staged && !failed) return null

  const label = failed
    ? t('Обновление {version}', { version })
    : t('Обновление {version} встанет при выходе', { version })

  return (
    <div className="upd-banner" role="status">
      <Icon id="i-download" />
      <span className="upd-banner-txt">{label}</span>
      <button className="btn sm primary" onClick={() => void import('../lib/updater').then((m) => m.applyUpdate())} disabled={busy}>
        {busy ? (
          <>
            <span className="spin" style={{ width: '14px', height: '14px' }}></span>
            {t('Обновляем…')}
          </>
        ) : (
          <>
            <Icon id={failed ? 'i-download' : 'i-restart'} />
            {failed ? t('Скачать') : t('Обновить')}
          </>
        )}
      </button>
    </div>
  )
}
