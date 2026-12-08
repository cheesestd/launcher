import type { AnimationClip } from './cosmeticAnimation'


export interface EmoteSequence {
  intro: AnimationClip | null
  main: AnimationClip
  
  clipAt(seconds: number): AnimationClip
  
  timeAt(seconds: number): number
}

const words = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/)
const backup = (name: string) => words(name).some((word) => word.includes('bkp'))

function sequence(intro: AnimationClip | null, main: AnimationClip): EmoteSequence {
  return {
    intro,
    main,
    clipAt: (seconds) => (intro && seconds < intro.length ? intro : main),
    timeAt: (seconds) => (intro ? (seconds < intro.length ? seconds : seconds - intro.length) : seconds),
  }
}

export function emoteSequence(
  clips: Record<string, AnimationClip>,
  chosen: AnimationClip | null,
): EmoteSequence | null {
  if (!chosen) return null
  const others = Object.entries(clips).filter(([name, clip]) => clip !== chosen && !backup(name))
  if (chosen.endless === true) {
    
    
    const intro = others.find(([name]) => {
      const said = words(name)
      return said.includes('start') || said.includes('pre') || said.includes('first')
    })
    return sequence(intro ? intro[1] : null, chosen)
  }
  const loops = others.filter(([name]) => words(name).includes('loop'))
  const loop = loops.find(([, clip]) => clip.endless === true) ?? loops[0]
  return loop ? sequence(chosen, loop[1]) : sequence(null, chosen)
}
