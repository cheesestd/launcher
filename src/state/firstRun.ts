import { create } from 'zustand'
import { readPref, writePref } from '../lib/prefs'
import { isGameAccountKind, useAccounts } from './accounts'

const KEY = 'm-first-run'
const DONE = '1'
const GAME_STEP = 'game'

export const useFirstRun = create<{ open: boolean }>(() => ({ open: false }))

export const firstRunDone = (): boolean => readPref(KEY, '') === DONE

export const gameStepPending = (): boolean => readPref(KEY, '') === GAME_STEP

export const hasGameAccount = (): boolean => useAccounts.getState().list.some((a) => isGameAccountKind(a.kind))





export function gameStepDue(o: { returning: boolean; state: string; hasGame: boolean }): boolean {
  if (o.hasGame) return false
  if (o.state === GAME_STEP) return true
  return !o.returning && o.state !== DONE
}

export function startGameStep() {
  writePref(KEY, GAME_STEP)
  useFirstRun.setState({ open: true })
}

export function finishFirstRun() {
  writePref(KEY, DONE)
  useFirstRun.setState({ open: false })
}

export const firstRunState = (): string => readPref(KEY, '')
