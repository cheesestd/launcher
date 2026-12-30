import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Icon } from './Icon'
import { cropScreenshot, type ScreenshotFile } from '../ipc/commands'
import { toImageRect, type CropBox } from '../lib/shotCrop'
import { showToast } from '../state/ui'
import { t, tx, useT } from '../i18n'

export function ShotCrop({
  profile,
  shot,
  src,
  onClose,
  onSaved,
}: {
  profile: string
  shot: ScreenshotFile
  src: string
  onClose: () => void
  onSaved: () => void
}) {
  useT()
  const img = useRef<HTMLImageElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const [box, setBox] = useState<CropBox | null>(null)
  const [busy, setBusy] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = root.current
    const prev = document.activeElement as HTMLElement | null
    el?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      prev?.focus?.({ preventScroll: true })
    }
  }, [])

  const point = (e: ReactPointerEvent) => {
    const r = img.current?.getBoundingClientRect()
    if (!r) return { x: 0, y: 0 }
    return {
      x: Math.max(0, Math.min(r.width, e.clientX - r.left)),
      y: Math.max(0, Math.min(r.height, e.clientY - r.top)),
    }
  }

  const save = async () => {
    const el = img.current
    if (!box || !el) return
    const rect = toImageRect(
      box,
      el.clientWidth,
      el.clientHeight,
      el.naturalWidth || shot.width,
      el.naturalHeight || shot.height,
    )
    setBusy(true)
    try {
      await cropScreenshot(profile, shot.name, rect)
      showToast(t('Обрезка сохранена рядом с оригиналом'), 'ok')
      onSaved()
      closeRef.current()
    } catch (e) {
      showToast(tx(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const norm = box
    ? {
        left: Math.min(box.x, box.x + box.w),
        top: Math.min(box.y, box.y + box.h),
        width: Math.abs(box.w),
        height: Math.abs(box.h),
      }
    : null

  return (
    <div
      className="v8-ov center"
      style={{ zIndex: 965 }}
      role="dialog"
      aria-modal="true"
      aria-label={t('Обрезать скриншот')}
      ref={root}
      tabIndex={-1}
    >
      <div className="v8-dlg" style={{ ['--dlg-w' as string]: '760px' } as CSSProperties}>
        <span className="mk-px-ring" />
        <button className="v8-dlg-x" aria-label={t('Закрыть')} data-sound="nav" onClick={onClose}>
          <Icon id="i-x" />
        </button>
        <div className="v8-dlg-in">
          <h3>{t('Обрезать скриншот')}</h3>
          <div className="shot-crop">
            <div
              className="shot-crop-stage"
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return
                e.preventDefault()
                try {
                  e.currentTarget.setPointerCapture(e.pointerId)
                } catch {}
                const p = point(e)
                start.current = p
                setBox({ x: p.x, y: p.y, w: 0, h: 0 })
              }}
              onPointerMove={(e) => {
                if (!start.current) return
                const p = point(e)
                setBox({ x: start.current.x, y: start.current.y, w: p.x - start.current.x, h: p.y - start.current.y })
              }}
              onPointerUp={() => {
                start.current = null
              }}
              onPointerCancel={() => {
                start.current = null
              }}
            >
              <img ref={img} src={src} alt={shot.name} draggable={false} />
              {norm ? (
                <span
                  className="shot-crop-box"
                  style={{ left: norm.left, top: norm.top, width: norm.width, height: norm.height }}
                />
              ) : null}
            </div>
            <div className="shot-crop-actions">
              <button type="button" className="btn md secondary" onClick={onClose}>
                {t('Отмена')}
              </button>
              <button
                type="button"
                className="btn md primary"
                disabled={busy || !norm || norm.width < 8 || norm.height < 8}
                onClick={() => void save()}
              >
                {t('Сохранить копию')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
