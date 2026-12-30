export interface CropBox {
  x: number
  y: number
  w: number
  h: number
}

export function toImageRect(box: CropBox, shownW: number, shownH: number, realW: number, realH: number) {
  const sx = realW / Math.max(1, shownW)
  const sy = realH / Math.max(1, shownH)
  const x = Math.max(0, Math.round(Math.min(box.x, box.x + box.w) * sx))
  const y = Math.max(0, Math.round(Math.min(box.y, box.y + box.h) * sy))
  const width = Math.min(realW - x, Math.round(Math.abs(box.w) * sx))
  const height = Math.min(realH - y, Math.round(Math.abs(box.h) * sy))
  return { x, y, width, height }
}
