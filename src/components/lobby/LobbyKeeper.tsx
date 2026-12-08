import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useIdle3d } from '../../lib/lazy3d'
import { useGame } from '../../state/game'
import { useUi } from '../../state/ui'
import { Guard } from '../Guard'
import { hostEl, inLobby, keep, markHidden, markShown, notify, subscribe } from './lobbyKeep'

const LobbyCharacter = lazy(() => import('./LobbyCharacter').then((m) => ({ default: m.LobbyCharacter })))


const PARK_MS = 10 * 60_000


export function LobbyKeeper() {
  const lobbyMounted = useSyncExternalStore(subscribe, inLobby, () => false)
  const logged = useUi((s) => s.logged)
  const here = lobbyMounted && logged
  
  
  const want3d = useIdle3d(true)
  const playing = useGame((s) => s.list.length > 0)
  const [kept, setKept] = useState(false)
  
  const [released, setReleased] = useState(false)
  
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!here) setFailed(false)
  }, [here])
  useEffect(() => {
    if (!want3d || failed || kept) return
    if (here) {
      setReleased(false)
      setKept(true)
    } else if (!released && !playing) setKept(true)
  }, [want3d, here, failed, kept, released, playing])
  useEffect(() => {
    if (!kept || here) return
    const drop = () => {
      setReleased(true)
      setKept(false)
    }
    if (playing) return drop()
    const t = window.setTimeout(drop, PARK_MS)
    return () => window.clearTimeout(t)
  }, [kept, here, playing])
  const live = kept && want3d
  
  useEffect(() => {
    if (live || !keep.shown) return
    keep.shown = false
    notify()
  }, [live])
  const crashed = () => {
    
    if (here) setFailed(true)
    setReleased(true)
    setKept(false)
    setAttempt((n) => n + 1)
  }
  if (!live) return null
  return createPortal(
    <Guard key={attempt} what="Персонаж лобби" silent onError={crashed}>
      <Suspense fallback={null}>
        <LobbyCharacter on={here} onShown={markShown} onHidden={markHidden} />
      </Suspense>
    </Guard>,
    hostEl(),
  )
}
