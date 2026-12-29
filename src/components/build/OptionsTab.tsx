import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { Select } from '../Select'
import { Slider } from '../Slider'
import { Toggle } from '../SetKit'
import { BuildIcon, IconPicker } from '../playhub/BuildIcon'
import { BuildGfxPresets } from '../GfxPresets'
import { LaunchHooksBlock } from './LaunchHooksBlock'
import { hasTauri } from '../../ipc/tauri'
import {
  detectJava,
  deviceSpecs,
  gpuSwitchSupported,
  javaMajors,
  loadProfileSettings,
  openProfileFolder,
  pickJavaPath,
  saveProfileSettings,
  setProfileCds,
  setProfileGroup,
  setProfileGpu,
  setProfileIcon,
  setProfileJavaMajor,
  setProfileJavaVendor,
  testJava,
  type GpuPref,
  type JavaInfo,
  type JavaVendorId,
} from '../../ipc/commands'
import { buildIconOf, randomIcon } from '../../lib/buildIcon'
import { GROUP_NAME_MAX, LOADER_NAME, buildTitle } from '../../lib/format'
import { setBuildRamMb } from '../../lib/ramPref'
import { RAM_MAX_GB, maxRamGb, ramChoices, recommendedRamGb } from '../../lib/ram'
import { forgetSentTelemetry, setTelemetryEnabled, telemetryEnabled } from '../../lib/telemetry'
import { useProfiles } from '../../state/profiles'
import { usePackInstall } from '../../state/packInstall'
import { uiConfirm } from '../../state/confirm'
import { showToast } from '../../state/ui'
import { t, tx } from '../../i18n'

