import type { DisplayInfo, GameArea, Rect } from './platform/platform.ts'

export type PanelName = 'recommend' | 'rewards' | 'riven' | 'rivenNew'

export const positionKey = (panel: PanelName, display: DisplayInfo): string =>
  `${panel}@${display.widthPx}x${display.heightPx}`

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi))

/**
 * Where a panel goes, in screen physical px. `size` is physical px. Default spots:
 * recommend top-right of the game, riven at the left edge and rivenNew (the new roll on the
 * confirm screen) at the right edge, rewards under the cards. A saved position (screen px) wins; either way the panel stays on the display.
 */
export function placePanel(
  panel: PanelName,
  size: { w: number; h: number },
  display: DisplayInfo,
  game: GameArea,
  saved?: { x: number; y: number }
): Rect {
  const o = display.bounds // physical origin of the display on the screen
  const gap = Math.round(16 * display.scaleFactor)
  let x: number
  let y: number
  if (saved) {
    ;({ x, y } = saved)
  } else if (panel === 'recommend') {
    x = o.x + game.x + game.w - size.w - gap
    y = o.y + game.y + Math.round(game.h * 0.1)
  } else if (panel === 'riven' || panel === 'rivenNew') {
    const k = game.w / 2560 // the old overlay's spots, measured on a 2560 px wide game
    const edge = Math.round(24 * k)
    x = o.x + game.x + (panel === 'riven' ? edge : game.w - edge - size.w)
    y = o.y + game.y + Math.round(458 * k)
  } else {
    x = o.x + game.x + Math.round((game.w - size.w) / 2)
    y = o.y + game.y + Math.round(game.h * 0.62)
  }
  x = clamp(x, o.x, o.x + display.widthPx - size.w)
  y = clamp(y, o.y, o.y + display.heightPx - size.h)
  return { x, y, width: size.w, height: size.h }
}
