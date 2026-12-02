import { ocrImage } from './ocr'
import { isWarframeForeground } from './foreground'
import { eraFromText, isRivenButton, matchPart, screenFromTitle } from './partMatch'
import { parseCycleCost } from '../renderer/src/rivenPlan'
import {
  RIVEN_BUTTON,
  RIVEN_SHOW_RANKED,
  RIVEN_OLD_OFFSET,
  rewardBoxes,
  rivenBox
} from './rewardGeometry'
import { platform, type GameArea, type Shot } from './platform/platform'

export type RewardItem = { name: string | null; raw: string; score: number; quantity: number }
export type { GameArea }

// knownActive: the caller already checked that Warframe is the active window
export async function gameArea(knownActive = false): Promise<GameArea> {
  const fw =
    knownActive || (await isWarframeForeground()) ? await platform().foregroundWindow(true) : null
  return platform().locate(fw?.rect ?? null)
}

/** A screenshot of just the game area; a scale below 1 captures a smaller, cheaper image. */
export function captureArea(area: GameArea, scale = 1): Promise<Shot> {
  return platform().captureArea(area, scale)
}

async function readCount(
  img: Shot,
  menuScale: number,
  names: string[],
  count: number
): Promise<RewardItem[]> {
  const { width, height } = img
  // Boxes are independent, so OCR them in turn (ocrImage serialises on the single process anyway).
  const items: RewardItem[] = []
  for (const [i, b] of rewardBoxes(width, height, menuScale, count).entries()) {
    const f = await img.box(b, `box${count}-${i}.png`)
    // one unreadable card must not fail the others
    const raw = await ocrImage(f).then(
      (r) => r.lines.join(' '),
      () => ''
    )
    const m = matchPart(raw, names)
    items.push({ name: m?.name ?? null, raw, score: m?.score ?? 0, quantity: m?.quantity ?? 1 })
  }
  return items
}

/** Reads the reward names off the Void Fissure reward screen (read-only screen capture). */
export async function readRewards(opts: {
  menuScale: number
  names: string[]
  image?: Shot
  area?: GameArea
}): Promise<{ count: number; items: RewardItem[] }> {
  const img = opts.image ?? (await captureArea(opts.area ?? (await gameArea())))
  let best = { count: 0, items: [] as RewardItem[], total: -1 }
  // fewest cards first, and only a strictly better score wins: with 2 cards, the middle two of
  // the 4-card boxes read the same names, so a tie must keep the smaller count
  for (let count = 1; count <= 4; count++) {
    const items = await readCount(img, opts.menuScale, opts.names, count)
    // Wrong counts misalign boxes and score low; unmatched cards add nothing, so more matches win.
    const total = items.reduce((a, it) => a + (it.name ? it.score : 0), 0)
    if (total > best.total + 1e-9) best = { count, items, total }
  }
  return { count: best.count, items: best.items }
}

// OCR one box of a screenshot; boxes are measured at 2560 px wide, menu scale 85, and scaled
// like the game's UI (from the window width, anchored top-left)
async function readBox(
  img: Shot,
  menuScale: number,
  box: { x: number; y: number; w: number; h: number },
  file: string,
  invert = false
): Promise<string> {
  const k = (img.width / 2560) * (menuScale / 85)
  const b = {
    x: Math.round(box.x * k),
    y: Math.round(box.y * k),
    w: Math.round(box.w * k),
    h: Math.round(box.h * k)
  }
  return (await ocrImage(await img.box(b, file, { invert }))).text
}

/** The era tab open on the relic picker ("LITH ERA" at the top left), or null. */
export async function readEra(menuScale: number, img?: Shot): Promise<string | null> {
  const shot = img ?? (await captureArea(await gameArea()))
  return eraFromText(await readBox(shot, menuScale, { x: 60, y: 100, w: 600, h: 90 }, 'era.png'))
}

/** Which relic screen is open, from its title at the top left ("VOID RELICS/REFINEMENT",
 * "VOID FISSURE/REWARDS"). */
export async function readScreen(
  menuScale: number,
  img: Shot,
  rivens = false,
  onRiven = false // the riven panel is up: also accept the "SHOW RANKED" row
): Promise<'picker' | 'rewards' | 'riven' | null> {
  const box = { x: 150, y: 25, w: 1000, h: 110 }
  const read = await readBox(img, menuScale, box, 'title.png')
  // the reward screen's thin red title only reads inverted
  const text = read.trim() ? read : await readBox(img, menuScale, box, 'title-inv.png', true)
  const screen = screenFromTitle(text)
  // the riven screens have no title that reads: the button under the card does
  if (!screen && rivens && isRivenButton(await readBox(img, menuScale, RIVEN_BUTTON, 'cycle.png')))
    return 'riven'
  // the button (and "FITS IN") vanish while a cycle animates; the bottom-right row stays.
  // Read only while the panel is up, so other screens don't pay for a second OCR each second.
  if (
    !screen &&
    onRiven &&
    /SHOW\s*RANKED|SPLICING/i.test(await readBox(img, menuScale, RIVEN_SHOW_RANKED, 'ranked.png'))
  )
    return 'riven'
  return screen
}

/** Kuva the cycle button asks for ("CYCLE FOR 3,500"), or undefined when it does not read. */
export async function readCycleCost(img: Shot, menuScale: number): Promise<number | undefined> {
  return parseCycleCost(await readBox(img, menuScale, RIVEN_BUTTON, 'cycle.png'))
}

/** The text lines of the riven card(s): [old roll or null, current roll]. The old roll only
 * exists on the confirm screen, so it is read second and only counts if it parses. */
export async function readRivenTexts(
  img: Shot,
  menuScale: number
): Promise<{ now: string[]; old: string[] }> {
  const w = img.width
  const read = async (offset: number, file: string): Promise<string[]> => {
    const b = rivenBox(w, menuScale, offset)
    const f = await img.box(b, file)
    return (await ocrImage(f).catch(() => ({ lines: [] as string[] }))).lines
  }
  return { now: await read(0, 'riven-now.png'), old: await read(RIVEN_OLD_OFFSET, 'riven-old.png') }
}
