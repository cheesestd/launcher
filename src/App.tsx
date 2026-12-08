import { Suspense, lazy, useEffect } from 'react'
import { SvgSprite } from './components/SvgSprite'
import { Titlebar } from './components/Titlebar'
import { Sidebar } from './components/Sidebar'
import { useLayout } from './state/layout'
import type { ScreenId } from './state/ui'
import { LaunchToast, Toast } from './components/Toast'
// Screens are mounted only while open, and their chunks are prewarmed after boot
// so switching tabs stays instant.
import { ClassicHome, Play, Settings, Skins, preloadScreens } from './screens/registry'
// Раскладка «Классика» — выбор в настройках, у остальных её код не нужен.
const ClassicSidebar = lazy(() => import('./components/ClassicSidebar').then((m) => ({ default: m.ClassicSidebar })))
const OnboardingModal = lazy(() => import('./modals/Onboarding').then((m) => ({ default: m.OnboardingModal })))
import { gameStepPending, hasGameAccount, useFirstRun } from './state/firstRun'
import { UpdateBanner } from './components/UpdateBanner'
import {
  AccountAddModal,
  ConfirmModal,
  ImageLightbox,
  Login,
  PixelTip,
  LobbyKeeper,
  WallpaperLibrary,
} from './components/hosts'
import { syncNativeTexts } from './lib/nativeTexts'
import { getAccount, getEpochAccount, hasLicenseSession, isGameAccountKind, restoreAccounts, useAccounts } from './state/accounts'
import { markEpochEver, epochEver, useOnboarding } from './state/onboarding'
import { useEverTrue } from './lib/everTrue'
import { initAccent } from './lib/accent'
import { initDensity } from './lib/density'
import { refreshGameNick } from './state/gameNick'
import { warmHeads } from './lib/heads'
import { Guard } from './components/Guard'
import { useUi, closeModal, showToast } from './state/ui'
import { modalToClose, openLayers } from './lib/escClose'
import { useWallpaper } from './state/wallpaper'
import { refreshPlayStats, rememberServerName, serverNameFor, watchPlaytimeWhileRunning } from './state/playStats'
import { claimJoin } from './lib/joinClaim'
import { refreshProfiles } from './state/profiles'
import { initMusic, startMusicAfterLogin, stopMusicNow } from './state/music'
import { initSounds } from './lib/sound'
import { initUiTracking } from './lib/uiTrack'
import { initWindowResume, windowReopened } from './lib/windowResume'
import { initCli } from './lib/cli'
import { initA11y } from './lib/a11y'
import { initAutostart } from './lib/autostart'
import { refreshMsAccounts } from './state/msLogin'
import { enterApp, noAccountReason, showLogin } from './lib/session'
import { hasEpochSession, initSecrets, refreshSessionState, type SessionCheck } from './lib/secure'
import { listenEarlyWindow, listenGameExit, listenGameServer, listenGameWindow, listenLaunchWarning, listenDepSteps, listenTrayExit } from './ipc/events'
import { fixMark, forgetCrash } from './lib/repair'
import { exitToastWithFps } from './lib/gfxFpsToast'
import { syncRunningGame, useGame } from './state/game'
import { hideBoot } from './lib/boot'
import { frontendReady } from './ipc/commands'
import { track, trackAppExit } from './lib/telemetry'
import { screenPainted } from './lib/screenOpen'
import { reportWebviewFailure, setLauncherIdleMemory, watchHeap, watchWebviewContext } from './lib/webviewHealth'
import { onRenderGate, renderLive } from './lib/renderGate'
import { currentDeviceTier } from './lib/deviceTier'
import { liteOn } from './lib/liteMode'
import { flushPrefs, hydratePrefs } from './lib/prefs'
const checkOfflineEntry = () => import('./lib/offlineEntry').then((m) => m.checkOfflineEntry())

/// The window may be unloaded and rebuilt while the game runs (lib/window.ts): the
/// start time has to outlive the page for the exit's duration and «calm» check.
/** Ядро не ответило о сессии: столько раз переспросить на старте (сессии нет — один раз); паузы перед первым и следующими. */
const START_RECHECKS = 5
const START_FIRST_RECHECK_MS = 1500
const START_RECHECK_MS = 10_000

