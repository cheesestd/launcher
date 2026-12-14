import { hasTauri } from '../ipc/tauri'





const DURABLE = [
  'm-mus-vol',
  'm-mus-muted',
  'm-mus-auto',
  'm-mus-play',
  'm-mus-radio',
  'm-mus-link-0',
  'm-mus-link-1',
  'm-mus-link-2',
  'm-mus-link-3',
  'm-mus-link-4',
  'm-mus-link-5',
  'm-mus-link-6',
  'm-mus-link-7',
  'm-sound-vol',
  'm-sound-mode',
  'm-accent',
  'm-density',
  'm-onb-done',
  'm-tour-done',
  'm-mil-ever',
  'm-hint-hosting',
  'm-seen-cosmetics',
  'm-notify-msg',
  'm-notify-play',
  'm-notify-online',
  'm-notify-request',
  'm-notify-room',
  'm-notify-gift',
  'm-beta',
  'm-remote-ui-off',
  'm-anim-char',
  'm-anim-bg',
  'm-ms-cape',
  'm-tab-ms',
  'm-perf-mode',
  'm-ptheme',
  'm-theme',
  'm-layout',
  'm-ptheme-prev',
  'm-ptheme-auto',
  'm-ptheme-user',
  'm-app-icon',
  'm-lang',
  'm-first-run',
  'm-newbie-hide',
  'm-newbie-hello',
  'm-newbie-server',
  'm-lag-off',
  'm-lag-pending',
  'm-live-log',
  
  'm-log-hide-nick',
  'm-gfx-preset',
  
  'm-festive',
  'm-festive-snow',
  
  'm-telemetry-off',
  
  
  'm-accounts-backup',
  
  'm-wp',
  'm-wp-mode',
  'm-wp-custom',
  'm-wp-gallery',
  'm-edition',
  'm-bedrock-hint',
] as const

export type PrefKey = (typeof DURABLE)[number]

const WRITE_DELAY_MS = 250
const HYDRATE_TIMEOUT_MS = 1500

const pending = new Map<PrefKey, string>()
let timer: ReturnType<typeof setTimeout> | null = null

export function readPref(key: PrefKey, fallback: string): string {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v
  } catch {
    return fallback
  }
}

export function writePref(key: PrefKey, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
  if (!hasTauri()) return
  pending.set(key, value)
  schedule()
}

function schedule() {
  if (timer || !pending.size) return
  timer = setTimeout(() => {
    timer = null
    void flushPrefs()
  }, WRITE_DELAY_MS)
}


const MAX_FAILS = 5
const fails = new Map<PrefKey, number>()

export async function flushPrefs(): Promise<void> {
  if (!hasTauri() || !pending.size) return
  const batch = [...pending]
  pending.clear()
  const { setUiPref } = await ipc()
  await Promise.all(
    batch.map(([key, value]) =>
      Promise.resolve()
        .then(() => setUiPref(key, value))
        .then(
          () => void fails.delete(key),
          (e: unknown) => {
            const n = (fails.get(key) ?? 0) + 1
            fails.set(key, n)
            if (n >= MAX_FAILS) return console.warn('[prefs] ' + key + ' was not saved to disk', e)
            if (!pending.has(key)) pending.set(key, value)
          },
        ),
    ),
  )
  schedule()
}


const ipc = () => import('../ipc/commands')

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export async function hydratePrefs(): Promise<void> {
  if (!hasTauri()) return
  await Promise.race([load(), timeout(HYDRATE_TIMEOUT_MS)])
}

async function load(): Promise<void> {
  try {
    const { uiPrefs } = await ipc()
    const stored = await uiPrefs()
    DURABLE.forEach((key) => {
      const v = stored[key]
      if (typeof v === 'string') localStorage.setItem(key, v)
    })
  } catch {}
}
