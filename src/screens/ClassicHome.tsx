import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { BuildCard } from '../components/BuildCard'
import { MusicControls } from '../components/MusicPop'
import { useHeroWallpaper } from '../components/HeroWallpaper'
import { LOADER_NAME } from '../lib/format'
import { VIDEOS, stillOf } from '../lib/wallpaper'
import { hasTauri } from '../ipc/tauri'
import { useProfiles } from '../state/profiles'
import { useWallpaper } from '../state/wallpaper'
import { useMusic } from '../state/music'
import { realLaunch, startPrelaunch } from '../lib/launch'
import { stopRunningGame, useGame } from '../state/game'
import { useT } from '../i18n'


export function ClassicHome({ on }: { on: boolean }) {
  const t = useT()
  const profiles = useProfiles((s) => s.profiles)
  const selected = useProfiles((s) => s.selected)
  const wp = useWallpaper()
  const hero = useHeroWallpaper(on)
  const setMusicOpen = useMusic((s) => s.setOpen)
  const running = useGame((s) => s.list)
  const gameStopping = useGame((s) => s.stopping)
  const still = stillOf(wp.wpCur)

  useEffect(() => {
    if (!wp.popOpen) return
    const onDoc = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('#wpPop')) return
      wp.setPopOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [wp.popOpen])

  const sel = profiles.find((p) => p.name === selected) || profiles[0]
  const selRunning = !!sel && running.includes(sel.name)

  let heroName: string
  let heroMeta: ReactNode
  let heroEyebrow: string
  if (sel) {
    heroName = sel.name
    heroEyebrow = t('Продолжить')
    heroMeta = (
      <>
        <span className="pill">{LOADER_NAME(sel)}</span>
        <span className="pill">{sel.version}</span>
      </>
    )
  } else {
    heroName = t('Своя сборка за минуту')
    heroEyebrow = 'Epoch Launcher'
    heroMeta = (
      <>
        <span className="pill">{t('Minecraft и Java поставим сами')}</span>
        <span className="pill">{t('Моды в один клик')}</span>
      </>
    )
  }

  const byRecent = profiles
    .map((p) => ({ p, at: Number(localStorage.getItem('m-last-' + p.name) || 0) }))
    .sort((a, b) => b.at - a.at)
    .map((x) => x.p)

  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } as const

  return (
    <section className={'screen' + (on ? ' on' : '')} id="s-home">
      <div className="hero-live-wrap">
        <div className="hero-tools">
          <MusicControls />
          <button
            className="wp-btn"
            id="wpBtn"
            onClick={(e) => {
              e.stopPropagation()
              const next = !wp.popOpen
              if (next) setMusicOpen(false)
              wp.setPopOpen(next)
            }}
          >
            <Icon id="i-image" />
            {t('Фон')}
          </button>
        </div>
        <div className="hero-live" id="heroLive" ref={hero.wrapRef} onMouseMove={hero.onMouseMove} onMouseLeave={hero.onMouseLeave}>
          <img
            id="wpPoster"
            className={still || hero.posterReady ? 'ready' : undefined}
            alt=""
            src={still ? still.src : hero.posterSrc || '/bg/bg1.jpg'}
            style={fill}
          />
          <video id="wpVideo" ref={hero.videoRef} className={hero.videoReady ? 'ready' : undefined} muted loop playsInline preload="auto" style={fill}></video>
          <canvas id="wpCanvas" ref={hero.canvasRef} className={hero.canvasReady ? 'ready' : undefined}></canvas>
          <div className="hero-scrim"></div>

          <div className="hero-overlay">
            <div className="hero-body">
              <span className="eyebrow">{heroEyebrow}</span>
              <h2 id="heroName">{heroName}</h2>
              <div className="hero-meta" id="heroMeta">
                {heroMeta}
              </div>
            </div>
            <div className="hero-cta cl-hero-cta">
              <button
                className={'btn lg ' + (selRunning ? 'running' : 'primary')}
                id="playBtn"
                title={selRunning ? t('Игра идёт — нажми, чтобы запустить ещё одну копию') : undefined}
                onClick={() => {
                  if (!sel) return
                  if (hasTauri()) realLaunch(sel.name)
                  else startPrelaunch(sel.name)
                }}
              >
                <span className="fill"></span>
                <span className="lbl">
                  {selRunning ? <span className="run-dot"></span> : <Icon id="i-play" />}
                  <span id="playLbl">{selRunning ? t('Запущено') : t('Играть')}</span>
                </span>
              </button>
              {running.length ? (
                <button className="btn lg danger" id="stopBtn" disabled={gameStopping} title={t('Остановить игру')} onClick={() => stopRunningGame()}>
                  <span className="lbl">
                    <Icon id="i-power" />
                    {gameStopping ? t('Останавливаем…') : t('Остановить')}
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
        <div className={'wp-pop' + (wp.popOpen ? ' open' : '')} id="wpPop">
          <div className="cap">{t('Живые обои')}</div>
          <div className="wp-grid" id="wpGrid">
            {VIDEOS.map((v) => (
              <div key={v.id} className={'wp-item' + (v.id === wp.wpCur ? ' on' : '')} data-id={v.id} onClick={() => wp.pick(v.id, v.name)}>
                <img src={v.poster} alt="" style={fill} />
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

      {profiles.length ? (
        <>
          <div className="sec-title sec-title-row">
            <span>{t('Сборки')}</span>
          </div>
          <div className="build-grid" id="buildGrid">
            {byRecent.map((p) => (
              <BuildCard key={p.name} p={p} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}
