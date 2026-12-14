
import { convertFileSrc, downloadUiSounds, uiSounds } from '../ipc/commands'
import { hasTauri } from '../ipc/tauri'
import { writePref } from './prefs'
import { sharedAudio } from './audioHub'

export type SoundEvent =
  | 'click'
  | 'nav'
  | 'toggle'
  | 'open'
  | 'close'
  | 'notify'
  | 'success'
  | 'install'
  | 'achievement'
  | 'error'
  | 'delete'
  | 'login'
  | 'launch'
  | 'crash'
  | 'chest_hit'
  | 'chest_crack'
  | 'chest_open'
  | 'chest_card'
  | 'chest_rare'
  | 'chest_epic'
  | 'chest_gold'
  | 'case_burst'

const GAIN: Record<SoundEvent, number> = {
  click: 0.5,
  nav: 0.5,
  toggle: 0.45,
  open: 0.45,
  close: 0.45,
  notify: 0.75,
  success: 0.6,
  install: 0.55,
  achievement: 0.6,
  error: 0.6,
  delete: 0.5,
  login: 0.6,
  launch: 0.5,
  crash: 0.45,
  chest_hit: 0.7,
  chest_crack: 0.55,
  chest_open: 0.7,
  chest_card: 0.55,
  chest_rare: 0.6,
  chest_epic: 0.6,
  chest_gold: 0.6,
  case_burst: 0.7,
}

const UI_EVENTS: SoundEvent[] = ['click', 'nav', 'toggle', 'open', 'close']

export type SoundMode = 'off' | 'notify' | 'all'

const MODE_KEY = 'm-sound-mode'

export function soundMode(): SoundMode {
  try {
    const v = localStorage.getItem(MODE_KEY)
    if (v === 'off' || v === 'notify' || v === 'all') return v
    if (localStorage.getItem('m-sound') === '0') return 'off'
    if (localStorage.getItem('m-sound-ui') === '0') return 'notify'
    if (localStorage.getItem('m-sound') === '1') return 'all'
    return 'notify'
  } catch {
    return 'notify'
  }
}

export function setSoundMode(mode: SoundMode) {
  writePref(MODE_KEY, mode)
  try {
    localStorage.removeItem('m-sound')
    localStorage.removeItem('m-sound-ui')
  } catch {}
}

export function soundEnabled(): boolean {
  return soundMode() !== 'off'
}

export function uiClicksEnabled(): boolean {
  return soundMode() === 'all'
}

export function soundVolume(): number {
  try {
    const v = parseInt(localStorage.getItem('m-sound-vol') || '60', 10)
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 60
  } catch {
    return 60
  }
}


const buffers = new Map<SoundEvent, AudioBuffer>()
const urls = new Map<SoundEvent, string>()
const audioCtx = (): AudioContext | null => sharedAudio.context()




let unlocked = false

function unlockAudio() {
  if (unlocked) return
  const ac = audioCtx()
  if (!ac) return
  if (ac.state === 'running') {
    unlocked = true
    return
  }
  void ac
    .resume()
    .then(() => {
      if (ac.state === 'running') unlocked = true
    })
    .catch(() => {})
}

async function collect(list: { event: string; path: string }[]) {
  const ac = audioCtx()
  await Promise.all(
    list.map(async (f) => {
      const ev = f.event as SoundEvent
      if (!(ev in GAIN) || buffers.has(ev)) return
      const src = convertFileSrc(f.path)
      urls.set(ev, src)
      if (!ac) return
      try {
        const raw = await (await fetch(src)).arrayBuffer()
        buffers.set(ev, await ac.decodeAudioData(raw))
      } catch {}
    }),
  )
}


async function collectBundled() {
  const ac = audioCtx()
  await Promise.all(
    Object.keys(GAIN).map(async (event) => {
      const ev = event as SoundEvent
      if (buffers.has(ev)) return
      const src = `/sounds/${ev}.ogg?v=4`
      urls.set(ev, src)
      if (!ac) return
      try {
        const raw = await (await fetch(src)).arrayBuffer()
        buffers.set(ev, await ac.decodeAudioData(raw))
      } catch {}
    }),
  )
}

