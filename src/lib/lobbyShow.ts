export const EMOTE_SHOW_MIN_MS = 2500
export const EMOTE_SHOW_MAX_MS = 8000


export const wornEmoteLoops = (fittingRoom: boolean) => fittingRoom


export function skinMaskEmote<T extends { slot: string }>(outfit: readonly T[], fittingRoom: boolean, showing: T | null): T | undefined {
  if (showing) return showing
  return wornEmoteLoops(fittingRoom) ? outfit.find((item) => item.slot === 'EMOTE') : undefined
}


export function emoteShowMs(introSeconds: number, loopSeconds: number): number {
  const loop = loopSeconds > 0 ? loopSeconds : 1
  const intro = introSeconds > 0 ? introSeconds : 0
  const seconds = intro + loop * Math.max(1, Math.ceil(3 / loop))
  return Math.min(EMOTE_SHOW_MAX_MS, Math.max(EMOTE_SHOW_MIN_MS, seconds * 1000))
}


export function showPicker<T>(show: readonly T[], worn: T | null, random: () => number = Math.random): () => T | null {
  const all = worn && !show.includes(worn) ? [worn, ...show] : [...show]
  let bag: T[] = worn ? [worn] : []
  return () => {
    if (!all.length) return null
    if (!bag.length) bag = all.map((item) => ({ item, key: random() })).sort((a, b) => a.key - b.key).map((x) => x.item)
    return bag.shift() ?? null
  }
}
