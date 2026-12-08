

import { create } from 'zustand'
import type { PictureRef } from '../ipc/commands'

interface LightboxState {
  src: string
  ref: PictureRef
  open: (src: string, ref?: PictureRef) => void
  close: () => void
}

export const useLightbox = create<LightboxState>((set) => ({
  src: '',
  ref: {},
  open: (src, ref) => set({ src, ref: ref || { url: src } }),
  close: () => set({ src: '', ref: {} }),
}))

export const openImage = (src: string, ref?: PictureRef) => useLightbox.getState().open(src, ref)
