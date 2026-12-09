import { platform, type Shot } from './platform/platform'
import { loadRelics } from './gameData'
import { getPrefs } from './appPrefs'
import { getOverlayState, hideOverlay, setGameArea, setOverlayData, showOverlay } from './overlay'
import type { GameEvent } from './gameEvents'
import {
  captureArea,
  gameArea,
  readEra,
  readRewards,
  readRivenTexts,
  type GameArea
} from './rewardReader'
import { rewardBoxes } from './rewardGeometry'
import { detect, sampleRects, type Rgb, type Screen } from './screenDetect'
import { shotColors } from './ocr'
import { appendCapped, traceLine, type TraceInput } from './overlayTrace'
import { isWarframeActive, isWarframeForeground, isWarframeRunning } from './foreground'
import { getRivenCatalog } from './marketContracts'
import { parseRivenText } from './rivenParse'
import { analyseRiven } from './rivenOverlay'

// the watcher retries every 0.5 s, so the same error is logged only when it changes
let lastWarn = ''
function warnOnce(what: string, e: unknown): void {
  const msg = `${what} ${e instanceof Error ? e.message : String(e)}`
  if (msg !== lastWarn) console.warn(msg)
  lastWarn = msg
}

// What the overlays show and when. While Warframe is in front, pixels decide which screen is
// open (EE.log can arrive seconds late); log lines are only hints. One capture and one pixel
// sample per tick; OCR runs once per screen change (the era tab and riven cards re-read slowly).

export function startScreenWatch(): void {
  setInterval(() => void watchScreen(), 500)
}

// a log hint expires: a stale one must not tip a screen that is gone
let logHint: { screen: 'picker' | 'rewards'; at: number } | null = null
const hint = (): 'picker' | 'rewards' | null =>
  logHint && Date.now() - logHint.at < 20_000 ? logHint.screen : null

export function onGameEvent(ev: GameEvent): void {
  if (ev.type === 'relicPicker') logHint = { screen: 'picker', at: Date.now() }
  else if (ev.type === 'rewards') {
    logHint = { screen: 'rewards', at: Date.now() }
    if (getPrefs().overlayRewards && getOverlayState().panel !== 'rewards') void showRewards()
  } else if (ev.type === 'rewardsClosed') {
    logHint = null
    hideOverlay('rewards')
  } else if (ev.type === 'loading') {
    logHint = null
    screenNow = 'none'
    hideOverlay()
  }
}

const isRiven = (s: Screen): boolean => s === 'rivenChat' || s === 'rivenCycle'
const panelOf = (s: Screen): 'recommend' | 'rewards' | 'riven' | null =>
  s === 'picker' ? 'recommend' : s === 'rewards' ? 'rewards' : isRiven(s) ? 'riven' : null

let screenNow: Screen = 'none'
let misses = 0
let pickerFrames = 0 // picker frames in a row without the EE.log hint
let era: string | null = null
let lastEraAt = 0
let lastRivenAt = 0
let watching = false

async function sampleScreen(
  shot: Shot,
  menuScale: number,
  sink?: (c: Record<string, Rgb | undefined>) => void
): Promise<Screen> {
  const rects = sampleRects(shot.width, shot.height, menuScale)
  const keys = Object.keys(rects)
  const cols = await shotColors(
    shot,
    keys.map((k) => rects[k])
  )
  const named = Object.fromEntries(keys.map((k, i) => [k, cols[i]]))
  sink?.(named)
  return detect(named, { logScreen: hint() })
}

// one line per tick while the trace pref is on; no capture or colour work is added otherwise.
// Lines collect in memory and go to disk at most every 5 s, one write at a time.
let traceText: string | null = null // the file's text, read once
let traceDirty = false
let traceTimer: ReturnType<typeof setTimeout> | null = null
const tracePath = (): string => platform().dataPath('overlay-trace.log')

async function flushTrace(): Promise<void> {
  traceTimer = null
  if (!traceDirty || traceText === null) return
  traceDirty = false
  try {
    await platform().writeTextAtomic(tracePath(), traceText)
  } catch {
    /* the trace is a courtesy */
  }
}