const GAME_START_KEY = 'm-game-started-at'
const readGameStart = (): number => {
  try {
    const v = Number(localStorage.getItem(GAME_START_KEY) || 0)
    return v > 0 && Date.now() - v < 86_400_000 ? v : 0
  } catch {
    return 0
  }
}
const storeGameStart = (at: number) => {
  try {
    if (at) localStorage.setItem(GAME_START_KEY, String(at))
    else localStorage.removeItem(GAME_START_KEY)
  } catch {}
}
let gameStartedAt = readGameStart()
import { flushNativeCrashes, installErrorHandlers } from './lib/crash'
// The updater (~30 KB with its Tauri plugins) is its own chunk: the check never holds the first frame (updater.ts).
// `updater` is filled once the chunk arrives (at boot, before any window close), so the exit handlers stay synchronous.
let updater: typeof import('./lib/updater') | null = null
const loadUpdater = () => import('./lib/updater').then((m) => (updater = m))
const updateReady = () => !!updater && updater.updateReady()
const installUpdateOnExit = () => (updater ? updater.installUpdateOnExit() : Promise.resolve(false))
import { BootUpdate } from './components/BootUpdate'
import { Welcome } from './components/Welcome'
import { useSlidingSegs } from './lib/slidingSegs'
import { adoptRunningGame, gameWindowNever, gameWindowShown, launchInProgress, setGameSession, updateSessionServer } from './lib/launch'
import { hideLauncherToTray, initTray, restoreLauncher, restoreOnGameExit, trayCloseEnabled } from './lib/window'
import { SESSION_EXPIRED_EVENT, hasEpochAccount } from './lib/api'
import { hasTauri, tauri } from './ipc/tauri'
import type { UnlistenFn } from './ipc/tauri'
import { syncLocaleFromPrefs, t, useT } from './i18n'

/** Пока грузится кусок экрана — серые строки, а не пустое окно под шапкой. */
/// Sits inside the screens' Suspense boundary, so it mounts only once the new screen's code has
/// loaded and its content is committed; the next frame after that is "the screen is open".
function ScreenOpenProbe({ screen }: { screen: ScreenId }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setTimeout(() => {
        const opened = screenPainted(screen)
        if (opened) track('perf', { what: 'screen_open', screen: opened.screen, from: opened.from, ms: opened.ms, visit: opened.visit })
      }, 0),
    )
    return () => cancelAnimationFrame(frame)
  }, [screen])
  return null
}

function ScreenSkeleton() {
  return (
    <div aria-hidden="true" style={{ display: 'grid', gap: 12, padding: '24px 28px' }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="skel skel-line" style={{ width: 280 + ((i * 61) % 240) + 'px', maxWidth: '100%', height: 18 }} />
      ))}
    </div>
  )
}

