import { nickSkinUrl } from './characterStage'
import { loadWardrobe, skinSource, textureVersion } from './gameProfile'
import { lookHint } from './lookHint'
import { getAccount, lookOwner } from '../state/accounts'
import { useGameNick } from '../state/gameNick'
import { detectSlimFromUrl } from './skinArms'
import { answerOr, type Wait } from './lobbyLook'
import { MANNEQUIN_URL, noteBareSkin } from '../state/bareSkin'
import { mcTextures } from '../ipc/commands'


export interface LookSkin {
  skin: string
  slim: boolean
  cape: string | null
  /** The arm type is already known and must not be re-read from the picture. */
  slimKnown?: boolean
}


export const SLIM_DETECT_WAIT_MS = 2500
/** How long the lobby waits for the wardrobe before falling back to the skin by nick. */
const WARDROBE_WAIT_MS = 2500

const fromProfile = (): LookSkin | null => {
  const p = useGameNick.getState()
  if (!p.skinReady) return null
  return fromActive({ skinUrl: p.skinUrl, capeUrl: p.capeUrl, model: p.model || 'classic' })
}

const freshUrl = (u: string) =>
  textureVersion && !/^(data|blob):/i.test(u) ? u + (u.includes('?') ? '&' : '?') + 'v=' + textureVersion : u

const fromActive = (
  active: { skinUrl: string | null; capeUrl: string | null; model: string } | null | undefined,
): LookSkin | null => {
  if (!active) return null
  const cape = active.capeUrl ? freshUrl(active.capeUrl) : null
  if (!active.skinUrl) {
    noteBareSkin(true)
    return { skin: MANNEQUIN_URL, slim: false, cape, slimKnown: true }
  }
  noteBareSkin(false)
  return { skin: freshUrl(active.skinUrl), slim: active.model === 'slim', cape, slimKnown: true }
}

export async function nickLookSkin(nick: string, wait?: Wait): Promise<LookSkin> {
  const base = nickSkinUrl(nick)
  const skin = textureVersion ? base + (base.includes('?') ? '&' : '?') + 'v=' + textureVersion : base
  
  
  const slim = await answerOr(
    detectSlimFromUrl(skin).catch(() => false),
    SLIM_DETECT_WAIT_MS,
    () => false,
    wait,
  )
  return { skin, slim, cape: null }
}

/** Current licensed skin from Mojang (mc-heads may serve a stale cached texture). */
async function liveMojangSkin(nick: string): Promise<LookSkin | null> {
  const account = getAccount()
  if (!account || account.kind !== 'microsoft') return null
  const tex = await mcTextures(account.uuid || nick).catch(() => null)
  if (!tex?.skin) return null
  noteBareSkin(false)
  return {
    skin: freshUrl(tex.skin),
    slim: !!tex.slim,
    cape: tex.cape ? freshUrl(tex.cape) : null,
    slimKnown: true,
  }
}

export async function loadLookSkin(nick: string, signedIn: boolean): Promise<LookSkin> {
  const applied = fromActive(lookHint(lookOwner())?.texture)
  if (applied) return applied
  if (!signedIn || skinSource() === 'mojang') {
    const live = await liveMojangSkin(nick)
    if (live) return live
    return nickLookSkin(nick)
  }
  const known = fromProfile()
  if (known) return known
  const wardrobe = await answerOr(loadWardrobe().catch(() => null), WARDROBE_WAIT_MS, () => null)
  const active = fromActive(wardrobe?.active)
  if (active) return active
  return fromProfile() || { skin: MANNEQUIN_URL, slim: false, cape: null, slimKnown: true }
}

/**
 * The lobby look without waiting for arm detection or a stalled wardrobe:
 * the picture URL is returned at once, and the model arms are refined after.
 */
export async function loadLookSkinFast(nick: string, signedIn: boolean): Promise<LookSkin> {
  const applied = fromActive(lookHint(lookOwner())?.texture)
  if (applied) return applied
  if (!signedIn || skinSource() === 'mojang') {
    const live = await liveMojangSkin(nick)
    if (live) return live
    return { skin: freshUrl(nickSkinUrl(nick)), slim: false, cape: null, slimKnown: false }
  }
  const known = fromProfile()
  if (known) return known
  const wardrobe = await answerOr(loadWardrobe().catch(() => null), WARDROBE_WAIT_MS, () => null)
  const active = fromActive(wardrobe?.active)
  if (active) return active
  return fromProfile() || { skin: MANNEQUIN_URL, slim: false, cape: null, slimKnown: true }
}
