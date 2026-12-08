import type { ModalId } from '../state/ui'


export const STORE_MODALS: readonly ModalId[] = [
  'nbModal',
  'bsModal',
  'impModal',
  'mvModal',
  'pjModal',
  'setModal',
  'accModal',
  'shotOverlay',
  'mpOverlay',
  'mgModal',
  'wnModal',
]

type Layer = { id: string; z: number }


export function modalToClose(layers: Layer[]): ModalId | null {
  let top: Layer | null = null
  for (const l of layers) if (!top || l.z >= top.z) top = l
  if (!top) return null
  return (STORE_MODALS as readonly string[]).includes(top.id) ? (top.id as ModalId) : null
}


export function openLayers(doc: Document = document): Layer[] {
  return Array.from(doc.querySelectorAll<HTMLElement>('.modal-bg.vis')).map((el) => ({
    id: el.id,
    z: Number.parseInt(getComputedStyle(el).zIndex, 10) || 0,
  }))
}
