import { platform, readJson, writeJsonAtomic } from './platform/platform.ts'
import type { NotifyConfig } from './notify'

// Settings the main process needs before the page has loaded (window position, close warning).
// The settings dialog sends them here whenever they change.
export interface AppPrefs {
  closeWarning: boolean
  startMonitor: string // monitor name the main window moves to at start ('' = stay where it was)
  autoTrackTrades: boolean // close matching warframe.market orders when an in-game trade finishes
  dealAlert: number // notify about live market deals worth at least this much platinum (0 = off)
  overlayRecommend: boolean // Recommended relics overlay on the in-game relic picker
  overlayRewards: boolean // prices over the fissure reward screen
  overlayRiven: boolean // grades and listings beside the riven card on the riven screens
  overlayKeepTabbed: boolean // overlays stay up when Warframe is not the active window
  overlayInCapture: boolean // panels show in screenshots and streams (and in the app's own reads)
  overlayTrace?: boolean // write the screen watcher's per-tick trace to overlay-trace.log
  overlayRivenKey: string // global hotkey: read the riven card on screen ('' = off)
  overlayRewardsKey?: string // global hotkey: read the reward screen now ('' = off)
  overlayToggleKey: string // global hotkey: show/hide Recommended relics ('' = off)
  overlayInteractKey: string // global hotkey: make the overlay clickable ('' = off)
  autoOpenArbi: boolean // switch to the Arbitrations > Live tab when a run starts
  manualInventory: boolean // the inventory helper only runs on the Refresh button
  setupDone: boolean // the first-run screen was accepted
  movedCheckAt: number // last GitHub check for the Tauri release (Electron "has moved" notice)
  movedUrl: string // the Tauri release page, once found
  menuScale: number // the game's Menu Scale (it is saved with the account, so the player sets it)
  notify?: NotifyConfig // routing of notifications; see notify.ts (webhook stays in the main process)
  // where the window was when it last closed (normal size + position) and whether it was maximized
  // panel positions the player dragged to, keyed by positionKey() (panelPlace.ts); screen px
  overlayPositions: Record<string, { x: number; y: number }>
  window?: { x: number; y: number; width: number; height: number; maximized: boolean }
}

const DEFAULTS: AppPrefs = {
  closeWarning: false,
  startMonitor: '',
  autoTrackTrades: true,
  dealAlert: 30,
  overlayRecommend: true,
  overlayRewards: true,
  overlayRiven: true,
  overlayKeepTabbed: false,
  overlayInCapture: false,
  overlayTrace: false,
  overlayRivenKey: '',
  overlayToggleKey: '',
  overlayInteractKey: 'Control+Tab',
  autoOpenArbi: true,
  menuScale: 100,
  manualInventory: false,
  setupDone: false,
  movedCheckAt: 0,
  movedUrl: '',
  overlayPositions: {}
}
let prefs: AppPrefs = { ...DEFAULTS }
let loaded = false
let pending: Partial<AppPrefs> = {} // patches made before the file was read
let loading: Promise<void> | null = null
let writes: Promise<void> = Promise.resolve()
const file = (): string => platform().dataPath('app-prefs.json')

// Reads the saved prefs once. index.ts awaits this before anything calls getPrefs().
export function loadPrefs(): Promise<void> {
  loading ??= (async () => {
    try {
      prefs = { ...DEFAULTS, ...(await readJson<Partial<AppPrefs>>(file())) }
    } catch {
      // nothing saved yet, or unreadable: defaults (as before)
    }
    prefs = { ...prefs, ...pending }
    loaded = true
    if (Object.keys(pending).length) save()
    pending = {}
  })()
  return loading
}

export function getPrefs(): AppPrefs {
  return prefs
}

// The renderer's prefs:set channel: a plain object, known keys of the right type only. `window`
// and `notify` are owned by the main process.
export function setPrefsFromRenderer(patch: unknown): void {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return
  const ok: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch))
    if (
      k in DEFAULTS &&
      k !== 'notify' &&
      k !== 'window' &&
      k !== 'movedCheckAt' &&
      k !== 'movedUrl' &&
      typeof v === typeof DEFAULTS[k as keyof AppPrefs]
    )
      ok[k] = v
  setPrefs(ok as Partial<AppPrefs>)
}

function save(): void {
  const text = prefs // snapshot now; writes run in order
  writes = writes.then(() => writeJsonAtomic(file(), text)).catch(() => {}) // not critical
}

// Before the load finished a patch is only remembered: writing now would put defaults over the file.
export function setPrefs(patch: Partial<AppPrefs>): void {
  prefs = { ...prefs, ...patch }
  if (!loaded) {
    pending = { ...pending, ...patch }
    return
  }
  save()
}

export const flushPrefs = (): Promise<void> => writes
