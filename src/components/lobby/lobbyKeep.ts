
export const keep = {
  host: null as HTMLDivElement | null,
  slot: null as HTMLElement | null,
  shown: false,
  onShown: null as (() => void) | null,
  subs: new Set<() => void>(),
}

export const notify = () => keep.subs.forEach((f) => f())

export const subscribe = (f: () => void) => {
  keep.subs.add(f)
  return () => void keep.subs.delete(f)
}

export const inLobby = () => !!keep.slot

export const hostEl = () => {
  if (!keep.host) {
    keep.host = document.createElement('div')
    
    keep.host.style.display = 'contents'
  }
  return keep.host
}


export const markShown = () => {
  keep.shown = true
  keep.onShown?.()
}


export const markHidden = () => {
  if (!keep.shown) return
  keep.shown = false
  notify()
}