async function trace(
  t: Omit<TraceInput, 'at' | 'hint' | 'misses' | 'prev'> & { prev?: string }
): Promise<void> {
  const line = traceLine({ at: new Date(), hint: hint(), misses, prev: screenNow, ...t })
  try {
    if (traceText === null) traceText = (await platform().readText(tracePath())) ?? ''
  } catch {
    traceText = ''
  }
  traceText = appendCapped(traceText, line)
  traceDirty = true
  traceTimer ??= setTimeout(() => void flushTrace(), 5000)
}

export async function watchScreen(): Promise<void> {
  const prefs = getPrefs()
  const rivenUp = getOverlayState().panel === 'riven' // a hotkey-opened panel must hide on alt-tab
  const tracing = !!prefs.overlayTrace
  const skip = !prefs.setupDone
    ? 'skipped: setup not done' // no screen capture before the first-run screen is accepted
    : !prefs.overlayRecommend && !prefs.overlayRewards && !prefs.overlayRiven && !rivenUp
      ? 'skipped: all overlay prefs off'
      : // while a panel has the mouse, it (not Warframe) is the front window
        getOverlayState().interactive
        ? 'skipped: panel has the mouse'
        : ''
  if (watching) return
  if (skip) {
    if (tracing) void trace({ outcome: skip })
    return
  }
  watching = true
  let colors: Record<string, Rgb | undefined> | undefined
  let seen: Screen | undefined
  const prevScreen = screenNow
  let outcome = 'kept'
  let shot: Shot | undefined
  try {
    if (!(await isWarframeForeground())) {
      // keep what is shown while tabbed out (the screen is not Warframe's to read), until the game closes
      if (prefs.overlayKeepTabbed && (await isWarframeRunning())) {
        outcome = 'Warframe not foreground: tabbed-out kept'
        return
      }
      // alt-tabbed out: the panel this watcher opened (and a hotkey-opened riven panel) must not
      // stay on top of other apps; the Settings preview and a log-opened reward panel stay
      const p = getOverlayState().panel
      if (p && (p === 'riven' || p === panelOf(screenNow))) hideOverlay(p)
      screenNow = 'none'
      outcome = 'Warframe not foreground: closed'
      return
    }
    const area = await gameArea(true)
    shot = await captureArea(area)
    let now = await sampleScreen(shot, prefs.menuScale, tracing ? (c) => (colors = c) : undefined)
    seen = now
    // the reward track's colours also turn up mid-mission and in the riven roll animation: the
    // reward screen only counts while EE.log says it is up ("Got rewards", logged as the cards
    // appear; that event opens the panel by itself)
    if (now === 'rewards' && screenNow !== 'rewards' && hint() !== 'rewards') {
      now = 'none'
      outcome = 'reward screen without the log hint'
    }
    // a single picker-coloured frame also turns up mid-mission: without the EE.log hint the
    // picker needs a second frame in a row (half a second later) before its panel opens
    pickerFrames =
      now === 'picker' && screenNow !== 'picker' && hint() !== 'picker' ? pickerFrames + 1 : 0
    if (pickerFrames === 1) {
      now = 'none'
      outcome = 'picker without the log hint: waiting for a second frame'
    }
    // one unreadable frame is not a closed screen; the foreground answer is cached ~1 s, so right
    // after an alt-tab this frame may show another app (the tabbed-out branch decides next tick)
    if (now === 'none' && screenNow !== 'none') {
      if (!(await isWarframeActive())) {
        outcome = 'unreadable frame: Warframe not active'
        return
      }
      // misses at 500 ms each; a riven roll's animation can hide the button for 2 s and more, so
      // riven panels outlast it (~3 s) instead of closing and reopening every roll
      if (isRiven(screenNow)) lastRivenAt = 0 // a new card is coming: read on its first frame
      if (++misses < (screenNow === 'rewards' ? 4 : isRiven(screenNow) ? 6 : 2)) {
        outcome = 'unreadable frame: within the miss allowance'
        return
      }
    }
    misses = 0
    if (now !== screenNow) {
      const was = screenNow
      screenNow = now
      if (!isRiven(was) || !isRiven(now)) {
        const p = panelOf(was)
        if (p) hideOverlay(p)
        rivenOff = false
      }
      setGameArea(area)
      outcome = `screen ${was} -> ${now}: ${panelOf(now) ? 'panel off or already up' : 'closed'}`
      if (now === 'picker' && prefs.overlayRecommend) {
        outcome = 'opened recommend'
        await openRecommend(shot, prefs.menuScale)
      } else if (
        now === 'rewards' &&
        prefs.overlayRewards &&
        getOverlayState().panel !== 'rewards'
      ) {
        outcome = 'opened rewards'
        void showRewards(undefined, area)
      }
      // not awaited: a riven read (OCR, listings) can take seconds and would hold up the screen
      // checks, so leaving the screen went unnoticed; it takes its own capture
      else if (isRiven(now) && prefs.overlayRiven) {
        outcome = 'opened riven'
        void showRiven(area, undefined, now)
      }
    } else if (now === 'picker' && getOverlayState().panel === 'recommend') {
      // the era tab can change while the picker is open; reading is cheap, so every 2 s
      if (Date.now() - lastEraAt > 2000) {
        lastEraAt = Date.now()
        const e = await readEra(prefs.menuScale, shot)
        // a misread era is no era change: keep the last one that read
        if (e && e !== era) setOverlayData('recommend', { era: (era = e) })
      }
    } else if (isRiven(now) && prefs.overlayRiven && !rivenOff && Date.now() - lastRivenAt > 400) {
      // the card changes with every cycle, so it is read again on every check (showRiven skips
      // while a read is running)
      void showRiven(area, undefined, now)
    }
  } catch (e) {
    outcome = 'error'
    warnOnce('screen watch failed:', e)
  } finally {
    shot?.release?.()
    watching = false
    if (tracing) void trace({ colors, screen: seen, prev: prevScreen, outcome })
  }
}