export function App() {
  // Subscribes the shell to language changes; long-lived effects below read the global t, not a captured one.
  useT()
  useSlidingSegs()
  const classic = useLayout((st) => st.layout === 'classic')
  // Subscribe field by field: subscribing to the whole store re-rendered the active
  // screen on every toast, animation frame and install progress event.
  const logged = useUi((s) => s.logged)
  const screen = useUi((s) => s.screen)
  const navPending = useUi((s) => s.navPending)
  const setScreen = useUi((s) => s.setScreen)
  const onboardingMounted = useEverTrue(useOnboarding((s) => s.open))

  useEffect(() => {
    // Until this lands, the native watchdog treats the window as blank and
    // restarts it with a clean profile, then without the GPU.
    void frontendReady().then((mode) => {
      // Rare: the module stays out of the start bundle.
      if (mode?.emergency) void import('./lib/emergencyMode').then((m) => m.enterEmergencyMode())
    })
    installErrorHandlers()
    void initAccent()
    void initDensity()
    initTray()
    initMusic()
    initSounds()
    initUiTracking(
      () => useUi.getState().screen,
      (cb) => useUi.subscribe((st, prev) => cb(st.screen, prev.screen)),
    )
    watchWebviewContext(
      () => useUi.getState().screen,
      (cb) => useUi.subscribe((st, prev) => void (st.screen !== prev.screen && cb(st.screen))),
    )
    void initAutostart()
    initWindowResume()
    initCli()
    initA11y()
    syncNativeTexts()

    // The update never holds the start: screens warm up at once, the check runs next to them,
    // and only a release the manifest calls critical takes the window over (updater.ts).
    // По одному, в простое и после первого движения мыши; на слабом ПК — только два самых вероятных.
    preloadScreens(
      () => useUi.getState().screen,
      () => currentDeviceTier() === 'low' || liteOn(),
    )
    void loadUpdater().then((m) => {
      m.setUpdateBusyProbe(() => launchInProgress())
      void m.bootUpdate()
    })
    const updPoll = setInterval(() => updater?.pollUpdate(), 1_800_000)
    // The launcher can sit in the tray longer than an MC token lives, so refresh
    // near-expiry accounts periodically.
    const msPoll = setInterval(() => {
      void refreshMsAccounts()
    }, 1_800_000)
    const onVisible = () => {
      if (document.hidden) {
        void flushPrefs()
        setLauncherIdleMemory(true)
        return
      }
      setLauncherIdleMemory(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    // В трее и под игрой окно для WebView2 остаётся видимым, visibilitychange не
    // приходит: кэши вебвью отдаются игре и тогда, но не на каждый alt-tab.
    let idleMemory = 0
    const offIdleMemory = onRenderGate(() => {
      window.clearTimeout(idleMemory)
      if (renderLive()) {
        if (!document.hidden) setLauncherIdleMemory(false)
        return
      }
      idleMemory = window.setTimeout(() => {
        if (!renderLive()) setLauncherIdleMemory(true)
      }, 30_000)
    })
    const onLeave = () => void flushPrefs()
    window.addEventListener('pagehide', onLeave)
    const safety = setTimeout(hideBoot, 4000)
    // The "logged in at least once" flag lives in the durable prefs file, so the
    // disk copy has to land before boot decides whether this account may skip login.
    // No way in without a Epoch account (owner 27.10.2026: no guest mode, sign-in only).
    // The browser preview (dev only) has neither the core nor a sign-in.
    const preview = import.meta.env.DEV && !hasTauri()
    // Решение о входе ничего не стирает: showLogin только открывает экран входа (lib/session).
    // «Не смогли проверить» — не «сессии нет» (04.11.2026: «разлогинивает»): ядро не ответило
    // или хранилище на миг занято (антивирус) — спрашиваем ещё, а не уводим на вход.
    // Оболочка уже открыта, пока ядро молчало: при подтверждении сессии только догружаем данные.
    let entered = false
    const decide = (check: SessionCheck, rechecks: number) => {
      const acc = getAccount()
      const epochAccount = getEpochAccount()
      const epoch = !!epochAccount && hasEpochSession()
      const gameReady =
        !!acc &&
        isGameAccountKind(acc.kind) &&
        (acc.kind === 'offline' || hasLicenseSession(acc))
      if (epochAccount) markEpochEver()
      // Ядро не ответило: сессия, скорее всего, жива — открываем лаунчер сразу и переспрашиваем в фоне.
      if (!preview && acc && check === 'failed') {
        if (!entered) {
          entered = true
          enterApp()
        }
        if (rechecks < START_RECHECKS) window.setTimeout(() => void refreshSessionState().then((c) => decide(c, rechecks + 1)), rechecks ? START_RECHECK_MS : START_FIRST_RECHECK_MS)
        return
      }
      if (!preview && epoch && !hasEpochAccount() && rechecks === 0) {
        window.setTimeout(() => void refreshSessionState().then((c) => decide(c, 1)), START_FIRST_RECHECK_MS)
        return
      }
      if (epoch && !hasEpochAccount() && !preview) {
        showLogin('start-no-session')
        showToast(t('Сессия истекла — войди заново'), 'error')
        void checkOfflineEntry()
      } else if (!epoch && !gameReady && !preview) {
        showLogin(noAccountReason(epochEver()))
        if (acc) showToast(t('Войди в аккаунт Microsoft — это нужно один раз'), 'error')
        void checkOfflineEntry()
      } else if (acc && gameStepPending() && !hasGameAccount()) {
        useUi.getState().setLogged(false)
        useFirstRun.setState({ open: true })
      } else if (acc && (epoch || gameReady || preview)) {
        enterApp(entered)
        entered = true
      } else showLogin(noAccountReason(epochEver()))
    }
    void Promise.all([initSecrets(), hydratePrefs()]).then(([check]) => {
      clearTimeout(safety)
      syncLocaleFromPrefs()
      // Список аккаунтов стёрт вместе с хранилищем вебвью — берём копию с диска; сессии её
      // игровых аккаунтов спрашиваем заново (первый вопрос был по пустому списку).
      if (restoreAccounts()) void refreshSessionState()
      decide(check, 0)
      void refreshProfiles()
      warmHeads(useAccounts.getState().list.filter((x) => !x.avatar).map((x) => x.nick))
      void refreshGameNick()
      void refreshMsAccounts()
      void flushNativeCrashes()
      hideBoot()
      void windowReopened()
        .then(reportWebviewFailure)
      watchHeap()
    })
    return () => {
      clearInterval(updPoll)
      clearInterval(msPoll)
      document.removeEventListener('visibilitychange', onVisible)
      offIdleMemory()
      window.clearTimeout(idleMemory)
      window.removeEventListener('pagehide', onLeave)
    }
  }, [])

  useEffect(() => {
    const T = tauri()
    const w = hasTauri() && T && T.window ? T.window.getCurrentWindow() : null
    if (!w || !w.onCloseRequested) return
    let unlisten: UnlistenFn | null = null
    let leaving = false
    void w
      .onCloseRequested(async (e) => {
        if (leaving) return
        // The cross goes to the tray even with an update waiting: the update lands on «Выход»
        // from the tray or on the next start, never by closing the window someone meant to keep.
        if (trayCloseEnabled()) {
          e.preventDefault()
          hideLauncherToTray()
          return
        }
        if (updateReady()) {
          leaving = true
          e.preventDefault()
          await installUpdateOnExit()
        }
      })
      .then((u) => {
        unlisten = u
      })
      .catch(() => {})
    return () => {
      if (unlisten) unlisten()
    }
  }, [])

  // The core allows ~1.5s here before it exits on its own.
  useEffect(() => {
    let unlisten: UnlistenFn | null = null
    void listenTrayExit(() => {
      trackAppExit()
      stopMusicNow()
      void flushPrefs()
      if (updateReady()) void installUpdateOnExit()
    }).then((u) => {
      unlisten = u
    })
    return () => {
      if (unlisten) unlisten()
    }
  }, [])

  useEffect(() => {
    const onExpired = () => {
      // Чистим состояние и при logged=false: фоновые опросы (присутствие,
      // телеметрия, синк) идут и до входа в оболочку, и без очистки аккаунт
      // остаётся наполовину залогиненным до перезапуска.
      const wasLogged = useUi.getState().logged
      // Настоящий отказ: ядро уже стёрло токены на 401 продления. Строку аккаунта не трогаем —
      // новый вход займёт её же, а лаунчер не «забывает» аккаунт.
      showLogin('expired')
      if (wasLogged) showToast(t('Сессия истекла — войди заново'), 'error')
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [])

  useEffect(() => {
    let unlisten: UnlistenFn | null = null
    void listenLaunchWarning((msg) => showToast(msg, 'error')).then((u) => {
      unlisten = u
    })
    return () => {
      if (unlisten) unlisten()
    }
  }, [])

  useEffect(() => {
    let unlisten: UnlistenFn | null = null
    // The window lives in its own chunk: it is shown to a handful of builds, never at startup.
    let unlistenDeps: UnlistenFn | null = null
    void listenEarlyWindow((n) => void import('./lib/earlyWindow').then((m) => m.explainEarlyWindow(n))).then((u) => {
      unlisten = u
    })
    // Что этап deps сделал с каждой зависимостью: по этому видно, помогает ли он (content_install, stage=deps).
    void listenDepSteps((steps) => {
      for (const s of steps) track('content_install', { stage: 'deps', id: s.id, result: s.result, source: s.source }, { durationMs: s.ms, ok: s.result === 'installed' || s.result === 'refitted' })
    }).then((u) => {
      unlistenDeps = u
    })
    return () => {
      if (unlisten) unlisten()
      if (unlistenDeps) unlistenDeps()
    }
  }, [])

  useEffect(() => {
    void syncRunningGame().then(adoptRunningGame)
    let unlisten: (() => void) | null = null
    const onGameStarted = () => {
      gameStartedAt = Date.now()
      storeGameStart(gameStartedAt)
    }
    window.addEventListener('epoch-game-started', onGameStarted)

    // Пока идёт игра, счёт часов перечитывается сам: ядро пишет его раз в
    // минуту, а до сих пор интерфейс спрашивал только при выходе, и под
    // запущенной сборкой время не появлялось вовсе.
    watchPlaytimeWhileRunning(() => useGame.getState().list.length > 0)
    void listenGameWindow(gameWindowShown)
    void listenGameExit((profile) => {
      gameWindowNever(profile)
      // Отыграл спокойно 3+ минуты — план вылета, случившегося до этого запуска, больше не нужен,
      // а починка перед ним засчитывается.
      const calm = !!gameStartedAt && Date.now() - gameStartedAt > 180_000
      const fixed = fixMark(profile, calm)
      track('game_exit', fixed ? { fix: fixed } : {}, { durationMs: gameStartedAt ? Date.now() - gameStartedAt : undefined })
      if (calm) forgetCrash(profile, gameStartedAt)
      useGame.getState().removeRunning(profile)
      // A second copy may still be alive — only the last exit puts the launcher back into lobby.
      if (useGame.getState().list.length) {
        void refreshPlayStats()
        showToast(t('Игра «{name}» закрыта', { name: profile }))
        return
      }
      gameStartedAt = 0
      storeGameStart(0)
      setGameSession(null)
      void refreshPlayStats()
      if (restoreOnGameExit()) restoreLauncher()
      void exitToastWithFps(profile)
    }).then((u) => {
      unlisten = u
    })
    let unServer: UnlistenFn | null = null
    void listenGameServer((addr) => {
      if (addr) void claimJoin(addr)
      const name = addr ? serverNameFor(addr) : ''
      if (addr && name) rememberServerName(addr, name)
      updateSessionServer(addr || null, name || null)
      void refreshPlayStats()
    }).then((u) => {
      unServer = u
    })
    return () => {
      window.removeEventListener('epoch-game-started', onGameStarted)
      if (unlisten) unlisten()
      if (unServer) unServer()
    }
  }, [])

  useEffect(() => {
    if (logged) startMusicAfterLogin()
  }, [logged])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const id = modalToClose(openLayers())
      if (id) closeModal(id)
      useWallpaper.getState().setPopOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <SvgSprite />
      <BootUpdate />
      <Welcome />
      <div className="window" id="win">
        <Titlebar />
        <UpdateBanner />

        <Login on={!logged} />

        <div className="app" id="scr-app" style={{ display: logged ? 'flex' : 'none' }}>
          {(() => {
            const onNav = (s: ScreenId) => {
              setScreen(s)
              const c = document.querySelector('.content')
              if (c) c.scrollTop = 0
            }
            return classic ? (
              <Suspense fallback={null}>
                <ClassicSidebar onNav={onNav} />
              </Suspense>
            ) : (
              <Sidebar onNav={onNav} />
            )
          })()}
          <main className={'content' + (navPending ? ' nav-pending' : '')}>
            {/* Navigation runs in a transition, so the fallback only ever shows on
                the very first render. */}
            <Suspense fallback={<ScreenSkeleton />}>
              <ScreenOpenProbe screen={screen} />
              {screen === 'play' && (
                <Guard what="Лобби">
                  {classic ? <ClassicHome on /> : <Play on />}
                </Guard>
              )}
              {screen === 'skins' && (
                <Guard what="Экран скинов">
                  <Skins on />
                </Guard>
              )}
              {screen === 'settings' && (
                <Guard what="Настройки">
                  <Settings on />
                </Guard>
              )}
            </Suspense>
          </main>
        </div>

        {/* 3D-персонаж лобби переживает уход с главной: возврат без пересборки сцены. */}
        <LobbyKeeper />
        <AccountAddModal />
        <WallpaperLibrary />
        <ConfirmModal />
        <ImageLightbox />
        {onboardingMounted && (
          <Suspense fallback={null}>
            <OnboardingModal />
          </Suspense>
        )}
        <LaunchToast />
        <Toast />
        <PixelTip />
      </div>
    </>
  )
}
