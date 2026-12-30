import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../Icon'
import { useT } from '../../i18n'

export type WardrobeSort = 'popular' | 'new'

const OPTIONS: WardrobeSort[] = ['popular', 'new']

export function WardrobeSortSelect({ sort, onSort }: { sort: WardrobeSort; onSort: (s: WardrobeSort) => void }) {
  const t = useT()
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number; width: number } | null>(null)
  useEffect(() => {
    if (!at) return
    const off = (e: Event) => {
      if (!(e.target instanceof Node) || (!menu.current?.contains(e.target) && !btn.current?.contains(e.target))) setAt(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !at) return
      e.preventDefault()
      e.stopPropagation()
      setAt(null)
      btn.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', off)
    document.addEventListener('focusin', off)
    document.addEventListener('scroll', off, true)
    document.addEventListener('keydown', onKey, true)
    const onResize = () => setAt(null)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', off)
      document.removeEventListener('focusin', off)
      document.removeEventListener('scroll', off, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
    }
  }, [at])
  const label = (k: WardrobeSort) => (k === 'popular' ? t('Популярные') : t('Новое'))
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="wd-b wd-sort"
        aria-haspopup="listbox"
        aria-expanded={!!at}
        aria-label={t('Сортировка')}
        data-track="wardrobe_sort"
        data-sound="nav"
        onClick={(e) => {
          if (at) return setAt(null)
          const r = e.currentTarget.getBoundingClientRect()
          const width = Math.min(208, innerWidth - 16)
          const below = innerHeight - r.bottom - 14
          const up = below < 110 && r.top > below
          setAt({ left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), top: up ? r.top - 6 - 90 : r.bottom + 6, width })
        }}
      >
        <span className="wd-label">{label(sort)}</span>
        <Icon id="i-chev-d" />
        <span className="mk-px-ring" aria-hidden="true" />
      </button>
      {at
        ? createPortal(
            <div
              ref={menu}
              className="wd-menu"
              role="listbox"
              aria-label={t('Сортировка')}
              style={{ left: at.left, top: at.top, width: at.width }}
            >
              <div className="wd-options">
                {OPTIONS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="option"
                    tabIndex={k === sort ? 0 : -1}
                    aria-selected={k === sort}
                    className={'wd-opt' + (k === sort ? ' on' : '')}
                    data-track={'wardrobe_sort_' + k}
                    data-sound="nav"
                    onClick={() => {
                      onSort(k)
                      setAt(null)
                    }}
                  >
                    {label(k)}
                  </button>
                ))}
              </div>
              <span className="mk-px-ring" aria-hidden="true" />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

export function WardrobeSearch({
  value,
  onChange,
  label,
  track,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  track: string
}) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="wd-find">
      <Icon id="i-search" />
      <input
        ref={input}
        type="search"
        value={value}
        placeholder={label}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          onChange('')
        }}
      />
      {value ? (
        <button
          type="button"
          className="wd-x"
          aria-label={t('Очистить')}
          data-track={track}
          onClick={() => {
            onChange('')
            input.current?.focus()
          }}
        >
          <Icon id="i-x" />
        </button>
      ) : null}
      <span className="mk-px-ring" aria-hidden="true" />
    </div>
  )
}
