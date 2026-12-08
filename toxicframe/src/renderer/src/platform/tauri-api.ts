import {
  getCurrentWindow,
  availableMonitors,
  currentMonitor,
  primaryMonitor
} from '@tauri-apps/api/window'
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi'
import { fitInto, monitorLabels, titleBarOnScreen, type Screen } from '../monitors'
import { openUrl } from '@tauri-apps/plugin-opener'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { relaunch } from '@tauri-apps/plugin-process'
import { rpc, onBackend } from './rpc-client'
import { confirmBox } from '../components/confirmBox'
import { getSettings, importLegacySettings } from '../settings'

// window.api for the Tauri build. Later steps add real functions to `ported`.
// Members that are not invoke-style in the api (callers expect no Promise):
//  - on*: subscribe, return an unsubscribe function
//  - send-style (fire-and-forget, return void): see FIRE_AND_FORGET
// There are no sync values or plain properties on the api object.
const ported: Record<string, (...args: never[]) => unknown> = {}

// api name -> IPC channel (same names as window.api in api.d.ts); later ports add rows
const CHANNELS: Record<string, string> = {
  getWorldState: 'worldstate:get',
  getArbitrations: 'arbitrations:get',
  getArbitrationForecast: 'arbitrations:forecast',
  getAcrithisWares: 'weekly:acrithis',
  getRelics: 'relics:list',
  getRelicDrops: 'relics:drops',
  getItemMeta: 'items:meta',
  getSyndicateShop: 'syndicates:shop',
  getPlanetIcons: 'icons:planets',
  getVoidTraceIcon: 'icons:voidTraces',
  getMasteryIcons: 'mastery:icons',
  getItemIcons: 'icons:items',
  getWikiAcquisition: 'wiki:acquisition',
  getMasteryCatalog: 'mastery:catalog',
  getStarchartData: 'mastery:starchart',
  getInventoryMeta: 'inventory:meta',
  getModDetail: 'inventory:modDetail',
  getWarframeDetail: 'inventory:warframeDetail',
  getItemDetail: 'inventory:itemDetail',
  getResourceCatalog: 'inventory:resources',
  getArchonShards: 'inventory:shards',
  getCraftables: 'crafting:catalog',
  getRecipeMap: 'crafting:recipes',
  getPrice: 'prices:get',
  getCachedPrices: 'prices:cached',
  getMyOrders: 'market:myOrders',
  getSavedOrders: 'market:savedOrders',
  getMyContracts: 'market:myContracts',
  getSavedContracts: 'market:savedContracts',
  updateContract: 'contract:update',
  removeContract: 'contract:remove',
  setAllContractsVisible: 'contract:allVisible',
  createContract: 'contract:create',
  updateOrder: 'market:updateOrder',
  closeOrder: 'market:closeOrder',
  createOrder: 'market:createOrder',
  deleteOrder: 'market:deleteOrder',
  getItemOrders: 'market:orders',
  getTopOrders: 'market:top',
  getMarketStats: 'market:stats',
  getMarketHistory: 'market:history',
  getLiveDeals: 'market:live',
  watchMarket: 'market:watch',
  refreshMarketRow: 'market:refreshRow',
  startMarketScan: 'market:scan',
  getWfmStatus: 'wfm:status',
  wfmLogin: 'wfm:login',
  wfmLogout: 'wfm:logout',
  getTrades: 'trades:list',
  getArbiState: 'arbi:get',
  getArbiRuns: 'arbi:runs',
  getArchimedeaRuns: 'weekly:archimedea',
  getStatsHistory: 'stats:history',
  getInventory: 'inventory:get',
  refreshInventory: 'inventory:refresh',
  importAlecaFrame: 'import:alecaframe',
  undoLastImport: 'import:undo',
  getWfmPresence: 'wfm:presence:get',
  getWfmPublicStatus: 'wfm:presence:public',
  setWfmPresence: 'wfm:presence:set',
  setWfmPresenceAuto: 'wfm:presence:auto',
  listenWfmPresence: 'wfm:presence:listen',
  getRivenGrades: 'rivens:grades',
  getRivenData: 'rivens:data',
  getRivenCatalog: 'rivens:catalog',
  searchRivenAuctions: 'rivens:search',
  getRivenHistory: 'rivens:history',
  sniperList: 'sniper:list',
  sniperAdd: 'sniper:add',
  sniperUpdate: 'sniper:update',
  sniperDelete: 'sniper:delete',
  getNotifyConfig: 'notify:getConfig',
  setNotifyConfig: 'notify:setConfig',
  testNotify: 'notify:test',
  getOverlayState: 'overlay:get',
  getPanelState: 'overlay:panelState',
  resetOverlayPositions: 'overlay:resetPositions',
  getOverlayHotkeys: 'overlay:getHotkeys',
  setOverlayHotkey: 'overlay:setHotkey',
  pauseHotkeys: 'overlay:pauseHotkeys'
}

