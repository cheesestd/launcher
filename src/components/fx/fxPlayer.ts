import { liteOn, onLiteChange } from '../../lib/liteMode'
import { onRenderGate, renderLive } from '../../lib/renderGate'

export const CAP = 8
const TURN = 2600

export interface Slot {
  readonly id: number
  readonly big: boolean
  loop: number
  peak: number
  visible: boolean
  hover: boolean
  playing: boolean
  still: boolean
  start: number
  last: number
  waitSince: number
  render(t: number, now: number): void
}

export interface Candidate {
  id: number
  prio: boolean
  playing: boolean
  done: boolean
  waitSince: number
}

export function choosePlaying(list: readonly Candidate[], cap: number = CAP): Set<number> {
  const rank = (c: Candidate) => (c.prio ? 0 : c.playing && !c.done ? 1 : !c.playing ? 2 : 3)
  const sorted = [...list].sort(
    (a, b) => rank(a) - rank(b) || (rank(a) === 2 ? a.waitSince - b.waitSince : 0) || a.id - b.id,
  )
  return new Set(sorted.slice(0, cap).map((c) => c.id))
}

const slots = new Map<Element, Slot>()
let nextId = 1
let raf = 0
let lastCards = 0
let io: IntersectionObserver | null = null
let wired = false

export const motionOff = () =>
  typeof document !== 'undefined' &&
  (liteOn() ||
    document.documentElement.classList.contains('m-lite') ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

function invalidate() {
  for (const slot of slots.values()) {
    slot.still = false
    slot.playing = false
  }
  wake()
}

function wire() {
  if (wired) return
  wired = true
  onRenderGate(() => (renderLive() ? wake() : rest()))
  onLiteChange(invalidate)
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', invalidate)
}

function rest() {
  const now = performance.now()
  for (const slot of slots.values()) {
    if (!slot.playing && slot.still) continue
    slot.playing = false
    slot.render(slot.peak, now)
    slot.still = true
  }
}

function observer(): IntersectionObserver | null {
  if (io || typeof IntersectionObserver === 'undefined') return io
  io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const slot = slots.get(entry.target)
        if (!slot) continue
        slot.visible = entry.isIntersecting
        if (!slot.visible) slot.playing = false
      }
      wake()
    },
    { rootMargin: '40px' },
  )
  return io
}

export function wake() {
  if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(tick)
}

function tick(now: number) {
  raf = 0
  if (!renderLive()) return
  const visible = [...slots.values()].filter((slot) => slot.visible)
  if (motionOff()) {
    for (const slot of visible) {
      if (!slot.still) {
        slot.playing = false
        slot.render(slot.peak, now)
        slot.still = true
      }
    }
    return
  }
  const turn = (slot: Slot) => Math.max(TURN, slot.loop)
  const playing = choosePlaying(
    visible.map((slot) => ({
      id: slot.id,
      prio: slot.big || slot.hover,
      playing: slot.playing,
      done: slot.playing && now - slot.start >= turn(slot),
      waitSince: slot.waitSince,
    })),
  )
  const cardFrame = now - lastCards >= 48
  if (cardFrame) lastCards = now
  let any = false
  for (const slot of visible) {
    const want = playing.has(slot.id)
    if (want && !slot.playing) {
      slot.playing = true
      slot.start = slot.hover || slot.big ? now : now - ((slot.id * 431) % (slot.loop || 2400))
      slot.last = 0
    } else if (!want && slot.playing) {
      slot.playing = false
      slot.waitSince = now
      slot.still = false
    }
    if (!want) {
      if (!slot.still) {
        slot.render(slot.peak, now)
        slot.still = true
      }
      continue
    }
    any = true
    if (slot.big || cardFrame) {
      slot.last = now
      const elapsed = now - slot.start
      slot.render(slot.loop ? elapsed % slot.loop : elapsed, now)
      slot.still = false
    }
  }
  if (any) raf = requestAnimationFrame(tick)
}

export function addSlot(el: Element, big: boolean, loop: number, peak: number, render: Slot['render']): Slot {
  wire()
  const slot: Slot = {
    id: nextId++,
    big,
    loop,
    peak,
    visible: !observer(),
    hover: false,
    playing: false,
    still: false,
    start: 0,
    last: 0,
    waitSince: 0,
    render,
  }
  slots.set(el, slot)
  slot.render(peak, performance.now())
  slot.still = true
  observer()?.observe(el)
  wake()
  return slot
}

export function removeSlot(el: Element) {
  slots.delete(el)
  io?.unobserve(el)
}

export function hoverSlot(slot: Slot, on: boolean) {
  slot.hover = on
  if (on) slot.playing = false
  wake()
}

export function refreshSlot(slot: Slot) {
  slot.still = false
  if (!slot.playing) {
    slot.render(slot.peak, performance.now())
    slot.still = true
  }
  wake()
}

export const playingCount = () => [...slots.values()].filter((slot) => slot.playing).length
