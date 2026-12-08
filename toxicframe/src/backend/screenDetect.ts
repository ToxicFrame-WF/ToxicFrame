// Which Warframe menu screen is up, from a handful of mean colours (no title OCR). Pure: the
// caller samples `sampleRects` from a game screenshot and passes the colours to `detect`.
// Reference: 2560x1440, menu scale 85 (the owner's shots; fixtures in tests/fixtures/screens).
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
const dark = (c: Rgb | undefined, max: number): boolean => !!c && Math.max(...c) <= max
const red = (c: Rgb | undefined, minR: number): boolean =>
  !!c && c[0] >= minR && c[1] <= 45 && c[2] <= 60
// neutral grey: channels within `spread` of each other and between lo and hi
const grey = (c: Rgb | undefined, lo: number, hi: number, spread: number): boolean =>
  !!c && Math.min(...c) >= lo && Math.max(...c) <= hi && Math.max(...c) - Math.min(...c) <= spread
// slate card body (37,38,47): blue a little above red and green
const slate = (c: Rgb | undefined): boolean =>
  !!c &&
  c[0] >= 28 &&
  c[0] <= 50 &&
  Math.abs(c[0] - c[1]) <= 3 &&
  c[2] - c[0] >= 6 &&
  c[2] - c[0] <= 16
// riven button's diamond tip: red, or pink/bright red while the mouse is over the button
// (246,122,150): red well above green and blue, with some blue (the tip is never pure red)
const tip = (c: Rgb | undefined): boolean =>
  !!c && c[0] >= 100 && c[0] - Math.max(c[1], c[2]) >= 70 && c[2] >= 25
// the track is lighter in green than the scenery above it (red scenery has g about 20 to 35)
const track = (t: Rgb | undefined, a: Rgb | undefined): boolean =>
  !!t && !!a && t[1] >= 40 && t[1] - a[1] >= 15

/** `hint.logScreen` (from EE.log) only tips a screen that already has one pixel cue. */
export function detect(
  colors: Colors,
  hint: { logScreen?: 'picker' | 'rewards' | null } = {}
): Screen {
  const c = colors
  const count = (...b: boolean[]): number => b.filter(Boolean).length

  const riven = count(
    tip(c.rvTipL),
    tip(c.rvTipR),
    grey(c.rvInL, 12, 26, 4),
    grey(c.rvInR, 12, 26, 4)
  )
  if (riven >= 3) return 'rivenCycle'

  const chat = count(slate(c.cardL), slate(c.cardR), grey(c.cardBar, 18, 36, 6))
  if (chat >= 2) return 'rivenChat'

  const eqMid = dark(c.eqMid, 50)
  const picker = count(
    red(c.eqTip, 75) && c.eqTip![2] >= 24 && eqMid,
    red(c.eqText, 60) && eqMid,
    grey(c.bar, 12, 26, 3)
  )
  if (picker >= 2) return 'picker'
  if (red(c.ddTri, 115) && dark(c.ddIn, 45) && c.ddTri![0] - c.ddIn![0] >= 80) return 'picker'

  const rewards = count(track(c.trackL, c.aboveL), track(c.trackR, c.aboveR))
  if (rewards >= 2) return 'rewards'

  if (hint.logScreen === 'picker' && picker >= 1) return 'picker'
  if (hint.logScreen === 'rewards' && rewards >= 1) return 'rewards'
  return 'none'
}