// on* members that are real: api name -> backend event (payload goes to the callback as is)
const EVENTS: Record<string, string> = {
  onPriceUpdates: 'prices:update',
  onMarketProgress: 'market:progress',
  onLiveDeals: 'market:live',
  onWfmPresence: 'wfm:presence',
  onArbiShow: 'arbi:show',
  onArbiState: 'arbi:state',
  onArbiRuns: 'arbi:runs',
  onArchimedeaRuns: 'weekly:archimedea',
  onTradesChanged: 'trades:changed',
  onTradeTracked: 'trade:tracked',
  onInventory: 'inventory:updated',
  onFinderPrefill: 'finder:prefill',
  onNavigate: 'nav:page',
  onOverlayState: 'overlay:state',
  onPanelData: 'panel:data',
  onPanelInteractive: 'panel:interactive'
}
for (const [name, channel] of Object.entries(CHANNELS)) {
  ported[name] = (...args: unknown[]) => rpc(channel, ...args)
}
// send-style channel that is ported: call the backend, return void
ported.findSimilarRiven = (f: never) => void rpc('riven:find', f)
ported.notify = (n: never) => void rpc('notify:send', n)
ported.closeOverlay = () => void rpc('overlay:close')
ported.panelSize = (n: never, w: never, h: never) => void rpc('overlay:panelSize', n, w, h)
ported.previewOverlay = (k: never) => void rpc('overlay:preview', k)
ported.simulateGameEvent = (ev: never) => void rpc('overlay:simulate', ev)

