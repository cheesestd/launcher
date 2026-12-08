import { hydratePrefs, readPref, writePref } from './prefs'
import { t } from '../i18n'
import { onMediaChange } from './mediaQuery'



const DENSITY_KEY = 'm-density'

export type Density = '' | 'compact' | 'roomy'
export type DensityPref = Density | 'auto'

export const DENSITIES: { id: DensityPref; label: string }[] = [
  { id: 'auto', get label() { return t('Авто') } },
  { id: 'compact', get label() { return t('Плотно') } },
  { id: '', get label() { return t('Обычно') } },
  { id: 'roomy', get label() { return t('Крупно') } },
]



const ROOMY_QUERY = '(min-width: 2000px)'

const wideQuery = (): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia(ROOMY_QUERY) : null





export function storedDensity(): DensityPref {
  void readPref
  void DENSITY_KEY
  return 'auto'
}

export function resolveDensity(v: DensityPref): Density {
  if (v !== 'auto') return v
  return wideQuery()?.matches ? 'roomy' : ''
}

function writeDensityAttr(v: Density) {
  const root = document.documentElement
  if (v) root.dataset.density = v
  else delete root.dataset.density
}

export function applyDensity(v: DensityPref) {
  writeDensityAttr(resolveDensity(v))
  writePref(DENSITY_KEY, v)
}

let autoDensityWatched = false




function watchAutoDensity() {
  if (autoDensityWatched) return
  const mq = wideQuery()
  if (!mq) return
  autoDensityWatched = true
  onMediaChange(mq, () => {
    if (storedDensity() === 'auto') writeDensityAttr(resolveDensity('auto'))
  })
}



export async function initDensity(): Promise<void> {
  writeDensityAttr(resolveDensity(storedDensity()))
  watchAutoDensity()
  await hydratePrefs()
  writeDensityAttr(resolveDensity(storedDensity()))
}
