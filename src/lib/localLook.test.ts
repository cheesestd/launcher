import { beforeEach, describe, expect, mock, test } from 'bun:test'

type MsAccount = { id: string; nick: string; kind: string; uuid?: string }
type MsTextures = { skin?: string | null; cape?: string | null; slim?: boolean } | null
type Wardrobe = { active: { skinUrl: string | null; capeUrl: string | null; model: string }; items: unknown[] }

let account: MsAccount | null = null
let textures: MsTextures = null
let wardrobe: Wardrobe | null = null
let wardrobeFails = false
let localCape: { url: string; name?: string } | null = null
let epochLinked = true
const skinUploads: unknown[][] = []
const capeUploads: string[] = []

mock.module('../ipc/commands', () => ({
  mcTextures: async () => textures,
  setLocalSkin: async () => undefined,
}))
mock.module('../ipc/tauri', () => ({ hasTauri: () => true }))
mock.module('../i18n', () => ({ t: (key: string) => key }))
mock.module('./api', () => ({ hasEpochAccount: () => epochLinked }))
mock.module('./gameProfile', () => ({
  loadWardrobe: async () => {
    if (wardrobeFails) throw new Error('wardrobe is unavailable')
    return wardrobe
  },
  uploadCape: async (png: string) => {
    capeUploads.push(png)
    return {}
  },
  uploadTexture: async (...args: unknown[]) => {
    skinUploads.push(args)
    return {}
  },
}))
mock.module('./localCape', () => ({ localCapeOf: () => localCape }))
mock.module('./skinArms', () => ({ loadImg: async () => ({ naturalWidth: 64, naturalHeight: 64 }) }))
mock.module('./textureSource', () => ({ textureSource: async (url: string) => url }))
mock.module('../state/accounts', () => ({ getAccount: () => account }))

const { syncEpochLookFromMicrosoft } = await import('./localLook')

const data = (base64: string) => `data:image/png;base64,${base64}`
const active = (skinUrl: string | null = null) => ({
  active: { skinUrl, capeUrl: null, model: 'classic' },
  items: [],
})

beforeEach(() => {
  account = { id: 'ms-1', nick: 'Player', kind: 'microsoft', uuid: 'uuid-1' }
  textures = { skin: data('U0tJTg=='), cape: data('Q0FQRQ=='), slim: true }
  wardrobe = active()
  wardrobeFails = false
  localCape = null
  epochLinked = true
  skinUploads.length = 0
  capeUploads.length = 0
})

describe('Epoch Yggdrasil look sync for Microsoft accounts', () => {
  test('a fresh Epoch account takes the Microsoft skin and cape', async () => {
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([['skin', 'U0tJTg==', true]])
    expect(capeUploads).toEqual(['Q0FQRQ=='])
  })

  test('a skin chosen in the Epoch account is never overwritten', async () => {
    wardrobe = active('https://api.cheesestd.xyz/v2/users/Player/skin/hash.png')
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([])
    expect(capeUploads).toEqual(['Q0FQRQ=='])
  })

  test('the chosen local cape does not stop the Microsoft skin from syncing', async () => {
    localCape = { url: data('T1ZFUlJJREU=') }
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([['skin', 'U0tJTg==', true]])
    expect(capeUploads).toEqual(['T1ZFUlJJREU='])
  })

  test('nothing is uploaded when the active account is not Microsoft', async () => {
    account = { id: 'ep-1', nick: 'Player', kind: 'epoch' }
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([])
    expect(capeUploads).toEqual([])
  })

  test('an unavailable wardrobe does not risk overwriting an Epoch skin', async () => {
    wardrobeFails = true
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([])
    expect(capeUploads).toEqual(['Q0FQRQ=='])
  })

  test('a Microsoft account without a skin uploads no skin', async () => {
    textures = { skin: null, cape: null, slim: false }
    await syncEpochLookFromMicrosoft()
    expect(skinUploads).toEqual([])
    expect(capeUploads).toEqual([])
  })
})
