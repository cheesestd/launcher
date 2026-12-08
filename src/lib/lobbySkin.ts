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
  const skin = nickSkinUrl(nick)
  
  
  const slim = await answerOr(
    detectSlimFromUrl(skin).catch(() => false),
    SLIM_DETECT_WAIT_MS,
    () => false,
    wait,
  )
  return { skin, slim, cape: null }
}

export async function loadLookSkin(nick: string, signedIn: boolean): Promise<LookSkin> {
  if (!signedIn || skinSource() === 'mojang') return nickLookSkin(nick)
  
  const applied = lookHint(lookOwner())?.texture
  const wardrobe = applied ? null : await loadWardrobe().catch(() => null)
  const active = applied ?? wardrobe?.active
  
  
  const fresh = (u: string) => (textureVersion && !/^(data|blob):/i.test(u) ? u + (u.includes('?') ? '&' : '?') + 'v=' + textureVersion : u)
  const cape = active?.capeUrl ? fresh(active.capeUrl) : null
  
  if (active && !active.skinUrl) {
    noteBareSkin(true)
    return { skin: MANNEQUIN_URL, slim: false, cape }
  }
  if (active?.skinUrl) noteBareSkin(false)
  if (active?.skinUrl) return { skin: fresh(active.skinUrl), slim: active.model === 'slim', cape }
  return { ...(await nickLookSkin(nick)), cape }
}
