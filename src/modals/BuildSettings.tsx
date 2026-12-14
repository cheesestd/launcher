import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Slider } from '../components/Slider'
import { Toggle } from '../components/SetKit'
import {
  convertFileSrc,
  defaultJava,
  listContent,
  listLogs,
  listScreenshots,
  loadProfileSettings,
  openProfileFolder,
  openScreenshots,
  packInfo,
  packReinstall,
  packUpdate,
  packVerify,
  pickJavaPath,
  readLog,
  saveProfileSettings,
  setProfileRam,
  toggleContent,
  type ContentFile,
  type LogFile,
  type ProfileSettings,
  type ScreenshotFile,
} from '../ipc/commands'
import { forgetSentTelemetry, sendLogReport, setTelemetryEnabled, telemetryEnabled } from '../lib/telemetry'
import { showToast } from '../state/ui'
import { t, tx } from '../i18n'

type Tab = 'general' | 'mods' | 'packs' | 'shaders' | 'logs' | 'shots' | 'stats'

const KINDS: { tab: Tab; kind: string; title: string }[] = [
  { tab: 'mods', kind: 'mod', title: 'Моды' },
  { tab: 'packs', kind: 'resourcepack', title: 'Ресурспаки' },
  { tab: 'shaders', kind: 'shader', title: 'Шейдеры' },
]

const mb = (size: number) => (size / 1048576).toFixed(1) + ' МБ'

