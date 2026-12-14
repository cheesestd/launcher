import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Slider } from '../components/Slider'
import { Toggle } from '../components/SetKit'
import {
  convertFileSrc,
  defaultJava,
  listLogs,
  listScreenshots,
  loadProfileSettings,
  openProfileFolder,
  openScreenshots,
  packInfo,
  packReinstall,
  packVerify,
  pickJavaPath,
  readLog,
  saveProfileSettings,
  setProfileRam,
  type BuildFile,
  type LogFile,
  type PackStatus,
  type ProfileSettings,
  type ScreenshotFile,
} from '../ipc/commands'
import { listContent, listBuildFiles, revealBuildFile, toggleContent, type ContentFile } from '../ipc/commands'
import { forgetSentTelemetry, sendLogReport, setTelemetryEnabled, telemetryEnabled } from '../lib/telemetry'
import { usePackInstall } from '../state/packInstall'
import { showToast } from '../state/ui'
import { t, tx } from '../i18n'

type Tab = 'content' | 'shots' | 'logs' | 'files' | 'opts'

const TABS: [Tab, string, string][] = [
  ['content', 'i-blocks', 'Контент'],
  ['shots', 'i-image', 'Скриншоты'],
  ['logs', 'i-list', 'Логи'],
  ['files', 'i-folder', 'Файлы'],
  ['opts', 'i-settings', 'Параметры'],
]

const KINDS: [string, string][] = [
  ['mod', 'Моды'],
  ['resourcepack', 'Ресурспаки'],
  ['shader', 'Шейдеры'],
]

const mb = (size: number) => (size / 1048576).toFixed(1) + ' МБ'

