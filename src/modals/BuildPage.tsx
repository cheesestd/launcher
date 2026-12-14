import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { FilesTab } from '../components/build/FilesTab'
import { BuildIcon } from '../components/playhub/BuildIcon'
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
  shareLog,
  type LogFile,
  type PackStatus,
  type ProfileSettings,
  type ScreenshotFile,
} from '../ipc/commands'
import { listContent, toggleContent, type ContentFile } from '../ipc/commands'
import { copyText } from '../lib/clipboard'
import { realLaunch } from '../lib/launch'
import { forgetSentTelemetry, setTelemetryEnabled, telemetryEnabled } from '../lib/telemetry'
import { listenGameLog } from '../ipc/events'
import type { UnlistenFn } from '../ipc/tauri'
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

const KINDS: [string, string, string][] = [
  ['mod', 'i-blocks', 'Моды'],
  ['resourcepack', 'i-image', 'Ресурспаки'],
  ['shader', 'i-sun', 'Шейдеры'],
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
  const [logText, setLogText] = useState('')
  const [gameDir, setGameDir] = useState('')
  const [stats, setStats] = useState(true)
  const [busy, setBusy] = useState('')
  const [query, setQuery] = useState('')
  const [onlyEnabled, setOnlyEnabled] = useState(false)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [logView, setLogView] = useState<'live' | 'files'>('files')
  const [live, setLive] = useState<string[]>([])
  const [logFile, setLogFile] = useState('')
  const [sharing, setSharing] = useState(false)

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
    if (!open) return
    void Promise.all(
      KINDS.map((entry) =>
        listContent(profile, entry[0])
          .then((list) => [entry[0], list.length] as const)
          .catch(() => [entry[0], 0] as const),
      ),
    ).then((pairs) => {
      const next: Record<string, number> = {}
      for (const [id, n] of pairs) next[id] = n
      setCounts(next)
    })
  }, [open, profile])

  useEffect(() => {
    if (!open) return
    let off: UnlistenFn | null = null
    void listenGameLog((lines) => setLive((prev) => [...prev, ...lines].slice(-600))).then((u) => {
      off = u
    })
    return () => {
      if (off) off()
    }
  }, [open])

  useEffect(() => {
    if (!logFile) return
    void readLog(profile, logFile)
      .then(setLogText)
      .catch(() => setLogText(''))
  }, [logFile, profile])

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

  const activeKind = KINDS.find((entry) => entry[0] === kind)

  return (
    <div className="modal-bg instance-page inst-page open vis" role="dialog" aria-modal="true">
      <div className="instance-shell">
        <div className="inst-head">
          <button className="btn sm ghost inst-lobby" onClick={onClose}>
            <Icon id="i-chev-l" /> {t('В лобби')}
          </button>
          <div className="inst-hero">
            <div className="inst-icon">
              <BuildIcon icon={null} name={profile} size={60} />
            </div>
            <div className="inst-titles">
              <h1>Epoch: Continuum II</h1>
              <div className="inst-sub">
                <span>NeoForge · 1.21.1</span>
                {counts.mod ? <span>{counts.mod + ' ' + t('модов')}</span> : null}
                {status?.version ? <span>{status.version}</span> : null}
                {status?.update ? <span style={{ color: 'var(--m-accent)' }}>{t('Доступна новая версия сборки')}</span> : null}
              </div>
            </div>
            <div className="inst-actions">
              {status?.update ? (
                <button className="btn md primary" onClick={() => void updatePack()}>
                  <Icon id="i-download" /> {t('Обновить')}
                </button>
              ) : null}
              <button
                className="btn lg primary"
                onClick={() => {
                  onClose()
                  realLaunch(profile)
                }}
              >
                <Icon id="i-play" /> {t('Играть')}
              </button>
            </div>
          </div>
        </div>

        {status?.update ? (
          <div className="bx-audit ok" style={{ margin: '10px 30px 0' }}>
            <div className="bx-audit-row">
              <Icon id="i-download" />
              <span className="bx-audit-text">
                {t('Доступна новая версия сборки')}
                {status.local_version ? ` · ${status.local_version} → ${status.version}` : ` · ${status.version}`}
              </span>
              <button className="btn sm primary" onClick={() => void updatePack()}>
                {t('Обновить')}
              </button>
            </div>
          </div>
        ) : null}

        <div className="inst-body">
          <nav className="inst-tabs">
            {TABS.map(([id, icon, label]) => (
              <button key={id} className={'inst-tab' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
                <Icon id={icon} />
                {t(label)}
              </button>
            ))}
          </nav>

          <div className="inst-content">
            {tab === 'content' ? (
              <>
                <div className="bpg-bar">
                  <div className="bpg-kinds">
                    {KINDS.map(([id, icon, label]) => (
                      <button
                        key={id}
                        className={'bpg-kind' + (kind === id ? ' on' : '')}
                        onClick={() => {
                          setKind(id)
                          setQuery('')
                        }}
                      >
                        <Icon id={icon} />
                        {t(label)}
                        {counts[id] ? <span className="bpg-kind-n">{counts[id]}</span> : null}
                      </button>
                    ))}
                  </div>
                  <span className="bpg-grow" />
                </div>

                <label className="input bpg-search">
                  <Icon id="i-search" />
                  <input
                    value={query}
                    placeholder={t('Поиск')}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query ? (
                    <button type="button" className="bpg-search-x" aria-label={t('Очистить')} onClick={() => setQuery('')}>
                      <Icon id="i-x" />
                    </button>
                  ) : null}
                </label>

                <div className="bpg-tools">
                  <button className={'bpg-chip' + (onlyEnabled ? ' on' : '')} onClick={() => setOnlyEnabled((v) => !v)}>
                    {t('Только включённые')}
                  </button>
                  <span className="bpg-grow" />
                  <span className="bpg-head-t">{activeKind ? t(activeKind[2]) : ''}</span>
                </div>

                <div className="bpg-list" id="bsMods">
                  {filtered.length ? (
                    filtered.map((file) => (
                      <div className={'bpg-row' + (file.enabled ? '' : ' off')} key={file.file}>
                        <div className="bpg-row-main bpg-row-nosel">
                          <span className="bpg-art">
                            <Icon id={activeKind ? activeKind[1] : 'i-blocks'} />
                          </span>
                          <span className="bpg-body">
                            <span className="bpg-title">
                              <b>{file.title || file.name.replace(/\.jar$/, '')}</b>
                              {file.server ? <span className="bpg-tag">{t('Сборка')}</span> : null}
                              {!file.server && !file.allowed ? <span className="bpg-tag bad">{t('Не разрешён')}</span> : null}
                              {!file.enabled ? <span className="bpg-tag">{t('выключен')}</span> : null}
                            </span>
                            <span className="bpg-sub">
                              {[file.authors, file.source].filter(Boolean).join(' · ') || file.file}
                            </span>
                          </span>
                          <span className="bpg-ver">
                            <b>{file.version || '—'}</b>
                            <small>{mb(file.size)}</small>
                          </span>
                          <span className="bpg-acts">
                            {file.server ? (
                              <span className="bpg-tag">{t('из сборки')}</span>
                            ) : (
                              <Toggle on={file.enabled} onChange={() => void toggle(file)} label="" />
                            )}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="bpg-none">{t('Пусто')}</div>
                  )}
                </div>
                <div className="bpg-none left" style={{ marginTop: 10 }}>
                  {t('Моды сборки изменить нельзя. Свои — только из списка разрешённых.')}
                </div>
              </>
            ) : null}

            {tab === 'shots' ? (
              <>
                <div className="bpg-tools">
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
                  <div className="bpg-empty sm">
                    <b>{t('Скриншотов пока нет')}</b>
                  </div>
                )}
              </>
            ) : null}

            {tab === 'logs' ? (
          <>
            <div className="segs" style={{ marginBottom: 10, width: 'auto' }}>
              <button
                className={'seg' + (logView === 'live' ? ' on' : '')}
                style={{ height: 32, fontSize: 12.5 }}
                onClick={() => setLogView('live')}
              >
                <Icon id="i-list" /> {t('Консоль')}
                {live.length ? <span className="log-live-dot" /> : null}
              </button>
              <button
                className={'seg' + (logView === 'files' ? ' on' : '')}
                style={{ height: 32, fontSize: 12.5 }}
                onClick={() => setLogView('files')}
              >
                <Icon id="i-book" /> {t('Файлы')}
              </button>
            </div>

            {logView === 'live' ? (
              <>
                <pre className="host-console" style={{ height: 300, margin: 0 }}>
                  {live.length ? (
                    live.map((line, i) => <div key={i}>{line}</div>)
                  ) : (
                    <div className="faint-note">{t('Запусти игру — вывод появится здесь')}</div>
                  )}
                </pre>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button className="btn sm secondary" style={{ flex: 1 }} onClick={() => setLive([])}>
                    <Icon id="i-trash" /> {t('Очистить')}
                  </button>
                  <button
                    className="btn sm secondary"
                    style={{ flex: 1 }}
                    onClick={() =>
                      void copyText(live.join('\n')).then((ok) =>
                        showToast(ok ? t('Консоль скопирована') : t('Не удалось скопировать консоль')),
                      )
                    }
                  >
                    <Icon id="i-copy" /> {t('Скопировать')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="bpg-tools">
                  <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                    <Icon id="i-ext" /> {t('Открыть папку')}
                  </button>
                </div>
                {logs.length ? (
                  <div className="log-files">
                    {logs.map((log) => (
                      <button
                        key={log.name}
                        className={'log-file-chip' + (log.name === logFile ? ' on' : '')}
                        onClick={() => setLogFile(log.name)}
                      >
                        {log.name}
                      </button>
                    ))}
                  </div>
                ) : null}
                <pre className="inst-log">{logText || t('Выбери лог')}</pre>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    className="btn sm secondary"
                    style={{ flex: 1 }}
                    disabled={!logText}
                    onClick={() => {
                      void copyText(logText)
                      showToast(t('Лог скопирован'))
                    }}
                  >
                    <Icon id="i-copy" /> {t('Скопировать')}
                  </button>
                  <button
                    className="btn sm secondary"
                    style={{ flex: 1 }}
                    disabled={!logFile || sharing}
                    onClick={() => {
                      if (!logFile) return showToast(t('Нет лога для отправки'))
                      setSharing(true)
                      shareLog(profile, logFile)
                        .then((url) => {
                          void copyText(url)
                          showToast(t('Ссылка на лог скопирована: {url}', { url }))
                        })
                        .catch((e) => showToast(tx(e), 'error'))
                        .finally(() => setSharing(false))
                    }}
                  >
                    <Icon id="i-link" /> {sharing ? t('Загружаем…') : t('Поделиться')}
                  </button>
                </div>
              </>
            )}
          </>
        ) : null}

        {tab === 'files' ? <FilesTab profile={profile} active={tab === 'files'} /> : null}

        {tab === 'opts' ? (
              <div className="bpg-opts">
                <div className="bpg-sec-h">{t('Параметры')}</div>
                <div className="bpg-opt-row">
                  <b>{t('Память (RAM)')}</b>
                  <small>{t('0 — подобрать автоматически')}</small>
                  <div className="bpg-opt-line">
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
                  </div>
                </div>
                <div className="bpg-opt-row">
                  <b>{t('Аргументы JVM')}</b>
                  <small>{t('Дополнительные флаги, через пробел')}</small>
                  <input
                    className="input"
                    value={settings?.jvmArgs ?? ''}
                    placeholder="-XX:+UseG1GC"
                    onChange={(e) => patch({ jvmArgs: e.target.value })}
                  />
                </div>
                <div className="bpg-opt-row">
                  <b>{t('Java')}</b>
                  <div className="bpg-opt-line">
                    <span style={{ flex: 1, color: 'var(--m-fg-muted)' }}>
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
                  </div>
                </div>
                <div className="bpg-opt-row">
                  <b>{t('Окно игры')}</b>
                  <small>{t('Пусто — размер по умолчанию')}</small>
                  <div className="bpg-opt-line">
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
                  </div>
                </div>
                <div className="bpg-opt-row">
                  <b>{t('Обслуживание')}</b>
                  <div className="bpg-opt-line">
                    <button className="btn sm secondary" disabled={!!busy} onClick={() => void run('verify')}>
                      {t('Проверить файлы')}
                    </button>
                    <button className="btn sm secondary" disabled={!!busy} onClick={() => void run('reinstall')}>
                      {t('Переустановить')}
                    </button>
                    <button className="btn sm ghost" onClick={() => void openProfileFolder(profile).catch(() => undefined)}>
                      {t('Папка сборки')}
                    </button>
                  </div>
                </div>
                <div className="bpg-opt-row">
                  <b>{t('Статистика')}</b>
                  <small>{t('Пароли, токены, файлы и содержимое чата не отправляются.')}</small>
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
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
