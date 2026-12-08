





const BUSY_TASK_MS = 120

let started = false
let lastBusy = typeof performance !== 'undefined' ? performance.now() : 0
let touched = false
const touchWaiters: Array<() => void> = []

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function start() {
  if (started || typeof window === 'undefined') return
  started = true
  const touch = () => {
    lastBusy = now()
    if (touched) return
    touched = true
    touchWaiters.splice(0).forEach((f) => f())
  }
  
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, touch, { passive: true, capture: true })
  
  const presence = () => {
    window.removeEventListener('pointermove', presence, true)
    if (touched) return
    touched = true
    touchWaiters.splice(0).forEach((f) => f())
  }
  window.addEventListener('pointermove', presence, { passive: true, capture: true })
  try {
    
    
    
    new PerformanceObserver((list) => {
      if (list.getEntries().some((e) => e.duration >= BUSY_TASK_MS)) lastBusy = now()
    }).observe({ entryTypes: ['longtask'] })
  } catch (e) {
    
    console.warn('[idle] long tasks are not observable here', e)
  }
}


export function interacted(): boolean {
  start()
  return touched
}


export function afterFirstInteraction(): Promise<void> {
  start()
  if (touched) return Promise.resolve()
  return new Promise((res) => touchWaiters.push(res))
}


export function whenIdle(cb: () => void, quietMs = 600, maxWaitMs = 8000): () => void {
  start()
  const since = now()
  let stopped = false
  let timer = 0
  const ric = (window as unknown as { requestIdleCallback?: (f: (d: { timeRemaining(): number; didTimeout: boolean }) => void, o?: { timeout: number }) => number })
    .requestIdleCallback
  const tick = () => {
    if (stopped) return
    if (document.hidden) {
      timer = window.setTimeout(tick, 2000)
      return
    }
    const wait = quietMs - (now() - lastBusy)
    if (wait > 0 && now() - since < maxWaitMs) {
      timer = window.setTimeout(tick, wait + 20)
      return
    }
    if (!ric) {
      timer = window.setTimeout(() => !stopped && cb(), 0)
      return
    }
    ric(
      (d) => {
        if (stopped) return
        if (keepWaiting(d.didTimeout, d.timeRemaining(), now() - since, maxWaitMs)) {
          timer = window.setTimeout(tick, 250)
          return
        }
        cb()
      },
      { timeout: 3000 },
    )
  }
  timer = window.setTimeout(tick, 0)
  return () => {
    stopped = true
    window.clearTimeout(timer)
  }
}


const FREE_FRAME_MS = 8


export function keepWaiting(didTimeout: boolean, remainingMs: number, waitedMs: number, maxWaitMs: number): boolean {
  return !didTimeout && remainingMs < FREE_FRAME_MS && waitedMs < maxWaitMs
}


export const idle = (quietMs = 600, maxWaitMs = 8000) => new Promise<void>((res) => void whenIdle(res, quietMs, maxWaitMs))


export function _resetIdle() {
  lastBusy = now()
  touched = false
  touchWaiters.length = 0
}
