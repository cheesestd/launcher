import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { PxIcon } from './PxIcon'
import { AccountMenu } from './AccountMenu'
import { useEconomy } from '../state/economy'
import { Head } from './Head'
import { accKindLabel } from '../lib/format'
import { getAccount, isEpochKind, useAccounts } from '../state/accounts'
import { hasEpochAccount } from '../lib/api'
import { useGameNick } from '../state/gameNick'
import { radioOn, useMusic } from '../state/music'
import { BugPx } from './BugPx'


const FeedbackModal = lazy(() => import('./Feedback').then((m) => ({ default: m.FeedbackModal })))
import { playSound, setSoundMode, soundMode, soundVolume } from '../lib/sound'
import { writePref } from '../lib/prefs'
import { Slider } from './Slider'
import { SKINS_TAKE_OFF_EVENT, SKINS_UPLOAD_EVENT, useTopBar } from '../state/topbar'
import '../styles/pixel/wardrobe-tabs.css'
import { useUi } from '../state/ui'
import type { ScreenId } from '../state/ui'
import { preloadScreen } from '../screens/registry'
import { useT } from '../i18n'




function QuickSound() {
  const t = useT()
  const music = useMusic((s) => radioOn(s))
  const musicLevel = useMusic((s) => s.level)
  const setMusicLevel = useMusic((s) => s.setVolume)
  const toggleMusic = useMusic((s) => s.toggleRadio)
  const [sfxLevel, setSfxLevel] = useState(soundVolume)
  const [ui, setUi] = useState(() => soundMode() === 'all')
  useEffect(() => {
    const sync = () => {
      setUi(soundMode() === 'all')
      setSfxLevel(soundVolume())
    }
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [])
  return (
    <span className="lb-vol-pop lb-quick-pop" role="group" aria-label={t('Звук')}>
      <span className="lb-vol-card lb-quick-card">
        <span className="lb-quick-row">
          <button
            className={'lb-quick-tg' + (ui ? '' : ' off')}
            aria-pressed={ui}
            aria-label={ui ? t('Выключить звуки') : t('Включить звуки')}
            data-track={ui ? 'sound_off' : 'sound_on'}
            data-notip
            data-nosound
            onClick={() => {
              const next = !ui
              setSoundMode(next ? 'all' : 'notify')
              setUi(next)
              if (next) playSound('click')
            }}
          >
            <Icon id={ui ? 'i-volume' : 'i-mute'} />
          </button>
          <Slider
            value={sfxLevel}
            min={0}
            max={100}
            width={130}
            onChange={(v) => {
              setSfxLevel(v)
              writePref('m-sound-vol', String(v))
              playSound('click')
            }}
          />
          <b>{sfxLevel + '%'}</b>
        </span>
        <span className="lb-quick-row">
          <button
            className={'lb-quick-tg' + (music ? '' : ' off')}
            aria-pressed={music}
            aria-label={music ? t('Выключить музыку') : t('Включить музыку')}
            data-track={music ? 'music_off' : 'music_on'}
            data-notip
            onClick={() => toggleMusic()}
          >
            <Icon id={music ? 'i-music' : 'i-music-off'} />
          </button>
          <Slider value={musicLevel} min={0} max={100} width={130} onChange={setMusicLevel} />
          <b>{musicLevel + '%'}</b>
        </span>
      </span>
    </span>
  )
}



function NickStreak() {
  const t = useT()
  const pass = useEconomy((state) => state.pass)
  const streak = pass?.streak ?? 0
  if (streak <= 0) return null
  const pending = pass?.activeToday === false
  return (
    <span
      className={'acc-streak' + (pending ? ' pending' : '')}
      data-tip={t('Серия: {n} дн.', { n: streak })}
    >
      <PxIcon name="flame" size={16} />
      {streak}
    </span>
  )
}

export function Sidebar({ onNav }: { onNav: (s: ScreenId) => void }) {
  const t = useT()
  const screen = useUi((s) => s.screen)
  const topBack = useTopBar((s) => s.back)
  const skinsTab = useUi((s) => s.skinsTab)
  const skinsWorn = useTopBar((s) => s.skinsWorn)
  const rubies = useEconomy((state) => state.play?.balance ?? state.pass?.balance ?? 0)
  useEffect(() => {
    let raf = 0
    const sync = () => {
      raf = 0
      const c = document.querySelector('.app > .content') as HTMLElement | null
      document.documentElement.classList.toggle('tb-scrolled', !!c && c.scrollTop > 48)
    }
    const on = () => {
      if (!raf) raf = requestAnimationFrame(sync)
    }
    document.addEventListener('scroll', on, { capture: true, passive: true })
    on()
    return () => {
      document.removeEventListener('scroll', on, { capture: true })
      cancelAnimationFrame(raf)
      document.documentElement.classList.remove('tb-scrolled')
    }
  }, [screen])
  useAccounts()
  const acc = getAccount()
  const gameName = useGameNick((s) => s.name)
  
  const inGameNick = acc && isEpochKind(acc.kind) && gameName ? gameName : acc ? acc.nick : ''
  const chipRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [fbOpen, setFbOpen] = useState(false)
  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('#accMenu') || t.closest('.account')) return
      setMenuOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [menuOpen])

  const lobby = screen === 'play'

  if (lobby) {
    return (
      
      <>
      <header className="topbar is-lobby">
        <div className="lb-btns">
          <div
            className="lb-btn lb-acc account"
            role="button"
            aria-label={t('Аккаунты')}
            data-track="nav_accounts"
            data-private
            ref={chipRef}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className="ava">
              <Head
                nick={inGameNick || 'MHF_Steve'}
                kind={acc ? acc.kind : undefined}
                uuid={acc?.uuid}
                src={acc && acc.avatar}
                size={56}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </span>
            <span className="lb-acc-txt">
              <span className="acc-nick-row">
                <span className="acc-nick">{inGameNick || t('Гость')}</span>
                <NickStreak />
              </span>
              <i>{acc ? accKindLabel(acc.kind) : t('Войти')}</i>
            </span>
            <Icon id="i-chev-d" />
          </div>
          {}
          <button
            className="lb-btn lb-fb"
            data-sound="open"
            data-track="nav_feedback"
            aria-label={t('Отзыв о лаунчере')}
            onClick={() => setFbOpen(true)}
          >
            <BugPx size={26} light />
          </button>
          {fbOpen ? (
            <Suspense fallback={null}>
              <FeedbackModal onClose={() => setFbOpen(false)} />
            </Suspense>
          ) : null}
          <span className="lb-vol lb-quick">
            <button
              className="lb-btn"
              aria-label={t('Настройки')}
              data-notip
              data-track="nav_settings"
              data-screen="settings"
              onMouseEnter={() => preloadScreen('settings')}
              onClick={() => onNav('settings')}
            >
              <Icon id="i-settings" />
            </button>
            <QuickSound />
          </span>
        </div>
        <AccountMenu open={menuOpen} onClose={() => setMenuOpen(false)} chipRef={chipRef} />
      </header>
      </>
    )
  }

  const SCREEN_TITLE: Partial<Record<ScreenId, string>> = {
    settings: 'Настройки',
  }
  return (
    <header className="topbar tb-clear tb-titled">
      <button
        className="tb-back"
        data-screen="play"
        data-sound="nav"
        data-track={topBack ? 'nav_back' : 'nav_play'}
        aria-label={topBack ? t('Назад') : t('Лобби')}
        onClick={() => (topBack ? topBack() : onNav('play'))}
      >
        <Icon id="i-chev-l" />
      </button>
      {screen === 'skins' ? (
        <div className="wt" role="tablist" aria-label={t('Гардероб')}>
          {([
            ['shop', t('Магазин'), 'ws-shop'],
            ['mine', t('Мои вещи'), 'ws-looks'],
            ['skins', t('Скины'), 'ws-skin'],
          ] as const).map(([key, name, icon]) => (
            <button
              key={key}
              role="tab"
              aria-selected={skinsTab === key}
              className={'wt-b' + (skinsTab === key ? ' on' : '')}
              data-sound="nav"
              onClick={() => useUi.getState().setSkinsTab(key)}
            >
              <PxIcon name={icon} size={18} />
              {name}
              <span className="mk-px-ring" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <b className="tb-title">{t(SCREEN_TITLE[screen] || '')}</b>
      )}
      <div className="tb-right">
        {screen === 'skins' ? (
          <span className="ph-bar">
            {hasEpochAccount() ? (
              <span className="ch-rubies" title={t('Рубины')}>
                <img src="/currency/ruby.png" alt="" />
                {rubies.toLocaleString()}
              </span>
            ) : null}
            {skinsTab === 'mine' || skinsTab === 'skins' ? (
              <>
                <button
                  className="btn md secondary"
                  data-track="skin_take_off_all"
                  disabled={!skinsWorn}
                  onClick={() => window.dispatchEvent(new Event(SKINS_TAKE_OFF_EVENT))}
                >
                  <Icon id="i-x" /> {t('Снять всё')}
                </button>
                <button
                  className="btn md primary"
                  data-sound="open"
                  data-track="skin_upload"
                  onClick={() => window.dispatchEvent(new Event(SKINS_UPLOAD_EVENT))}
                >
                  <Icon id="i-upload" /> {t('Загрузить скин')}
                </button>
              </>
            ) : null}
          </span>
        ) : null}
        <span className="tb-slot" id="tbSlot" />
      </div>
    </header>
  )
}