async function openRecommend(shot: Shot, menuScale: number): Promise<void> {
  lastEraAt = Date.now()
  const e = await readEra(menuScale, shot).catch(() => null)
  if (e) era = e
  showRecommend()
}

export function showRecommend(): void {
  if (!getPrefs().setupDone) return
  if (getOverlayState().panel === 'recommend') return
  showOverlay('recommend', { era: screenNow === 'picker' ? era : null })
}

/** CSS px of room around the reward row for the best card's glow (RewardsPanel's px-3). */
export const GLOW = 12

// Where the price boxes go. The rewards window spans the card row, so each box's `x` is relative
// to the window's left edge (CSS px); `width` is that span in physical px. `scale` sizes the text
// like the game's UI.
export async function rewardLayout(
  count: number,
  area?: GameArea
): Promise<{
  layout: { boxes: { x: number; w: number }[]; top: number; scale: number }
  /** Where the window goes: physical px relative to the game area, just under the names. */
  at: { x: number; y: number; w: number }
}> {
  const a = area ?? (await platform().locate(null))
  const sf = a.display.scaleFactor
  const scale = (a.w / 2560) * (getPrefs().menuScale / 85)
  const boxes = rewardBoxes(a.w, a.h, getPrefs().menuScale, count)
  const left = boxes[0].x
  const last = boxes[boxes.length - 1]
  return {
    layout: {
      boxes: boxes.map((b) => ({ x: (b.x - left) / sf, w: b.w / sf })),
      top: 0,
      scale: scale / sf
    },
    // the window reaches GLOW past the row on each side: RewardsPanel's padding for the glow
    at: {
      x: left - GLOW * sf,
      y: boxes[0].y + boxes[0].h + Math.round(110 * scale),
      w: last.x + last.w - left + 2 * GLOW * sf
    }
  }
}

