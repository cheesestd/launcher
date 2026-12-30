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
import { cancelWebLogin, copyUserCode, copyVerifyLink, startWebLogin, useLogin } from '../state/login'
import '../styles/pixel/login.css'

const SAFETY_URL = 'https://t.me/siiam96'

function Brand() {
  return (
    <div className="brand-lockup">
      <img src="/brand/epoch-emblem.png" alt="Epoch Launcher" draggable={false} />
    </div>
  )
}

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
    <div className="login-form lg3-form">
      <Brand />
      <h1>{t('Вход в Epoch')}</h1>
      <p className="sub">{t('Нет аккаунта — создастся при входе')}</p>

      {busy ? (
        <>
          {code ? (
            <button className="lg3-code" aria-label={t('Скопировать код')} data-notip onClick={() => void copyUserCode()}>
              {code.split('').map((c, i) => (c === '-' ? <i key={i} /> : <b key={i}>{c}</b>))}
            </button>
          ) : null}
          <div className="lg3-acts">
            {code ? (
              <button className="btn lg primary lg3-main" data-autofocus onClick={() => void startWebLogin(true)}>
                <Icon id="i-shield" />
                {t('Открыть страницу')}
              </button>
            ) : null}
            {code ? (
              <button className="btn lg secondary" onClick={copyVerifyLink}>
                {t('Копировать ссылку')}
              </button>
            ) : null}
            <button className="btn lg secondary" onClick={cancelWebLogin}>
              {t('Отмена')}
            </button>
          </div>
          {!code ? <p className="lg3-hint">{t('Ждём подтверждения…')}</p> : null}
        </>
      ) : (
        <div className="lg3-acts">
          <button className="btn lg primary lg3-main" data-autofocus onClick={() => void startWebLogin()}>
            <Icon id="i-shield" />
            {t('Войти через аккаунт Epoch')}
          </button>
        </div>
      )}

      {login.hintShown && login.hintText ? <p className="lg3-hint">{login.hintText}</p> : null}

      <p className="lg3-trust">
        <Icon id="i-shield" />
        {t('Пароль — только на сайте Epoch')}
      </p>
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
    <div className="login-form lg3-form">
      <Brand />
      <h1>{t('Игровой аккаунт')}</h1>
      <p className="sub">{t('Как будешь играть?')}</p>
      {kind ? (
        <div className="lg3-plate">
          <KindPanel kind={kind} onBack={() => setKind(null)} onDone={() => undefined} onSafety={() => openExt(SAFETY_URL)} />
        </div>
      ) : (
        <>
          <div className="lg3-acts lg3-acts-col">
            <button className="btn lg primary lg3-main" data-track="first_run_licence" onClick={() => setKind('microsoft')}>
              <PxIcon name="mc-grass" size={24} />
              {t('Лицензия')}
            </button>
            <button className="btn lg secondary lg3-offline" data-track="first_run_offline" onClick={() => setKind('offline')}>
              <b>{t('Офлайн')}</b>
              <span>{t('нет Realms и нет лицензионных серверов')}</span>
            </button>
          </div>
          <LicenceBuyLink className="lg3-buy" track="first_run" />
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
    <div id="scr-login" className={'lg3' + (on ? ' on' : '')} onMouseMove={onMove}>
      <img className="lg3-bg" src="/bg/bg2-wide.webp" alt="" draggable={false} />
      <i className="lg3-shade" aria-hidden="true" />
      <LangPicker className="lg3-lang" />
      <div className="lg3-art">
        <img ref={artRef} src="/plus/hero-gold.webp" alt="" draggable={false} />
      </div>
      {stage === 'epoch' ? <EpochAuthStep onAuthed={() => setStage('game')} /> : <GameAccountStep />}
    </div>
  )
}
