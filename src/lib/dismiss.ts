import type { MouseEvent } from 'react'


const STARTED = 'backdropDown'


export function rowClickOpens(e: Pick<MouseEvent, 'target' | 'currentTarget'>): boolean {
  const row = e.currentTarget as Node
  const target = e.target as Element
  return row.contains(target) && !target.closest('button')
}

export function backdropClose(close: () => void) {
  return {
    onPointerDown: (e: MouseEvent) => {
      ;(e.currentTarget as HTMLElement).dataset[STARTED] = e.target === e.currentTarget ? '1' : ''
    },
    onClick: (e: MouseEvent) => {
      const el = e.currentTarget as HTMLElement
      const started = el.dataset[STARTED] === '1'
      delete el.dataset[STARTED]
      if (started && e.target === e.currentTarget) close()
    },
  }
}
