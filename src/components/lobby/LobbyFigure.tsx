import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useHasEpoch } from '../../state/auth'
import { getAccount, useAccounts } from '../../state/accounts'
import { setScreen } from '../../state/ui'
import { MAX_WAIT_MS, lobby3dAllowed, mark3dLoaded, preloadQuietMs } from '../../lib/lazy3d'
import { whenIdle } from '../../lib/idle'
import { STILL_LOOK_EVENT, readLobbyStill, stageGeom, stillPlacement, type LobbyStill, type StillPlace } from '../../lib/lobbyStill'
import { hostEl, keep, notify, subscribe } from './lobbyKeep'
import { noted } from '../../lib/noted'
import { loadMine3d } from '../../lib/mine3d'




const HANDOFF_MS = 320

export function LobbyFigure() {
  const signedIn = useHasEpoch()
  
  const activeId = useAccounts((s) => s.active)
  const nick = (getAccount() || { nick: '' }).nick || 'MHF_Steve'
  const allowed = lobby3dAllowed()
  
  const [live, setLive] = useState(() => keep.shown)
  const [still, setStill] = useState<(LobbyStill & { url: string }) | null>(null)
  
  const [place, setPlace] = useState<StillPlace | null | undefined>(undefined)
  const [leaving, setLeaving] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLSpanElement>(null)
  
  const [round, setRound] = useState(0)
  const liveRef = useRef(live)
  liveRef.current = live
  
  const handoffTimer = useRef(0)
  useEffect(
    () =>
      subscribe(() => {
        if (keep.shown) return
        window.clearTimeout(handoffTimer.current)
        setLeaving(false)
        if (!liveRef.current) return
        setLive(false)
        setRound((n) => n + 1)
      }),
    [],
  )

  
  useLayoutEffect(() => {
    const el = slot.current
    if (!el) return
    el.appendChild(hostEl())
    keep.slot = el
    notify()
    return () => {
      if (keep.slot !== el) return
      keep.slot = null
      keep.host?.remove()
      notify()
    }
  }, [])

  
  
  useEffect(() => {
    if (!allowed || keep.shown) return
    const preload = () => {
      loadMine3d().catch(noted('lobby-preload'))
      import('./LobbyCharacter').then((m) => m.prefetchLobbyLook(nick, signedIn), noted('lobby-preload'))
    }
    const quiet = preloadQuietMs()
    if (quiet !== null) return whenIdle(preload, quiet, MAX_WAIT_MS)
    const raf = requestAnimationFrame(preload)
    return () => cancelAnimationFrame(raf)
  }, [allowed, nick, signedIn])

  
  useEffect(() => {
    if (!allowed || keep.shown) return
    let alive = true
    let url = ''
    void readLobbyStill().then((s) => {
      if (!alive) return
      if (!s) return setStill(null)
      url = URL.createObjectURL(s.blob)
      setStill({ ...s, url })
    })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [nick, activeId, allowed, round])

  
  
  
  useEffect(() => {
    const drop = () => {
      if (!liveRef.current) setStill(null)
    }
    window.addEventListener(STILL_LOOK_EVENT, drop)
    return () => window.removeEventListener(STILL_LOOK_EVENT, drop)
  }, [])

  
  
  useLayoutEffect(() => {
    const el = box.current
    if (!still || !el) return setPlace(undefined)
    const measure = () => setPlace(stillPlacement(still, stageGeom(el)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [still])

  
  useEffect(() => {
    const handoff = () => {
      mark3dLoaded()
      setLeaving(true)
      window.clearTimeout(handoffTimer.current)
      handoffTimer.current = window.setTimeout(() => setLive(true), HANDOFF_MS)
    }
    keep.onShown = handoff
    return () => {
      if (keep.onShown === handoff) keep.onShown = null
      window.clearTimeout(handoffTimer.current)
    }
  }, [])

  const goSkins = () => setScreen('skins')
  const stillOn = !!still && !!place

  return (
    <>
      {}
      {!live && still ? (
        <div ref={box} className={'lobby-char lobby-char-still shown' + (leaving ? ' leaving' : '')} onClick={goSkins}>
          {stillOn ? (
            <img src={still!.url} alt="" draggable={false} style={{ left: place!.left, top: place!.top, width: place!.width, height: place!.height }} />
          ) : null}
        </div>
      ) : null}
      {}
      <span ref={slot} style={{ display: 'contents' }} />
    </>
  )
}
