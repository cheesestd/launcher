import { Icon } from './Icon'
import { usePackInstall } from '../state/packInstall'
import { useT } from '../i18n'

export function PackBanner() {
  const t = useT()
  const phase = usePackInstall((s) => s.phase)
  const pct = usePackInstall((s) => s.pct)
  const msg = usePackInstall((s) => s.msg)
  const error = usePackInstall((s) => s.error)
  const status = usePackInstall((s) => s.status)
  const update = usePackInstall((s) => s.update)
  const pause = usePackInstall((s) => s.pause)
  const resume = usePackInstall((s) => s.resume)
  const cancel = usePackInstall((s) => s.cancel)

  if (phase === 'idle' || phase === 'checking') return null

  const label =
    phase === 'error'
      ? t('Сборка: {error}', { error })
      : phase === 'ready'
        ? t('Доступно обновление сборки {version}', { version: status?.version ?? '' })
        : phase === 'paused'
          ? t('Загрузка сборки на паузе · {pct}%', { pct: Math.round(pct) })
          : msg || t('Обновляем сборку…')

  return (
    <div className="upd-banner" role="status">
      <Icon id={phase === 'error' ? 'i-alert' : 'i-download'} />
      <span className="upd-banner-txt">{label}</span>
      {phase === 'downloading' ? (
        <>
          <span className="upd-banner-pct">{Math.round(pct)}%</span>
          <button className="btn sm ghost" onClick={() => void pause()}>
            {t('Пауза')}
          </button>
          <button className="btn sm ghost" onClick={() => void cancel()}>
            {t('Отмена')}
          </button>
        </>
      ) : null}
      {phase === 'paused' ? (
        <>
          <button className="btn sm primary" onClick={() => void resume()}>
            {t('Продолжить')}
          </button>
          <button className="btn sm ghost" onClick={() => void cancel()}>
            {t('Отмена')}
          </button>
        </>
      ) : null}
      {phase === 'ready' ? (
        <button className="btn sm primary" onClick={() => void update()}>
          <Icon id="i-download" />
          {t('Обновить')}
        </button>
      ) : null}
      {phase === 'error' ? (
        <button className="btn sm primary" onClick={() => void update()}>
          <Icon id="i-restart" />
          {t('Повторить')}
        </button>
      ) : null}
    </div>
  )
}
