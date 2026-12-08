import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { PxIcon } from '../PxIcon'
import { t, useMarket, useMarketOffers, useT, type Market } from '../../i18n'
import { openExt } from '../../lib/api'
import { liveInterval } from '../../lib/liveInterval'
import { DISCORD_INVITE, PROMO_ROTATE_MS, TELEGRAM_CHAT, promoAt, promoSeed, promoSlides, promoStart, telegramChat, type PromoSlide } from './promo'

/**
 * Справа в лобби — только два статичных баннера: Discord и Telegram.
 * Никаких наград магазина и смены состояния: всегда приглашение.
 */
export function Recommend({ on }: { on: boolean }) {
  const t = useT()
  const [step, setStep] = useState(0)
  // Направление последней смены: слайд въезжает с той стороны, куда листали.
  const [dir, setDir] = useState<1 | -1>(1)
  // Ручное листание перезапускает таймер: только что выбранный слайд не уезжает через секунду.
  const [touch, setTouch] = useState(0)
  const hovered = useRef(false)
  const swipe = useRef<{ x: number; moved: boolean } | null>(null)
  const slides = promoSlides()
  const seed = promoSeed()
  const start = promoStart(slides.length, seed.day, seed.salt)
  const slide = promoAt(slides, start, step)

  useEffect(() => {
    if (!on) return
    return liveInterval(() => {
      if (hovered.current) return
      setDir(1)
      setStep((s) => s + 1)
    }, PROMO_ROTATE_MS)
  }, [on, touch])

  if (!slide) return null
  const go = (delta: 1 | -1) => {
    setDir(delta)
    setStep((s) => s + delta)
    setTouch((t) => t + 1)
  }
  const jump = (i: number) => {
    const cur = slides.indexOf(slide)
    if (i === cur) return
    setDir(i > cur ? 1 : -1)
    setStep((s) => s + (i - cur))
    setTouch((t) => t + 1)
  }

  return (
    <div
      className="lrec-wrap"
      onPointerEnter={() => {
        hovered.current = true
      }}
      onPointerLeave={() => {
        hovered.current = false
        swipe.current = null
      }}
      onPointerDown={(e) => {
        swipe.current = { x: e.clientX, moved: false }
      }}
      onPointerUp={(e) => {
        const sw = swipe.current
        if (!sw) return
        const dx = e.clientX - sw.x
        if (Math.abs(dx) > 40) {
          sw.moved = true
          go(dx < 0 ? 1 : -1)
        }
      }}
      onClickCapture={(e) => {
        // Свайп не должен заодно нажимать на слайд под пальцем.
        if (swipe.current?.moved) {
          e.stopPropagation()
          e.preventDefault()
          swipe.current = null
        }
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaX) > 30 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) go(e.deltaX > 0 ? 1 : -1)
      }}
    >
      <div key={slide + ':' + step} className={'lrec-slide ' + (dir > 0 ? 'from-r' : 'from-l')}>
        <ChatPromo kind={slide} />
      </div>
      <button className="lrec-arrow l" aria-label={t('Предыдущий')} data-track="recommend_prev" onClick={() => go(-1)}>
        <Icon id="i-chev-r" />
      </button>
      <button className="lrec-arrow r" aria-label={t('Следующий')} data-track="recommend_next" onClick={() => go(1)}>
        <Icon id="i-chev-r" />
      </button>
      <span className="lrec-dots">
        {slides.map((sl: PromoSlide, i: number) => (
          <button key={sl} className={sl === slide ? 'on' : undefined} aria-label={t('Слайд {n}', { n: i + 1 })} onClick={() => jump(i)} />
        ))}
      </span>
    </div>
  )
}

// Discord и Telegram: только статичное приглашение, без наград магазина.
const CHAT = {
  discord: { url: DISCORD_INVITE, icon: 'discord' },
  telegram: { url: TELEGRAM_CHAT, icon: 'telegram' },
} as const

const chatCopy = (kind: 'discord' | 'telegram', _market: Market) =>
  kind === 'discord'
    ? { title: t('Вступайте в наш'), where: 'Discord', go: t('Вступить') }
    : { title: t('Вступайте в наш'), where: 'Telegram', go: t('Подписаться') }

function ChatPromo({ kind }: { kind: 'discord' | 'telegram' }) {
  const c = CHAT[kind]
  const market = useMarket()
  const ruContent = useMarketOffers('ru-content')
  const copy = chatCopy(kind, market)
  const url = kind === 'telegram' ? telegramChat(ruContent) : c.url
  return (
    <button
      className={'lobby-rec lobby-an lobby-chat is-' + kind}
      data-sound="open"
      data-track="recommend"
      data-section="recommend"
      data-src="recommend"
      data-kind="chat"
      data-id={kind}
      data-pos={0}
      aria-label={copy.title + ' ' + copy.where}
      onClick={() => openExt(url)}
    >
      <span className="lch-logo" aria-hidden="true">
        <PxIcon name={c.icon} />
      </span>
      <span className="lan-title">
        {copy.title}
        <br />
        <em>{copy.where}</em>
      </span>
      <span className="lan-foot">
        <span className="lan-go">
          <Icon id="i-play" /> {copy.go}
        </span>
      </span>
      <span className="px-run-ring" aria-hidden="true" />
    </button>
  )
}

