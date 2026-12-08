import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { showToast, useUi } from '../state/ui'
import type { SettingsTab } from '../state/ui'
import { hasTauri } from '../ipc/tauri'
import {
  appVersion,
  cacheSize,
  clearCache,
  defaultJava,
  downloadJavaRuntime,
  javaMajors,
  listJavaRuntimes,
  openGameFolder,
  openUrl,
  convertFileSrc,
  pickGameDir,
  pickJavaPath,
  removeJavaRuntime,
  setDefaultJava,
  setGameDir,
  deviceSpecs,
} from '../ipc/commands'
import { useMcVersionList } from '../state/mcVersionList'
import { refreshProfiles, useProfiles } from '../state/profiles'
import { useLobby } from '../state/lobbyMode'
import type { JavaInfo, JavaRuntime } from '../ipc/commands'
import { apiErrorText } from '../lib/apiError'
import { Icon } from '../components/Icon'
import { Block, Group, Query, Row, Segs, Toggle } from '../components/SetKit'
import { SharedStore } from '../components/SharedStore'
import { DiskUsage } from '../components/DiskUsage'
import { BackupsFolderRow } from '../components/BackupsFolderRow'
import { AmbienceRows } from '../components/lobby/AmbienceRows'
import { openMcNews } from '../components/mcNewsStore'
import { A11yRows } from '../components/A11yRows'
import { uiChoice, uiConfirm } from '../state/confirm'
import { GlobalPresetPicker } from '../components/GfxPresets'
import { globalChoice, setGlobalChoice, type GfxChoice } from '../lib/gfxPresets'
import { GRAPHICS_PRESETS_PUBLIC } from '../lib/graphicsRelease'
import { checkForUpdate, pendingUpdate } from '../lib/updater'
import { isBetaVersion } from '../lib/betaVersion'
import { useUpdate } from '../state/update'
import { fetchSounds, playSound, setSoundMode, soundMode, soundVolume } from '../lib/sound'
import type { SoundMode } from '../lib/sound'
import { autostartOn, setAutostart } from '../lib/autostart'
import { Slider } from '../components/Slider'
import { Select } from '../components/Select'
import { t, useT } from '../i18n'
import { LangPicker } from '../components/LangPicker'
import { readPref, writePref } from '../lib/prefs'
import { musicAutostartOn, setMusicAutostart } from '../state/music'
import { trackFailure } from '../lib/telemetry'
import { getAccount, useAccounts } from '../state/accounts'
// Наличие аккаунта берём из стора, а не вызовом hasEpochAccount(): вызов не
// реактивен, и вкладка «Приватность», открытая до готовности хранилища сессий
// (или до входа в аккаунт), навсегда застревала на «Нужен аккаунт Epoch».
import { useHasEpoch } from '../state/auth'
import { setSkinSource, setSkinTarget, skinSource, skinTarget, type SkinTarget } from '../lib/gameProfile'
import { autoTuneGlobal, setAutoTuneGlobal } from '../ipc/commands'
import { buildRamGb, setBuildRamMb } from '../lib/ramPref'
import { buildDiagnostics } from '../lib/diag'
import { copyText } from '../lib/clipboard'
import {
  hasTray,
  launchWindowMode,
  restoreOnGameExit,
  setLaunchWindowMode,
  setRestoreOnGameExit,
  setTrayClose,
  trayCloseEnabled,
} from '../lib/window'
import type { LaunchWindowMode } from '../lib/window'
import type { SkinSource } from '../lib/gameProfile'
import { useFestive, useFestiveMusic } from '../lib/festiveStore'
import { useSnowChoice, useSnowOn } from '../lib/festiveSnow'
import { computeAccent, paintAccent, saveAccent, withColorFade } from '../lib/accent'
import type { Accent } from '../lib/accent'
import { canPickBackdrop, pickBackdrop } from '../lib/pickBackdrop'
import { STILLS } from '../lib/wallpaper'
import { useWallpaper } from '../state/wallpaper'
import { openWallpaperLibrary } from '../components/wallpaperLibStore'
import { TAB_MS_DEFAULT, useViewPrefs } from '../state/viewPrefs'
import type { PerfMode } from '../state/viewPrefs'

/* ============================================================
   НАСТРОЙКИ — упрощены 23.09.2026 по правкам владельца:
   «вместо тем — цвет кнопок», «не левая панель — сверху кнопки»,
   «настройки попроще».

   - Шесть вкладок сверху: Вид · Звук · Игра · Файлы · Аккаунт · Лаунчер.
     Уведомления — в «Звуке», приватность — в «Аккаунте», трей — в «Лаунчере».
   - Строка = название и управление. Пояснение — одна строка и только там,
     где без него непонятно, или живое число (размер кэша, версия Java).
   - Поиск по всем вкладкам сразу: строка сама решает, подходит ли она (Row → keys).
   ============================================================ */

const accents = (): (Accent & { name: string })[] => [
  { id: 'brass', name: t('Латунь'), c: '#E8AE48', h: '#FFDC8A', s: 'rgba(232,174,72,.15)' },
  { id: 'copper', name: t('Медь'), c: '#C4794F', h: '#E59A74', s: 'rgba(196,121,79,.16)' },
]

