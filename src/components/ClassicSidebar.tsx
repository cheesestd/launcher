import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { AccountMenu } from './AccountMenu'
import { Head } from './Head'
import { accKindLabel } from '../lib/format'
import { getAccount, isEpochKind, useAccounts } from '../state/accounts'
import { useGameNick } from '../state/gameNick'
import { useUi } from '../state/ui'
import type { ScreenId } from '../state/ui'
import { PL_STAGES, cancelPrelaunch } from '../lib/launch'
import { preloadScreen } from '../screens/registry'
import { t, tx, useT } from '../i18n'

const NAV: { id: ScreenId; icon: string; label: string }[] = [
  { id: 'play', icon: 'i-play', get label() { return t('Играть') } },
  { id: 'skins', icon: 'i-shirt', get label() { return t('Скины') } },
]

const NAV_BOTTOM: { id: ScreenId; icon: string; label: string }[] = [{ id: 'settings', icon: 'i-settings', get label() { return t('Настройки') } }]

export function ClassicSidebar({ onNav }: { onNav: (s: ScreenId) => void }) {
  const t = useT()
  const screen = useUi((s) => s.screen)
  const prelaunch = useUi((s) => s.prelaunch)
  useAccounts()
  const acc = getAccount()
  const gameName = useGameNick((s) => s.name)
  // The Epoch game profile has its own name, and that is what the server sees.
  const inGameNick = acc && isEpochKind(acc.kind) && gameName ? gameName : acc ? acc.nick : ''
  const otherAccountNick = acc && inGameNick !== acc.nick ? acc.nick : ''
  const chipRef = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('m-cl-side-collapsed') === '1'
    } catch {
      return false
    }
  })
  const toggleCollapsed = () =>
    setCollapsed((v) => {
      const nv = !v
      try {
        localStorage.setItem('m-cl-side-collapsed', nv ? '1' : '0')
      } catch {}
      return nv
    })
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

  return (
    <aside className={'sidebar' + (collapsed ? ' collapsed' : '')}>
      <button
        className="side-collapse"
        data-tip={collapsed ? t('Развернуть меню') : t('Свернуть меню')}
        aria-label={collapsed ? t('Развернуть меню') : t('Свернуть меню')}
        onClick={toggleCollapsed}
      >
        <span className="side-collapse-ic">
          <Icon id={collapsed ? 'i-chev-r' : 'i-chev-l'} />
        </span>
        <span className="nav-label">{t('Свернуть')}</span>
      </button>

      <nav className="nav-group">
        {NAV.map((n) => (
          <button
            key={n.label}
            className={'nav-item' + (screen === n.id ? ' active' : '')}
            data-screen={n.id}
            data-tip={n.label}
            onMouseEnter={() => preloadScreen(n.id)}
            onFocus={() => preloadScreen(n.id)}
            onClick={() => onNav(n.id)}
          >
            <Icon id={n.icon} />
            <span className="nav-label">{n.label}</span>
          </button>
        ))}
      </nav>

      <div className="side-spacer"></div>

      {prelaunch.open ? (
        <>
          <div className="dl-card">
            <div className="dl-top">
              <Icon id="i-download" />
              <span className="dl-name">{tx(prelaunch.msg || prelaunch.sub)}</span>
              <span className="dl-pct" id="dlPct">
                {Math.round(prelaunch.pct)}%
              </span>
            </div>
            <div className="dl-track">
              <div className="dl-fill" id="dlFill" style={{ width: prelaunch.pct + '%' }}></div>
            </div>
            <div className="dl-steps">
              {PL_STAGES.map((st, i) => (
                <div key={st} className={'dl-step' + (i < prelaunch.stage ? ' done' : i === prelaunch.stage ? ' act' : '')}>
                  <span className="dl-step-ic">
                    {i < prelaunch.stage ? <Icon id="i-check" /> : i === prelaunch.stage ? <span className="spin"></span> : null}
                  </span>
                  {t(st)}
                </div>
              ))}
              <button className="btn sm ghost" style={{ width: '100%', marginTop: '6px' }} onClick={cancelPrelaunch}>
                {t('Отменить запуск')}
              </button>
            </div>
          </div>

          <div className="side-sep" style={{ marginTop: 0 }}></div>
        </>
      ) : null}

      <nav className="nav-group nav-group-bottom">
        {NAV_BOTTOM.map((n) => (
          <button
            key={n.id}
            className={'nav-item' + (screen === n.id ? ' active' : '')}
            data-screen={n.id}
            data-tip={n.label}
            onMouseEnter={() => preloadScreen(n.id)}
            onFocus={() => preloadScreen(n.id)}
            onClick={() => onNav(n.id)}
          >
            <Icon id={n.icon} />
            <span className="nav-label">{n.label}</span>
          </button>
        ))}
      </nav>

      <div
        className="account"
        title={t('Аккаунты')}
        data-tip={inGameNick || t('Гость')}
        ref={chipRef}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <span className="ava">
          <Head
            nick={inGameNick || 'MHF_Steve'}
            kind={acc ? acc.kind : undefined}
            src={acc && acc.avatar}
            size={32}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </span>
        <span className="acc-meta">
          <span className="acc-nick">{inGameNick || t('Гость')}</span>{' '}
          <span className="acc-kind">
            {acc ? (otherAccountNick ? t('Ник в игре · аккаунт {nick}', { nick: otherAccountNick }) : accKindLabel(acc.kind)) : t('Нажми, чтобы войти')}
          </span>
        </span>
        <span className="acc-chevron">
          <Icon id="i-chev-r" />
        </span>
      </div>
      <AccountMenu open={menuOpen} onClose={() => setMenuOpen(false)} chipRef={chipRef} />
    </aside>
  )
}
