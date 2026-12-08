import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { AccountMenu } from './AccountMenu'
import { Head } from './Head'
import { accKindLabel } from '../lib/format'
import { getAccount, isEpochKind, useAccounts } from '../state/accounts'
import { useGameNick } from '../state/gameNick'
import { radioOn, useMusic } from '../state/music'
import { BugPx } from './BugPx'

// Окно отзыва открывают редко: его код — отдельный чанк.
const FeedbackModal = lazy(() => import('./Feedback').then((m) => ({ default: m.FeedbackModal })))
import { playSound, setSoundMode, soundMode, soundVolume } from '../lib/sound'
import { writePref } from '../lib/prefs'
import { Slider } from './Slider'
import { useTopBar } from '../state/topbar'
import { useUi } from '../state/ui'
import type { ScreenId } from '../state/ui'
import { preloadScreen } from '../screens/registry'
import { useT } from '../i18n'

/* Навигация как в Brawl Stars: у каждого раздела ровно один вход (владелец
   23.09.2026: «всё дублируется»). В лобби вкладок нет — разделы живут на сцене,
   здесь только кошелёк, настройки и аккаунт в углу. На остальных экранах —
   шапка с «← Лобби» и ходом запуска. Имя компонента осталось Sidebar, чтобы не
   трогать раскладку App.tsx. */
/** Две квадратные кнопки лобби: звуки интерфейса и музыка (по умолчанию играет). */
/**
 * Быстрый звук под шестерёнкой (владелец 12.10.2026: «музыку и звуки — в
 * настройки, но чтобы школьник нашёл»). Кнопок звука и музыки в полосе больше
 * нет: всё живёт в «Настройки → Звук», а навёл на шестерёнку — выключил или
 * убавил, не заходя.
 */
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

/** Вкладки хаба в верхней полосе: библиотека (во что играть) и ресурсы (каталог). */
/** libLabel — «Мои сборки» в раскладке «Классика», где так же назван пункт панели. */
export function Sidebar({ onNav }: { onNav: (s: ScreenId) => void }) {
  const t = useT()
  const screen = useUi((s) => s.screen)
  const topBack = useTopBar((s) => s.back)
  useAccounts()
  const acc = getAccount()
  const gameName = useGameNick((s) => s.name)
  // The Epoch game profile has its own name, and that is what the server sees.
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
      /* Лобби: справа вверху — аккаунт, отзыв и настройки. */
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
                src={acc && acc.avatar}
                size={56}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </span>
            <span className="lb-acc-txt">
              <span className="acc-nick-row">
                <span className="acc-nick">{inGameNick || t('Гость')}</span>
              </span>
              <i>{acc ? accKindLabel(acc.kind) : t('Войти')}</i>
            </span>
            <Icon id="i-chev-d" />
          </div>
          {/* Отзыв и баги — зелёный «жучок» между чатом и настройками (16:41). */}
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

  return (
    /* Внутренние экраны: возврат в лобби и ход запуска; заголовок у экрана свой. */
    <header className="topbar">
      {/* Счётчик вынесен на угол кнопки: внутри его срезает скругление. */}
      <span className="tb-back-wrap">
        <button
          className="tb-back"
          data-screen="play"
          data-sound="nav"
          data-track={topBack ? 'nav_back' : 'nav_play'}
          onClick={() => (topBack ? topBack() : onNav('play'))}
        >
          <Icon id="i-chev-l" />
          {topBack ? t('Назад') : t('Лобби')}
        </button>
      </span>
      {/* «Библиотека | Ресурсы» — в самой верхней полосе, по центру
          (владелец 24.09.2026, 17:24). */}
      <div className="tb-right">
        {/* Слот верхней полосы: хостинг ставит сюда действия,
            на один уровень с «← Лобби» (владелец 25.09.2026: убрать крупный
            заголовок, кошелёк — наверх). Экран заполняет его через TopbarPortal. */}
        <span className="tb-slot" id="tbSlot" />
      </div>
    </header>
  )
}