// Reads the reward cards off the screen and shows their value. The names come from the relic
// drop tables, so a match is always a real reward with its market slug.
let rewardsTimer: ReturnType<typeof setTimeout> | undefined
export async function showRewards(image?: Shot, known?: GameArea): Promise<void> {
  if (!getPrefs().setupDone) return
  const area = known ?? (image ? undefined : await gameArea())
  if (area) setGameArea(area) // log-triggered: the game may be on another monitor
  const at = area ? (await rewardLayout(4, area)).at : undefined
  showOverlay('rewards', { reading: true }, at)
  // the 15 s pick countdown is over by then, whether or not the log has said so yet
  clearTimeout(rewardsTimer)
  rewardsTimer = setTimeout(() => hideOverlay('rewards'), 17_000)
  const slugs = new Map<string, string | undefined>()
  const unvaulted = new Set<string>() // dropped by at least one relic that is not vaulted
  for (const r of loadRelics())
    for (const rw of r.rewards) {
      slugs.set(rw.item, rw.slug)
      if (!r.vaulted) unvaulted.add(rw.item)
    }
  await new Promise((r) => setTimeout(r, 400)) // let the cards finish animating in
  try {
    // a test screenshot stands for the whole main screen
    const read = await readRewards({
      area,
      menuScale: getPrefs().menuScale,
      names: [...slugs.keys()],
      image
    })
    if (getOverlayState().panel !== 'rewards') return // the screen already closed
    // no reward names: another "…/REWARDS" screen, not the fissure rewards
    if (!read.items.some((i) => i.name)) {
      clearTimeout(rewardsTimer)
      return hideOverlay('rewards')
    }
    const lay = await rewardLayout(read.count, area)
    setOverlayData(
      'rewards',
      {
        items: read.items.map((i) => ({
          ...i,
          slug: i.name ? slugs.get(i.name) : undefined,
          vaulted: !!i.name && !unvaulted.has(i.name)
        })),
        layout: lay.layout
      },
      lay.at
    )
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.warn('reward read failed:', e)
    void logOverlayError(`reward read: ${e instanceof Error ? e.stack : msg}`)
    if (getOverlayState().panel === 'rewards') setOverlayData('rewards', { error: msg })
  }
}

async function logOverlayError(text: string): Promise<void> {
  try {
    const path = platform().dataPath('overlay-errors.log')
    let old = (await platform().readText(path)) ?? ''
    if (old.length > 1_000_000) old = '' // keep it small
    await platform().writeTextAtomic(path, `${old}${new Date().toISOString()} ${text}\n`)
  } catch {
    /* the log is a courtesy */
  }
}

// Riven overlay: reads the card(s) on screen and shows grades, similar listings and suggested
// rolls beside them (one panel for the current roll, plus the old roll on the confirm screen).
let rivenKey = ''
// the shown read: the game draws its cursor into the frame, so a later read of the same cards with
// the cursor over a line knows fewer stats and must not replace it
let rivenShown = { names: '', tagged: 0 }
let rivenBusy = false
let rivenOff = false // the hotkey closed it: stay closed until the screen is left
export function toggleRivenPanel(): void {
  if (getOverlayState().panel === 'riven') {
    rivenOff = true
    return hideOverlay('riven')
  }
  rivenOff = false
  rivenKey = ''
  void showRiven()
}

// known + shot: the watcher's own capture (the caller releases it); without them (hotkey) it
// captures and works out which riven screen is up
async function showRiven(known?: GameArea, given?: Shot, screen?: Screen): Promise<void> {
  if (rivenBusy) return
  rivenBusy = true
  lastRivenAt = Date.now()
  let own: Shot | undefined
  try {
    const area = known ?? (await gameArea())
    const shot = given ?? (own = await captureArea(area))
    const menuScale = getPrefs().menuScale
    const kind = screen ?? (await sampleScreen(shot, menuScale))
    const read = await readRivenTexts(shot, menuScale, kind === 'rivenChat')
    const key = [...read.now, '#', ...read.old].join('|')
    if (key === rivenKey && getOverlayState().panel === 'riven') return
    rivenKey = key
    const weapons = Object.values((await getRivenCatalog()).weapons).map((w) => w.name)
    const [pNow, pOld] = [parseRivenText(read.now, weapons), parseRivenText(read.old, weapons)]
    const [now, old] = await Promise.all([analyseRiven(pNow, read.cost), analyseRiven(pOld)])
    if (!now) return
    // the watcher's read finished after the riven screen was left: show nothing
    if (screen && !isRiven(screenNow)) return
    const names = `${pNow.name}|${old ? pOld.name : ''}`
    const tagged = [now, old].reduce((n, c) => n + (c?.stats.filter((x) => x.tag).length ?? 0), 0)
    if (
      getOverlayState().panel === 'riven' &&
      names === rivenShown.names &&
      tagged < rivenShown.tagged
    )
      return
    rivenShown = { names, tagged }
    const data = {
      cards: old ? [old, now] : [now],
      layout: { scale: area.w / 2560 / area.display.scaleFactor }
    }
    if (getOverlayState().panel === 'riven') setOverlayData('riven', data)
    else {
      setGameArea(area)
      showOverlay('riven', data)
    }
  } catch (e) {
    warnOnce('riven read failed:', e)
  } finally {
    own?.release?.()
    rivenBusy = false
  }
}
