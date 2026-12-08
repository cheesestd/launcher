
import { applyGfxPreset, autoTuneGlobal, gfxPresetState, ramCheck, seedVideoOptions, type RamCheck } from '../ipc/commands'
import { uiChoice } from '../state/confirm'
import { showToast } from '../state/ui'
import { t, tx } from '../i18n'
import { setBuildRamMb } from './ramPref'
import { GRAPHICS_PRESETS_PUBLIC } from './graphicsRelease'

const BIG_PACK_MODS = 20
const MIN_GAP_MB = 1024
const SKIP_MS = 7 * 86_400_000

const WEAK_TOTAL_MB = 4608

const POTATO_MODS = 80

export type WeakPreset = 'potato' | 'low'

export type RamAdvice =
  | { kind: 'ok' }
  | { kind: 'raise'; toGb: number; haveGb: number }
  | { kind: 'busy' }
  | { kind: 'weak'; mods: number; needGb: number; haveGb: string; totalGb: number; preset: WeakPreset }

const oneDecimal = (mb: number) => (mb / 1024).toFixed(1).replace(/\.0$/, '')

export function ramAdvice(c: RamCheck): RamAdvice {
  
  
  if (c.totalMb > 0 && c.totalMb <= WEAK_TOTAL_MB && c.mods >= BIG_PACK_MODS && c.needMb - c.heapMb >= MIN_GAP_MB)
    return {
      kind: 'weak',
      mods: c.mods,
      needGb: Math.round(c.needMb / 1024),
      haveGb: oneDecimal(c.heapMb),
      totalGb: Math.max(1, Math.round(c.totalMb / 1024)),
      preset: c.mods > POTATO_MODS ? 'potato' : 'low',
    }
  
  if (c.packOwned || c.ownArgsMb > 0 || c.totalMb <= 0) return { kind: 'ok' }
  const target = Math.min(c.needMb, c.fitMb)
  if (c.manual && c.mods >= BIG_PACK_MODS && target - c.heapMb >= MIN_GAP_MB)
    return { kind: 'raise', toGb: Math.floor(target / 1024), haveGb: Math.max(1, Math.round(c.heapMb / 1024)) }
  
  if (c.availableMb > 0 && c.availableMb * 2 < c.heapMb) return { kind: 'busy' }
  return { kind: 'ok' }
}

const skipKey = (profile: string) => 'm-ram-short-skip-' + profile
const weakSkipKey = (profile: string) => 'm-weak-pc-skip-' + profile

function skipped(profile: string, key = skipKey): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(key(profile)) || 0) < SKIP_MS
  } catch (e) {
    console.warn('[prelaunch] skip mark is unreadable', e)
    return false
  }
}

function remember(profile: string, key: (profile: string) => string) {
  try {
    localStorage.setItem(key(profile), String(Date.now()))
  } catch (e) {
    console.warn('[prelaunch] skip mark was not saved', e)
  }
}


async function warnWeakPc(profile: string, advice: Extract<RamAdvice, { kind: 'weak' }>) {
  if (skipped(profile, weakSkipKey)) return
  const { presetVideo, cachedHardware } = await import('./gfxPresets')
  const st = GRAPHICS_PRESETS_PUBLIC
    ? await gfxPresetState(profile).catch((e) => {
        console.warn('[prelaunch] graphics state is unavailable', e)
        return null
      })
    : null
  const name = advice.preset === 'potato' ? t('Картошка') : t('Низкие')
  
  const offer = !!st && st.applicable && st.preset !== advice.preset && st.preset !== 'potato' && !st.custom
  const answer = await uiChoice(
    t('В сборке {mods} модов, ей нужно {need} ГБ памяти, а на ПК с {total} ГБ игре достанется {have} ГБ. Будет тормозить и может вылететь.', {
      mods: advice.mods,
      need: advice.needGb,
      have: advice.haveGb,
      total: advice.totalGb,
    }),
    {
      title: t('Сборка тяжелее ПК'),
      confirmLabel: offer ? t('Включить «{name}»', { name }) : t('Играть так'),
      cancelLabel: offer ? t('Играть так') : t('Закрыть'),
      danger: false,
    },
  )
  if (answer === 'dismiss') return
  remember(profile, weakSkipKey)
  if (answer !== 'yes' || !offer) return
  const video = presetVideo(advice.preset, await cachedHardware())
  await applyGfxPreset(profile, advice.preset, video, 'own', false).catch((e) =>
    showToast(t('Пресет не применился: {error}', { error: tx(e) }), 'error'),
  )
}