export function OptionsTab({ profile, onIcon }: { profile: string; onIcon?: (icon: string) => void }) {
  const profileData = useProfiles((s) => s.profiles.find((p) => p.name === profile) || null)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [ram, setRam] = useState(0)
  const [ramMax, setRamMax] = useState(RAM_MAX_GB)
  const [ramTotalGb, setRamTotalGb] = useState(0)
  const [jvm, setJvm] = useState('')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [java, setJava] = useState('')
  const [javaList, setJavaList] = useState<JavaInfo[]>([])
  const [javaMajor, setJavaMajor] = useState(0)
  const [javaAll, setJavaAll] = useState<number[]>([])
  const [javaVendor, setJavaVendor] = useState<JavaVendorId>('temurin')
  const [vendorBusy, setVendorBusy] = useState(false)
  const [javaBusy, setJavaBusy] = useState(0)
  const [detectLabel, setDetectLabel] = useState(t('Найти'))
  const [gpu, setGpu] = useState<GpuPref>('auto')
  const [gpuOk, setGpuOk] = useState(true)
  const [cds, setCds] = useState(false)
  const [group, setGroup] = useState('')
  const [note, setNote] = useState('')
  const [icon, setIcon] = useState('')
  const [pickOpen, setPickOpen] = useState(false)
  const packPhase = usePackInstall((s) => s.phase)
  const packAction = usePackInstall((s) => s.action)
  const packRepair = usePackInstall((s) => s.repair)
  const packReinstall = usePackInstall((s) => s.reinstall)
  const packBusy = packPhase === 'downloading' || packPhase === 'paused'
  const repairBusy = packBusy && packAction === 'repair'
  const reinstallBusy = packBusy && packAction === 'reinstall'
  const [stats, setStats] = useState(true)
  const [advanced, setAdvanced] = useState(false)
  const groupSaved = useRef('')
  const ramTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const ramPending = useRef<number | null>(null)

  useEffect(() => {
    if (!profile) return
    setDetectLabel(t('Найти'))
    void loadProfileSettings(profile)
      .then((s) => {
        setSettingsLoaded(true)
        setJvm(s.jvmArgs || '')
        setWidth(s.width ? String(s.width) : '')
        setHeight(s.height ? String(s.height) : '')
        setFullscreen(!!s.fullscreen)
        setJava(s.javaPath || '')
        setJavaMajor(Number(s.javaMajor) || 0)
        setJavaVendor(s.javaVendor === 'zulu' || s.javaVendor === 'semeru' ? s.javaVendor : 'temurin')
        setGpu(s.gpu === 'discrete' || s.gpu === 'integrated' ? s.gpu : 'auto')
        setCds(!!s.cds)
        setRam(Math.round((s.ramMb || 0) / 1024))
        setGroup(s.group || '')
        groupSaved.current = s.group || ''
        const ic = s.icon || ''
        setIcon(ic)
        onIcon?.(ic)
        let legacy = ''
        try {
          legacy = localStorage.getItem('m-note-' + profile) || ''
        } catch {}
        const savedNote = (s.note || '').trim()
        const initialNote = savedNote || legacy.trim()
        setNote(initialNote)
        if (!savedNote && legacy.trim()) {
          void saveProfileSettings(profile, { note: legacy.trim() })
            .then(() => {
              try {
                localStorage.removeItem('m-note-' + profile)
              } catch {}
            })
            .catch(() => undefined)
        }
      })
      .catch(() => setSettingsLoaded(true))
    void detectJava()
      .then(setJavaList)
      .catch(() => undefined)
    void javaMajors()
      .then(setJavaAll)
      .catch(() => undefined)
    void deviceSpecs()
      .then((specs) => {
        if (specs.ram_mb > 0) setRamTotalGb(Math.round(specs.ram_mb / 1024))
        setRamMax(maxRamGb(specs.ram_mb))
      })
      .catch(() => undefined)
    void gpuSwitchSupported()
      .then(setGpuOk)
      .catch(() => setGpuOk(false))
    setStats(telemetryEnabled())
  }, [profile])

  useEffect(
    () => () => {
      clearTimeout(ramTimer.current)
      const pending = ramPending.current
      ramPending.current = null
      if (profile && pending !== null) void setBuildRamMb(profile, pending * 1024)
    },
    [profile],
  )

  useEffect(() => {
    if (!profile || ram <= ramMax) return
    setRam(ramMax)
    void setBuildRamMb(profile, ramMax * 1024)
  }, [profile, ram, ramMax])

  const saveRam = (v: number) => {
    setRam(v)
    if (!profile) return
    ramPending.current = v
    clearTimeout(ramTimer.current)
    ramTimer.current = setTimeout(() => {
      const value = ramPending.current
      ramPending.current = null
      if (value === null) return
      void setBuildRamMb(profile, value * 1024).then((ok) => {
        if (!ok) showToast(t('Не удалось сохранить память для сборки'), 'error')
      })
    }, 180)
  }

  const saveNote = () => {
    if (!profile) return
    const next = note.trim().slice(0, 200)
    setNote(next)
    if (!hasTauri()) {
      try {
        if (next) localStorage.setItem('m-note-' + profile, next)
        else localStorage.removeItem('m-note-' + profile)
      } catch {}
      return
    }
    void saveProfileSettings(profile, { note: next })
      .then(() => {
        try {
          localStorage.removeItem('m-note-' + profile)
        } catch {}
      })
      .catch((e) => showToast(t('Не удалось сохранить настройки') + ': ' + tx(e), 'error'))
  }

  const saveOpts = () => {
    if (!hasTauri() || !profile) return
    const raw = java.trim()
    const numeric = /^\d{1,3}$/.test(raw)
    const path = numeric ? '' : raw
    void saveProfileSettings(profile, {
      jvmArgs: jvm || '',
      width: +width || 0,
      height: +height || 0,
      javaPath: path,
      ...(path ? { javaMajor: 0 } : {}),
    })
      .then(() => {
        if (path) setJavaMajor(0)
      })
      .catch((e) => showToast(tx(e), 'error'))
  }

  const pinJavaMajor = (major: number) => {
    if (!hasTauri() || !profile) return
    if (!major) {
      setJavaMajor(0)
      void setProfileJavaMajor(profile, null).catch((e) => showToast(tx(e), 'error'))
      return
    }
    if (javaAll.length && !javaAll.includes(major)) {
      showToast(t('Лаунчер ставит только Java {list}', { list: javaAll.join(', ') }), 'error')
      return
    }
    setJavaBusy(major)
    setProfileJavaMajor(profile, major)
      .then((version) => {
        setJavaMajor(major)
        setJava('')
        showToast(version ? t('Java {n} от лаунчера', { n: major }) : t('Готово'))
      })
      .catch((e) => showToast(tx(e), 'error'))
      .finally(() => setJavaBusy(0))
  }

  const saveJavaField = () => {
    const v = java.trim()
    if (/^\d{1,3}$/.test(v)) {
      pinJavaMajor(Number(v))
      return
    }
    saveOpts()
  }

  const pickGpu = (v: GpuPref) => {
    if (!hasTauri() || !profile) return
    const prev = gpu
    setGpu(v)
    setProfileGpu(profile, v)
      .then((saved) => {
        setGpu(saved)
        showToast(
          saved === 'discrete'
            ? t('Запускаем на дискретной карте')
            : saved === 'integrated'
              ? t('Запускаем на встроенной карте')
              : t('Карту выбирает система'),
        )
      })
      .catch((e) => {
        setGpu(prev)
        showToast(t('Не удалось сохранить выбор карты: {error}', { error: tx(e) }), 'error')
      })
  }

  const pickCds = () => {
    if (!profile) return
    const next = !cds
    setCds(next)
    if (!hasTauri()) return
    setProfileCds(profile, next).catch((e) => {
      setCds(!next)
      showToast(t('Не удалось сохранить настройку: {error}', { error: tx(e) }), 'error')
    })
  }

  const saveIcon = (next: string) => {
    if (!profile) return
    setIcon(next)
    onIcon?.(next)
    void setProfileIcon(profile, next)
      .then((list) => {
        if (Array.isArray(list)) useProfiles.setState({ profiles: list })
        else void useProfiles.getState().refresh()
      })
      .catch((e) => showToast(t('Иконка не сохранилась: {error}', { error: tx(e) }), 'error'))
  }

  const repair = () => {
    if (!hasTauri()) {
      showToast(t('Доступно в приложении'))
      return
    }
    void packRepair().then((r) => {
      if (!r.ok) {
        if (!r.cancelled) showToast(t('Не удалось починить: {error}', { error: r.error ?? '' }), 'error')
        return
      }
      showToast(r.broken ? t('Сборка переустановлена') : t('Все файлы на месте'))
    })
  }

  const reinstall = () => {
    if (!hasTauri()) {
      showToast(t('Доступно в приложении'))
      return
    }
    void uiConfirm(
      t('Переустановить сборку? Файлы скачаются заново, миры и настройки останутся.'),
      { title: t('Переустановить'), confirmLabel: t('Переустановить') },
    ).then((ok) => {
      if (!ok) return
      void packReinstall().then((r) => {
        if (!r.ok) {
          if (!r.cancelled && r.error) showToast(r.error, 'error')
          return
        }
        showToast(t('Сборка переустановлена'))
      })
    })
  }

  if (!settingsLoaded) return null

  const javaState = javaBusy
    ? t('Качаем Java {n}…', { n: javaBusy })
    : javaMajor
      ? t('Java {n} от лаунчера', { n: javaMajor })
      : t('Пусто — подберём сами')

  const recRam = recommendedRamGb(ramMax)
  const ramOptions = ramChoices(ramMax).map((n) => {
    if (!n) return { value: '0', label: t('Авто'), sub: t('0 — подобрать автоматически') }
    const sub =
      n === ramMax && n !== recRam
        ? t('Максимум для этого ПК')
        : n === recRam
          ? t('Рекомендуем')
          : undefined
    return { value: String(n), label: t('{n} ГБ', { n }), sub }
  })
  const ramHint = [
    ramTotalGb > 0 ? t('ОЗУ {n} ГБ', { n: ramTotalGb }) : '',
    ramMax < RAM_MAX_GB ? t('Максимум {n} ГБ — остальное нужно системе', { n: ramMax }) : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div id="bsTabOpts" className="bpg-opts">
      <div className="bx-opts-cap">{t('Сборка')}</div>
      <div className="set-row">
        <span className="lab">{t('Название сборки')}</span>
        <div className="input sm" style={{ width: '260px' }}>
          <input
            id="bsRename"
            aria-label={t('Название сборки')}
            value={buildTitle(profileData)}
            readOnly
            disabled
          />
        </div>
      </div>
      <div className="set-row" style={{ alignItems: 'center' }}>
        <span className="lab">{t('Версия и загрузчик')}</span>
        <div className="bpg-core">
          <span className="bpg-core-v">
            <b>{profileData ? LOADER_NAME(profileData) : 'Forge'}</b>
            <span className="bpg-core-dot">·</span>
            <b>{profileData ? 'Minecraft ' + profileData.version : 'Minecraft 1.21.1'}</b>
          </span>
        </div>
      </div>
      <div className="set-row" style={{ alignItems: 'center' }}>
        <span className="lab">{t('Иконка')}</span>
        <div className="bpg-iconset">
          <button
            type="button"
            className="bi-edit"
            aria-label={t('Сменить иконку')}
            onClick={() => setPickOpen(true)}
          >
            <BuildIcon icon={icon} name={profile} size={72} />
            <span className="bi-edit-lab" aria-hidden="true">
              <Icon id="i-edit" />
              {t('Сменить')}
            </span>
          </button>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn sm secondary" id="bsIconPick" onClick={() => setPickOpen(true)}>
              {t('Сменить')}
            </button>
            <button
              className="btn sm secondary"
              id="bsIconRandom"
              onClick={() => {
                if (!profile) return
                saveIcon(randomIcon())
              }}
            >
              <span aria-hidden="true">🎲</span> {t('Случайная')}
            </button>
          </div>
        </div>
      </div>
      <div className="set-row">
        <span className="lab">{t('Группа')}</span>
        <div className="input sm" style={{ width: '180px' }}>
          <input
            id="bsGroup"
            placeholder={t('Технические')}
            maxLength={GROUP_NAME_MAX}
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            onBlur={() => {
              if (!hasTauri() || !profile) return
              const g = group.trim()
              setGroup(g)
              if (g === groupSaved.current) return
              setProfileGroup(profile, g)
                .then(() => {
                  groupSaved.current = g
                  void useProfiles.getState().refresh()
                  showToast(g ? t('Группа: {name}', { name: g }) : t('Убрано из группы'))
                })
                .catch((e) => {
                  setGroup(groupSaved.current)
                  showToast(tx(e), 'error')
                })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
        </div>
      </div>
      <div className="set-row" style={{ alignItems: 'flex-start' }}>
        <span className="lab">{t('Заметка')}</span>
        <div className="input sm" style={{ width: '300px' }}>
          <input
            id="bsNote"
            placeholder={t('Для игры с друзьями')}
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            onBlur={saveNote}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
        </div>
      </div>

      <div className="bx-opts-cap">{t('Игра')}</div>
      <div className="set-row">
        <span className="lab">
          {t('Память')}
          {ramHint ? <small>{ramHint}</small> : null}
        </span>
        <div className="bpg-ram">
          <Select width={150} value={String(ram)} options={ramOptions} onChange={(v) => saveRam(Number(v))} />
          <Slider width={140} min={0} max={ramMax} value={ram} onChange={saveRam} />
          <span className="set-range">{t('{n} ГБ', { n: ramMax })}</span>
        </div>
      </div>
      <div className="set-row">
        <span className="lab">
          {t('Видеокарта')}
          {!gpuOk ? <small>{t('Здесь карту выбирает система')}</small> : null}
        </span>
        <Select
          width={230}
          value={gpu}
          disabled={!gpuOk}
          options={[
            { value: 'auto', label: t('Авто'), sub: t('Как решит система') },
            { value: 'discrete', label: t('Дискретная'), sub: t('NVIDIA или AMD — больше FPS') },
            { value: 'integrated', label: t('Встроенная'), sub: t('Тише и дольше от батареи') },
          ]}
          onChange={(v) => pickGpu(v as GpuPref)}
        />
      </div>
      <div className="set-row">
        <span className="lab">{t('Быстрый старт Java')}</span>
        <Toggle label={t('Быстрый старт Java')} on={cds} onChange={pickCds} />
      </div>
      <BuildGfxPresets
        profile={profile}
        loader={profileData?.loader || (profileData?.fabric ? 'fabric' : 'vanilla')}
        version={profileData?.version || ''}
        onChange={() => undefined}
      />

      <div className="bx-opts-cap">{t('Файлы')}</div>
      <div className="set-row">
        <span className="lab">{t('Починить сборку')}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm secondary" id="bsRepair" disabled={packBusy} onClick={repair}>
            <Icon id="i-restart" /> {repairBusy ? t('Чиним…') : t('Починить')}
          </button>
          <button
            className="btn sm secondary"
            id="bsReinstall"
            disabled={packBusy}
            onClick={reinstall}
          >
            <Icon id="i-download" /> {reinstallBusy ? t('Загружаем…') : t('Переустановить')}
          </button>
        </div>
      </div>
      <div className="set-row">
        <span className="lab">{t('Папка сборки')}</span>
        <button
          className="btn sm secondary"
          id="bsFolder"
          onClick={() => {
            if (hasTauri()) void openProfileFolder(profile).catch((e) => showToast(tx(e), 'error'))
            else showToast(t('Папка (демо)'))
          }}
        >
          <Icon id="i-folder" /> {t('Открыть')}
        </button>
      </div>

      <button
        className={'bx-opts-cap bx-opts-toggle' + (advanced ? ' on' : '')}
        aria-expanded={advanced}
        onClick={() => setAdvanced((v) => !v)}
      >
        <Icon id={advanced ? 'i-chev-d' : 'i-chev-r'} /> {t('Для опытных')}
      </button>
      <div style={{ display: advanced ? '' : 'none' }}>
        <div className="set-row">
          <span className="lab">{t('Аргументы JVM')}</span>
          <div className="input sm" style={{ width: '220px' }}>
            <input
              id="bsJvm"
              placeholder="-XX:+UseG1GC"
              value={jvm}
              onChange={(e) => setJvm(e.target.value)}
              onBlur={saveOpts}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          </div>
        </div>
        <LaunchHooksBlock profile={profile} />
        <div className="set-row" style={{ alignItems: 'flex-start' }}>
          <span className="lab">
            Java
            <small>{javaState}</small>
          </span>
          <div style={{ width: '300px' }}>
            <Select
              width="100%"
              value={String(javaMajor)}
              disabled={!!javaBusy}
              options={[
                { value: '0', label: t('Версия Java: авто'), sub: t('Ту, которую просит сборка') },
                ...javaAll.map((m) => ({ value: String(m), label: 'Java ' + m, sub: t('Скачаем и закрепим за сборкой') })),
              ]}
              onChange={(v) => pinJavaMajor(Number(v))}
            />
            {javaMajor ? (
              <Select
                width="100%"
                value={javaVendor}
                disabled={vendorBusy}
                options={[
                  { value: 'temurin', label: 'Eclipse Temurin', sub: t('По умолчанию') },
                  { value: 'zulu', label: 'Azul Zulu' },
                  { value: 'semeru', label: 'IBM Semeru', sub: 'OpenJ9' },
                ]}
                onChange={(v) => {
                  if (!hasTauri() || !profile || v === javaVendor) return
                  setVendorBusy(true)
                  setProfileJavaVendor(profile, v as JavaVendorId)
                    .then((ver) => {
                      setJavaVendor(v as JavaVendorId)
                      showToast(t('Сборка запускается на Java {major} · {version}', { major: javaMajor, version: ver }))
                    })
                    .catch((e) => showToast(tx(e), 'error'))
                    .finally(() => setVendorBusy(false))
                }}
              />
            ) : null}
            <div className="input sm" style={{ margin: '6px 0' }}>
              <input
                id="bsJava"
                placeholder={t('Номер версии (25) или путь к java')}
                value={java}
                onChange={(e) => setJava(e.target.value)}
                onBlur={saveJavaField}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </div>
            <Select
              width="100%"
              value={java && javaList.some((j) => j.path === java) ? java : ''}
              disabled={!javaList.length}
              placeholder={javaList.length ? t('Найденные ({n})', { n: javaList.length }) : t('Ищем Java…')}
              options={javaList.map((j) => ({ value: j.path, label: j.version, sub: j.path }))}
              onChange={(v) => {
                setJava(v)
                if (hasTauri() && profile)
                  saveProfileSettings(profile, { javaPath: v, javaMajor: 0 })
                    .then(() => {
                      setJavaMajor(0)
                      showToast(t('Java выбрана'))
                    })
                    .catch((e) => showToast(tx(e), 'error'))
              }}
            />
            <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
              <button
                className="btn sm secondary"
                id="bsJavaBrowse"
                style={{ flex: 1 }}
                onClick={() => {
                  if (!hasTauri()) {
                    showToast(t('Доступно в приложении'))
                    return
                  }
                  pickJavaPath()
                    .then((j) => {
                      if (!j) return
                      setJava(j.path)
                      setJavaList((l) => (l.some((x) => x.path === j.path) ? l : [j, ...l]))
                      if (profile)
                        saveProfileSettings(profile, { javaPath: j.path, javaMajor: 0 })
                          .then(() => setJavaMajor(0))
                          .catch((e) => showToast(tx(e), 'error'))
                      showToast(t('Java выбрана: {version}', { version: j.version }))
                    })
                    .catch((e) => showToast(tx(e), 'error'))
                }}
              >
                {t('Обзор…')}
              </button>
              <button
                className="btn sm secondary"
                id="bsJavaDetect"
                style={{ flex: 1 }}
                onClick={() => {
                  if (!hasTauri()) {
                    showToast(t('Доступно в приложении'))
                    return
                  }
                  setDetectLabel(t('Ищем…'))
                  detectJava()
                    .then((list) => {
                      setDetectLabel(t('Найти'))
                      setJavaList(list)
                      showToast(
                        list.length
                          ? t('Найдено Java: {n}', { n: list.length })
                          : t('Java в системе не найдена — жми «Обзор…» или оставь пусто, скачаем сами'),
                      )
                    })
                    .catch((e) => {
                      setDetectLabel(t('Найти'))
                      showToast(String(e))
                    })
                }}
              >
                {detectLabel}
              </button>
              <button
                className="btn sm secondary"
                id="bsJavaTest"
                style={{ flex: 1 }}
                onClick={() => {
                  if (!hasTauri()) {
                    showToast(t('Доступно в приложении'))
                    return
                  }
                  const p = java.trim()
                  if (!p) {
                    showToast(t('Пусто = скачаем нужную Java сами'))
                    return
                  }
                  testJava(p)
                    .then((v) => showToast(String(v)))
                    .catch((e) => showToast(tx(e), 'error'))
                }}
              >
                {t('Тест')}
              </button>
            </div>
          </div>
        </div>
        <div className="set-row">
          <span className="lab">{t('Размер окна')}</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <div className="input sm" style={{ width: '80px' }}>
              <input
                id="bsW"
                type="number"
                placeholder={t('Ширина')}
                value={width}
                onChange={(e) => setWidth(e.target.value)}
                onBlur={saveOpts}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </div>
            <div className="input sm" style={{ width: '80px' }}>
              <input
                id="bsH"
                type="number"
                placeholder={t('Высота')}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                onBlur={saveOpts}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </div>
          </div>
        </div>
        <div className="set-row">
          <span className="lab">{t('Полный экран')}</span>
          <Toggle
            label={t('Полный экран')}
            on={fullscreen}
            onChange={() => {
              const next = !fullscreen
              setFullscreen(next)
              if (hasTauri()) {
                void saveProfileSettings(profile, { fullscreen: next }).catch((e) => {
                  setFullscreen(!next)
                  showToast(tx(e), 'error')
                })
              }
            }}
          />
        </div>
      </div>

      <div className="bx-opts-cap">{t('Лаунчер')}</div>
      <div className="set-row">
        <span className="lab">
          {t('Статистика')}
          <small>{t('Пароли, токены, файлы и содержимое чата не отправляются.')}</small>
        </span>
        <Toggle
          label={t('Отправлять статистику')}
          on={stats}
          onChange={() => {
            const next = !stats
            setStats(next)
            setTelemetryEnabled(next)
            if (!next) void forgetSentTelemetry()
          }}
        />
      </div>

      {pickOpen ? (
        <IconPicker
          icon={icon || buildIconOf({ name: profile, icon: icon || null })}
          onPick={(next) => saveIcon(next)}
          onClose={() => setPickOpen(false)}
        />
      ) : null}
    </div>
  )
}
