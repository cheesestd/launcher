import { useEffect } from 'react'
import { Icon } from '../components/Icon'
import { tx, useT } from '../i18n'
import { Installs } from '../components/Installs'
import { RunningGames } from '../components/lobby/RunningGames'
import { LobbyFigure } from '../components/lobby/LobbyFigure'
import { SkinCta } from '../components/lobby/SkinCta'
import { Recommend } from '../components/lobby/Recommend'
import { LobbyAmbience } from '../components/lobby/LobbyAmbience'
import { HubTile } from '../components/lobby/HubTile'
import { PixelField } from '../components/lobby/PixelField'
import { useHeroWallpaper } from '../components/HeroWallpaper'
import { LOADER_NAME, fmtPlaytime } from '../lib/format'
import { VIDEOS, videoSrcOf } from '../lib/wallpaper'
import { hasTauri } from '../ipc/tauri'
import { useProfiles } from '../state/profiles'
import type { LobbyMode } from '../state/lobbyMode'
import { playMode } from '../lib/lobbyPlay'

import { useWallpaper } from '../state/wallpaper'
import { convertFileSrc, pickWallpaper } from '../ipc/commands'
import { showToast, useUi } from '../state/ui'
import { cancelPrelaunch, launchInProgress } from '../lib/launch'
import { scheduleLaunchWarm } from '../lib/launchWarm'
import { playButtonState } from '../lib/launchView'
import { isDayZero } from '../lib/retention'

import { usePlayStats } from '../state/playStats'
import { stopRunningGame, useGame } from '../state/game'
// Пиксельный слой главного экрана. Пока файл не подключён в main.tsx,
// импорт стоит здесь — иначе полки стоят без своих правил.
import '../styles/pixel/play.css'
import '../styles/pixel/lobby.css'
import '../styles/epoch-lobby.css'
import '../styles/pixel/retention.css'

/* На лобби один вход в каждый раздел: режим открывает плашка «Что играем
   сегодня», скин — плитка слева, настройки — шестерёнка справа сверху. */

/** Основной фон лобби: выбранная картинка, ролик или живая «Сцена».
 *  Пиксельные квадратики рисует PixelField поверх любой картинки — как было
 *  в шаблоне на всех обоях. */