// Window controls belong to the page in Tauri.
// The settings page mirrors closeWarning / startMonitor here through setAppPrefs.
let closeWarning = false
let closeToTray = false
let startMonitor = getSettings().startMonitor
async function screens(): Promise<Screen[]> {
  const [all, main] = await Promise.all([availableMonitors(), primaryMonitor()])
  return all.map((m) => ({
    name: m.name ?? '',
    rect: { ...m.position, ...m.size },
    area: { ...m.workArea.position, ...m.workArea.size },
    primary: m.name === main?.name
  }))
}
// Opens the main window maximized on a monitor (owner's choice); its normal size is shrunk to fit
// there, so un-maximizing keeps it on that monitor. false when that monitor is not connected.
async function placeOn(name: string): Promise<boolean> {
  const target = (await screens()).find((s) => s.name === name)
  if (!target) return false
  const w = getCurrentWindow()
  if (await w.isMaximized()) await w.unmaximize()
  const [outer, inner] = await Promise.all([w.outerSize(), w.innerSize()])
  const r = fitInto(outer, target.area)
  // setSize is the inner size: leave room for the frame (Windows' invisible resize borders)
  await w.setSize(
    new PhysicalSize(
      r.width - (outer.width - inner.width),
      r.height - (outer.height - inner.height)
    )
  )
  await w.setPosition(new PhysicalPosition(r.x, r.y))
  await w.maximize()
  return true
}
// a saved place with the title bar off every monitor (e.g. an unplugged one): back to the main one.
// A maximized window is skipped: at start it reports its un-maximized place, which can stick out of
// its monitor (it moved the owner's window off a lower side monitor), and Windows maximizes it onto
// a connected monitor anyway.
async function rescueOffScreen(): Promise<void> {
  const w = getCurrentWindow()
  if (await w.isMaximized()) return
  const [pos, size, all] = await Promise.all([w.outerPosition(), w.outerSize(), screens()])
  if (
    titleBarOnScreen(
      { ...pos, ...size },
      all.map((s) => s.area)
    )
  )
    return
  const main = all.find((s) => s.primary) ?? all[0]
  if (main) await placeOn(main.name)
}
ported.setAppPrefs = (p: {
  closeWarning?: boolean
  closeToTray?: boolean
  startMonitor?: string
}) => {
  closeWarning = !!p?.closeWarning
  if (!!p?.closeToTray !== closeToTray || p?.closeToTray === undefined) {
    closeToTray = !!p?.closeToTray
    void invoke('set_close_to_tray', { on: closeToTray }).catch(() => {})
  }
  // a newly picked monitor applies right away (the start is handled below)
  const pick = p?.startMonitor ?? ''
  if (pick !== startMonitor) {
    startMonitor = pick
    if (pick) void placeOn(pick).catch(() => {})
  }
  void rpc('prefs:set', p)
}
// every start: onto the picked monitor; otherwise, or when it is gone, only make sure the
// restored window can still be grabbed (settings.ts loads before window.api, so not via setAppPrefs)
// main window only: the overlay panels load this page too
// The window-state plugin only puts a maximized window back when a corner of its un-maximized
// place lies on a monitor; a normal size bigger than a small side monitor fails that and Windows
// picks the main one. So the page remembers the monitor it was last maximized on and moves it back.
const LAST_MONITOR = 'toxicframe.lastMonitor'
async function noteMonitor(): Promise<void> {
  if (!(await getCurrentWindow().isMaximized())) return
  const name = (await currentMonitor())?.name
  if (name) localStorage.setItem(LAST_MONITOR, name)
}
async function backToLastMonitor(): Promise<boolean> {
  const last = localStorage.getItem(LAST_MONITOR)
  if (!last || !(await getCurrentWindow().isMaximized())) return false
  if ((await currentMonitor())?.name === last) return true
  return placeOn(last) // false when that monitor is gone
}
if (getCurrentWindow().label === 'main')
  void (async () => {
    if (!(startMonitor && (await placeOn(startMonitor))) && !(await backToLastMonitor()))
      await rescueOffScreen()
    // only after the start placement, so the plugin's fallback spot isn't remembered
    let t: ReturnType<typeof setTimeout> | undefined
    const later = (): void => {
      clearTimeout(t)
      t = setTimeout(() => void noteMonitor().catch(() => {}), 500)
    }
    await getCurrentWindow().onMoved(later)
    await getCurrentWindow().onResized(later)
    later()
  })().catch(() => {})
ported.listMonitors = async () => monitorLabels(await screens())
ported.minimizeWindow = () => void getCurrentWindow().minimize()
ported.maximizeWindow = () => void getCurrentWindow().toggleMaximize()
ported.closeWindow = () => void getCurrentWindow().close()
ported.isMaximized = () => getCurrentWindow().isMaximized()
ported.onMaximize = (cb: (m: boolean) => void) => {
  const un = getCurrentWindow().onResized(() => void getCurrentWindow().isMaximized().then(cb))
  return () => void un.then((f) => f())
}
// Windows' own clock setting (registry); the WebView's locale is the fallback
ported.getHour12 = async () =>
  (await invoke<boolean | null>('system_hour12').catch(() => null)) ??
  new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ??
  null
