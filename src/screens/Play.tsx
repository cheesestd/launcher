import { useEffect , useState } from 'react'
import { Icon } from '../components/Icon'
import { tx, useT } from '../i18n'
import { Installs } from '../components/Installs'
import { RunningGames } from '../components/lobby/RunningGames'
import { LobbyFigure } from '../components/lobby/LobbyFigure'
import { EmoteBubble } from '../components/lobby/EmoteBubble'
import { SkinCta } from '../components/lobby/SkinCta'
import { Recommend } from '../components/lobby/Recommend'
import { LobbyAmbience } from '../components/lobby/LobbyAmbience'
import { HubTile } from '../components/lobby/HubTile'
import { PlayRubies } from '../components/lobby/PlayRubies'
import { PixelField } from '../components/lobby/PixelField'
import { LOADER_NAME, buildTitle } from '../lib/format'
import { VIDEOS, videoSrcOf } from '../lib/wallpaper'
import { hasTauri } from '../ipc/tauri'
import { useProfiles } from '../state/profiles'
import { BuildPage } from '../modals/BuildPage'
import { usePackInstall } from '../state/packInstall'
import { useUpdate } from '../state/update'

import { useWallpaper } from '../state/wallpaper'
import { showToast, useUi } from '../state/ui'
import { cancelPrelaunch, launchInProgress, MANAGED_SERVER, realLaunch, startPrelaunch } from '../lib/launch'
import { scheduleLaunchWarm } from '../lib/launchWarm'
import { playButtonState } from '../lib/launchView'

import { stopRunningGame, useGame } from '../state/game'


import '../styles/pixel/play.css'
import '../styles/pixel/lobby.css'
import '../styles/epoch-lobby.css'
import '../styles/pixel/retention.css'
import '../styles/pixel/economy.css'
import '../stage/lobby-dock.css'

