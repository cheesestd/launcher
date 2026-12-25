import { Icon } from './Icon'
import { usePackInstall } from '../state/packInstall'
import { uiConfirm } from '../state/confirm'
import { useT } from '../i18n'

export function PackBanner() {
  const t = useT()
  const phase = usePackInstall((s) => s.phase)
  const pct = usePackInstall((s) => s.pct)
  const msg = usePackInstall((s) => s.msg)
  const error = usePackInstall((s) => s.error)
  const status = usePackInstall((s) => s.status)
  const action = usePackInstall((s) => s.action)
  const update = usePackInstall((s) => s.update)
  const verify = usePackInstall((s) => s.verify)
  const repair = usePackInstall((s) => s.repair)
  const reinstall = usePackInstall((s) => s.reinstall)
  const removeOldAndUpdate = usePackInstall((s) => s.removeOldAndUpdate)
  const pause = usePackInstall((s) => s.pause)
  const resume = usePackInstall((s) => s.resume)
  const cancel = usePackInstall((s) => s.cancel)

  if (phase === 'idle' || phase === 'checking') return null

  const legacy = !!status?.legacy
  const legacyReady = phase === 'ready' && legacy
  const legacyUpdate = legacyReady && !!status?.update

  const label =
    phase === 'error'
      ? t('Сборка: {error}', { error })
      : phase === 'ready'
        ? legacyReady
          ? legacyUpdate
            ? t('Вышла новая сборка {version}', { version: status?.version ?? '' })
            : t('Старая сборка ещё установлена')
          : t('Вышло обновление сборки версия {version}', { version: status?.version ?? '' })
        : phase === 'paused'
          ? t('Загрузка сборки на паузе · {pct}%', { pct: Math.round(pct) })
          : msg || t('Обновляем сборку…')

  const retry = () => {
    if (action === 'reinstall') void reinstall()
    else if (action === 'repair') void repair()
    else if (action === 'verify') void verify()
    else void update()
  }

  const confirmLegacy = async () => {
    const ok = await uiConfirm(
      t('Удалить старую сборку и скачать {name} {version}? Миры, скриншоты и настройки старой сборки будут удалены безвозвратно.', {
        name: 'Epoch: Evolution',
        version: status?.version ?? '',
      }),
      { title: t('Новая сборка'), confirmLabel: t('Удалить и скачать') },
    )
    if (ok) await removeOldAndUpdate()
  }

  return (
    <div className="upd-banner" role="status">
      <Icon id={phase === 'error' ? 'i-alert' : 'i-download'} />
      <span className="upd-banner-txt">{label}</span>
      {phase === 'downloading' || phase === 'paused' || phase === 'done' ? (
        <span className="upd-banner-bar" aria-hidden="true">
          <i style={{ width: Math.max(0, Math.min(100, Math.round(pct))) + '%' }} />
        </span>
      ) : null}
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
        legacyReady ? (
          <button className="btn sm primary" onClick={() => void confirmLegacy()}>
            <Icon id="i-download" />
            {legacyUpdate ? t('Обновить') : t('Удалить старую')}
          </button>
        ) : (
          <button className="btn sm primary" onClick={() => void update()}>
            <Icon id="i-download" />
            {t('Обновить')}
          </button>
        )
      ) : null}
      {phase === 'error' ? (
        <button className="btn sm primary" onClick={retry}>
          <Icon id="i-restart" />
          {t('Повторить')}
        </button>
      ) : null}
    </div>
  )
}