export function BuildPage({ open, profile, onClose }: { open: boolean; profile: string; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('content')
  const [kind, setKind] = useState('mod')
  const [settings, setSettings] = useState<ProfileSettings | null>(null)
  const [ram, setRam] = useState(0)
  const [javaVersion, setJavaVersion] = useState('')
  const [content, setContent] = useState<ContentFile[]>([])
  const [logs, setLogs] = useState<LogFile[]>([])
  const [shots, setShots] = useState<ScreenshotFile[]>([])
  const [files, setFiles] = useState<BuildFile[]>([])
  const [logText, setLogText] = useState('')
  const [gameDir, setGameDir] = useState('')
  const [stats, setStats] = useState(true)
  const [busy, setBusy] = useState('')
  const [query, setQuery] = useState('')
  const [onlyEnabled, setOnlyEnabled] = useState(false)

  const status: PackStatus | null = usePackInstall((s) => s.status)
  const updatePack = usePackInstall((s) => s.update)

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
    if (!open || tab !== 'content') return
    void listContent(profile, kind)
      .then(setContent)
      .catch(() => setContent([]))
  }, [open, profile, kind, tab])

  useEffect(() => {
    if (!open) return
    if (tab === 'logs') void listLogs(profile).then(setLogs).catch(() => setLogs([]))
    if (tab === 'shots') void listScreenshots(profile).then(setShots).catch(() => setShots([]))
    if (tab === 'files') void listBuildFiles(profile).then(setFiles).catch(() => setFiles([]))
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

  const run = async (what: 'verify' | 'reinstall') => {
    setBusy(what)
    try {
      if (what === 'verify') {
        const report = await packVerify()
        showToast(
          report.count ? t('Найдено битых файлов: {n}', { n: report.count }) : t('Все файлы на месте'),
          report.count ? 'error' : 'ok',
        )
      } else {
        await packReinstall()
        showToast(t('Сборка переустановлена'))
      }
    } catch (e) {
      showToast(tx(e), 'error')
    } finally {
      setBusy('')
    }
  }

  const filtered = content.filter((file) => {
    if (onlyEnabled && !file.enabled) return false
    if (!query.trim()) return true
    const needle = query.trim().toLowerCase()
    return (
      file.name.toLowerCase().includes(needle) ||
      (file.title || '').toLowerCase().includes(needle) ||
      file.authors.toLowerCase().includes(needle)
    )
  })

  const row = (title: string, children: React.ReactNode, hint?: string) => (
    <div style={{ display: 'grid', gap: 6, padding: '12px 0', borderTop: '1px solid var(--m-border)' }}>
      <b style={{ fontSize: 13 }}>{title}</b>
      {hint ? <span style={{ fontSize: 12, opacity: 0.7 }}>{hint}</span> : null}
      {children}
    </div>
  )

  return (
    <div className="inst-page" role="dialog" aria-modal="true">
      <div className="inst-top">
        <button className="btn sm ghost" onClick={onClose}>
          <Icon id="i-reply" />
          {t('В лобби')}
        </button>
        <div className="inst-title">
          <b>Epoch: Continuum II</b>
          <span className="meta">
            NeoForge 1.21.1{status?.version ? ' · ' + status.version : ''}
            {status?.update ? <span className="meta inst-upd-inline">{t('Доступна новая версия сборки')}</span> : null}
          </span>
        </div>
        <div className="inst-acts">
          {status?.update ? (
            <button className="btn sm primary" onClick={() => void updatePack()}>
              <Icon id="i-download" />
              {t('Обновить')}
            </button>
          ) : null}
          <button className="btn sm ghost" aria-label={t('Закрыть')} onClick={onClose}>
            <Icon id="i-x" />
          </button>
        </div>
      </div>

      {status?.update ? (
        <div className="inst-upd">
          <Icon id="i-download" />
          <span>
            {t('Доступна новая версия сборки')}
            {status.local_version ? ` · ${status.local_version} → ${status.version}` : ` · ${status.version}`}
          </span>
          <button className="btn sm primary" onClick={() => void updatePack()}>
            {t('Обновить')}
          </button>
        </div>
      ) : null}

      <nav className="inst-tabs">
        {TABS.map(([id, icon, label]) => (
          <button key={id} className={'inst-tab' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
            <Icon id={icon} />
            {t(label)}
          </button>
        ))}
      </nav>

      <div className="inst-body">
        {tab === 'content' ? (
          <>
            <div className="inst-kinds">
              {KINDS.map(([id, label]) => (
                <button
                  key={id}
                  className={'inst-kind' + (kind === id ? ' on' : '')}
                  onClick={() => {
                    setKind(id)
                    setQuery('')
                  }}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="inst-tools">
              <input
                className="input"
                placeholder={t('Поиск')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className={'btn sm ' + (onlyEnabled ? 'secondary' : 'ghost')} onClick={() => setOnlyEnabled((v) => !v)}>
                {t('Только включённые')}
              </button>
            </div>
            <div className="inst-hint">{t('Моды сборки изменить нельзя. Свои — только из списка разрешённых.')}</div>
            <div className="inst-list">
              {filtered.map((file) => (
                <div key={file.file} className="inst-item">
                  <span className="inst-item-main" title={file.file}>
                    <span className="inst-item-name">{file.title || file.name.replace(/\.jar$/, '')}</span>
                    <span className="inst-item-sub">
                      {[file.authors, file.source, file.version].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="inst-item-size">{mb(file.size)}</span>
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
              ))}
              {!filtered.length ? <div className="inst-empty">{t('Пусто')}</div> : null}
            </div>
          </>
        ) : null}

        {tab === 'shots' ? (
          <>
            <div className="inst-tools">
              <button className="btn sm ghost" onClick={() => void openScreenshots(profile).catch(() => undefined)}>
                {t('Открыть папку')}
              </button>
            </div>
            {shots.length ? (
              <div className="inst-shots">
                {shots.map((shot) => (
                  <img key={shot.name} alt={shot.name} src={convertFileSrc(gameDir + '/screenshots/' + shot.name)} />
                ))}
              </div>
            ) : (
              <div className="inst-empty">{t('Скриншотов пока нет')}</div>
            )}
          </>
        ) : null}

        {tab === 'logs' ? (
          <>
            <div className="inst-tools">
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
            <div className="inst-list">
              {logs.map((log) => (
                <button
                  key={log.name}
                  className="inst-item inst-item-btn"
                  onClick={() =>
                    void readLog(profile, log.name)
                      .then(setLogText)
                      .catch((e) => showToast(tx(e), 'error'))
                  }
                >
                  <span className="inst-item-name">{log.name}</span>
                  <span className="inst-item-size">{mb(log.size)}</span>
                </button>
              ))}
              {!logs.length ? <div className="inst-empty">{t('Логов пока нет')}</div> : null}
            </div>
            {logText ? <pre className="inst-log">{logText}</pre> : null}
          </>
        ) : null}

        {tab === 'files' ? (
          <>
            <div className="inst-tools">
              <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                {t('Открыть папку')}
              </button>
            </div>
            <div className="inst-list">
              {files.map((file) => (
                <button
                  key={file.name}
                  className="inst-item inst-item-btn"
                  onClick={() => void revealBuildFile(profile, file.name).catch((e: unknown) => showToast(tx(e), 'error'))}
                >
                  <Icon id={file.dir ? 'i-folder' : 'i-box'} />
                  <span className="inst-item-name">{file.name}</span>
                  <span className="inst-item-size">{mb(file.size)}</span>
                </button>
              ))}
              {!files.length ? <div className="inst-empty">{t('Пусто')}</div> : null}
            </div>
          </>
        ) : null}

        {tab === 'opts' ? (
          <div className="inst-opts">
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
                <span style={{ flex: 1, opacity: 0.8 }}>{settings?.javaPath || javaVersion || t('Java 21 из лаунчера')}</span>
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
                <Toggle
                  label={t('Полный экран')}
                  on={!!settings?.fullscreen}
                  onChange={() => patch({ fullscreen: !settings?.fullscreen })}
                />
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
                <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                  {t('Папка сборки')}
                </button>
              </div>,
            )}
            {row(
              t('Статистика'),
              <Toggle
                label={t('Отправлять статистику')}
                on={stats}
                onChange={() => {
                  const next = !stats
                  setStats(next)
                  setTelemetryEnabled(next)
                  if (!next) void forgetSentTelemetry()
                }}
              />,
              t('Пароли, токены, файлы и содержимое чата не отправляются.'),
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
