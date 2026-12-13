import type { AnimationClip } from './cosmeticAnimation'
import type { DuoScene } from './duoScenes'
import { emoteSequence } from './emoteSequence'
import type { EmoteSequence } from './emoteSequence'

                                                                                                        
export const DUO_PARTNER_NICK = 'MHF_Steve'

                                                                          
export const VIEWER_UNITS_PER_BLOCK = 16

export interface DuoSpot {
  x: number
  z: number
  yaw: number
}

export interface DuoStage {
  a: DuoSpot
  b: DuoSpot
}

                                                                                                     
export function duoSpin(scene: DuoScene, seconds: number): number {
  if (scene.spinB === 0 || seconds <= scene.spinFrom) return 0
  const span = scene.spinTo - scene.spinFrom
  const progress = span > 0 ? Math.min(1, (seconds - scene.spinFrom) / span) : 1
  return scene.spinB * progress
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

   
                                                                               
                                                                               
                                                                              
                                                                      
  
                                                                              
                                                
   
export function duoStage(scene: DuoScene, seconds: number): DuoStage {
  const half = (scene.distance * VIEWER_UNITS_PER_BLOCK) / 2
  const gameYawA = 90 + scene.turnA
  const gameYawB = -90 + scene.turnB + duoSpin(scene, seconds)
  return {
    a: { x: half, z: 0, yaw: -radians(gameYawA) },
    b: { x: -half, z: 0, yaw: -radians(gameYawB) },
  }
}

   
                                                                                                                       
                                                                                                         
   
export const soloSequence = (clip: AnimationClip | null): EmoteSequence | null => {
  if (!clip) return null
  const again = { ...clip, loop: true }
  return emoteSequence({ [again.name]: again }, again)
}
