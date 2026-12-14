import { useEffect, useState } from 'react'
import { Icon } from '../Icon'
import { Select } from '../Select'
import { Slider } from '../Slider'
import { BuildIcon, IconPicker } from '../playhub/BuildIcon'
import { LaunchHooksBlock } from './LaunchHooksBlock'
import { hasTauri } from '../../ipc/tauri'
import {
  detectJava,
  deviceSpecs,
  gpuSwitchSupported,
  javaMajors,
  loadProfileSettings,
  openProfileFolder,
  packReinstall,
  packVerify,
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
import { setBuildRamMb } from '../../lib/ramPref'
import { RAM_MAX_GB, maxRamGb } from '../../lib/ram'
import { forgetSentTelemetry, setTelemetryEnabled, telemetryEnabled } from '../../lib/telemetry'
import { useProfiles } from '../../state/profiles'
import { showToast } from '../../state/ui'
import { t, tx } from '../../i18n'

const GROUP_NAME_MAX = 32

export function OptionsTab({ profile, onIcon }: { profile: string; onIcon?: (icon: string) => void }) {
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [ram, setRam] = useState(0)
  const [ramMax, setRamMax] = useState(RAM_MAX_GB)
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
  const [repairBusy, setRepairBusy] = useState(false)
  const [stats, setStats] = useState(true)
  const [advanced, setAdvanced] = useState(false)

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
        const ic = s.icon || ''
        setIcon(ic)
        onIcon?.(ic)
        try {
          setNote(localStorage.getItem('m-note-' + profile) || '')
        } catch {}
      })
      .catch(() => setSettingsLoaded(true))
    void detectJava()
      .then(setJavaList)
      .catch(() => undefined)
    void javaMajors()
      .then(setJavaAll)
      .catch(() => undefined)
    void deviceSpecs()
      .then((specs) => setRamMax(maxRamGb(specs.ram_mb)))
      .catch(() => undefined)
    void gpuSwitchSupported()
      .then(setGpuOk)
      .catch(() => setGpuOk(false))
    setStats(telemetryEnabled())
  }, [profile])

  useEffect(() => {
    if (!profile || ram <= ramMax) return
    setRam(ramMax)
    void setBuildRamMb(profile, ramMax * 1024)
  }, [profile, ram, ramMax])

  const saveOpts = () => {
    if (!hasTauri() || !profile) return
    const numeric = /^\d{1,3}$/.test(java.trim())
    void saveProfileSettings(profile, {
      jvmArgs: jvm || '',
      width: +width || 0,
      height: +height || 0,
      javaPath: numeric ? '' : java.trim(),
    }).catch((e) => showToast(tx(e), 'error'))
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
    setRepairBusy(true)
    packVerify()
      .then((r) => {
        if (r.count) {
          return packReinstall().then(() => showToast(t('Сборка переустановлена')))
        }
        showToast(t('Все файлы на месте'))
      })
      .catch((e) => showToast(tx(e), 'error'))
      .finally(() => setRepairBusy(false))
  }

  if (!settingsLoaded) return null

  const javaState = javaBusy
    ? t('Качаем Java {n}…', { n: javaBusy })
    : javaMajor
      ? t('Java {n} от лаунчера', { n: javaMajor })
      : t('Пусто — подберём сами')

  return (
    <div id="bsTabOpts" className="bpg-opts">
      <div className="bx-opts-cap">{t('Сборка')}</div>
      <div className="set-row">
        <span className="lab">{t('Название')}</span>
        <div className="input sm" style={{ width: '220px' }}>
          <input id="bsRename" value="Epoch: Continuum II" readOnly disabled />
        </div>
      </div>
      <div className="set-row" style={{ alignItems: 'center' }}>
        <span className="lab">{t('Версия и загрузчик')}</span>
        <div className="bpg-core">
          <span className="bpg-core-v">
            <b>NeoForge</b>
            <span className="bpg-core-dot">·</span>
            <b>Minecraft 1.21.1</b>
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
              setProfileGroup(profile, g)
                .then(() => {
                  void useProfiles.getState().refresh()
                  showToast(g ? t('Группа: {name}', { name: g }) : t('Убрано из группы'))
                })
                .catch((e) => showToast(tx(e), 'error'))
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
            onBlur={() => {
              try {
                if (profile) {
                  if (note.trim()) localStorage.setItem('m-note-' + profile, note.trim())
                  else localStorage.removeItem('m-note-' + profile)
                }
              } catch {}
            }}
          />
        </div>
      </div>

      <div className="bx-opts-cap">{t('Игра')}</div>
      <div className="set-row">
        <span className="lab">
          {t('Память')}
          {ramMax < RAM_MAX_GB ? (
            <small>{t('Максимум {n} ГБ — остальное нужно системе', { n: ramMax })}</small>
          ) : null}
        </span>
        <span className="set-val" id="bsRamVal">
          {ram > 0 ? t('{n} ГБ', { n: ram }) : t('Авто')}
        </span>
        <Slider
          width={200}
          min={0}
          max={ramMax}
          value={ram}
          onChange={(v) => {
            setRam(v)
            if (!profile) return
            void setBuildRamMb(profile, v * 1024).then((ok) => {
              if (!ok) showToast(t('Не удалось сохранить память для сборки'), 'error')
            })
          }}
        />
        <span className="set-range">{t('{n} ГБ', { n: ramMax })}</span>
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
        <span
          className={'tgl' + (cds ? ' on' : '')}
          data-cds={cds ? 'on' : 'off'}
          role="switch"
          aria-checked={cds}
          aria-label={t('Быстрый старт Java')}
          onClick={pickCds}
        ></span>
      </div>

      <div className="bx-opts-cap">{t('Файлы')}</div>
      <div className="set-row">
        <span className="lab">{t('Починить сборку')}</span>
        <button className="btn sm secondary" id="bsRepair" disabled={repairBusy} onClick={repair}>
          <Icon id="i-restart" /> {repairBusy ? t('Чиним…') : t('Починить')}
        </button>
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
              />
            </div>
          </div>
        </div>
        <div className="set-row">
          <span className="lab">{t('Полный экран')}</span>
          <span
            className={'tgl' + (fullscreen ? ' on' : '')}
            role="switch"
            aria-checked={fullscreen}
            aria-label={t('Полный экран')}
            onClick={() => {
              const next = !fullscreen
              setFullscreen(next)
              void saveProfileSettings(profile, { fullscreen: next }).catch((e) => showToast(tx(e), 'error'))
            }}
          ></span>
        </div>
      </div>

      <div className="bx-opts-cap">{t('Лаунчер')}</div>
      <div className="set-row">
        <span className="lab">
          {t('Статистика')}
          <small>{t('Пароли, токены, файлы и содержимое чата не отправляются.')}</small>
        </span>
        <span
          className={'tgl' + (stats ? ' on' : '')}
          role="switch"
          aria-checked={stats}
          aria-label={t('Отправлять статистику')}
          onClick={() => {
            const next = !stats
            setStats(next)
            setTelemetryEnabled(next)
            if (!next) void forgetSentTelemetry()
          }}
        ></span>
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
