// Which Warframe menu screen is up, from a handful of mean colours (no title OCR). Pure: the
// caller samples `sampleRects` from a game screenshot and passes the colours to `detect`.
// Reference: 2560x1440, menu scale 85 (the owner's shots; fixtures in tests/fixtures/screens).
// UI themes recolour the accents (Stalker red, Vitruvian gold, ...) and tint the dark boxes, but
// keep the layout: cues are "an accent much brighter than the dark box beside it", in any hue.
// Sizes scale like rewardGeometry: W/2560 * menuScale/85. Picker and rewards parts are anchored
// top-left (like the name boxes), riven parts to the screen centre.
export type Screen = 'picker' | 'rewards' | 'rivenChat' | 'rivenCycle' | 'none'
export type Rect = { x: number; y: number; w: number; h: number }
export type Rgb = [number, number, number]

const REF_W = 2560
const REF_SCALE = 85

// [x, y, w, h] at the reference size
const TOP: Record<string, number[]> = {
  // fissure "select relic": EQUIP FOR MISSION frame (left diamond, dark inside, red text) and
  // the dark scrollbar line of the relic grid
  eqTip: [1458, 1266, 10, 8],
  eqMid: [1500, 1262, 100, 30],
  eqText: [1640, 1262, 240, 24],
  bar: [1396, 700, 3, 40],
  // orbiter Void Relics screen (same panel as the picker): the solid red arrow of the
  // REFINEMENT dropdown and the dark box beside it (the scenery behind is animated fire)
  ddTri: [1380, 184, 12, 8],
  ddIn: [1300, 176, 60, 22],
  // fissure rewards: the thin timer track under the cards (lighter than the scenery above it),
  // sampled left and right of the centre so it hits a card for 1 to 4 cards
  trackL: [1165, 647, 95, 4],
  aboveL: [1165, 637, 95, 4],
  trackR: [1300, 647, 95, 4],
  aboveR: [1300, 637, 95, 4]
}
const CENTRE: Record<string, number[]> = {
  // riven cycle/confirm button: diamond tips, dark inside on both sides
  rvTipL: [1032, 1196, 8, 5],
  rvTipR: [1521, 1196, 8, 5],
  rvInL: [1062, 1196, 14, 4],
  rvInR: [1486, 1196, 14, 4],
  // riven card on ITEM DETAILS: slate card body at both edges and the dark strip above MR
  cardL: [1156, 740, 14, 80],
  cardR: [1386, 740, 16, 80],
  cardBar: [1222, 868, 80, 12]
}

export function sampleRects(w: number, h: number, menuScale: number): Record<string, Rect> {
  const s = (w / REF_W) * (menuScale / REF_SCALE)
  const out: Record<string, Rect> = {}
  const add = (k: string, x: number, y: number, rw: number, rh: number): void => {
    out[k] = {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.max(1, Math.round(rw * s)),
      h: Math.max(1, Math.round(rh * s))
    }
  }
  for (const [k, [x, y, rw, rh]] of Object.entries(TOP)) add(k, x * s, y * s, rw, rh)
  for (const [k, [x, y, rw, rh]] of Object.entries(CENTRE))
    add(k, w / 2 + (x - 1280) * s, h / 2 + (y - 720) * s, rw, rh)
  return out
}

type Colors = Record<string, Rgb | undefined>
const hi = (c: Rgb): number => Math.max(...c)
// perceived brightness: a High Contrast panel (33,46,72) is dark though its blue is not low
const lum = (c: Rgb): number => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
const dark = (c: Rgb | undefined, max: number): boolean => !!c && lum(c) <= max
// accent line or text: at least `minHi` bright and `by` brighter than the dark box beside it, by
// the strongest channel (Stalker's red accents are dark by perceived brightness)
const accent = (c: Rgb | undefined, box: Rgb | undefined, by: number, minHi = 0): boolean =>
  !!c && !!box && hi(c) >= minHi && hi(c) - hi(box) >= by
// a theme's dark panel, any tint (Stalker grey, Vitruvian navy, High Contrast blue)
const panel = (c: Rgb | undefined, lo: number, max: number): boolean =>
  !!c && lum(c) >= lo && lum(c) <= max
// slate card body (37,38,47): blue a little above red and green
const slate = (c: Rgb | undefined): boolean =>
  !!c &&
  c[0] >= 28 &&
  c[0] <= 56 &&
  Math.abs(c[0] - c[1]) <= 3 &&
  c[2] - c[0] >= 6 &&
  c[2] - c[0] <= 22
// the track (coloured by rarity) stands out in green from the scenery above it: lighter over
// dark scenery (red scenery has g about 20 to 35), darker over bright gold rooms
const track = (t: Rgb | undefined, a: Rgb | undefined): boolean =>
  !!t && !!a && t[1] >= 40 && Math.abs(t[1] - a[1]) >= 15

/** `hint.logScreen` (from EE.log) only tips a screen that already has one pixel cue. */
export function detect(
  colors: Colors,
  hint: { logScreen?: 'picker' | 'rewards' | null } = {}
): Screen {
  const c = colors
  const count = (...b: boolean[]): number => b.filter(Boolean).length

  // riven button: both diamond tips (glowing while the mouse is over the button; one bright spot
  // alone is a relic card on the picker) and dark inside
  const tips = accent(c.rvTipL, c.rvInL, 80, 100) && accent(c.rvTipR, c.rvInR, 80, 100)
  if (tips && count(panel(c.rvInL, 12, 50), panel(c.rvInR, 12, 50)) >= 1) return 'rivenCycle'

  const chat = count(slate(c.cardL), slate(c.cardR), panel(c.cardBar, 18, 45))
  if (chat >= 3) return 'rivenChat'

  // dark tints are common in any scene, so the picker needs its accents and the dark scrollbar
  // together (one miss is allowed only while EE.log says the picker is up)
  const eqMid = dark(c.eqMid, 80) // lighter while the mouse is over EQUIP FOR MISSION
  const bar = panel(c.bar, 10, 50)
  const picker = count(
    eqMid && accent(c.eqTip, c.eqMid, 30, 75),
    eqMid && accent(c.eqText, c.eqMid, 30, 60),
    bar
  )
  if (picker >= 3) return 'picker'
  if (bar && dark(c.ddIn, 60) && accent(c.ddTri, c.ddIn, 80, 115)) return 'picker'

  const rewards = count(track(c.trackL, c.aboveL), track(c.trackR, c.aboveR))
  if (rewards >= 2) return 'rewards'

  if (hint.logScreen === 'picker' && picker >= 2) return 'picker'
  if (hint.logScreen === 'rewards' && rewards >= 1) return 'rewards'
  return 'none'
}
