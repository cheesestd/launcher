


export type UnloadHold = 'install' | 'call' | 'launch' | null
type HoldSource = { check: () => UnloadHold; subscribe: (cb: () => void) => () => void }
const sources: HoldSource[] = []

export function registerUnloadHold(check: () => UnloadHold, subscribe: (cb: () => void) => () => void) {
  sources.push({ check, subscribe })
}

export function currentHold(): UnloadHold {
  for (const s of sources) {
    const h = s.check()
    if (h) return h
  }
  return null
}


export function watchHolds(cb: () => void): () => void {
  const offs = sources.map((s) => s.subscribe(cb))
  return () => offs.forEach((off) => off())
}