function applyAccent(raw: Accent, settled = false) {
  const a = computeAccent(raw)
  paintAccent(a, settled)
  saveAccent(a)
}

function initialAccent(): string {
  try {
    const s = JSON.parse(localStorage.getItem('m-accent') || 'null')
    if (s && /^#(e8ae48|c4794f)$/i.test(String(s.c || ''))) return s.id === 'copper' ? 'copper' : 'brass'
  } catch {}
  return 'brass'
}

type SecId = 'look' | 'graphics' | 'sound' | 'game' | 'files' | 'about'

const sections = (): { id: SecId; label: string }[] => [
  { id: 'look', label: t('Вид') },
  ...(GRAPHICS_PRESETS_PUBLIC ? [{ id: 'graphics' as const, label: t('Графика') }] : []),
  { id: 'sound', label: t('Звук') },
  { id: 'game', label: t('Игра') },
  { id: 'files', label: t('Файлы') },
  { id: 'about', label: t('Лаунчер') },
]

/// Старые адреса вкладок (openSettings('notify') и сохранённый m-set-tab)
/// ведут туда, куда переехало их содержимое.
const MOVED: Record<string, SecId> = { window: 'game', notify: 'look', privacy: 'about' }

function toSec(v: string | null | undefined): SecId | null {
  if (!v) return null
  if (MOVED[v]) return MOVED[v]
  return sections().some((s) => s.id === v) ? (v as SecId) : null
}

function initialSec(): SecId {
  try {
    return toSec(localStorage.getItem('m-set-tab')) || 'look'
  } catch {
    return 'look'
  }
}

/** Ядро читает этот ключ при запуске игры: engine/game/livelog.rs, HIDE_NICK_PREF. */
const LOG_HIDE_NICK_PREF = 'm-log-hide-nick'

export function Settings({ on }: { on: boolean }) {
  const t = useT()
  const [sec, setSecState] = useState<SecId>(initialSec)
  const [query, setQuery] = useState('')
  const memProfiles = useProfiles((s) => s.profiles)
  const memPicked = useLobby((s) => s.picked)
  const wantTab = useUi((s) => s.settingsTab)
  const takeSettingsTab = useUi((s) => s.takeSettingsTab)
  const [gfx, setGfx] = useState<GfxChoice>(() => globalChoice() ?? 'auto')
  // «Авто — под мой ПК» по умолчанию; просмотр вкладки ничего не сохраняет.
  const [accent, setAccent] = useState(initialAccent)
  const [autoRam, setAutoRam] = useState(true)
  const [ramGb, setRamGb] = useState(0)
  const [ramMax, setRamMax] = useState(16)
  const ramTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const showSnapshots = useMcVersionList((s) => s.show)
  const [cacheMb, setCacheMb] = useState<number | null>(null)
  const [clearing, setClearing] = useState(false)
  const [moving, setMoving] = useState(false)
  const [winMode, setWinMode] = useState<LaunchWindowMode>(launchWindowMode)
  const [trayClose, setTrayCloseOn] = useState(trayCloseEnabled)
  const [logHideNick, setLogHideNick] = useState(() => readPref(LOG_HIDE_NICK_PREF, '0') === '1')
  const [backAfterGame, setBackAfterGame] = useState(restoreOnGameExit)
  const [tray, setTray] = useState(hasTray)
  const [autostart, setAutostartOn] = useState(false)
  const [musicAuto, setMusicAuto] = useState(musicAutostartOn)
  const [soundMd, setSoundMd] = useState<SoundMode>(soundMode)
  const [soundVol, setSoundVol] = useState(soundVolume)
  const [soundBusy, setSoundBusy] = useState(false)
  const [ver, setVer] = useState('')
  const [diagBusy, setDiagBusy] = useState(false)
  const [diagText, setDiagText] = useState('')
  const [diagOpen, setDiagOpen] = useState(false)
  const [javas, setJavas] = useState<JavaRuntime[]>([])
  const [javaDef, setJavaDef] = useState<JavaInfo | null>(null)
  const [majors, setMajors] = useState<number[]>([8, 11, 17, 21])
  const [javaWant, setJavaWant] = useState(21)
  const [javaBusy, setJavaBusy] = useState(0)
  const [upd, setUpd] = useState(pendingUpdate)
  const [updBusy, setUpdBusy] = useState(false)
  const updStaged = useUpdate((s) => s.staged)
  const [skins, setSkins] = useState<SkinSource>(skinSource)
  const [target, setTarget] = useState<SkinTarget>(skinTarget)
  const charAnim = useViewPrefs((s) => s.charAnim)
  const bgAnim = useViewPrefs((s) => s.bgAnim)
  const tabMs = useViewPrefs((s) => s.tabMs)
  const perf = useViewPrefs((s) => s.perf)
  useAccounts()
  const acc = getAccount()
  // Ползунок памяти относится к выбранной сборке: та же, что «Настроить» и лобби.
  const ramPicked = memPicked && memPicked.kind === 'build' ? memProfiles.find((p) => p.name === memPicked.name) : null
  const ramBuild = ramPicked ?? memProfiles[0] ?? null
  const ramName = ramBuild?.name ?? ''

  useEffect(() => {
    if (!on || !hasTauri()) return
    setTray(hasTray())
    setTrayCloseOn(trayCloseEnabled())
    void autostartOn().then(setAutostartOn)
    if (!ver) void appVersion().then(setVer).catch(() => {})
    if (cacheMb === null)
      void cacheSize()
        .then((b) => setCacheMb(Math.round(b / 1024 / 1024)))
        .catch(() => setCacheMb(0))
    void autoTuneGlobal().then(setAutoRam).catch(() => {})
    void listJavaRuntimes().then(setJavas).catch(() => {})
    void defaultJava().then(setJavaDef).catch(() => {})
    void javaMajors()
      .then((m) => m.length && setMajors(m))
      .catch(() => {})
  }, [on])

  // Верхняя граница ползунка — объём ОЗУ этого ПК, но не меньше 2 ГБ.
  useEffect(() => {
    if (!on || !hasTauri()) return
    let alive = true
    void deviceSpecs()
      .then((s) => {
        const gb = Math.floor((s.ram_mb || 0) / 1024)
        if (alive && gb >= 2) setRamMax(gb)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [on])

  // Текущее значение выбранной сборки: 0 — авто.
  useEffect(() => {
    if (!on || !ramName) {
      setRamGb(0)
      return
    }
    let alive = true
    void buildRamGb(ramName)
      .then((gb) => alive && setRamGb(gb))
      .catch(() => alive && setRamGb(0))
    return () => {
      alive = false
    }
  }, [on, ramName])

  useEffect(() => () => clearTimeout(ramTimer.current), [])

  useEffect(() => {
    const want = toSec(wantTab as SettingsTab | null)
    if (!want) return
    setSec(want)
    takeSettingsTab()
  }, [wantTab])

  const setSec = (id: SecId) => {
    setSecState(id)
    setQuery('')
    try {
      localStorage.setItem('m-set-tab', id)
    } catch {}
    const c = document.querySelector('.content')
    if (c) c.scrollTop = 0
  }

  const hasEpoch = useHasEpoch()

  const onlyApp = (what: string) => {
    if (hasTauri()) return false
    showToast(t('{what} — в приложении лаунчера', { what }), 'error')
    return true
  }

  // Смена папки без переноса файлов означала «сделай все сборки заново»:
  // спрашиваем и по умолчанию переносим уже скачанное.
  const changeDir = async () => {
    if (onlyApp(t('Смена папки'))) return
    try {
      const p = await pickGameDir()
      if (!p) return
      // «Оставить на месте» is an action of its own: closing the question must
      // not switch the folder without the builds.
      const answer = await uiChoice(t('Перенести в новую папку уже скачанные сборки, версии, миры и ассеты?'), {
        confirmLabel: t('Перенести'),
        cancelLabel: t('Оставить на месте'),
        danger: false,
      })
      if (answer === 'dismiss') return
      const move = answer === 'yes'
      setMoving(true)
      showToast(move ? t('Переносим файлы игры…') : t('Меняем папку…'))
      await setGameDir(p, move)
      await refreshProfiles()
      showToast(move ? t('Папка игры сменилась, файлы перенесены') : t('Папка игры сменилась'))
    } catch (e) {
      console.error('[settings] game dir', e)
      const why = String((e as { message?: string } | null)?.message ?? e ?? '').trim()
      showToast(why ? t('Папка не сменилась') + ': ' + why : t('Папка не сменилась'), 'error')
    } finally {
      setMoving(false)
    }
  }

  const wp = useWallpaper()
  const ownPictures = wp.gallery.filter((c) => c.kind !== 'video')

  const uploadBackdrop = () => {
    if (!canPickBackdrop()) {
      onlyApp(t('Свой фон'))
      return
    }
    void pickBackdrop()
      .then((picked) => {
        if (!picked) return
        if (picked.kind === 'video') {
          showToast(t('Фоном ставится картинка: PNG, JPG или WebP'), 'error')
          return
        }
        wp.addCustom(picked)
      })
      .catch((e) => {
        console.error('[settings] backdrop', e)
        showToast(t('Фон не загрузился — попробуй другую картинку'), 'error')
      })
  }

  /* ================= Вкладки ================= */

  const look = (
    <>
      <Block keys="язык language интерфейс перевод">
        <Group title={t('Язык')}>
          <Row title={t('Язык интерфейса')} keys="язык language">
            <LangPicker variant="field" />
          </Row>
        </Group>
      </Block>

      <Block keys="цвет кнопок акцент цвет выделения палитра тема лаунчера">
        <Group title={t('Цвет кнопок')}>
          <div className="s2-swatches" id="accentSwatches" role="radiogroup" aria-label={t('Цвет кнопок')}>
            {accents().map((a) => (
              <button
                key={a.id}
                role="radio"
                aria-checked={a.id === accent}
                data-acc={a.id}
                aria-label={a.name}
                className={'s2-sw' + (a.id === accent ? ' on' : '')}
                style={{ background: a.c }}
                onClick={() => {
                  withColorFade(() => applyAccent(a, true))
                  setAccent(a.id)
                }}
              ></button>
            ))}
          </div>
        </Group>
        <Group title={t('Тема лаунчера')}>
          <FestiveRow />
          <SnowRow />
          <FestiveMusicRow />
        </Group>
      </Block>

      <Block keys="фон лобби обои картинка фото свой фон загрузить сцена галерея">
        <Group title={t('Фон')}>
          <div className="s2-wp">
            <button
              aria-label={t('Сцена')}
              className={'s2-wp-tile' + (wp.wpCur === 'pixels' ? ' on' : '')}
              onClick={() => wp.pick('pixels', t('Сцена'))}
            >
              <i className="s2-wp-pixels" aria-hidden="true" />
              <span>{t('Сцена')}</span>
            </button>
            {STILLS.map((v) => (
              <button
                key={v.id}
                aria-label={v.name}
                className={'s2-wp-tile' + (wp.wpCur === v.id ? ' on' : '')}
                onClick={() => wp.pick(v.id, v.name)}
              >
                <img src={v.thumb} alt="" />
                <span>{v.name}</span>
              </button>
            ))}
            {ownPictures.map((c) => (
              <div
                key={c.path}
                role="button"
                tabIndex={0}
                aria-label={c.name || t('Свой фон')}
                className={
                  's2-wp-tile' + (wp.wpCur === 'custom' && wp.custom && wp.custom.path === c.path ? ' on' : '')
                }
                onClick={() => wp.setCustom(c)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') wp.setCustom(c)
                }}
              >
                <img src={convertFileSrc(c.path)} alt="" />
                <span>{c.name || t('Свой фон')}</span>
                <button
                  className="s2-wp-del s2-wp-pub"
                  aria-label={t('Опубликовать в библиотеку')}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (onlyApp(t('Публикация фона'))) return
                    openWallpaperLibrary('mine', c)
                  }}
                >
                  <Icon id="i-send" />
                </button>
                <button
                  className="s2-wp-del"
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
            <button className="s2-wp-tile add" onClick={() => openWallpaperLibrary()}>
              <span className="s2-wp-ph">
                <Icon id="i-image" />
              </span>
              <span>{t('Библиотека')}</span>
            </button>
            <button className="s2-wp-tile add" onClick={uploadBackdrop}>
              <span className="s2-wp-ph">
                <Icon id="i-upload" />
              </span>
              <span>{t('Свой фон')}</span>
            </button>
          </div>
        </Group>
      </Block>

      <A11yRows />

      <Block keys="анимация движение персонаж танцует фон переход между вкладками скорость плавность оптимизация качество слабый пк производительность лаги fps">
        <Group title={t('Анимация')}>
          <Row title={t('Оптимизация')} keys="оптимизация качество слабый пк производительность лаги fps плавность">
            <Segs<PerfMode>
              value={perf}
              options={[
                ['auto', t('Авто')],
                ['high', t('Полное')],
                ['low', t('Слабый ПК')],
              ]}
              onPick={(v) => useViewPrefs.getState().setPerf(v)}
            />
          </Row>
          <Row title={t('Персонаж танцует')} keys="персонаж анимация танец движение">
            <Toggle label={t('Персонаж танцует')} on={charAnim} onChange={() => useViewPrefs.getState().setCharAnim(!charAnim)} />
          </Row>
          <Row title={t('Живой фон')} keys="фон анимация сцена лобби волна искры">
            <Toggle label={t('Живой фон')} on={bgAnim} onChange={() => useViewPrefs.getState().setBgAnim(!bgAnim)} />
          </Row>
          <AmbienceRows />
          <Row title={t('Переход между вкладками')} keys="переход вкладки скорость длительность плавность анимация">
            <Segs<number>
              value={tabMs}
              options={[
                [0, t('Выкл')],
                [TAB_MS_DEFAULT, t('Быстро')],
                [280, t('Обычно')],
                [640, t('Медленно')],
              ]}
              onPick={(v) => useViewPrefs.getState().setTabMs(v)}
            />
          </Row>
        </Group>
      </Block>
    </>
  )

  const sound = (
    <>
      <Group title={t('Музыка')}>
        <Row title={t('Музыка при запуске')} keys="мелодия фоновая">
          <Toggle
            label={t('Музыка при запуске')}
            on={musicAuto}
            onChange={() => {
              const next = !musicAuto
              setMusicAuto(next)
              setMusicAutostart(next)
            }}
          />
        </Row>
      </Group>

      <Group title={t('Звуки')}>
        <Row title={t('Звуки Minecraft')} keys="звуки интерфейса клики тишина">
          <Segs<SoundMode>
            value={soundMd}
            options={[
              ['off', t('Выкл')],
              ['notify', t('Уведомления')],
              ['all', t('Все')],
            ]}
            onPick={(v) => {
              setSoundMd(v)
              setSoundMode(v)
              if (v === 'notify') playSound('notify')
              if (v === 'all') playSound('click')
            }}
          />
        </Row>
        {soundMd !== 'off' ? (
          <Row title={t('Громкость звуков')} keys="громкость">
            <div className="s2-slider">
              <Slider
                value={soundVol}
                min={0}
                max={100}
                onChange={(v) => {
                  setSoundVol(v)
                  writePref('m-sound-vol', String(v))
                  playSound(soundMd === 'all' ? 'click' : 'notify')
                }}
              />
              <span className="s2-val">{soundVol + '%'}</span>
              <button className="btn sm ghost" data-nosound aria-label={t('Проверить звук')} onClick={() => playSound('achievement')}>
                <Icon id="i-play" />
              </button>
              <button
                className="btn sm ghost"
                disabled={soundBusy}
                aria-label={t('Скачать звуки из игры заново')}
                data-tip={t('Скачать звуки из игры заново')}
                onClick={() => {
                  setSoundBusy(true)
                  fetchSounds()
                    .then((n) =>
                      showToast(n ? t('Звуков из игры: {n}', { n }) : t('Не удалось скачать звуки'), n ? 'ok' : 'error', false),
                    )
                    .catch((e) => {
                      console.error('[settings] sounds', e)
                      showToast(t('Звуки не скачались'), 'error', false)
                    })
                    .finally(() => setSoundBusy(false))
                }}
              >
                {soundBusy ? <span className="spin"></span> : <Icon id="i-restart" />}
              </button>
            </div>
          </Row>
        ) : null}
      </Group>
    </>
  )

  // Общий пресет: выбор мгновенный, ставится в каждую сборку без своего перед её запуском.
  const graphics = (
    <Block keys="графика пресет fps фпс картошка низкие стандарт высокие эпические шейдеры дальность прорисовки лаги видеокарта">
      <Group title={t('Для всех сборок')}>
        <GlobalPresetPicker
          value={gfx}
          onPick={(c) => {
            setGfx(c)
            setGlobalChoice(c)
          }}
        />
      </Group>
    </Block>
  )

  const game = (
    <>
      <Group title={t('Скин')}>
        <Row title={t('Откуда брать скин')} keys="скины плащи лицензия epoch mojang">
          <Segs<SkinSource>
            value={skins}
            options={[
              ['epoch', 'Epoch'],
              ['mojang', t('Лицензия')],
            ]}
            onPick={(v) => {
              // Без лицензии Mojang скин брать неоткуда: в игре остаётся
              // Стив, и по этому пути игрок уже приходил в поддержку.
              if (v === 'mojang' && (!acc || acc.kind !== 'microsoft')) {
                showToast(t('Скин из лицензии — только с аккаунтом Microsoft'), 'error')
                return
              }
              setSkins(v)
              setSkinSource(v)
            }}
          />
        </Row>
        {hasTauri() && hasEpoch && acc?.kind === 'microsoft' ? (
          <Row title={t('Куда ставить скин')} keys="скины лицензия epoch mojang применить">
            <Segs<SkinTarget>
              value={target}
              options={[
                ['both', t('Везде')],
                ['license', t('Лицензия')],
                ['epoch', 'Epoch'],
              ]}
              onPick={(v) => {
                setTarget(v)
                setSkinTarget(v)
              }}
            />
          </Row>
        ) : null}
      </Group>

      <Group title={t('Во время игры')}>
        {/* Память выбранной сборки: 0 — авто, иначе ровно столько ГБ. */}
        <Row
          title={t('Память (RAM)')}
          hint={ramName ? t('Сборка «{name}» · 0 — авто', { name: ramName }) : t('Сборка не выбрана')}
          keys="memory ram озу оперативная память выделить гигабайт java heap"
        >
          <div className="s2-slider">
            <Slider
              value={ramGb}
              min={0}
              max={Math.max(2, ramMax)}
              step={1}
              disabled={!ramName}
              onChange={(v) => {
                setRamGb(v)
                if (!ramName) return
                clearTimeout(ramTimer.current)
                ramTimer.current = setTimeout(() => {
                  void setBuildRamMb(ramName, v * 1024).catch(() =>
                    showToast(t('Не удалось сохранить память'), 'error'),
                  )
                }, 180)
              }}
            />
            <span className="s2-val">{ramGb > 0 ? ramGb + ' ГБ' : t('Авто')}</span>
          </div>
        </Row>
        <Row
          title={t('Авто-подбор памяти')}
          hint={autoRam ? t('Лаунчер сам выбирает память сборкам без своего значения') : t('Выключен во всех сборках — половина ОЗУ, если память не задана')}
          keys="memory ram озу оперативная память автоподбор авто подбор auto tune"
        >
          <Toggle
            id="setAutoRam"
            label={t('Авто-подбор памяти')}
            on={autoRam}
            onChange={() => {
              const next = !autoRam
              setAutoRam(next)
              setAutoTuneGlobal(next).catch((err) => {
                console.error('[settings] auto ram', err)
                setAutoRam(!next)
                showToast(t('Не получилось — попробуй ещё раз'), 'error')
              })
            }}
          />
        </Row>
        <Row title={t('Лаунчер при запуске игры')} keys="окно свернуть трей оставить">
          <Segs<LaunchWindowMode>
            value={winMode}
            options={[
              ['none', t('Оставить')],
              ['minimize', t('Свернуть')],
              ...(tray ? [['tray', t('В трей')] as [LaunchWindowMode, string]] : []),
            ]}
            onPick={(mode) => {
              setWinMode(mode)
              setLaunchWindowMode(mode)
            }}
          />
        </Row>
        <Row title={t('Вернуть лаунчер после игры')} keys="окно развернуть">
          <Toggle
            label={t('Вернуть лаунчер после игры')}
            on={backAfterGame}
            onChange={() => {
              const next = !backAfterGame
              setBackAfterGame(next)
              setRestoreOnGameExit(next)
            }}
          />
        </Row>
        <Row title={t('Снапшоты в списке версий')} keys="версии тестовые снапшоты">
          <Toggle
            id="setSnapshots"
            label={t('Снапшоты в списке версий')}
            on={showSnapshots}
            onChange={() => useMcVersionList.getState().setShow(!showSnapshots)}
          />
        </Row>
      </Group>
    </>
  )

  const files = (
    <>
      <Group title={t('Папка игры')}>
        <Row title={t('Папка игры')} hint={moving ? t('Переносим — не закрывай лаунчер') : undefined} keys="директория путь сменить открыть">
          <button className="btn sm secondary" onClick={() => openGameFolder()} disabled={moving}>
            {t('Открыть')}
          </button>
          <button className="btn sm secondary" onClick={() => void changeDir()} disabled={moving}>
            {moving ? t('Переносим…') : t('Сменить')}
          </button>
        </Row>
        <Row title={t('Кэш')} hint={cacheMb === null ? undefined : t('{n} МБ', { n: cacheMb })} keys="временные файлы очистить место">
          <button
            className="btn sm secondary"
            disabled={clearing || !cacheMb}
            onClick={async () => {
              if (onlyApp(t('Очистка кэша'))) return
              if (
                !(await uiConfirm(t('Очистить кэш и временные файлы? Сборки, миры и версии не тронем.'), {
                  confirmLabel: t('Очистить'),
                  danger: false,
                }))
              )
                return
              setClearing(true)
              clearCache()
                .then((freed) => {
                  showToast(t('Освобождено {n} МБ', { n: Math.round(freed / 1024 / 1024) }))
                  setCacheMb(0)
                })
                .catch((e) => {
                  console.error('[settings] cache', e)
                  showToast(t('Не удалось очистить'), 'error')
                })
                .finally(() => setClearing(false))
            }}
          >
            {clearing ? t('Чистим…') : t('Очистить')}
          </button>
        </Row>
        <BackupsFolderRow />
        <Block keys="общее хранилище моды дубли место">
          <SharedStore />
        </Block>
        <Block keys="место на диске размер сборки логи вылеты очистить гигабайты">
          <DiskUsage />
        </Block>
      </Group>

      <Group title="Java">
        <Row title={t('Java для всех сборок')} hint={javaDef ? javaDef.version : t('Сама под каждую сборку')} keys="java джава путь авто">
          <button
            className="btn sm secondary"
            onClick={() => {
              if (onlyApp(t('Выбор Java'))) return
              pickJavaPath()
                .then((j) => {
                  if (!j) return
                  return setDefaultJava(j.path).then(() => {
                    setJavaDef(j)
                    showToast(t('Java для всех сборок: {version}', { version: j.version }))
                  })
                })
                .catch((e) => {
                  trackFailure('settings', e, { step: 'java_pick' })
                  showToast(apiErrorText(e, t('Не получилось — попробуй ещё раз')), 'error')
                })
            }}
          >
            {t('Указать')}
          </button>
          {javaDef ? (
            <button
              className="btn sm ghost"
              onClick={() => {
                setDefaultJava(null)
                  .then(() => {
                    setJavaDef(null)
                    showToast(t('Java снова выбирается сама'))
                  })
                  .catch((e) => {
                    trackFailure('settings', e, { step: 'java_reset' })
                    showToast(apiErrorText(e, t('Не получилось — попробуй ещё раз')), 'error')
                  })
              }}
            >
              {t('Сбросить')}
            </button>
          ) : null}
        </Row>
        <Row title={t('Скачать Java')} hint={javaBusy ? t('Качаем Java {n}…', { n: javaBusy }) : undefined} keys="java установить">
          <Select
            value={String(javaWant)}
            options={majors.map((m) => ({ value: String(m), label: 'Java ' + m }))}
            onChange={(v) => setJavaWant(Number(v))}
            width={120}
          />
          <button
            className="btn sm secondary"
            disabled={!!javaBusy}
            onClick={() => {
              if (onlyApp(t('Скачивание Java'))) return
              setJavaBusy(javaWant)
              downloadJavaRuntime(javaWant)
                .then((v) => {
                  showToast(t('Java готова: {version}', { version: v }))
                  void listJavaRuntimes().then(setJavas).catch(() => {})
                })
                .catch((e) => {
                  trackFailure('settings', e, { step: 'java_download', major: javaWant })
                  showToast(apiErrorText(e, t('Не получилось — попробуй ещё раз')), 'error')
                })
                .finally(() => setJavaBusy(0))
            }}
          >
            {javaBusy ? <span className="spin"></span> : null}
            {javaBusy ? t('Качаем…') : t('Скачать')}
          </button>
        </Row>
        {javas.map((j) => (
          <Row
            key={j.major}
            title={'Java ' + j.major}
            hint={(j.in_use ? t('{n} МБ · нужна сборкам', { n: Math.round(j.size / 1024 / 1024) }) : t('{n} МБ · не используется', { n: Math.round(j.size / 1024 / 1024) }))}
            keys="java установленная удалить"
          >
            <button
              className="btn sm ghost"
              aria-label={t('Удалить Java {n}', { n: j.major })}
              onClick={async () => {
                const question = j.in_use
                  ? t('Удалить Java {n}? Она нужна установленным сборкам — лаунчер скачает её заново при их запуске.', { n: j.major })
                  : t('Удалить Java {n}? Если понадобится, лаунчер скачает её сам.', { n: j.major })
                if (
                  !(await uiConfirm(question, {
                    confirmLabel: t('Удалить'),
                    danger: true,
                  }))
                )
                  return
                removeJavaRuntime(j.major)
                  .then((freed) => {
                    showToast(t('Освобождено {n} МБ', { n: Math.round(freed / 1024 / 1024) }))
                    void listJavaRuntimes().then(setJavas).catch(() => {})
                  })
                  .catch((e) => {
                    console.error('[settings] java remove', e)
                    showToast(apiErrorText(e, t('Не удалось удалить')), 'error')
                  })
              }}
            >
              <Icon id="i-trash" />
            </button>
          </Row>
        ))}
      </Group>

    </>
  )

  const about = (
    <>
      <Block keys="версия обновление обновить проверить">
        <div className="s2-hero">
          <span className="s2-hero-txt">
            <b>Epoch Launcher</b>
            <small>
              {upd
                ? updStaged
                  ? t('Обновление {version} встанет при выходе', { version: upd.version })
                  : t('Доступна {version}', { version: upd.version })
                : ver
                  ? t('Версия {version}', { version: ver })
                  : t('Версия приложения')}
              {!upd && isBetaVersion(ver) ? (
                <>
                  {' '}
                  <span className="pill warn">{t('Бета')}</span>
                </>
              ) : null}
            </small>
          </span>
          {upd ? (
            <button
              className="btn md primary"
              disabled={updBusy}
              onClick={() => {
                setUpdBusy(true)
                upd.install().catch((e) => {
                  console.error('[settings] update', e)
                  setUpdBusy(false)
                  showToast(t('Не удалось обновиться'), 'error')
                })
              }}
            >
              <Icon id="i-restart" /> {updBusy ? t('Обновляем…') : t('Обновить')}
            </button>
          ) : (
            <button
              className="btn md secondary"
              disabled={updBusy}
              onClick={() => {
                setUpdBusy(true)
                void checkForUpdate(true)
                  .then((u) => setUpd(u))
                  .finally(() => setUpdBusy(false))
              }}
            >
              {updBusy ? <span className="spin"></span> : <Icon id="i-restart" />} {t('Проверить')}
            </button>
          )}
        </div>
      </Block>

      <Group>
        {/* Не верят, что лаунчер собран из открытого кода: ссылка на релиз именно этой версии на GitHub, там файлы, отпечатки и свидетельство сборки. */}
        <Row
          title={t('Собран на GitHub')}
          hint={
            isBetaVersion(ver) ? (
              <>
                {'v' + ver} <span className="pill warn">{t('Бета')}</span>
              </>
            ) : ver ? (
              'v' + ver
            ) : undefined
          }
          keys="github исходный код открытый безопасность вирус проверить сборка">
          <button
            className="btn md secondary"
            onClick={() => void openUrl('https://github.com/cheesestd/launcher').catch(() => {})}
          >
            {t('Открыть')}
          </button>
        </Row>
        <Row title={t('Новости Minecraft')} keys="новости minecraft mojang обновления игры снапшоты">
          <button className="btn md secondary" onClick={openMcNews}>
            {t('Открыть')}
          </button>
        </Row>
        <Row title={t('Запускать вместе с системой')} hint={t('Сразу в трей')} keys="автозапуск автозагрузка система windows трей включение">
          <Toggle
            label={t('Запускать вместе с системой')}
            on={autostart}
            onChange={() => {
              const next = !autostart
              setAutostartOn(next)
              if (!hasTauri()) return
              setAutostart(next)
                .then(setAutostartOn)
                .catch((err) => {
                  console.error('[settings] autostart', err)
                  setAutostartOn(!next)
                  showToast(t('Система не дала — попробуй ещё раз'), 'error', false)
                })
            }}
          />
        </Row>
        <Row title={t('Крестик прячет в трей')} hint={tray ? undefined : t('Трей недоступен в этой системе')} keys="трей закрывать окно свернуть">
          <Toggle
            label={t('Крестик прячет в трей')}
            on={trayClose}
            disabled={!tray}
            onChange={() => {
              if (!tray) {
                showToast(t('Трей недоступен в этой системе'), 'error')
                return
              }
              const next = !trayClose
              setTrayCloseOn(next)
              setTrayClose(next)
            }}
          />
        </Row>
        <Row title={t('Скрывать ник в логе')} hint={t('В окне лога игры ник станет Player — удобно для стримов и скриншотов')} keys="лог ник стрим скриншот приватность скрыть">
          <Toggle
            label={t('Скрывать ник в логе')}
            on={logHideNick}
            onChange={() => {
              const next = !logHideNick
              setLogHideNick(next)
              writePref(LOG_HIDE_NICK_PREF, next ? '1' : '0')
            }}
          />
        </Row>
        <Row
          title={t('Отчёт для поддержки')}
          hint={diagText ? t('Скопировано — вставь в чат поддержки') : undefined}
          keys="диагностика данные поддержка ошибка логи помощь"
        >
          <button
            className="btn sm secondary"
            disabled={diagBusy}
            onClick={() => {
              setDiagBusy(true)
              buildDiagnostics()
                .then(async (text) => {
                  setDiagText(text)
                  const ok = await copyText(text)
                  showToast(ok ? t('Отчёт скопирован') : t('Не скопировалось — выдели текст ниже'), ok ? 'ok' : 'error')
                  if (!ok) setDiagOpen(true)
                })
                .catch((e) => {
                  console.error('[settings] diag', e)
                  showToast(t('Отчёт не собрался'), 'error')
                })
                .finally(() => setDiagBusy(false))
            }}
          >
            {diagBusy ? t('Собираем…') : t('Копировать')}
          </button>
          {diagText ? (
            <button className="btn sm ghost" onClick={() => setDiagOpen((o) => !o)}>
              {diagOpen ? t('Скрыть') : t('Текст')}
            </button>
          ) : null}
        </Row>
        {diagText && diagOpen ? (
          <textarea className="s2-diag" readOnly value={diagText} onFocus={(e) => e.currentTarget.select()} />
        ) : null}
      </Group>
      <p className="s2-legal">{t('Не является официальным продуктом Minecraft. Не одобрено Mojang или Microsoft и не связано с ними. Minecraft — товарный знак Mojang Synergies AB / Microsoft; все права на игру принадлежат их владельцам.')}</p>
    </>
  )

  const views: Record<SecId, ReactNode> = {
    look,
    graphics,
    sound,
    game,
    files,
    about,
  }
  const q = query.trim()
  const shown: SecId = sec

  return (
    <section className={'screen' + (on ? ' on' : '')} id="s-settings">
      <div className="s2">
        <div className="s2-head">
          <h1 className="s2-title">{t('Настройки')}</h1>
          <label className="input sm s2-search">
            <Icon id="i-search" />
            <input
              value={query}
              placeholder={t('Найти')}
              aria-label={t('Найти настройку')}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQuery('')
              }}
            />
            {query ? (
              <button className="s2-search-x" aria-label={t('Очистить поиск')} onClick={() => setQuery('')}>
                <Icon id="i-x" />
              </button>
            ) : null}
          </label>
        </div>
        <nav className="set-tabs s2-tabs" role="tablist" aria-label={t('Разделы настроек')}>
          {sections().map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={!q && shown === s.id}
              className={'set-tab' + (!q && shown === s.id ? ' on' : '')}
              onClick={() => {
                // Новая вкладка — с начала: иначе страница прыгала на
                // прокрутку прошлой вкладки (владелец: «настройки дёрганые»).
                document.querySelector('.content')?.scrollTo({ top: 0 })
                setSec(s.id)
              }}
            >
              {s.label}
            </button>
          ))}
        </nav>

        <Query.Provider value={q}>
          <div className="s2-body">
            {q ? (
              <>
                {sections().map((s) => (
                  <div className="s2-found" key={s.id}>
                    <button className="s2-found-sec" onClick={() => setSec(s.id)}>
                      {s.label}
                      <Icon id="i-chev-r" />
                    </button>
                    {views[s.id]}
                  </div>
                ))}
                <div className="s2-empty">
                  <Icon id="i-search" />
                  <b>{t('Ничего не нашлось')}</b>
                </div>
              </>
            ) : (
              views[shown]
            )}
          </div>
        </Query.Provider>
      </div>
    </section>
  )
}

