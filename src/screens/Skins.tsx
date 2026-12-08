import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { SkinStage3D } from '../components/character/SkinStage3D'
import { FeedSection } from '../components/character/FeedSection'
import { ItemGrid, ItemTile } from '../components/character/ItemTile'
import { SkinBody } from '../components/SkinBody'
import { PixelField } from '../components/lobby/PixelField'
import { hasTauri } from '../ipc/tauri'
import { listTextures, pickTexture, saveTexture, setLocalSkin, setTextureSlim, type TextureEntry } from '../ipc/commands'
import { hasEpochAccount } from '../lib/api'
import { applyWardrobeItem, addToWardrobe, loadWardrobe, uploadTexture, type WardrobeItem } from '../lib/gameProfile'
import { toPngBase64 } from '../lib/localLook'
import { nickSkinUrl } from '../lib/characterStage'
import { detectSlimFromUrl } from '../lib/skinArms'
import { loadLookSkin } from '../lib/lobbySkin'
import { showToast } from '../state/ui'
import { useT } from '../i18n'
import { getAccount, useAccounts } from '../state/accounts'
import '../styles/pixel/character.css'

interface StageSkin {
  skin: string
  slim: boolean
}

type SkinArms = 'classic' | 'slim'

/** Экран скина без магазина: 3D-фигура слева, все скины аккаунта справа. */
export function Skins({ on }: { on: boolean }) {
  const t = useT()
  const { list, active } = useAccounts()
  const acc = getAccount()
  const [stage, setStage] = useState<StageSkin | null>(null)
  const [picked, setPicked] = useState<string>('')
  const [query, setQuery] = useState('')
  const [mySkins, setMySkins] = useState<TextureEntry[]>([])
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([])
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadArms, setUploadArms] = useState<SkinArms | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void listTextures('skins')
      .then(setMySkins)
      .catch(() => undefined)
    void loadWardrobe()
      .then((w) => setWardrobe(w.items.filter((i) => i.kind === 'skin')))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!acc?.nick) return
    let alive = true
    void loadLookSkin(acc.nick, hasEpochAccount())
      .then((look) => {
        if (!alive) return
        setStage({ skin: look.skin, slim: look.slim })
        setPicked('acc:' + acc.id)
      })
      .catch(() => {
        if (!alive) return
        setStage({ skin: nickSkinUrl(acc.nick), slim: false })
        setPicked('acc:' + acc.id)
      })
    return () => {
      alive = false
    }
  }, [acc?.id, acc?.nick])

  const wear = (skin: string, slim: boolean, name: string) => {
    setStage({ skin, slim })
    void toPngBase64(skin)
      .then(async (png) => {
        if (hasTauri()) await setLocalSkin(png, '', slim).catch(() => undefined)
        if (!hasEpochAccount()) return null
        return uploadTexture('skin', png, slim, name)
      })
      .then((applied) => {
        if (applied?.skinUrl) setStage({ skin: applied.skinUrl, slim })
        showToast(t('Скин «{name}» надет', { name }))
      })
      .catch(() => showToast(t('Не удалось надеть скин'), 'error'))
  }

  const chooseAccount = (id: string, nick: string) => {
    if (id === acc?.id) {
      setPicked('acc:' + id)
      void loadLookSkin(nick, hasEpochAccount())
        .then((look) => setStage({ skin: look.skin, slim: look.slim }))
        .catch(() => setStage({ skin: nickSkinUrl(nick), slim: false }))
      return
    }
    const skin = nickSkinUrl(nick)
    setPicked('acc:' + id)
    setStage({ skin, slim: false })
    void detectSlimFromUrl(skin)
      .then((slim) => {
        setStage((now) => (now && now.skin === skin ? { skin, slim } : now))
        wear(skin, slim, nick)
      })
      .catch(() => undefined)
  }

  const chooseMy = (entry: TextureEntry) => {
    setPicked('my:' + entry.file)
    wear(entry.data, entry.slim, entry.name)
  }

  const chooseWardrobe = (item: WardrobeItem) => {
    setPicked('w:' + item.id)
    setStage({ skin: item.url, slim: item.model === 'slim' })
    if (!hasEpochAccount()) return
    void applyWardrobeItem(item.id)
      .then(() => showToast(t('Скин «{name}» надет', { name: item.name })))
      .catch(() => showToast(t('Не удалось надеть скин'), 'error'))
  }

  const accept = async (name: string, data: string, model: SkinArms | null) => {
    if (!data.startsWith('data:image/png')) {
      showToast(t('Нужен PNG-скин'), 'error')
      return
    }
    let slim = model === 'slim'
    if (!model) {
      try {
        slim = await detectSlimFromUrl(data)
      } catch {}
    }
    if (hasTauri()) {
      try {
        let next = await saveTexture('skins', name, data, slim)
        if (model && next[0]) next = await setTextureSlim('skins', next[0].file, slim, true)
        setMySkins(next)
        if (hasEpochAccount()) {
          await addToWardrobe({ kind: 'skin', name, pngBase64: await toPngBase64(data), slim }).catch(() => undefined)
          void loadWardrobe()
            .then((w) => setWardrobe(w.items.filter((i) => i.kind === 'skin')))
            .catch(() => undefined)
        }
        const entry = next.find((x) => x.name === name) || next[0]
        if (entry) chooseMy(entry)
      } catch {
        showToast(t('Скин не сохранился'), 'error')
      }
    } else {
      const entry: TextureEntry = { file: 'local:' + name, name, data, slim, slimManual: !!model }
      setMySkins((now) => [entry, ...now])
      chooseMy(entry)
    }
  }

  const upload = (file: File, model: SkinArms | null) => {
    if (!/\.png$/i.test(file.name)) {
      showToast(t('Нужен PNG-скин'), 'error')
      return
    }
    setUploadOpen(false)
    setUploadArms(null)
    const reader = new FileReader()
    reader.onload = () => {
      void accept(file.name.replace(/\.png$/i, ''), String(reader.result || ''), model)
    }
    reader.readAsDataURL(file)
  }

  const openPicker = () => {
    const arms = uploadArms
    if (!hasTauri()) {
      fileRef.current?.click()
      return
    }
    void pickTexture()
      .then((picked) => {
        if (!picked) return
        setUploadOpen(false)
        setUploadArms(null)
        void accept(picked.name.replace(/\.png$/i, ''), picked.data, arms)
      })
      .catch(() => showToast(t('Не удалось загрузить скин'), 'error'))
  }

  const q = query.trim().toLowerCase()
  const accounts = list.filter((a) => !q || a.nick.toLowerCase().includes(q))
  const mine = mySkins.filter((s) => !q || s.name.toLowerCase().includes(q))
  const saved = wardrobe.filter((s) => !q || s.name.toLowerCase().includes(q))

  return (
    <section className={'screen' + (on ? ' on' : '')} id="s-skins">
      <div className="ch-grid">
        <div className="ch-center">
          <div className="ch-stage-bg" aria-hidden="true" style={{ top: 0, height: '100%' }}>
            <PixelField on={on} />
          </div>
          {stage ? (
            <SkinStage3D texture={stage.skin} slim={stage.slim} on={on} />
          ) : (
            <div className="ch-stage">
              <div className="skin-aura" aria-hidden="true"></div>
              <span className="skin-loader" aria-label={t('Загружаем модель')}></span>
            </div>
          )}
        </div>

        <div className="ch-panel">
          <div className="input sm ch-search">
            <Icon id="i-search" />
            <input placeholder={t('Поиск')} value={query} onChange={(e) => setQuery(e.target.value)} />
            {query ? (
              <button className="ch-search-x" aria-label={t('Очистить')} onClick={() => setQuery('')}>
                <Icon id="i-x" />
              </button>
            ) : null}
          </div>

          <FeedSection id="ch-feed-skin" title={t('Скины')} height={420}>
            {() => (
              <>
                {uploadOpen ? (
                  <div className="ch-import">
                    <div className="segs">
                      {([['classic', t('Классическая')], ['slim', t('Узкая')]] as [SkinArms, string][]).map(([key, label]) => (
                        <button key={key} className={'seg' + (uploadArms === key ? ' on' : '')} onClick={() => setUploadArms(key)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      className="btn sm ghost"
                      onClick={() => {
                        setUploadOpen(false)
                        setUploadArms(null)
                      }}
                    >
                      {t('Отмена')}
                    </button>
                    <button className="btn sm primary" onClick={openPicker}>
                      <Icon id="i-upload" />
                      {t('Выбрать PNG')}
                    </button>
                  </div>
                ) : null}
                <ItemGrid>
                {accounts.map((a) => {
                  const self = a.id === acc?.id
                  const url = self && stage ? stage.skin : nickSkinUrl(a.nick)
                  const slim = self && stage ? stage.slim : undefined
                  return (
                    <ItemTile
                      key={a.id}
                      art={<SkinBody url={url} model={slim === undefined ? 'auto-detect' : slim ? 'slim' : 'default'} />}
                      name={a.nick}
                      status={a.id === active ? t('Надето') : t('Скин аккаунта')}
                      on={picked === 'acc:' + a.id}
                      mark={a.id === active ? <Icon id="i-user" /> : undefined}
                      onClick={() => chooseAccount(a.id, a.nick)}
                    />
                  )
                })}

                {mine.map((s) => (
                  <ItemTile
                    key={s.file}
                    art={<SkinBody url={s.data} model={s.slim ? 'slim' : 'default'} />}
                    name={s.name}
                    note={s.slim ? t('Тонкие руки') : t('Классические руки')}
                    on={picked === 'my:' + s.file}
                    onClick={() => chooseMy(s)}
                  />
                ))}

                {saved.map((s) => (
                  <ItemTile
                    key={s.id}
                    art={<SkinBody url={s.url} model={s.model === 'slim' ? 'slim' : 'default'} />}
                    name={s.name}
                    note={s.model === 'slim' ? t('Тонкие руки') : t('Классические руки')}
                    on={picked === 'w:' + s.id}
                    onClick={() => chooseWardrobe(s)}
                  />
                ))}

                <ItemTile
                  action
                  art={
                    <span className="ch-upload-art brush">
                      <Icon id="i-upload" />
                    </span>
                  }
                  name={t('Загрузить скин')}
                  status="PNG"
                  onClick={() => setUploadOpen(true)}
                />
              </ItemGrid>
              </>
            )}
          </FeedSection>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          const arms = uploadArms
          e.target.value = ''
          if (file) upload(file, arms)
        }}
      />
    </section>
  )
}
