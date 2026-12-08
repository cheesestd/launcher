import { api } from './api'


export interface EventClock {
  now: string
  shifted: boolean
}


export const SHIFT_KEY = 'm-event-clock'

export const loadEventClock = () => api<EventClock>('/launcher/event-clock')

export const setEventClock = (at: string | null) =>
  api<EventClock>('/launcher/event-clock', { method: 'PUT', body: JSON.stringify({ at }) })

export const resetEventProgress = () => api<unknown>('/launcher/event-clock/reset', { method: 'POST' })

export function shiftOn(): boolean {
  try {
    return localStorage.getItem(SHIFT_KEY) === '1'
  } catch {
    return false
  }
}

export function markShift(on: boolean) {
  try {
    if (on) localStorage.setItem(SHIFT_KEY, '1')
    else localStorage.removeItem(SHIFT_KEY)
  } catch {
    
  }
}