function LobbyBackdrop({ on }: { on: boolean }) {
  const cur = useWallpaper((s) => s.wpCur)
  const custom = useWallpaper((s) => s.custom)
  const anim = useWallpaper((s) => s.wpAnimOn)
  const video = VIDEOS.find((v) => v.id === cur)
  const ownVideo = cur === 'custom' && custom?.kind === 'video'
  const clip = ownVideo ? convertFileSrc(custom.path) : video && anim ? videoSrcOf(video.id) : ''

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
  const t = useT()
  const profiles = useProfiles((s) => s.profiles)
  const wp = useWallpaper()
  // Основной фон лобби — статичная картинка.
  const hero = useHeroWallpaper(false)
  const playStats = usePlayStats((s) => s.stats)
  const statsLoaded = usePlayStats((s) => s.loaded)
  const running = useGame((s) => s.list)
  const gameStopping = useGame((s) => s.stopping)
  // Ход подготовки к запуску — прямо на кнопке: скачиваем → запускаем → в игре.
  const prelaunch = useUi((s) => s.prelaunch)
  const hoursOf = (name: string) => playStats.builds.find((b) => b.key === name) || null

  // Часы на «Играть»: статистику лобби грузит само, не ждёт «Во что играем».
  useEffect(() => {
    if (on) void usePlayStats.getState().refresh()
  }, [on])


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

  // «Мой скин» по высоте равен баннеру справа.
  useEffect(() => {
    if (!on) return
    let ro: ResizeObserver | null = null
    const fit = () => {
      const tile = document.querySelector<HTMLElement>('.lobby-skin-tile')
      const banner = (document.querySelector('.lobby-rec') || document.querySelector('.lrec-wrap')) as HTMLElement | null
      const left = document.querySelector('.lobby-left') as HTMLElement | null
      if (!tile || !banner || !left) return
      const zoom = parseFloat(getComputedStyle(left).zoom) || 1
      const box = banner.getBoundingClientRect()
      tile.style.position = 'relative'
      tile.style.top = '0px'
      const tileBox = tile.getBoundingClientRect()
      const centerLine = box.top + box.height / 2
      const tileCenter = tileBox.top + tileBox.height / 2
      tile.style.top = (centerLine - tileCenter) / zoom + 'px'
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

  // «Что играем сегодня» — только то, что человек выбрал сам (в каталоге
  // режимов или запуском). Ничего не подставляем: «Играть» без выбора ведёт
  // в каталог, а не молча запускает сборку дня (владелец 23.09.2026).
  // Первый день (игра ни разу не запускалась): одна сборка и одна «Играть»
  // вместо каталога — сразу наш сервер или свежая ванилла (ресёрч 06.10.2026:
  // половина ушедших в день установки так и не запустила игру).
  const dayZero = isDayZero({ ...playStats, loaded: statsLoaded }, running.length > 0 || prelaunch.open)
  const mode = (profiles[0] ? { kind: 'build', name: profiles[0].name } : null) as LobbyMode | null
  const sel = mode && mode.kind === 'build' ? profiles.find((p) => p.name === mode.name) || null : null
  // Сборку «Сегодня играем» ядро готовит, пока на неё смотрят (2 с без касаний): «Играть» потом
  // сразу запускает игру (lib/launchWarm.ts).
  const warmTarget = on && sel ? sel.name : null
  useEffect(() => scheduleLaunchWarm(warmTarget, launchInProgress), [warmTarget])
  const packUpdate = null
  const cardKind = mode ? mode.kind : null
  const btn = playButtonState({ modeKind: mode ? mode.kind : null, selected: sel ? sel.name : null, running, prelaunch })
  const selHours = sel ? hoursOf(sel.name) : null

  // Для аналитики: что стоит в «Сегодня играем» (имя своей сборки — только как id сборки).
  const modeId = mode?.kind === 'build' ? mode.name : mode?.kind === 'version' ? mode.version : undefined

  const modeMeta =
    mode?.kind === 'build' && sel ? (
      <>
        {LOADER_NAME(sel) + ' · ' + sel.version}
        {/* «меньше минуты» не пишем — это пустяк, а не наигранные часы */}
        {selHours && selHours.seconds >= 3600 ? (
          <span className="hero-num">
            <Icon id="i-clock" />
            <b>{fmtPlaytime(selHours.seconds)}</b>
          </span>
        ) : null}
      </>
    ) : mode?.kind === 'version' ? (
      'Fabric'
    ) : null

  return (
    <section className={'screen lobby' + (on ? ' on' : '')} id="s-play">
      <div className="hero-live-wrap lobby-wrap">
      <div
        className="hero-live"
        id="heroLive"
        ref={hero.wrapRef}
        onMouseMove={hero.onMouseMove}
        onMouseLeave={hero.onMouseLeave}
      >
        <LobbyBackdrop on={on} />
        <LobbyAmbience on={on} />

      </div>
      <LobbyFigure />
      {/* Справа — только баннеры Discord и Telegram. */}
      <Recommend on={on} />
      {/* Слева — единственная плитка раздела: скин. */}
      <div className="lobby-left">
        <nav className="lobby-nav" aria-label={t('Разделы')}>

          <HubTile kind="wardrobe" className="lobby-skin-tile" />
        </nav>
      </div>
      <div className="lobby-who">
        <SkinCta />
      </div>

      <div className={'lobby-side' + (dayZero ? ' day0' : '')}>
        {/* Downloads sit above the play card: in the window corner they covered
            the card on narrow screens. */}
        <Installs inLobby />
        <RunningGames />
        {/* Над рядом — подпись и мелкие действия сборки; сам ряд — плашка
            режима и «Играть» одной высоты, как в Brawl Stars. */}
        <div className="lobby-side-top">
          <span />
          <span className="lobby-tools" />
        </div>
        <div className="lobby-row">
          {/* OneBlock в лобби убран (владелец 24.09.2026, 07:26: «пока убираем»). */}
          {/* Плашка ведёт в каталог режимов, «Играть» — только запуск. */}
          <div className="lobby-mode">
            {/* Панель на всю ширину (правка владельца 22:44): крупная обложка
                меняется раз в пару секунд — «загляни, может найдёшь интереснее». */}
            <span className={'lobby-mode-card' + (cardKind ? ' kind-' + cardKind : ' empty')}>
              <span className="lobby-mode-art">
                <img className="lobby-mode-photo" src="/bg/epoch-card.png" alt="" />
              </span>
              <span className="lobby-mode-body">
                <span className="lobby-mode-lab">
                  {t(dayZero ? 'Давай начнём играть на' : 'Сейчас играем')}
                </span>
                <b>Epoch New Empire</b>
                {modeMeta ? <span className="meta">{modeMeta}</span> : null}
                {packUpdate ? (
                  <span className="meta" id="lobbyPackUpdate">
                    <span className="hero-num">
                      <Icon id="i-download" />
                      {t('Доступно обновление сборки')}
                    </span>
                  </span>
                ) : null}
              </span>
            </span>
          </div>
          {/* Кнопка запуска стоит на постоянном месте и видна на первом кадре:
              наведение её не вызывает и не прячет (антипаттерн Modrinth). */}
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
              <span className="lbl">
                <Icon id="i-power" />
                <span id="playLbl">{gameStopping ? t('Останавливаем…') : t('Остановить')}</span>
              </span>
            </button>
          ) : (
            <button
              className={'btn lg primary' + (btn.kind === 'installing' ? ' loading' : '')}
              id="playBtn"
              data-track="play"
              data-src="lobby_play"
              data-kind={mode?.kind}
              data-id={modeId}
              data-private={mode?.kind === 'build' ? '' : undefined}
              data-nosound
              onClick={() => {
                // Второе нажатие во время подготовки — отмена запуска
                // (владелец 24.09.2026, 17:26).
                if (btn.kind === 'installing') {
                  cancelPrelaunch()
                  return
                }
                if (!mode) {
                  showToast(t('Сборка не выбрана'), 'error')
                  return
                }
                void playMode(mode, profiles)
              }}
            >
              <span className="fill" style={btn.kind === 'installing' ? { width: btn.pct + '%' } : undefined}></span>
              <span className="lbl">
                {btn.kind === 'installing' ? null : <Icon id="i-play" />}
                <span id="playLbl">
                  {btn.kind === 'installing' ? (
                    <>
                      <span className="play-stage">{tx(btn.stage)}</span>
                      <span className="play-pct">
                        <span className="spin" aria-hidden="true"></span>
                        {btn.pct + '%' + (btn.count ? ' · ' + btn.count : '')}
                      </span>
                    </>
                  ) : (
                    <>{t('Играть')}</>
                  )}
                </span>
              </span>
            </button>
          )}
          </div>
          {btn.kind === 'installing' ? (
            <button className="play-cancel" aria-label={t('Отменить запуск')} data-track="cancel_launch" onClick={cancelPrelaunch}>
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
          {wp.gallery.length ? <div className="cap">{t('Мои фоны')}</div> : null}
          <div className="wp-grid">
            {wp.gallery.map((c) => (
              <div
                key={c.path}
                className={'wp-item' + (wp.wpCur === 'custom' && wp.custom && wp.custom.path === c.path ? ' on' : '')}
                onClick={() => wp.setCustom(c)}
              >
                {c.kind === 'video' ? (
                  <span className="wp-item-ph">
                    <Icon id="i-play" />
                  </span>
                ) : (
                  <img
                    src={convertFileSrc(c.path)}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                )}
                <span>{c.name || t('Свой фон')}</span>
                <button
                  className="wp-item-del"
                  aria-label={t('Удалить фон')}
                  onClick={(e) => {
                    e.stopPropagation()
                    wp.removeCustom(c.path)
                  }}
                >
                  <Icon id="i-trash" />
                </button>
              </div>
            ))}
            <div
              className="wp-item wp-item-add"
              onClick={() => {
                if (!hasTauri()) {
                  showToast(t('Загрузка своего фона доступна в приложении'), 'error')
                  return
                }
                void pickWallpaper()
                  .then((w) => {
                    if (w) wp.addCustom({ kind: w.kind, path: w.path, name: w.name })
                  })
                  .catch((e) => {
                    console.error('[wallpaper]', e)
                    showToast(t('Не удалось загрузить фон'), 'error')
                  })
              }}
            >
              <span className="wp-item-ph">
                <Icon id="i-upload" />
              </span>
              <span>{t('Загрузить')}</span>
            </div>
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
  )
}
