export interface CosmeticVariant {
  name: string
  color?: string | null
}

const PREFERRED = ['white', 'default', 'normal', 'classic', 'base', 'light']

export function defaultVariant<T extends CosmeticVariant>(list: T[] | undefined): T | null {
  if (!list || !list.length) return null
  for (const want of PREFERRED) {
    const found = list.find((tone) => tone.name.toLowerCase() === want)
    if (found) return found
  }
  return list[0] ?? null
}
