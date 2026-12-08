import { useEffect, useRef, useState } from 'react'



const EXIT_MS = 130

export interface Popover<T extends HTMLElement> {
  open: boolean
  closing: boolean
  mounted: boolean
  ref: React.RefObject<T | null>
  
  
  panelRef: React.RefObject<HTMLElement | null>
  toggle: () => void
  close: () => void
}



export function usePopover<T extends HTMLElement>(): Popover<T> {
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const ref = useRef<T>(null)
  const panelRef = useRef<HTMLElement>(null)
  const exit = useRef<ReturnType<typeof setTimeout>>(undefined)

  const close = () => {
    if (!open) return
    setOpen(false)
    setClosing(true)
    clearTimeout(exit.current)
    exit.current = setTimeout(() => setClosing(false), EXIT_MS)
  }

  const toggle = () => {
    if (open) {
      close()
      return
    }
    clearTimeout(exit.current)
    setClosing(false)
    setOpen(true)
  }

  useEffect(() => () => clearTimeout(exit.current), [])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node
      if (ref.current && ref.current.contains(target)) return
      if (panelRef.current && panelRef.current.contains(target)) return
      if (ref.current) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return { open, closing, mounted: open || closing, ref, panelRef, toggle, close }
}