export function BuildSettings({
  open,
  profile,
  onClose,
}: {
  open: boolean
  profile: string
  onClose: () => void
}) {
  const [tab, setTab] = useState<Tab>('general')
  const [settings, setSettings] = useState<ProfileSettings | null>(null)
  const [ram, setRam] = useState(0)
  const [javaVersion, setJavaVersion] = useState('')
  const [content, setContent] = useState<ContentFile[]>([])
  const [logs, setLogs] = useState<LogFile[]>([])
  const [shots, setShots] = useState<ScreenshotFile[]>([])
  const [logText, setLogText] = useState('')
  const [gameDir, setGameDir] = useState('')
  const [stats, setStats] = useState(true)
  const [busy, setBusy] = useState('')

  const kind = KINDS.find((entry) => entry.tab === tab)?.kind ?? ''

  useEffect(() => {
    if (!open) return
    setStats(telemetryEnabled())
    void loadProfileSettings(profile)
      .then((s) => {
        setSettings(s)
        setRam(Math.round((s.ramMb || 0) / 1024))
      })
      .catch(() => setSettings({}))
    void defaultJava()
      .then((j) => setJavaVersion(j?.version ?? ''))
      .catch(() => undefined)
    void packInfo()
      .then((p) => setGameDir(String(p.gameDir || '')))
      .catch(() => undefined)
  }, [open, profile])

  useEffect(() => {
    if (!open || !kind) return
    void listContent(profile, kind)
      .then(setContent)
      .catch(() => setContent([]))
  }, [open, profile, kind])

  useEffect(() => {
    if (!open) return
    if (tab === 'logs') {
      void listLogs(profile).then(setLogs).catch(() => setLogs([]))
    }
    if (tab === 'shots') {
      void listScreenshots(profile).then(setShots).catch(() => setShots([]))
    }
  }, [open, profile, tab])

  if (!open) return null

  const patch = (next: Partial<ProfileSettings>) => {
    setSettings((prev) => ({ ...(prev ?? {}), ...next }))
    void saveProfileSettings(profile, next).catch(() => showToast(t('Не удалось сохранить настройки'), 'error'))
  }

  const toggle = async (file: ContentFile) => {
    if (file.server) {
      showToast(t('Это мод сборки: его нельзя выключить'), 'error')
      return
    }
    if (!file.allowed) {
      showToast(t('Этот мод не входит в список разрешённых'), 'error')
      return
    }
    try {
      await toggleContent(profile, kind, file.file, !file.enabled)
      setContent(await listContent(profile, kind))
    } catch (e) {
      showToast(tx(e), 'error')
    }
  }

  const run = async (what: 'verify' | 'reinstall' | 'update') => {
    setBusy(what)
    try {
      if (what === 'verify') {
        const report = await packVerify()
        showToast(
          report.count ? t('Найдено битых файлов: {n}', { n: report.count }) : t('Все файлы на месте'),
          report.count ? 'error' : 'ok',
        )
      } else if (what === 'reinstall') {
        await packReinstall()
        showToast(t('Сборка переустановлена'))
      } else {
        await packUpdate()
        showToast(t('Сборка готова'))
      }
    } catch (e) {
      showToast(tx(e), 'error')
    } finally {
      setBusy('')
    }
  }

  const row = (title: string, children: React.ReactNode, hint?: string) => (
    <div style={{ display: 'grid', gap: 6, padding: '10px 0', borderTop: '1px solid var(--m-border)' }}>
      <b style={{ fontSize: 13 }}>{title}</b>
      {hint ? <span style={{ fontSize: 12, opacity: 0.7 }}>{hint}</span> : null}
      {children}
    </div>
  )

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 300,
        background: 'rgba(8, 10, 16, .62)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="card"
        style={{ width: 'min(760px, calc(100% - 32px))', maxHeight: 'min(620px, calc(100% - 32px))', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px' }}>
          <b style={{ flex: 1 }}>{t('Настройки сборки')}</b>
          <button className="btn sm ghost" onClick={onClose} aria-label={t('Закрыть')}>
            <Icon id="i-x" />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 16px 10px' }}>
          {(
            [
              ['general', 'Общие'],
              ['mods', 'Моды'],
              ['packs', 'Ресурспаки'],
              ['shaders', 'Шейдеры'],
              ['logs', 'Логи'],
              ['shots', 'Скриншоты'],
              ['stats', 'Статистика'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} className={'btn sm ' + (tab === id ? 'primary' : 'ghost')} onClick={() => setTab(id)}>
              {t(label)}
            </button>
          ))}
        </div>

        <div style={{ overflow: 'auto', padding: '0 16px 16px' }}>
          {tab === 'general' ? (
            <>
              {row(
                t('Память (RAM)'),
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Slider
                    value={ram}
                    min={0}
                    max={16}
                    step={1}
                    onChange={(v) => {
                      setRam(v)
                      void setProfileRam(profile, v * 1024).catch(() => showToast(t('Не удалось сохранить память'), 'error'))
                    }}
                  />
                  <span style={{ minWidth: 70, textAlign: 'right' }}>{ram ? ram + ' ГБ' : t('авто')}</span>
                </div>,
                t('0 — подобрать автоматически'),
              )}

              {row(
                t('Аргументы JVM'),
                <input
                  className="input"
                  value={settings?.jvmArgs ?? ''}
                  placeholder="-XX:+UseG1GC"
                  onChange={(e) => patch({ jvmArgs: e.target.value })}
                />,
                t('Дополнительные флаги, через пробел'),
              )}

              {row(
                t('Java'),
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ flex: 1, opacity: 0.8 }}>
                    {settings?.javaPath || javaVersion || t('Java 21 из лаунчера')}
                  </span>
                  <button
                    className="btn sm secondary"
                    onClick={() =>
                      void pickJavaPath()
                        .then((j) => {
                          if (j?.path) patch({ javaPath: j.path })
                        })
                        .catch(() => undefined)
                    }
                  >
                    {t('Выбрать')}
                  </button>
                  {settings?.javaPath ? (
                    <button className="btn sm ghost" onClick={() => patch({ javaPath: '' })}>
                      {t('Сбросить')}
                    </button>
                  ) : null}
                </div>,
              )}

              {row(
                t('Окно игры'),
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ width: 90 }}
                    value={settings?.width || ''}
                    placeholder={t('ширина')}
                    onChange={(e) => patch({ width: Number(e.target.value) || 0 })}
                  />
                  <span>×</span>
                  <input
                    className="input"
                    style={{ width: 90 }}
                    value={settings?.height || ''}
                    placeholder={t('высота')}
                    onChange={(e) => patch({ height: Number(e.target.value) || 0 })}
                  />
                  <Toggle label={t('Полный экран')} on={!!settings?.fullscreen} onChange={() => patch({ fullscreen: !settings?.fullscreen })} />
                </div>,
                t('Пусто — размер по умолчанию'),
              )}

              {row(
                t('Обслуживание'),
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn sm secondary" disabled={!!busy} onClick={() => void run('verify')}>
                    {t('Проверить файлы')}
                  </button>
                  <button className="btn sm secondary" disabled={!!busy} onClick={() => void run('reinstall')}>
                    {t('Переустановить')}
                  </button>
                  <button className="btn sm primary" disabled={!!busy} onClick={() => void run('update')}>
                    {t('Обновить')}
                  </button>
                  <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                    {t('Папка сборки')}
                  </button>
                </div>,
              )}
            </>
          ) : null}

          {kind ? (
            <div style={{ display: 'grid', gap: 6, paddingTop: 8 }}>
              <span style={{ fontSize: 12, opacity: 0.7 }}>
                {t('Моды сборки изменить нельзя. Свои — только из списка разрешённых.')}
              </span>
              {content.length ? (
                content.map((file) => (
                  <div
                    key={file.file}
                    style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--m-border)' }}
                  >
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</span>
                    <span style={{ fontSize: 11, opacity: 0.6 }}>{mb(file.size)}</span>
                    {file.server ? (
                      <span className="pill">{t('Сборка')}</span>
                    ) : (
                      <button
                        className={'btn sm ' + (file.enabled ? 'secondary' : 'ghost')}
                        onClick={() => void toggle(file)}
                        title={file.allowed ? '' : t('Не входит в список разрешённых')}
                      >
                        {file.enabled ? t('Включён') : t('Выключен')}
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <span style={{ opacity: 0.7 }}>{t('Пусто')}</span>
              )}
            </div>
          ) : null}

          {tab === 'logs' ? (
            <div style={{ display: 'grid', gap: 6, paddingTop: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                  {t('Открыть папку')}
                </button>
                <button
                  className="btn sm secondary"
                  disabled={!logText}
                  onClick={() => {
                    sendLogReport(logText)
                    showToast(t('Лог отправлен'))
                  }}
                >
                  {t('Отправить лог')}
                </button>
              </div>
              {logs.length ? (
                logs.map((log) => (
                  <button
                    key={log.name}
                    className={'btn sm ' + (logText && t('Читаем…') ? 'ghost' : 'ghost')}
                    style={{ justifyContent: 'space-between', display: 'flex' }}
                    onClick={() =>
                      void readLog(profile, log.name)
                        .then(setLogText)
                        .catch((e) => showToast(tx(e), 'error'))
                    }
                  >
                    <span>{log.name}</span>
                    <span style={{ opacity: 0.6 }}>{mb(log.size)}</span>
                  </button>
                ))
              ) : (
                <span style={{ opacity: 0.7 }}>{t('Логов пока нет')}</span>
              )}
              {logText ? (
                <pre style={{ maxHeight: 240, overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap' }}>{logText}</pre>
              ) : null}
            </div>
          ) : null}

          {tab === 'shots' ? (
            <div style={{ paddingTop: 8 }}>
              <div style={{ marginBottom: 8 }}>
                <button className="btn sm ghost" onClick={() => void openScreenshots(profile).catch(() => undefined)}>
                  {t('Открыть папку')}
                </button>
              </div>
              {shots.length ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
                  {shots.map((shot) => (
                    <img
                      key={shot.name}
                      alt={shot.name}
                      src={convertFileSrc(gameDir + '/screenshots/' + shot.name)}
                      style={{ width: '100%', borderRadius: 8 }}
                    />
                  ))}
                </div>
              ) : (
                <span style={{ opacity: 0.7 }}>{t('Скриншотов пока нет')}</span>
              )}
            </div>
          ) : null}

          {tab === 'stats' ? (
            <div style={{ paddingTop: 12 }}>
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
              <p style={{ fontSize: 12, opacity: 0.7, marginTop: 8 }}>
                {t('Пароли, токены, файлы и содержимое чата не отправляются.')}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
