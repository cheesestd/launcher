import { nickSkinUrl } from './characterStage'
import { loadWardrobe, skinSource, textureVersion } from './gameProfile'
import { lookHint } from './lookHint'
import { lookOwner } from '../state/accounts'
import { detectSlimFromUrl } from './skinArms'
import { answerOr, type Wait } from './lobbyLook'
import { MANNEQUIN_URL, noteBareSkin } from '../state/bareSkin'


export interface LookSkin {
  skin: string
  slim: boolean
  cape: string | null
}


export const SLIM_DETECT_WAIT_MS = 2500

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

export async function loadLookSkin(nick: string, signedIn: boolean): Promise<LookSkin> {
  const fresh = (u: string) => (textureVersion && !/^(data|blob):/i.test(u) ? u + (u.includes('?') ? '&' : '?') + 'v=' + textureVersion : u)
  const fromActive = (active: { skinUrl: string | null; capeUrl: string | null; model: string } | null | undefined): LookSkin | null => {
    if (!active) return null
    const cape = active.capeUrl ? fresh(active.capeUrl) : null
    if (!active.skinUrl) {
      noteBareSkin(true)
      return { skin: MANNEQUIN_URL, slim: false, cape }
    }
    noteBareSkin(false)
    return { skin: fresh(active.skinUrl), slim: active.model === 'slim', cape }
  }

  const applied = lookHint(lookOwner())?.texture
  if (applied) {
    const hit = fromActive(applied)
    if (hit) return hit
  }
  if (!signedIn || skinSource() === 'mojang') return nickLookSkin(nick)
  
  const wardrobe = await loadWardrobe().catch(() => null)
  const active = fromActive(wardrobe?.active)
  if (active) return active
  return nickLookSkin(nick)
}
