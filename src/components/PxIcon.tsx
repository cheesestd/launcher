import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { pxRects, pxSize, PX_NAMES } from './pxArt'
import { fit, volFor, type Vol } from './px3d/px3d'

/**
 * Пиксельный значок. Рисунки — в `pxArt.ts`; здесь только отрисовка.
 *
 *   <PxIcon name="clock" />            — встроенный svg (12×12 клеток)
 *   <Icon id="i-clock" />              — то же через общий спрайт
 *
 * `crispEdges` не даёт браузеру сглаживать стыки клеток. Цвет «c» берётся из
 * `color` родителя — крестик в красной кнопке красный, галочка в зелёной зелёная.
 */
export function PxIcon({
  name,
  size,
  className = 'px-icon',
  style,
  title,
}: {
  name: string
  size?: number
  className?: string
  style?: CSSProperties
  title?: string
}) {
  // Есть объёмный рисунок (как на сайте) — он, если коробка даёт клетку от 2; иначе плоский.
  const vol = !title ? volFor('i-' + name) : null
  if (vol) {
    return (
      <VolIcon
        id={'i-' + name}
        vol={vol}
        className={className}
        style={size ? { width: size, height: size, ...style } : style}
      />
    )
  }
  const { w, h } = pxSize(name)
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox={'0 0 ' + w + ' ' + h}
      shapeRendering="crispEdges"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <PxBody name={name} />
    </svg>
  )
}

function VolIcon({ id, vol, className, style }: { id: string; vol: Vol; className: string; style?: CSSProperties }) {
  const ref = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (r && r.width >= 1 && r.height >= 1) setBox([Math.round(r.width), Math.round(r.height)])
  }, [])
  const at = box ? fit(vol, box[0], box[1]) : null
  if (!box || !at || at.cell < 2) {
    return (
      <svg ref={ref} className={className} style={style}>
        <use href={'#' + id} />
      </svg>
    )
  }
  return (
    <svg
      ref={ref}
      className={className + ' vol'}
      style={style}
      viewBox={`0 0 ${box[0]} ${box[1]}`}
      shapeRendering="crispEdges"
      overflow="visible"
    >
      <g stroke="none" transform={`translate(${at.ox} ${at.oy}) scale(${at.cell})`}>
        {vol.paths.map((p) => (
          <path key={p.fill} fill={p.fill} d={p.d} />
        ))}
      </g>
    </svg>
  )
}

function PxBody({ name }: { name: string }) {
  return (
    <g stroke="none">
      {pxRects(name).map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} fillOpacity={r.op} />
      ))}
    </g>
  )
}

/**
 * Символы для спрайта: `#i-<имя>` на каждый рисунок. Общий `Icon` ссылается на
 * них через <use>, поэтому все старые места `Icon id="i-…"` стали плоскими
 * пиксельными без правки разметки.
 */
export function PxSymbols() {
  return (
    <>
      {PX_NAMES.map((n) => {
        const { w, h } = pxSize(n)
        return (
          <symbol key={n} id={'i-' + n} viewBox={'0 0 ' + w + ' ' + h} shapeRendering="crispEdges">
            <PxBody name={n} />
          </symbol>
        )
      })}
    </>
  )
}
