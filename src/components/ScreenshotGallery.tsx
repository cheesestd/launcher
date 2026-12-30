import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from './Icon'
import { ShotCrop } from './ShotCrop'
import { agoText, fmtSize } from '../lib/format'
import { hasTauri } from '../ipc/tauri'
import { openImage } from './lightboxStore'
import { openFolderAction } from '../lib/savedFile'
import { filterShots, shotAlbums } from '../lib/shotFilter'
import { uiConfirm } from '../state/confirm'
import { showToast } from '../state/ui'
import {
  convertFileSrc,
  deleteScreenshot,
  listScreenshots,
  openScreenshots,
  saveScreenshotAs,
  setScreenshotNote,
  type ScreenshotFile,
} from '../ipc/commands'
import { tx, useT } from '../i18n'

export function ScreenshotGallery({ profile }: { profile: string }) {
  const t = useT()
  const [shots, setShots] = useState<ScreenshotFile[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [query, setQuery] = useState('')
  const [album, setAlbum] = useState('')
  const [editing, setEditing] = useState<{ path: string; caption: string; album: string } | null>(null)
  const [cropping, setCropping] = useState<ScreenshotFile | null>(null)
  const albums = useMemo(() => shotAlbums(shots), [shots])
  const shown = useMemo(() => filterShots(shots, query, album), [shots, query, album])

  const load = useCallback(() => {
    if (!hasTauri()) {
      setShots([])
      setLoading(false)
      return
    }
    setLoading(true)
    listScreenshots(profile)
      .then(setShots)
      .catch((e) => showToast(tx(e), 'error'))
      .finally(() => setLoading(false))
  }, [profile])

  useEffect(load, [load])
  useEffect(() => {
    setEditing(null)
    setCropping(null)
    setAlbum('')
    setQuery('')
  }, [profile])

  const src = (shot: ScreenshotFile) => convertFileSrc(shot.path)

  const saveNote = (shot: ScreenshotFile) => {
    if (!editing) return
    setBusy(shot.path)
    setScreenshotNote(profile, shot.name, editing.caption, editing.album)
      .then((note) => {
        setShots((list) => list.map((x) => (x.path === shot.path ? { ...x, caption: note.caption, album: note.album } : x)))
        setEditing(null)
      })
      .catch((e) => showToast(tx(e), 'error'))
      .finally(() => setBusy(''))
  }

  const saveAs = (shot: ScreenshotFile) => {
    saveScreenshotAs(profile, shot.name)
      .then((p) => p && showToast(t('Сохранено'), 'ok', undefined, openFolderAction(p)))
      .catch((e) => showToast(tx(e), 'error'))
  }

  const remove = (shot: ScreenshotFile) => {
    void uiConfirm(t('Удалить скриншот «{name}»?', { name: shot.name }), { confirmLabel: t('Удалить') }).then((ok) => {
      if (!ok) return
      deleteScreenshot(profile, shot.name)
        .then(() => {
          if (editing?.path === shot.path) setEditing(null)
          load()
        })
        .catch((e) => showToast(tx(e), 'error'))
    })
  }

  return (
    <>
      <div className="bpg-tools">
        <span className="bpg-grow" />
        <button
          className="btn sm ghost"
          onClick={() => void openScreenshots(profile).catch((e) => showToast(tx(e), 'error'))}
        >
          <Icon id="i-folder" /> {t('Папка')}
        </button>
      </div>

      {shots.length > 0 ? (
        <div className="shot-tools">
          <div className="input sm shot-search">
            <Icon id="i-search" />
            <input
              placeholder={t('Поиск по имени и подписи')}
              aria-label={t('Поиск по имени и подписи')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {albums.length ? (
            <div className="segs shot-albums" role="tablist" aria-label={t('Альбомы')}>
              {['', ...albums].map((a) => (
                <button
                  key={a || '*'}
                  type="button"
                  role="tab"
                  aria-selected={album === a}
                  className={'seg' + (album === a ? ' on' : '')}
                  onClick={() => setAlbum(a)}
                >
                  {a || t('Все')}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="bpg-none">{t('Загрузка')}</div>
      ) : shots.length === 0 ? (
        <div className="bpg-empty sm">
          <span className="bpg-empty-ic">
            <Icon id="i-image" />
          </span>
          <b>{t('Скриншотов пока нет — сделай F2 в игре')}</b>
        </div>
      ) : shown.length === 0 ? (
        <div className="bpg-empty sm">
          <b>{t('Ничего не нашлось')}</b>
        </div>
      ) : (
        <div className="shot-grid">
          {shown.map((shot) => (
            <figure className="shot-card" key={shot.path}>
              <button
                className="shot-thumb"
                aria-label={t('Открыть')}
                onClick={() => openImage(src(shot), { path: shot.path })}
              >
                <img src={src(shot)} alt={shot.name} loading="lazy" />
              </button>
              <figcaption>
                {editing?.path === shot.path ? (
                  <form
                    className="shot-note"
                    onSubmit={(e) => {
                      e.preventDefault()
                      saveNote(shot)
                    }}
                  >
                    <div className="input sm">
                      <input
                        autoFocus
                        maxLength={200}
                        placeholder={t('Подпись')}
                        aria-label={t('Подпись')}
                        value={editing.caption}
                        onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
                      />
                    </div>
                    <div className="input sm">
                      <input
                        maxLength={40}
                        list="shotAlbums"
                        placeholder={t('Альбом')}
                        aria-label={t('Альбом')}
                        value={editing.album}
                        onChange={(e) => setEditing({ ...editing, album: e.target.value })}
                      />
                    </div>
                    <datalist id="shotAlbums">
                      {albums.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>
                    <span className="shot-note-acts">
                      <button type="button" className="btn sm secondary" onClick={() => setEditing(null)}>
                        {t('Отмена')}
                      </button>
                      <button type="submit" className="btn sm primary" disabled={busy === shot.path}>
                        {t('Сохранить')}
                      </button>
                    </span>
                  </form>
                ) : null}
                <b>{shot.caption || shot.name.replace(/\.png$/i, '')}</b>
                {shot.album ? <span className="shot-album">{shot.album}</span> : null}
                <span>
                  {[agoText(shot.at), shot.width ? shot.width + '×' + shot.height : '', fmtSize(shot.size)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </figcaption>
              <div className="shot-acts">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Подпись и альбом')}
                  onClick={() => setEditing({ path: shot.path, caption: shot.caption || '', album: shot.album || '' })}
                >
                  <Icon id="i-edit" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Обрезать')}
                  onClick={() => setCropping(shot)}
                >
                  <Icon id="i-image" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Сохранить как…')}
                  onClick={() => saveAs(shot)}
                >
                  <Icon id="i-download" />
                </button>
                <button
                  type="button"
                  className="icon-btn del"
                  aria-label={t('Удалить')}
                  onClick={() => remove(shot)}
                >
                  <Icon id="i-trash" />
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}

      {cropping ? (
        <ShotCrop
          profile={profile}
          shot={cropping}
          src={src(cropping)}
          onClose={() => setCropping(null)}
          onSaved={load}
        />
      ) : null}
    </>
  )
}
