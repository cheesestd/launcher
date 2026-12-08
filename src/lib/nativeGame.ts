export const NATIVE_GAME_VERSION = 'native'
export const NATIVE_LOADER = 'custom'

export const NATIVE_NEEDS_EPOCH = 'Эта игра запускается только с аккаунтом Epoch: войди в Epoch и нажми «Играть» ещё раз'

type Build = { version?: string | null; loader?: string | null }


export const isNativeGame = (p: Build | null | undefined): boolean =>
  !!p && p.version === NATIVE_GAME_VERSION && p.loader === NATIVE_LOADER