const lastAt: Partial<Record<SoundEvent, number>> = {}
const MIN_GAP: Partial<Record<SoundEvent, number>> = { click: 45, nav: 45, toggle: 45, open: 90, close: 90 }

const GESTURE_MS = 400
let gestureUntil = 0

const gestureBusy = () => performance.now() < gestureUntil




export function isPrimaryPress(e: { button: number; isPrimary: boolean }): boolean {
  return e.button === 0 && e.isPrimary
}

export function soundAllowed(ev: SoundEvent, mode: SoundMode, gestureActive: boolean): boolean {
  if (mode === 'off') return false
  if (!UI_EVENTS.includes(ev)) return true
  return mode === 'all' && !gestureActive
}

export function playSound(ev: SoundEvent) {
  if (!soundAllowed(ev, soundMode(), gestureBusy())) return
  emit(ev)
}


const RATE: Partial<Record<SoundEvent, number>> = { nav: 1.19, open: 1.335, close: 1, notify: 1.12, login: 1.26 }

const MAX_S: Partial<Record<SoundEvent, number>> = {
  click: 0.22,
  nav: 0.22,
  toggle: 0.2,
  open: 0.32,
  close: 0.32,
  delete: 0.3,
  error: 0.4,
  notify: 0.6,
  login: 0.6,
  install: 0.7,
  success: 0.6,
}

const playMs = (buf: AudioBuffer, rate: number, max?: number): number =>
  Math.ceil(Math.min(max ?? Infinity, buf.duration / (rate > 0 ? rate : 1)) * 1000) + 50

function playBuffer(ac: AudioContext, ev: SoundEvent, level: number): boolean {
  const buf = buffers.get(ev)
  if (!buf) return false
  try {
    const node = ac.createBufferSource()
    const gain = ac.createGain()
    node.buffer = buf
    node.playbackRate.value = RATE[ev] ?? 1
    gain.gain.value = level
    node.connect(gain)
    gain.connect(ac.destination)
    const max = MAX_S[ev]
    const t = ac.currentTime
    node.start()
    if (max) {
      gain.gain.setValueAtTime(level, t + max * 0.6)
      gain.gain.linearRampToValueAtTime(0, t + max)
      node.stop(t + max + 0.02)
    }
    sharedAudio.hold(playMs(buf, node.playbackRate.value, max))
    return true
  } catch {
    return false
  }
}

function playFile(ev: SoundEvent, level: number, onFail: () => void): boolean {
  const url = urls.get(ev)
  if (!url) return false
  try {
    
    const a = new Audio(url)
    a.volume = level
    void a.play().catch(onFail)
    return true
  } catch {
    return false
  }
}






export type SoundHook = (ev: SoundEvent) => boolean
let hook: SoundHook | null = null
export const setSoundHook = (h: SoundHook | null) => (hook = h)

function emit(ev: SoundEvent) {
  const vol = soundVolume()
  if (vol <= 0) return
  const now = performance.now()
  const gap = MIN_GAP[ev] ?? 60
  if (lastAt[ev] && now - (lastAt[ev] as number) < gap) return
  lastAt[ev] = now
  if (hook?.(ev)) return

  const level = Math.max(0, Math.min(1, (vol / 100) * GAIN[ev]))
  const ac = audioCtx()

  if (ac && ac.state === 'running') {
    if (playBuffer(ac, ev, level)) return
    playFile(ev, level, () => {})
    return
  }

  if (ac && unlocked && buffers.has(ev)) {
    const fallback = () => void playFile(ev, level, () => {})
    void ac
      .resume()
      .then(() => {
        if (ac.state !== 'running' || !playBuffer(ac, ev, level)) fallback()
      })
      .catch(fallback)
    return
  }

  const resumeAndPlay = () => {
    if (!ac) return
    void ac
      .resume()
      .then(() => {
        if (ac.state !== 'running') return
        playBuffer(ac, ev, level)
      })
      .catch(() => {})
  }
  if (!playFile(ev, level, resumeAndPlay)) resumeAndPlay()
}