async function seedVideo(profile: string) {
  if (!GRAPHICS_PRESETS_PUBLIC) return seedHardwareVideo(profile)
  const { globalChoice, isGfxChoice, presetVideo, resolveChoice, cachedHardware, forBattery, onBattery } = await import('./gfxPresets')
  const st = await gfxPresetState(profile).catch(() => null)
  if (!st || !st.applicable) return
  
  if (st.custom) return
  const own = isGfxChoice(st.want) ? st.want : null
  const follows = st.fresh || st.source === 'global'
  const choice = own ?? (follows ? (globalChoice() ?? 'auto') : null)
  if (!choice || choice === 'none') return
  const hw = await cachedHardware()
  const picked = resolveChoice(choice, hw, st.shadersOk)
  if (!picked) return
  const battery = await onBattery()
  const { level, video } = battery ? forBattery(picked, hw) : { level: picked, video: presetVideo(picked, hw) }
  const auto = choice === 'auto'
  if (st.preset === level && st.battery === battery && st.auto === auto) return
  await applyGfxPreset(profile, level, video, own ? 'own' : 'global', battery, auto).catch((e) =>
    showToast(t('Пресет не применился: {error}', { error: tx(e) }), 'error'),
  )
}

async function seedHardwareVideo(profile: string) {
  const { hardwareVideo } = await import('./perfTier')
  await seedVideoOptions(profile, await hardwareVideo())
}

export async function prelaunchCare(profile: string): Promise<void> {
  const { ramMbFor } = await import('./launch')
  
  
  const [, check] = await Promise.all([
    seedVideo(profile).catch((e) => console.error('[prelaunch] video', e)),
    ramCheck(profile, ramMbFor(profile)).catch((e) => {
      console.warn('[prelaunch] memory check is unavailable', e)
      return null
    }),
  ])
  if (!check) return
  const advice = ramAdvice(check)
  if (advice.kind === 'weak') {
    await warnWeakPc(profile, advice)
    return
  }
  if (advice.kind === 'busy') {
    showToast(t('Компьютеру мало свободной памяти — закрой браузер, чтобы игра не тормозила'), 'error')
    return
  }
  if (advice.kind !== 'raise' || skipped(profile)) return
  
  if (!(await autoTuneGlobal().catch(() => true))) return
  const answer = await uiChoice(t('Сборке нужно {need} ГБ памяти, а выделено {have} ГБ. С таким объёмом она будет тормозить и может вылететь.', { need: advice.toGb, have: advice.haveGb }), {
    title: t('Мало памяти'),
    confirmLabel: t('Дать {n} ГБ', { n: advice.toGb }),
    cancelLabel: t('Играть так'),
    danger: false,
  })
  if (answer === 'yes') {
    if (!(await setBuildRamMb(profile, advice.toGb * 1024))) showToast(t('Не удалось сохранить память для сборки'), 'error')
    return
  }
  if (answer !== 'no') return
  remember(profile, skipKey)
}


const LOOK_SYNC_MS = 4000
const syncLookForGame = (): Promise<void> =>
  Promise.race([
    import('./localLook').then((m) => m.syncLocalLookFromAccount()).catch((e) => console.warn('[launch] look sync', e)),
    new Promise<void>((done) => setTimeout(done, LOOK_SYNC_MS)),
  ])


export async function prelaunchCareAndLook(profile: string | null): Promise<void> {
  await Promise.all([profile ? prelaunchCare(profile) : Promise.resolve(), syncLookForGame()])
}
