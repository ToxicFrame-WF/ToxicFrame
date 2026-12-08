import { readBoxes } from './ocr'
import { isWarframeForeground } from './foreground'
import { eraFromText, matchPart } from './partMatch'
import { parseCycleCost } from '../renderer/src/rivenPlan'
import {
  RIVEN_BUTTON,
  RIVEN_OLD_OFFSET,
  rewardBoxes,
  rivenBox,
  rivenChatBox,
  type Box
} from './rewardGeometry'
import { platform, type GameArea, type OcrBox, type Shot } from './platform/platform'

export type RewardItem = { name: string | null; raw: string; score: number; quantity: number }
export type { GameArea }

// knownActive: the caller already checked that Warframe is the active window
export async function gameArea(knownActive = false): Promise<GameArea> {
  const fw =
    knownActive || (await isWarframeForeground()) ? await platform().foregroundWindow(true) : null
  return platform().locate(fw?.rect ?? null)
}

/** A screenshot of just the game area. Release it with `shot.release?.()` after use. */
export function captureArea(area: GameArea, scale = 1): Promise<Shot> {
  return platform().captureArea(area, scale)
}

const ocrBox = (b: Box, invert = false, scale = 2): OcrBox => ({ ...b, scale, invert })

/** Reads the reward names off the Void Fissure reward screen: every candidate box for 1 to 4
 * cards in ONE OCR call, then the card count whose boxes match best. */
export async function readRewards(opts: {
  menuScale: number
  names: string[]
  image?: Shot
  area?: GameArea
}): Promise<{ count: number; items: RewardItem[] }> {
  const own = !opts.image
  const img = opts.image ?? (await captureArea(opts.area ?? (await gameArea())))
  try {
    const sets = [1, 2, 3, 4].map((c) => rewardBoxes(img.width, img.height, opts.menuScale, c))
    const lines = await readBoxes(
      img,
      sets.flat().map((b) => ocrBox(b))
    )
    let best = { count: 0, items: [] as RewardItem[], total: -1 }
    let at = 0
    // fewest cards first, and only a strictly better score wins: with 2 cards, the middle two of
    // the 4-card boxes read the same names, so a tie must keep the smaller count
    sets.forEach((set, i) => {
      const items = set.map((_, j): RewardItem => {
        const raw = (lines[at + j] ?? []).join(' ')
        const m = matchPart(raw, opts.names)
        return { name: m?.name ?? null, raw, score: m?.score ?? 0, quantity: m?.quantity ?? 1 }
      })
      at += set.length
      const total = items.reduce((a, it) => a + (it.name ? it.score : 0), 0)
      if (total > best.total + 1e-9) best = { count: i + 1, items, total }
    })
    return { count: best.count, items: best.items }
  } finally {
    if (own) img.release?.()
  }
}

// boxes are measured at 2560 px wide, menu scale 85, and scaled like the game's UI
const refBox = (img: Shot, menuScale: number, b: Box): Box => {
  const k = (img.width / 2560) * (menuScale / 85)
  return {
    x: Math.round(b.x * k),
    y: Math.round(b.y * k),
    w: Math.round(b.w * k),
    h: Math.round(b.h * k)
  }
}

/** The era tab open on the relic picker ("LITH ERA" at the top left), or null. */
export async function readEra(menuScale: number, img: Shot): Promise<string | null> {
  const [lines] = await readBoxes(img, [
    ocrBox(refBox(img, menuScale, { x: 60, y: 100, w: 600, h: 90 }))
  ])
  return eraFromText((lines ?? []).join('\n'))
}

/** The text lines of the riven card(s) and the Kuva the cycle button asks for ("CYCLE FOR
 * 3,500"). `chat`: the card opened from chat (one card, no button); else the Cycle/confirm screen
 * (current roll + old roll). One OCR call. */
export async function readRivenTexts(
  img: Shot,
  menuScale: number,
  chat = false
): Promise<{ now: string[]; old: string[]; cost?: number }> {
  if (chat) {
    const [now] = await readBoxes(img, [ocrBox(rivenChatBox(img.width, menuScale))])
    return { now: now ?? [], old: [] }
  }
  const [now, old, btn] = await readBoxes(img, [
    ocrBox(rivenBox(img.width, menuScale, 0)),
    ocrBox(rivenBox(img.width, menuScale, RIVEN_OLD_OFFSET)),
    // the red price on the dark button only reads at 4x
    ocrBox(refBox(img, menuScale, RIVEN_BUTTON), false, 4)
  ])
  return { now: now ?? [], old: old ?? [], cost: parseCycleCost((btn ?? []).join('\n')) }
}
