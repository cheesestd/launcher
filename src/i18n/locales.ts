import type { FlagCountry } from '../components/pxFlags'

export type Locale = 'en' | 'ru' | 'uk'

export type Market = 'RU' | 'CIS' | 'INTL'

export type MarketFeature = 'trade' | 'market' | 'partners' | 'ru-content' | 'paid-packs'

export interface LocaleInfo {
  code: Locale
  native: string
  english: string
  intl: string
  flag: FlagCountry
  rtl: boolean
}

export const LOCALES: readonly LocaleInfo[] = [
  { code: 'ru', native: 'Русский', english: 'Russian', intl: 'ru-RU', flag: 'ru', rtl: false },
  { code: 'en', native: 'English', english: 'English', intl: 'en-US', flag: 'us', rtl: false },
  { code: 'uk', native: 'Українська', english: 'Ukrainian', intl: 'uk-UA', flag: 'ua', rtl: false },
]

export const SOURCE_LOCALE: Locale = 'ru'
export const FALLBACK_LOCALE: Locale = 'en'

const CODES = new Set<string>(LOCALES.map((l) => l.code))

/// Belarusian and Kazakh readers get Russian: there is no separate table for them.
const RUSSIAN_READERS = new Set(['ru', 'be', 'kk'])

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && CODES.has(v)

export const EXTRA_LOCALES_PUBLIC = true

export const EXTRA_LOCALES: readonly Locale[] = ['uk']

const AVAILABLE = new Set<Locale>(['ru', 'en', ...(EXTRA_LOCALES_PUBLIC ? EXTRA_LOCALES : [])])

export const isAvailableLocale = (v: unknown): v is Locale => isLocale(v) && AVAILABLE.has(v)

export const AVAILABLE_LOCALES: readonly LocaleInfo[] = LOCALES.filter((l) => AVAILABLE.has(l.code))

export const localeInfo = (code: Locale): LocaleInfo => LOCALES.find((l) => l.code === code) ?? LOCALES.find((l) => l.code === FALLBACK_LOCALE)!

export function localeFromSystem(tags: readonly string[]): Locale {
  for (const raw of tags) {
    const tag = String(raw || '').toLowerCase()
    if (!tag) continue
    const base = tag.split(/[-_]/)[0] ?? ''
    if (RUSSIAN_READERS.has(base)) return 'ru'
    if (base === 'uk') return 'uk'
    if (base === 'en') return 'en'
  }
  return FALLBACK_LOCALE
}

export const availableLocale = (code: Locale): Locale => (AVAILABLE.has(code) ? code : FALLBACK_LOCALE)

const CIS_LOCALES: ReadonlySet<Locale> = new Set<Locale>(['uk'])

export const marketOf = (code: Locale): Market => (code === 'ru' ? 'RU' : CIS_LOCALES.has(code) ? 'CIS' : 'INTL')

const RU_ONLY: ReadonlySet<MarketFeature> = new Set(['trade', 'market', 'partners', 'ru-content', 'paid-packs'])

const CIS_OFFERS: ReadonlySet<MarketFeature> = new Set(['trade', 'market', 'ru-content', 'paid-packs'])

export const marketOffers = (market: Market, feature: MarketFeature): boolean =>
  market === 'RU' || !RU_ONLY.has(feature) || (market === 'CIS' && CIS_OFFERS.has(feature))
