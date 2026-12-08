import { create } from 'zustand'


export const MANNEQUIN_URL = '/skins/mannequin.png'


export const useBareSkin = create<{ bare: boolean | null }>(() => ({ bare: null }))

export function noteBareSkin(bare: boolean) {
  if (useBareSkin.getState().bare !== bare) useBareSkin.setState({ bare })
}