export const playNotifySound = () => playSound('notify')


export function playSample(ev: SoundEvent, rate = 1) {
  if (soundMode() === 'off') return
  const vol = soundVolume()
  if (vol <= 0) return
  if (hook?.(ev)) return
  const ac = audioCtx()
  const buf = buffers.get(ev)
  if (!ac || !buf) return
  try {
    if (ac.state !== 'running') void ac.resume()
    const node = ac.createBufferSource()
    const gain = ac.createGain()
    node.buffer = buf
    node.playbackRate.value = rate
    gain.gain.value = Math.max(0, Math.min(1, (vol / 100) * GAIN[ev]))
    node.connect(gain)
    gain.connect(ac.destination)
    node.start()
    sharedAudio.hold(playMs(buf, rate))
  } catch {}
}

async function load(force: boolean): Promise<number> {
  if (!hasTauri()) {
    await collectBundled()
    return ready()
  }
  const have = await uiSounds().catch(() => [])
  if (have.length) await collect(have)
  if (!have.length) await collectBundled()
  if (!force && have.length >= Object.keys(GAIN).length) return ready()
  const full = await downloadUiSounds().catch(() => have)
  if (full.length) await collect(full)
  if (!urls.size) await collectBundled()
  return ready()
}

const ready = () => urls.size

export const fetchSounds = () => load(true)

async function ensure(attempt: number) {
  const n = await load(false).catch(() => 0)
  if (n >= Object.keys(GAIN).length || attempt >= 3) return
  setTimeout(() => void ensure(attempt + 1), 20000 * (attempt + 1))
}

const INIT_FLAG = '__epochSoundsInit'

function onGameStart() {
  playSound('launch')
}

function onDown(e: PointerEvent) {
  unlockAudio()
  const t = e.target as HTMLElement | null
  if (!t || typeof t.closest !== 'function') return
  const primary = isPrimaryPress(e)
  if (primary) gestureUntil = 0
  const el = t.closest('button, a[href], .tgl, .nav-item, [role="button"], [data-sound]') as HTMLElement | null
  if (!el) return
  if (!primary) {
    
    
    if (e.cancelable) e.preventDefault()
    return
  }
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return
  if (t.closest('[data-nosound]')) return
  if (!soundEnabled() || !uiClicksEnabled()) return

  if (el.classList.contains('nav-item') && el.classList.contains('active')) return

  const marked = el.getAttribute('data-sound') as SoundEvent | null
  if (marked && marked in GAIN) emit(marked)
  else if (el.classList.contains('tgl') || el.matches('[role="switch"], [role="checkbox"], .seg, .s2-dot, .s2-sw')) emit('toggle')
  else if (el.classList.contains('nav-item') || el.classList.contains('side-collapse') || el.classList.contains('set-tab') || el.classList.contains('tb-back') || el.matches('[role="tab"]')) emit('nav')
  else if (el.classList.contains('ch-tile') || el.classList.contains('s2-wp-tile') || el.classList.contains('lobby-mode') || el.classList.contains('lobby-rec') || el.classList.contains('ht') || el.hasAttribute('data-screen')) emit('open')
  else if (el.classList.contains('danger')) emit('delete')
  else emit('click')
  gestureUntil = performance.now() + GESTURE_MS
}

export function initSounds() {
  
  const w = window as unknown as Record<string, boolean>
  if (w[INIT_FLAG]) return
  w[INIT_FLAG] = true
  void ensure(0)

  window.addEventListener('mc-started', onGameStart)

  
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('keydown', unlockAudio, true)
  window.addEventListener('focus', unlockAudio)

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', unlockAudio, true)
      window.removeEventListener('focus', unlockAudio)
      window.removeEventListener('mc-started', onGameStart)
      w[INIT_FLAG] = false
    })
  }
}
