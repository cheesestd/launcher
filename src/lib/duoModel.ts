                                                                                                                   
                                                                                        
import type { CosmeticModelFile } from './wardrobeCatalog'
import own from './duoClips.json'

const clipsOf = (animations: unknown): Record<string, unknown> => {
  const root = (animations ?? {}) as Record<string, unknown>
  return ((root['animations'] as Record<string, unknown> | undefined) ?? root) as Record<string, unknown>
}

                                                                     
export function withDuoClips(file: CosmeticModelFile | null): CosmeticModelFile {
  return { geometry: file?.geometry ?? null, geometrySlim: file?.geometrySlim, animations: { animations: { ...own.animations, ...clipsOf(file?.animations) } } }
}
