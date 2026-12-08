import { Suspense, lazy, useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { useEverTrue } from './everTrue'
import { whenIdle } from './idle'

type Loader = () => Promise<{ default: ComponentType }>


const missing = (e: unknown): { default: ComponentType } => {
  console.warn('[lateMount] chunk was not loaded', e)
  return { default: () => null }
}


export function lazyHost(load: Loader, wanted: () => boolean): ComponentType {
  const Inner = lazy(() => load().catch(missing))
  function Host() {
    const need = useEverTrue(wanted())
    if (!need) return null
    return (
      <Suspense fallback={null}>
        <Inner />
      </Suspense>
    )
  }
  return Host
}


export function lateMount(load: Loader, quietMs = 800): ComponentType {
  const Inner = lazy(() => load().catch(missing))
  function Late() {
    const [on, setOn] = useState(false)
    useEffect(() => whenIdle(() => setOn(true), quietMs), [])
    if (!on) return null
    return (
      <Suspense fallback={null}>
        <Inner />
      </Suspense>
    )
  }
  return Late
}


export function lazyHostWith<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  wanted: (props: P) => boolean,
): ComponentType<P> {
  const Inner = lazy(() => load().catch((e) => ({ default: missing(e).default as ComponentType<P> })))
  function Host(props: P) {
    const need = useEverTrue(wanted(props))
    if (!need) return null
    return (
      <Suspense fallback={null}>
        <Inner {...props} />
      </Suspense>
    )
  }
  return Host
}
