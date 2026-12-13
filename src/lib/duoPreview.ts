                                                                                                                  
                                                                              
import type { SkinAnimation, SkinViewEngine } from '../vendor/mine3d'
import type { AnimationClip } from './cosmeticAnimation'
import { CosmeticEmote } from './cosmeticEmote'
import { duoClipName, duoScene } from './duoScenes'
import { DUO_PARTNER_NICK, duoStage, soloSequence, type DuoStage } from './duoStage'
import type { EmoteSequence } from './emoteSequence'
import { nickSkinUrl } from './characterStage'
import { textureSource } from './textureSource'

export interface DuoPair {
  sequence: EmoteSequence
  playing: CosmeticEmote
                                                                              
  partner: CosmeticEmote | null
  stage: () => DuoStage
}

                                                                                                                       
export function duoPair(code: string | null | undefined, clips: Record<string, AnimationClip>, chosen: AnimationClip | null): DuoPair | null {
  const scene = duoScene(code)
  if (!scene) return null
  const sequence = soloSequence(clips[duoClipName(scene, 'a')] ?? chosen)
  if (!sequence) return null
  const other = soloSequence(clips[duoClipName(scene, 'b')] ?? null)
  const playing = new CosmeticEmote(sequence, undefined, 'mod')
  return {
    sequence,
    playing,
    partner: other ? new CosmeticEmote(other, undefined, 'mod') : null,
    stage: () => duoStage(scene, sequence.main.length > 0 ? playing.progress % sequence.main.length : 0),
  }
}

                                                                            
export async function showPartner(engine: SkinViewEngine, pair: DuoPair, alive: () => boolean): Promise<void> {
  if (!pair.partner || typeof engine.setPartner !== 'function') return
  const skin = await textureSource(nickSkinUrl(DUO_PARTNER_NICK))
  if (!alive()) return
  await engine.setPartner({
    skin,
    slim: false,
    animation: pair.partner as unknown as SkinAnimation,
    stage: () => {
      const at = pair.stage()
      return { main: at.a, partner: at.b }
    },
  })
}
