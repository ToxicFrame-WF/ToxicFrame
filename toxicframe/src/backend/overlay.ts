// One see-through, always-on-top window over the game (borderless windowed only: exclusive
// fullscreen draws over every other window). It is click-through until Ctrl+Tab makes it
// clickable; that shortcut is only registered while a panel is showing.
import { platform, type DisplayInfo } from './platform/platform.ts'
import { getPrefs, setPrefs } from './appPrefs.ts'
import { validateAccelerator } from '../renderer/src/hotkeys.ts'

export type OverlayPanel = 'recommend' | 'rewards' | 'riven'
export interface OverlayState {
  panel: OverlayPanel | null
  interactive: boolean
  data?: unknown // panel payload (the rewards read off the screen)
}

let state: OverlayState = { panel: null, interactive: false }

export const getOverlayState = (): OverlayState => state

function push(): void {
  const w = platform().overlayWindow
  w.setClickable(state.interactive)
  platform().emit('overlay:state', state)
  if (state.panel) w.show()
  else w.hide()
}

// The window exists only while the game runs (even hidden, its webview costs ~70 MB); it is
// made when the game starts, so the first panel still shows instantly.
let windowOpen = false
export function ensureWindow(): void {
  windowOpen = true
  platform().overlayWindow.ensure()
}

// Called with whether Warframe runs: opens the window, or closes it unless a panel is showing
// (the Settings preview works without the game).
export function syncOverlayWindow(gameUp: boolean): void {
  if (gameUp && !windowOpen) ensureWindow()
  else if (!gameUp && windowOpen && !state.panel) {
    windowOpen = false
    platform().overlayWindow.destroy()
  }
}

export function showOverlay(panel: OverlayPanel, data?: unknown): void {
  state = { panel, interactive: false, data }
  ensureWindow()
  registerInteract()
  push()
}

// cover the screen the game is on (it may not be the main one)
export function placeOverlay(display: DisplayInfo): void {
  platform().overlayWindow.place(display)
}

// new data for the panel that is showing, keeping whether it is clickable
export function setOverlayData(panel: OverlayPanel, data: unknown): void {
  if (state.panel !== panel) return
  state = { ...state, data }
  push()
}

// panel: only hide if that panel is the one showing (a late "closed" must not hide a newer one)
export function hideOverlay(panel?: OverlayPanel): void {
  if (panel && state.panel !== panel) return
  state = { panel: null, interactive: false }
  unregisterInteract()
  push()
}

export function destroyOverlay(): void {
  void platform().hotkeys.unregisterAll()
  windowOpen = false
  platform().overlayWindow.destroy()
}

// Registering is async on some hosts, so key changes run one after another.
let ops: Promise<unknown> = Promise.resolve()
const run = <T>(f: () => Promise<T>): Promise<T> => {
  const r = ops.then(f)
  ops = r.then(
    () => undefined,
    () => undefined
  )
  return r
}
const unreg = (k: string): void => void run(() => platform().hotkeys.unregister(k)).catch(() => {})
// a key that is taken or invalid is just not held (setHotkey reports that when it is chosen)
const reg = (k: string, cb: () => void): Promise<boolean> =>
  run(() => platform().hotkeys.register(k, cb)).catch(() => false)

// Interact key: only held while a panel shows, so it never steals the key otherwise.
let interactKey = ''
function registerInteract(): void {
  unregisterInteract()
  const k = getPrefs().overlayInteractKey
  if (!k) return
  interactKey = k
  void reg(k, () => {
    state = { ...state, interactive: !state.interactive }
    push()
  }).then((ok) => {
    if (!ok && interactKey === k) interactKey = ''
  })
}
function unregisterInteract(): void {
  if (interactKey) unreg(interactKey)
  interactKey = ''
}

// Toggle key: opens/closes Recommended relics; opens only while Warframe is the active window.
let toggleKey = ''
let gameCheck: (() => Promise<boolean>) | null = null
let openRecommend: (() => void) | null = null
const onToggle = async (): Promise<void> => {
  if (state.panel) return hideOverlay()
  if (gameCheck && openRecommend && (await gameCheck())) openRecommend()
}
function registerToggle(): void {
  if (toggleKey) unreg(toggleKey)
  toggleKey = ''
  const k = getPrefs().overlayToggleKey
  if (!k) return
  toggleKey = k
  void reg(k, () => void onToggle()).then((ok) => {
    if (!ok && toggleKey === k) toggleKey = ''
  })
}

// Riven key: reads the riven card on screen (or closes the panel); only while Warframe is active.
let rivenKey = ''
let toggleRiven: (() => void) | null = null
function registerRiven(): void {
  if (rivenKey) unreg(rivenKey)
  rivenKey = ''
  const k = getPrefs().overlayRivenKey
  if (!k) return
  rivenKey = k
  const fire = async (): Promise<void> => {
    if (gameCheck && toggleRiven && (await gameCheck())) toggleRiven()
  }
  void reg(k, () => void fire()).then((ok) => {
    if (!ok && rivenKey === k) rivenKey = ''
  })
}

export function registerOverlayHotkey(
  isGameActive: () => Promise<boolean>,
  onOpen: () => void,
  onRiven: () => void
): void {
  gameCheck = isGameActive
  openRecommend = onOpen
  toggleRiven = onRiven
  registerToggle()
  registerRiven()
}

type HotkeyName = 'toggle' | 'interact' | 'riven'
export const getHotkeys = (): Record<HotkeyName, string> => ({
  toggle: getPrefs().overlayToggleKey,
  interact: getPrefs().overlayInteractKey,
  riven: getPrefs().overlayRivenKey
})

export async function setHotkey(
  which: HotkeyName,
  accel: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!['toggle', 'interact', 'riven'].includes(which))
    return { ok: false, error: 'Unknown hotkey' }
  if (typeof accel !== 'string') return { ok: false, error: 'Invalid key' }
  const bad = validateAccelerator(accel)
  if (bad) return { ok: false, error: bad }
  const cur = getHotkeys()
  if (accel === cur[which]) return { ok: true }
  if (accel && Object.entries(cur).some(([k, v]) => k !== which && v === accel))
    return { ok: false, error: 'Already used by another overlay hotkey' }
  if (accel) {
    // a key this app holds right now (the other hotkey) can't be test-registered; checked above
    let ok: boolean
    try {
      ok = await run(async () => {
        const got = await platform().hotkeys.register(accel, () => {})
        if (got) await platform().hotkeys.unregister(accel)
        return got
      })
    } catch {
      return { ok: false, error: 'Not a valid key combination' }
    }
    if (!ok) return { ok: false, error: 'Already used by another app' }
  }
  if (which === 'toggle') {
    setPrefs({ overlayToggleKey: accel })
    registerToggle()
  } else if (which === 'riven') {
    setPrefs({ overlayRivenKey: accel })
    registerRiven()
  } else {
    setPrefs({ overlayInteractKey: accel })
    if (state.panel) registerInteract()
  }
  return { ok: true }
}