/** Новогодняя тема (lib/festive): строка есть, только пока тема доступна — сейчас в тестовой сборке 99.x. */
function FestiveRow() {
  const t = useT()
  const available = useFestive((s) => s.scene !== null)
  const on = useFestive((s) => s.on)
  if (!available) return null
  return (
    <Row title={t('Новогодняя тема')} keys="новый год новогодняя снег гирлянда праздник зима тема">
      <Toggle label={t('Новогодняя тема')} on={on} onChange={() => useFestive.getState().setOn(!on)} />
    </Row>
  )
}

/** Новогодняя музыка: играет вместо радио Epoch в обычном плеере, громкость — его. Здесь только выключатель. */
function FestiveMusicRow() {
  const t = useT()
  const shown = useFestive((s) => s.scene !== null && s.on)
  const on = useFestiveMusic((s) => s.on)
  if (!shown) return null
  return (
    <Row title={t('Новогодняя музыка')} keys="музыка новый год новогодняя тема jingle bells щедрик">
      <Toggle label={t('Новогодняя музыка')} on={on} onChange={() => useFestiveMusic.getState().setOn(!on)} />
    </Row>
  )
}

function SnowRow() {
  const t = useT()
  const shown = useFestive((s) => s.scene !== null && s.on)
  const on = useSnowOn()
  if (!shown) return null
  return (
    <Row title={t('Снег')} keys="снег снежинки зима новый год новогодняя тема">
      <Toggle label={t('Снег')} on={on} onChange={() => useSnowChoice.getState().choose(!on)} />
    </Row>
  )
}
