


const LOBBY_FEET_AT = 0.77

const LOBBY_MAX_FILL_Y = 0.5


const LOBBY_HEAD_ROOM_PX = 150


export function lobbyFrame(h: number, top: number, scene: number): { fillY: number; offsetY: number } {
  const feetPx = Math.min(h - 4, Math.max(0, LOBBY_FEET_AT * scene - top))
  const feet = 1 - (2 * feetPx) / h
  const head = 1 - (2 * LOBBY_HEAD_ROOM_PX) / h
  const fillY = Math.max(0.3, Math.min(LOBBY_MAX_FILL_Y, (head - feet) / 2))
  return { fillY, offsetY: feet + fillY }
}


export function lobbyFigureBox(h: number, top: number, scene: number): { feet: number; tall: number } {
  const { fillY, offsetY } = lobbyFrame(h, top, scene)
  return { feet: ((1 - (offsetY - fillY)) / 2) * h, tall: fillY * h }
}
