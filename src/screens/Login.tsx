import { useEffect, useRef, useState } from 'react'
import { PxIcon } from '../components/PxIcon'
import { Icon } from '../components/Icon'
import { LicenceBuyLink, type GameAccountKind } from '../components/AccountChoice'
import { KindPanel } from '../modals/AccountAdd'
import { LangPicker } from '../components/LangPicker'
import { useT } from '../i18n'
import { finishFirstRun } from '../state/firstRun'
import { isEpochKind, isGameAccountKind, useAccounts } from '../state/accounts'
import { refreshGameNick } from '../state/gameNick'
import { hasEpochAccount, openExt } from '../lib/api'
import { SECRETS_CHANGED_EVENT } from '../lib/secure'
import { cancelWebLogin, copyUserCode, startWebLogin, useLogin } from '../state/login'
import { PixelField } from '../components/lobby/PixelField'
import '../styles/pixel/login.css'

const SAFETY_URL = 'https://t.me/siiam96'

function EpochAuthStep({ onAuthed }: { onAuthed: () => void }) {
  const t = useT()
  const login = useLogin()
  const done = useLogin((s) => s.done)
  const seenDone = useRef(done)

  useEffect(() => {
    if (done === seenDone.current) return
    seenDone.current = done
    onAuthed()
  }, [done, onAuthed])

  const busy = login.webBusy
  const code = login.userCode

  return (
    <div className="login-form lg2-card">
      <img className="lg2-emblem" src="/brand/epoch-emblem.png" alt="" />
      <LangPicker className="lg2-lang" />
      <h1>{t('Вход в Epoch')}</h1>
      <p className="sub">{t('Нет аккаунта — создастся при входе')}</p>

      {busy && code ? (
        <>
          <button className="acc-code" aria-label={t('Скопировать код')} onClick={() => void copyUserCode()}>
            <span>{code}</span>
            <Icon id="i-copy" />
          </button>
          <div className="lg2-actions">
            <button className="btn sm secondary" style={{ flex: 1 }} onClick={() => void startWebLogin(true)}>
              {t('Открыть страницу')}
            </button>
            <button className="btn sm ghost" onClick={cancelWebLogin}>
              {t('Отмена')}
            </button>
          </div>
          {login.hintText ? <p className="faint-note lg2-hint">{login.hintText}</p> : null}
        </>
      ) : (
        <button className="btn lg primary lg2-main" disabled={busy} onClick={() => void startWebLogin()}>
          <Icon id="i-shield" />
          {busy ? t('Ждём подтверждения…') : t('Войти через аккаунт Epoch')}
        </button>
      )}

      <div className="lg2-secure">
        <Icon id="i-shield" />
        <span>{t('Пароль — только на сайте Epoch')}</span>
      </div>
    </div>
  )
}

function GameAccountStep() {
  const t = useT()
  const [kind, setKind] = useState<GameAccountKind | null>('microsoft')
  const added = useAccounts((s) => s.list.some((a) => isGameAccountKind(a.kind)))

  useEffect(() => {
    void refreshGameNick()
  }, [])

  useEffect(() => {
    if (added) finishFirstRun()
  }, [added])

  return (
    <div className="login-form lg2-card">
      <img className="lg2-emblem" src="/brand/epoch-emblem.png" alt="" />
      <LangPicker className="lg2-lang" />
      <h1>{t('Игровой аккаунт')}</h1>
      <p className="sub">{t('Как будешь играть?')}</p>
      {kind ? (
        <KindPanel kind={kind} onBack={() => setKind(null)} onDone={() => undefined} onSafety={() => openExt(SAFETY_URL)} />
      ) : (
        <>
          <button className="btn lg primary lg2-main" data-track="first_run_licence" onClick={() => setKind('microsoft')}>
            <PxIcon name="mc-grass" size={24} />
            {t('Лицензия')}
          </button>
          <button className="btn md secondary lg2-guest lg2-offline" data-track="first_run_offline" onClick={() => setKind('offline')}>
            <b>{t('Офлайн')}</b>
            <span>{t('нет Realms и нет лицензионных серверов')}</span>
          </button>
          <LicenceBuyLink className="lg2-buy" track="first_run" />
        </>
      )}
    </div>
  )
}

export function Login({ on }: { on: boolean }) {
  const artRef = useRef<HTMLImageElement>(null)
  const [stage, setStage] = useState<'epoch' | 'game'>(() =>
    hasEpochAccount() && useAccounts.getState().list.some((a) => isEpochKind(a.kind)) ? 'game' : 'epoch',
  )
  const epochAccount = useAccounts((s) => s.list.some((a) => isEpochKind(a.kind)))

  useEffect(() => {
    const sync = () => setStage(hasEpochAccount() && useAccounts.getState().list.some((a) => isEpochKind(a.kind)) ? 'game' : 'epoch')
    sync()
    window.addEventListener(SECRETS_CHANGED_EVENT, sync)
    return () => window.removeEventListener(SECRETS_CHANGED_EVENT, sync)
  }, [epochAccount])

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width - 0.5) * 14
    if (artRef.current) artRef.current.style.transform = 'translateX(' + x + 'px)'
  }

  return (
    <div id="scr-login" className={'lg2' + (on ? ' on' : '')} onMouseMove={onMove}>
      {}
      <PixelField on={on} />
      <div className="login-wrap lg2-wrap">
        {stage === 'epoch' ? <EpochAuthStep onAuthed={() => setStage('game')} /> : <GameAccountStep />}
        <div className="login-art lg2-art">
          <img ref={artRef} src="/plus/hero-gold.webp" alt="" />
          <span className="lg2-shadow" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
