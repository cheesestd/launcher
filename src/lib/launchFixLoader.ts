import { loaderBlock, type LoaderId } from './loaderSupport'



export function loaderFallbacks(version: string, kind = 'release'): LoaderId[] {
  return loaderBlock('forge', version, kind) === null ? ['forge', 'vanilla'] : ['vanilla']
}