function Plate() {
  return (
    <span className="dk-pl" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

function PlayArrow() {
  return (
    <svg className="dk-arr" viewBox="0 0 12 14" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M0 0h2v1h2v1h2v1h2v1h2v1h2v4h-2v1h-2v1h-2v1h-2v1h-2v1h-2z" />
    </svg>
  )
}


function LobbyBackdrop({ on }: { on: boolean }) {
  const cur = useWallpaper((s) => s.wpCur)
  const anim = useWallpaper((s) => s.wpAnimOn)
  const video = VIDEOS.find((v) => v.id === cur)
  const clip = video && anim ? videoSrcOf(video.id) : ''

  if (clip) {
    return (
      <div className="lobby-main-bg" aria-hidden="true">
        <video src={clip} poster={video?.poster} autoPlay muted loop playsInline />
      </div>
    )
  }

  return (
    <div className="lobby-main-bg is-scene" aria-hidden="true">
      <PixelField on={on} />
    </div>
  )
}

export function Play({ on }: { on: boolean }) {
  const [buildOpen, setBuildOpen] = useState(false)
  const packStatus = usePackInstall((s) => s.status)
  const packPhase = usePackInstall((s) => s.phase)
  const packPct = usePackInstall((s) => s.pct)
  const packMsg = usePackInstall((s) => s.msg)
  const updateVersion = useUpdate((s) => s.version)
  const updateDownloading = useUpdate((s) => s.downloading)
  const updatePct = useUpdate((s) => s.pct)
  const updateBusy = useUpdate((s) => s.busy)
  const updateStaged = useUpdate((s) => s.staged)
  const t = useT()
  const profiles = useProfiles((s) => s.profiles)
  const wp = useWallpaper()
  const running = useGame((s) => s.list)
  const gameStopping = useGame((s) => s.stopping)
  const prelaunch = useUi((s) => s.prelaunch)


  useEffect(() => {
    if (!wp.popOpen) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('#wpPop')) return
      wp.setPopOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [wp.popOpen])

  
  useEffect(() => {
    if (!on) return
    let ro: ResizeObserver | null = null
    const fit = () => {
      const nav = document.querySelector<HTMLElement>('.lobby-nav')
      const banner = (document.querySelector('.lobby-rec') || document.querySelector('.lrec-wrap')) as HTMLElement | null
      const left = document.querySelector('.lobby-left') as HTMLElement | null
      if (!nav || !banner || !left) return
      const zoom = parseFloat(getComputedStyle(left).zoom) || 1
      const box = banner.getBoundingClientRect()
      nav.style.position = 'relative'
      nav.style.top = '0px'
      const navBox = nav.getBoundingClientRect()
      const centerLine = box.top + box.height / 2
      const navCenter = navBox.top + navBox.height / 2
      nav.style.top = (centerLine - navCenter) / zoom + 'px'
    }
    const watch = () => {
      const banner = (document.querySelector('.lobby-rec') || document.querySelector('.lrec-wrap')) as HTMLElement | null
      ro?.disconnect()
      ro = null
      if (banner) {
        ro = new ResizeObserver(fit)
        ro.observe(banner)
      }
      fit()
    }
    const mo = new MutationObserver(watch)
    const host = document.querySelector('.hero-live-wrap')
    if (host) mo.observe(host, { childList: true, subtree: true })
    window.addEventListener('resize', fit)
    watch()
    return () => {
      ro?.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [on])

  
  
  
  
  
  
  const sel = profiles[0] || null
  const mode = sel ? { kind: 'build' as const, name: sel.name } : null

  const warmTarget = on && sel ? sel.name : null
  useEffect(() => scheduleLaunchWarm(warmTarget, launchInProgress), [warmTarget])
  const packProgress =
    packPhase === 'downloading' || packPhase === 'paused'
      ? {
          stage: packPhase === 'paused' ? t('Загрузка на паузе') : packMsg || t('Обновляем сборку…'),
          pct: packPct,
        }
      : null
  const updateProgress =
    updateVersion && !updateStaged && updateDownloading
      ? { stage: t('Качаем обновление {version}', { version: updateVersion }), pct: updatePct }
      : updateVersion && updateBusy
        ? { stage: t('Ставим обновление {version}…', { version: updateVersion }), pct: updateStaged ? 100 : updatePct }
        : null
  const btn = playButtonState({
    modeKind: sel ? 'build' : null,
    selected: sel ? sel.name : null,
    running,
    prelaunch,
    pack: packProgress,
    update: updateProgress,
  })
  const btnBusy = btn.kind === 'installing' || btn.kind === 'updating'
  const btnCancel = btn.kind === 'installing' || (btn.kind === 'updating' && btn.source === 'pack')
  const modeId = sel?.name

  const modeMeta = sel ? <>{LOADER_NAME(sel) + ' · ' + sel.version}</> : null

  return (
    <>
      <BuildPage open={buildOpen} profile={sel?.name || profiles[0]?.name || ''} onClose={() => setBuildOpen(false)} />
      <section className={'screen lobby' + (on ? ' on' : '')} id="s-play">
      <div className="hero-live-wrap lobby-wrap">
      <div className="hero-live" id="heroLive">
        <LobbyBackdrop on={on} />
        <LobbyAmbience on={on} />

      </div>
      <LobbyFigure />
      <EmoteBubble />
      {}
      <Recommend on={on} />
      <div className="lobby-left">
        <nav className="lobby-nav" aria-label={t('Разделы')}>

          <HubTile kind="pass" />
          <HubTile kind="wardrobe" className="lobby-skin-tile" />
        </nav>
      </div>
      <div className="lobby-who">
        <SkinCta />
      </div>

      <div className="lobby-side">
        {}
        <Installs inLobby />
        <RunningGames />
        {}
        <div className="lobby-row">
          <div className={'dk-build' + (sel || profiles[0] ? ' has-set' : '')}>
            <Plate />
            <button
              type="button"
              className="dk-hit"
              aria-label={t('Сменить сборку') + ': ' + buildTitle(sel || profiles[0] || null)}
              onClick={() => setBuildOpen(true)}
            />
            <span className="dk-art" aria-hidden="true">
              {sel || profiles[0] ? <img src="/bg/epochmc.png" alt="" draggable={false} /> : <Icon id="i-grid" />}
            </span>
            <span className="dk-tx">
              <small>{t('Сейчас играем')}</small>
              <b className={'dk-name' + (buildTitle(sel || profiles[0] || null).length > 22 ? ' xs' : buildTitle(sel || profiles[0] || null).length > 14 ? ' sm' : '')}>
                {buildTitle(sel || profiles[0] || null)}
              </b>
              {modeMeta ? <span className="dk-meta">{modeMeta}</span> : null}
              {packStatus?.update && !packStatus?.legacy ? (
                <span className="dk-note" id="lobbyPackUpdate">
                  <Icon id="i-download" />
                  {t('Доступна новая версия сборки')}
                </span>
              ) : null}
            </span>
            {sel || profiles[0] ? (
              <button
                type="button"
                className="dk-set"
                aria-label={t('Изменить')}
                title={t('Изменить')}
                onClick={() => setBuildOpen(true)}
              >
                <Icon id="i-edit" />
              </button>
            ) : null}
          </div>
          <div className="play-col">
          {btn.kind === 'stop' ? (
            <button
              className="btn lg stop"
              id="playBtn"
              data-track="stop_game"
              data-kind={mode?.kind}
              data-id={modeId}
              data-private={mode?.kind === 'build' ? '' : undefined}
              disabled={gameStopping}
              onClick={() => stopRunningGame(btn.profile)}
            >
              <Plate />
              <span className="lbl">
                <Icon id="i-power" />
                <span id="playLbl">{gameStopping ? t('Останавливаем…') : t('Остановить')}</span>
              </span>
            </button>
          ) : (
            <button
              className={'btn lg primary' + (btnBusy ? ' loading' : '') + (btnCancel ? ' has-cancel' : '')}
              id="playBtn"
              data-track="play"
              data-src="lobby_play"
              data-kind={mode?.kind}
              data-id={modeId}
              data-private={mode?.kind === 'build' ? '' : undefined}
              data-nosound
              title={btnBusy ? tx(btn.stage) : undefined}
              aria-disabled={btn.kind === 'updating' ? true : undefined}
              onClick={() => {
                
                
                if (btn.kind === 'installing') {
                  cancelPrelaunch()
                  return
                }
                if (btn.kind === 'updating') return
                if (!mode || !sel) {
                  showToast(t('Сборка не выбрана'), 'error')
                  return
                }
                if (hasTauri()) realLaunch(sel.name, MANAGED_SERVER)
                else startPrelaunch(sel.name)
              }}
            >
              <Plate />
              <span className="fill" style={btnBusy ? { width: btn.pct + '%' } : undefined}></span>
              <span className="lbl">
                {btnBusy ? null : <PlayArrow />}
                <span id="playLbl">
                  {btnBusy ? (
                    <>
                      <span className="play-stage">{tx(btn.stage)}</span>
                      <span className="play-pct">
                        <span className="spin" aria-hidden="true"></span>
                        <span className="play-num">{btn.pct + '%'}</span>
                        {btn.count ? <span className="play-count">{btn.count}</span> : null}
                      </span>
                    </>
                  ) : (
                    <>{t('Играть')}</>
                  )}
                </span>
              </span>
            </button>
          )}
          <PlayRubies on={on} />
          </div>
          {btnCancel ? (
            <button
              className="play-cancel"
              aria-label={t(btn.kind === 'installing' ? 'Отменить запуск' : 'Отменить установку')}
              data-track={btn.kind === 'installing' ? 'cancel_launch' : 'cancel_pack_update'}
              onClick={() => (btn.kind === 'installing' ? cancelPrelaunch() : void usePackInstall.getState().cancel())}
            >
              <Icon id="i-x" />
            </button>
          ) : null}
        </div>
      </div>
        <div className={'wp-pop' + (wp.popOpen ? ' open' : '')} id="wpPop">
          <div className="cap">{t('Живые обои')}</div>
          <div className="wp-grid" id="wpGrid">
            <div
              className={'wp-item wp-item-pixels' + (wp.wpCur === 'pixels' ? ' on' : '')}
              data-id="pixels"
              onClick={() => wp.pick('pixels', t('Сцена'))}
            >
              <span className="wp-item-ph" aria-hidden="true">
                <Icon id="i-grid" />
              </span>
              <span>{t('Сцена')}</span>
            </div>
            {VIDEOS.map((v) => (
              <div
                key={v.id}
                className={'wp-item' + (v.id === wp.wpCur ? ' on' : '')}
                data-id={v.id}
                onClick={() => wp.pick(v.id, v.name)}
              >
                <img
                  src={v.poster}
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <span>{v.name}</span>
              </div>
            ))}
          </div>
          <div className="wp-row">
            <span className="lab">{t('Анимация')}</span>
            <span
              className={'tgl' + (wp.wpAnimOn ? ' on' : '')}
              id="wpAnim"
              onClick={(e) => {
                e.stopPropagation()
                wp.toggleAnim()
              }}
            ></span>
          </div>
        </div>
      </div>

      </section>
    </>
  )
}
