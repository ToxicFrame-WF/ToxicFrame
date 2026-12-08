// The overlay panels: one see-through, always-on-top window each (recommend, rewards, riven) over
// the game (borderless windowed only: exclusive fullscreen draws over every other window). They
// are click-through until the interact hotkey (hotkeys.ts) hands them the mouse. One panel shows
// at a time (the riven panel can use two windows); the window code (focus hand-over, capture exclusion) lives in the platform.
import { platform, type GameArea } from './platform/platform.ts'
import { holdInteract } from './hotkeys.ts'
import { getPrefs, setPrefs } from './appPrefs.ts'
import { placePanel, positionKey, type PanelName } from './panelPlace.ts'
import { warmEngine } from './ocr.ts'

// rivenNew is not a panel of its own: the riven panel's second window (see panelWindows)
export type OverlayPanel = Exclude<PanelName, 'rivenNew'>
export interface OverlayState {
  panel: OverlayPanel | null
  interactive: boolean
  data?: unknown // panel payload (the rewards read off the screen)
}

const NAMES: PanelName[] = ['recommend', 'rewards', 'riven', 'rivenNew']
let state: OverlayState = { panel: null, interactive: false }
let game: GameArea | null = null // where the game is drawn (and so which monitor)
// physical px; the panel pages report their content size (overlay:panelSize)
const sizes: Record<PanelName, { w: number; h: number }> = {
  recommend: { w: 380, h: 260 },
  rewards: { w: 1100, h: 260 },
  riven: { w: 400, h: 600 },
  rivenNew: { w: 400, h: 600 }
}
// the rewards window spans the card row: its width and default spot come from the card boxes
// (physical px relative to the game area), not from the page
type At = { x: number; y: number; w: number }
const fixedAt: Partial<Record<OverlayPanel, At>> = {}

export const getOverlayState = (): OverlayState => state

/** The windows a panel shows in: on the riven confirm screen the old roll's card sits at the
 *  game's left edge (riven) and the new roll's at the right edge (rivenNew), as before the redo. */
export function panelWindows(panel: OverlayPanel | null, data?: unknown): PanelName[] {
  if (!panel) return []
  const cards = (data as { cards?: unknown[] } | undefined)?.cards
  return panel === 'riven' && (cards?.length ?? 0) > 1 ? ['riven', 'rivenNew'] : [panel]
}
const shown = (): PanelName[] => panelWindows(state.panel, state.data)

// open/place/show/hide of one window run in order, so a show can't overtake a hide
const chains: Partial<Record<PanelName, Promise<unknown>>> = {}
function queue(name: PanelName, f: () => Promise<unknown> | unknown): void {
  chains[name] = (chains[name] ?? Promise.resolve()).then(f).catch(() => {})
}

function place(name: PanelName): void {
  if (!game) return
  const at = name === 'rivenNew' ? undefined : fixedAt[name]
  const w = at?.w ?? sizes[name].w
  const o = game.display.bounds
  const saved =
    getPrefs().overlayPositions?.[positionKey(name, game.display)] ??
    (at && { x: o.x + game.x + at.x, y: o.y + game.y + at.y })
  const r = placePanel(name, { w, h: sizes[name].h }, game.display, game, saved)
  queue(name, () => platform().panels.place(name, r))
}

function emitState(): void {
  platform().emit('panel:interactive', { on: state.interactive })
}

let wired = false
function wire(): void {
  if (wired) return
  wired = true
  platform().panels.onMoved(({ name, x, y }) => {
    if (!game || !NAMES.includes(name as PanelName)) return
    const key = positionKey(name as PanelName, game.display)
    setPrefs({ overlayPositions: { ...getPrefs().overlayPositions, [key]: { x, y } } })
  })
  // clicking the game (or anything else) takes focus from the panel: the mouse goes back
  platform().panels.onBlur(({ name }) => {
    if (state.interactive && shown().includes(name as PanelName)) setInteractive(false)
  })
}

