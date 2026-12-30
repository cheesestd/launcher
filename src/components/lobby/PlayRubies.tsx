import { useEffect } from 'react'
import { hasEpochAccount } from '../../lib/api'
import { useEconomy } from '../../state/economy'
import { setScreen, useUi } from '../../state/ui'
import { useT } from '../../i18n'

export function formatPlayLeft(totalSeconds: number): string {
  const sec = Math.max(0, Math.ceil(totalSeconds))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function PlayRubies({ on }: { on: boolean }) {
  const t = useT()
  const play = useEconomy((state) => state.play)
  const epoch = hasEpochAccount()

  useEffect(() => {
    if (!on || !epoch) return
    const store = useEconomy.getState()
    void store.refreshPlay()
    const timer = window.setInterval(() => {
      void useEconomy.getState().refreshPlay()
    }, 10_000)
    const onFocus = () => {
      void useEconomy.getState().refreshPlay()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [on, epoch])

  if (!epoch) return null
  if (!play) {
    return (
      <div className="play-rubies play-rubies-wait" aria-busy="true">
        <span className="skel play-rubies-skel" />
      </div>
    )
  }
  const today = play.today
  const left = today.nextInSeconds
  const done = today.remain <= 0 || left === null
  const text = done
    ? t('Награда завтра')
    : t('Награда через {time}', { time: formatPlayLeft(left ?? 0) })
  return (
    <button
      type="button"
      className={'play-rubies' + (done ? ' done' : '')}
      data-track="lobby_play_rubies"
      onClick={() => {
        useUi.getState().setSkinsTab('shop', 'calendar')
        setScreen('skins')
      }}
    >
      <img className="play-rubies-ic" src="/currency/ruby.png" alt="" />
      <b className="play-rubies-text">{text}</b>
      <span className="play-rubies-pips" aria-label={t('{n} из {total} за день', { n: today.payouts, total: today.limit })}>
        {Array.from({ length: today.limit }, (_, index) => (
          <i key={index} className={index < today.payouts ? 'on' : ''} />
        ))}
      </span>
    </button>
  )
}
