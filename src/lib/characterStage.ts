// Shared scene of the 3D character (light, pose).
import { SKINS_API } from './skinsApi'
import type { SkinAnimId } from '../vendor/mine3d'

/// Общее для всех сцен с персонажем: гардероб и главная показывают одну и ту же
/// фигуру, и свет, покой и набор движений у них не должны расходиться.

export const EPOCH_LIGHT = {
  keyAzimuthDeg: 52,
  keyElevationDeg: 38,
  keyIntensity: 2.05,
  ambientIntensity: 0.32,
  fillIntensity: 0.46,
  shadowRadius: 4.8,
  shadowIntensity: 0.66,
}

export const IDLE_SHOW: { id: SkinAnimId; ms: number }[] = [
  { id: 'wave', ms: 3770 },
  { id: 'look', ms: 7390 },
  { id: 'cool', ms: 4500 },
  { id: 'dance', ms: 4245 },
  { id: 'victory', ms: 4054 },
]

export const IDLE_SHOW_FIRST_MIN = 1200
export const IDLE_SHOW_FIRST_MAX = 2500
export const IDLE_SHOW_GAP_MIN = 2500
export const IDLE_SHOW_GAP_MAX = 5000

export const between = (min: number, max: number) => min + Math.random() * (max - min)

/** Кадр гардероба. */
export const FULL_FILL_Y = 0.44
/** Центр тела в координатах кадра (-1…1). */
export const FULL_OFFSET_Y = -0.1

/** Сколько поворота даёт пиксель движения мыши. */
export const TURN_PER_PIXEL = 0.012

/** Скин по нику: тот же источник, что у головы, — настоящая текстура Mojang. */
export const nickSkinUrl = (nick: string) => SKINS_API + '/skin/' + encodeURIComponent(nick)

export function releaseEngine(engine: { dispose(): void }): void {
  const renderer = (engine as unknown as { renderer?: { forceContextLoss?: () => void } }).renderer
  engine.dispose()
  try {
    renderer?.forceContextLoss?.()
  } catch {}
}

export function paintStill(engine: { start(): void; stop(): void }): void {
  engine.start()
  engine.stop()
}

type Ndc = { minX: number; maxX: number; minY: number; maxY: number }

/** Где встаёт ник: по центру тела и над самой высокой точкой кадра. */
export function tagBox(r: { ndc: Ndc; outfit?: Ndc }): { minX: number; maxX: number; maxY: number } {
  const top = Math.max(r.ndc.maxY, r.outfit ? r.outfit.maxY : r.ndc.maxY)
  return { minX: r.ndc.minX, maxX: r.ndc.maxX, maxY: Math.min(top, 0.9) }
}

/** Кадр фигуры лобби — в lib/lobbyFrame: его же читает стартовая заглушка (LobbyFigure). */
export { lobbyFrame } from './lobbyFrame'

export const LOBBY_HIT_WIDTH = 1.5
export const LOBBY_HIT_ABOVE = 0.3
export const LOBBY_HIT_BELOW = 0.1

export function lobbyHitBox(ndc: Ndc, w: number, h: number): { left: number; top: number; width: number; height: number } {
  const top = ((1 - ndc.maxY) / 2) * h
  const bottom = ((1 - ndc.minY) / 2) * h
  const tall = Math.max(0, bottom - top)
  const cx = ((ndc.minX + ndc.maxX) / 2 + 1) / 2 * w
  const width = Math.min(w, tall * LOBBY_HIT_WIDTH)
  const y0 = Math.max(0, top - tall * LOBBY_HIT_ABOVE)
  const y1 = Math.min(h, bottom + tall * LOBBY_HIT_BELOW)
  return { left: Math.max(0, cx - width / 2), top: y0, width, height: Math.max(0, y1 - y0) }
}