ported.getAppVersion = () => getVersion()
ported.checkForUpdates = async (): Promise<UpdateResult> => {
  try {
    const found = await invoke<{ version: string } | null>('update_check', {
      channel: getSettings().updateChannel
    })
    if (!found) return 'none'
    const ok = await confirmBox({
      title: 'Update available',
      message: `ToxicFrame ${found.version} is available. Update now?`,
      confirm: 'Update now'
    })
    if (!ok) return 'declined'
    await invoke('update_install')
    await relaunch()
    return 'installing'
  } catch (e) {
    console.warn('update check failed', e)
    return 'error'
  }
}
if ('__TAURI_INTERNALS__' in window && getCurrentWindow().label === 'main') {
  let closing = false
  void getCurrentWindow().onCloseRequested((e) => {
    // Tauri's onCloseRequested destroys the window unless prevented: with the tray on,
    // prevent it and let Rust hide the window instead
    if (closeToTray) return e.preventDefault()
    if (!closeWarning) return
    e.preventDefault()
    if (closing) return // a second click while the box is open
    closing = true
    void confirmBox({
      title: 'Close ToxicFrame?',
      message: 'Prices and timers stop updating while the app is closed.',
      confirm: 'Close ToxicFrame'
    }).then((ok) => {
      closing = false
      if (ok) void getCurrentWindow().destroy()
    })
  })

  // update check a little after start; failures are only a console warning
  setTimeout(() => void ported.checkForUpdates(), 15000)

  // only https links go to the browser
  const open = (url: string): void => {
    if (url.startsWith('https://')) void openUrl(url)
  }
  window.open = (url?: string | URL) => {
    if (url) open(String(url))
    return null
  }
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.(
        'a[target="_blank"]'
      ) as HTMLAnchorElement | null
      if (!a) return
      e.preventDefault()
      open(a.href)
    },
    true
  ) // capture: runs even when a component stops the click from bubbling
}

const FIRE_AND_FORGET = new Set<string>([])

// only inside Tauri (the page can also be opened in a plain browser)
if ('__TAURI_INTERNALS__' in window) {
  window.api = new Proxy({} as Window['api'], {
    get(_t, name) {
      if (typeof name !== 'string') return undefined
      if (name in ported) return ported[name]
      if (name in EVENTS) return (cb: (p: unknown) => void) => onBackend(EVENTS[name], cb)
      if (/^on[A-Z]/.test(name)) return () => () => {}
      if (FIRE_AND_FORGET.has(name)) return () => undefined
      return () => Promise.reject(new Error(`${name}: not ported to Tauri yet`))
    }
  })
}

// once, main window only: bring in the Electron build's settings.json (copied by the Rust migration)
if ('__TAURI_INTERNALS__' in window) {
  void (async () => {
    try {
      if (getCurrentWindow().label !== 'main' || localStorage.getItem('toxicframe.settings')) return
      const text = await rpc('settings:legacy')
      if (typeof text !== 'string') return
      importLegacySettings(text)
      const n = (JSON.parse(text) as { notify?: Record<string, unknown> }).notify
      const chat = (n?.templates as { chat?: unknown } | undefined)?.chat
      if (n && typeof n === 'object')
        await rpc('notify:setConfig', {
          routes: typeof n.routes === 'object' && n.routes ? n.routes : undefined,
          templates: typeof chat === 'string' ? { chat } : undefined,
          chatOnlyBackground:
            typeof n.chatOnlyBackground === 'boolean' ? n.chatOnlyBackground : undefined
        })
    } catch {
      /* no legacy settings, or unreadable: keep the defaults */
    }
  })()
}

// dev only: poke the backend from devtools (see backend.ts debug:* handlers)
if (import.meta.env.DEV && '__TAURI_INTERNALS__' in window) {
  const tf = { rpc, events: [] as unknown[] }
  ;(window as unknown as { __tf: typeof tf }).__tf = tf
  onBackend('debug:tick', (p) => tf.events.push(p))
}

export {} // a module, so `ported` stays file-local
