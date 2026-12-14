import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteBuildFile, listBuildFiles, revealBuildFile, type BuildFile } from '../../ipc/commands'
import { hasTauri } from '../../ipc/tauri'
import { fmtSize, whenText } from '../../lib/format'
import { uiConfirm } from '../../state/confirm'
import { showToast } from '../../state/ui'
import { Icon } from '../Icon'
import { tx, useT } from '../../i18n'

const join = (dir: string, name: string) => (dir ? dir + '/' + name : name)

export function FilesTab({ profile, active }: { profile: string; active: boolean }) {
  const t = useT()
  const [dir, setDir] = useState('')
  const [list, setList] = useState<BuildFile[] | null>(null)
  const [error, setError] = useState('')
  const seq = useRef(0)

  const load = useCallback(
    (at: string) => {
      const mine = ++seq.current
      setError('')
      if (!hasTauri()) {
        setList([])
        setError(t('Доступно в приложении'))
        return
      }
      setList(null)
      listBuildFiles(profile, at)
        .then((rows) => mine === seq.current && setList(rows))
        .catch((e) => {
          if (mine !== seq.current) return
          setList([])
          setError(tx(e))
        })
    },
    [profile, t],
  )

  useEffect(() => setDir(''), [profile])
  useEffect(() => {
    if (active) load(dir)
  }, [active, dir, load])

  const crumbs = dir ? dir.split('/') : []

  const remove = async (file: BuildFile) => {
    const ok = await uiConfirm(
      file.dir
        ? t('Папка «{name}» удалится со всем содержимым.', { name: file.name })
        : t('Файл «{name}» удалится из сборки.', { name: file.name }),
      { title: t('Удалить?'), confirmLabel: t('Удалить') },
    )
    if (!ok) return
    deleteBuildFile(profile, join(dir, file.name))
      .then(() => load(dir))
      .catch((e) => showToast(tx(e), 'error'))
  }

  return (
    <div className="bx-files">
      <nav className="bx-crumbs" aria-label={t('Путь')}>
        <button type="button" className={'bx-crumb' + (dir ? '' : ' on')} onClick={() => setDir('')}>
          <Icon id="i-folder" /> {t('Сборка')}
        </button>
        {crumbs.map((crumb, index) => (
          <button
            type="button"
            key={index}
            className={'bx-crumb' + (index === crumbs.length - 1 ? ' on' : '')}
            onClick={() => setDir(crumbs.slice(0, index + 1).join('/'))}
          >
            <Icon id="i-chev-r" /> {crumb}
          </button>
        ))}
        <span className="bpg-grow" />
        <button
          type="button"
          className="btn sm secondary"
          onClick={() =>
            void revealBuildFile(profile, dir)
              .catch((e: unknown) => showToast(tx(e), 'error'))
          }
        >
          <Icon id="i-ext" /> {t('Открыть папку')}
        </button>
      </nav>

      {error ? <p className="faint-note">{error}</p> : null}

      {list === null ? (
        <div className="bx-files-list" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div className="bx-file skel" key={i} />
          ))}
        </div>
      ) : !list.length && !error ? (
        <div className="bpg-none">
          <span>{t('Здесь пусто')}</span>
        </div>
      ) : (
        <div className="bx-files-list">
          {list.map((file) => (
            <div className="bx-file" key={file.name}>
              <button
                type="button"
                className="bx-file-main"
                onClick={() =>
                  file.dir
                    ? setDir(join(dir, file.name))
                    : void revealBuildFile(profile, join(dir, file.name)).catch((e: unknown) =>
                        showToast(tx(e), 'error'),
                      )
                }
              >
                <Icon id={file.dir ? 'i-folder' : 'i-box'} />
                <b>{file.name}</b>
                <small>{file.dir ? '' : fmtSize(file.size)}</small>
                <small>{file.modified ? whenText(file.modified) : ''}</small>
              </button>
              {file.service ? (
                <span className="bpg-tag" title={t('Служебный файл лаунчера')}>
                  <Icon id="i-lock" />
                </span>
              ) : (
                <button
                  type="button"
                  className="icon-btn del"
                  aria-label={t('Удалить {name}', { name: file.name })}
                  onClick={() => void remove(file)}
                >
                  <Icon id="i-trash" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