// The windows exist only while the game runs (even hidden, a webview costs ~70 MB); they are
// made when the game starts, so the first panel still shows instantly.
let windowsOpen = false
export function ensureWindow(): void {
  windowsOpen = true
  wire()
  for (const n of NAMES) queue(n, () => platform().panels.open(n))
}

function closeWindows(): void {
  windowsOpen = false
  for (const n of NAMES) queue(n, () => platform().panels.close(n))
}

// Called with whether Warframe runs: opens the windows, or closes them unless a panel is showing
// (the Settings preview works without the game).
export function syncOverlayWindow(gameUp: boolean): void {
  if (gameUp && !windowsOpen) {
    ensureWindow()
    if (getPrefs().setupDone) void warmEngine()
  } else if (!gameUp && windowsOpen && !state.panel) closeWindows()
}

/** The game's screen area: which monitor the panels go to and where they sit by default. */
export function setGameArea(area: GameArea): void {
  game = area
  shown().forEach(place)
}

export function showOverlay(panel: OverlayPanel, data?: unknown, at?: At): void {
  const prev = state.panel
  if (prev && prev !== panel) hideOverlay(prev)
  state = { panel, interactive: false, data }
  fixedAt[panel] = at
  ensureWindow()
  void holdInteract(true)
  for (const w of shown()) {
    place(w)
    queue(w, () => platform().panels.capture(w, getPrefs().overlayInCapture))
    queue(w, () => platform().panels.show(w))
    platform().emit('panel:data', { name: w, data })
  }
  emitState()
}

// new data for the panel that is showing, keeping whether it is clickable
export function setOverlayData(panel: OverlayPanel, data: unknown, at?: At): void {
  if (state.panel !== panel) return
  const before = shown()
  state = { ...state, data }
  if (at && JSON.stringify(at) !== JSON.stringify(fixedAt[panel])) {
    fixedAt[panel] = at
    place(panel)
  }
  // the riven panel gains or loses its second card window
  for (const w of before) if (!shown().includes(w)) queue(w, () => platform().panels.hide(w))
  for (const w of shown()) {
    if (!before.includes(w)) {
      place(w)
      queue(w, () => platform().panels.show(w))
    }
    platform().emit('panel:data', { name: w, data })
  }
}

// panel: only hide if that panel is the one showing (a late "closed" must not hide a newer one)
export function hideOverlay(panel?: OverlayPanel): void {
  if (panel && state.panel !== panel) return
  const was = shown()
  if (!was.length) return
  if (state.interactive) void platform().panels.giveBack()
  state = { panel: null, interactive: false }
  void holdInteract(false)
  for (const w of was) queue(w, () => platform().panels.hide(w))
  emitState()
}

export function destroyOverlay(): void {
  hideOverlay()
  closeWindows()
}

/** A panel page reports its content size (CSS px): the window is sized to it and re-placed. */
export function setPanelSize(name: PanelName, cssW: number, cssH: number): void {
  if (!NAMES.includes(name) || !(cssW > 0) || !(cssH > 0)) return
  const sf = game?.display.scaleFactor ?? 1
  sizes[name] = { w: Math.ceil(cssW * sf), h: Math.ceil(cssH * sf) }
  if (shown().includes(name)) place(name)
}

/** "Reset overlay positions": forget every dragged position. */
export function resetPositions(): void {
  setPrefs({ overlayPositions: {} })
  shown().forEach(place)
}

function setInteractive(on: boolean): void {
  const wins = shown()
  if (!wins.length || state.interactive === on) return
  state = { ...state, interactive: on }
  emitState()
  if (!on) return void platform().panels.giveBack()
  void platform()
    .panels.takeMouse(wins)
    .then((ok) => {
      if (!ok && state.interactive && state.panel === wins[0]) setInteractive(false)
    })
    .catch(() => setInteractive(false))
}

// Hotkey action (registered in hotkeys.ts)
export function toggleInteractive(): void {
  setInteractive(!state.interactive)
}
