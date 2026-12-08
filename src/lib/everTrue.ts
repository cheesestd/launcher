import { useRef } from 'react'


export function useEverTrue(value: boolean): boolean {
  const seen = useRef(false)
  if (value) seen.current = true
  return seen.current
}
