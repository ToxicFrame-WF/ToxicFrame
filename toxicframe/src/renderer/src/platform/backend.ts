// Entry of the hidden `backend` window (backend.html): runs the backend TypeScript (log watcher, auto-track, prices, timers).
import { emit, listen } from '@tauri-apps/api/event'
import { goInvisibleForQuit } from '../../../backend/wfmPresence.ts'
import { createTauriPlatform } from '../../../backend/platform/tauri.ts'
import {
  platform,
  setPlatform,
  readJson,
  writeJsonAtomic
} from '../../../backend/platform/platform.ts'
import { handle, startRpcServer } from '../../../backend/platform/rpc-server.ts'
import lzma from 'lzma/src/lzma-d-min.js'
import { worldHandlers } from '../../../backend/handlers/world.ts'
import { setWorldItemLookup } from '../../../backend/worldState.ts'
import { findItemImage, findItemName } from '../../../backend/gameData.ts'
import { itemHandlers } from '../../../backend/handlers/items.ts'
import { marketHandlers } from '../../../backend/handlers/market.ts'
import { getPrefs, loadPrefs } from '../../../backend/appPrefs.ts'
import { inventoryHandlers } from '../../../backend/handlers/inventory.ts'
import { notifyGameInfo, refreshInventory } from '../../../backend/inventory.ts'
import { loadTradeLog } from '../../../backend/tradeLog.ts'
import { loadStatsHistory } from '../../../backend/statsHistory.ts'
import { loadOrderBook } from '../../../backend/orderBook.ts'
import { loadKnownOrders } from '../../../backend/marketOrders.ts'
import { itemData } from '../../../backend/itemSources.ts'
import { allBrowseIcons } from '../../../backend/browseIcons.ts'
import { startMarketScan } from '../../../backend/marketScan.ts'
import { startLiveLoop, undercutRound } from '../../../backend/marketLive.ts'
import { logHandlers } from '../../../backend/handlers/log.ts'
import {
  setForegroundCheck,
  setGameEventHandler,
  setTradeHandler,
  startInventoryAutoRefresh
} from '../../../backend/logWatcher.ts'
import { autoTrackTrade } from '../../../backend/autoTrack.ts'
import { rivenHandlers } from '../../../backend/handlers/rivens.ts'
import { refreshItemData } from '../../../backend/itemSources.ts'
import { startSniper } from '../../../backend/rivenSniper.ts'
import { appHandlers } from '../../../backend/handlers/app.ts'
import { overlayHandlers } from '../../../backend/handlers/overlay.ts'
import {
  hideOverlay,
  getOverlayState,
  syncOverlayWindow,
  toggleInteractive
} from '../../../backend/overlay.ts'
import { startHotkeys } from '../../../backend/hotkeys.ts'
import { isWarframeRunning } from '../../../backend/gameProcess.ts'
import {
  onGameEvent,
  showRecommend,
  showRewards,
  startScreenWatch,
  toggleRivenPanel
} from '../../../backend/overlayFlow.ts'
import { isWarframeForeground } from '../../../backend/foreground.ts'
import { warmEngine } from '../../../backend/ocr.ts'
import { accountHandlers, startAccountEvents } from '../../../backend/handlers/account.ts'
import { wfmFetch, wfmUserAgent } from '../../../backend/wfm.ts'

async function main(): Promise<void> {
  setPlatform(await createTauriPlatform())
  setWorldItemLookup({ name: findItemName, image: findItemImage }) // reward names/pictures, as index.ts

  // prefs, trade log and stats history are read before anything uses them
  await Promise.all([loadPrefs(), loadTradeLog(), loadStatsHistory()])

  // later ports: add their handler tables here
  for (const table of [
    worldHandlers,
    itemHandlers,
    marketHandlers,
    accountHandlers,
    logHandlers,
    inventoryHandlers,
    rivenHandlers,
    appHandlers,
    overlayHandlers
  ]) {
    for (const [channel, fn] of Object.entries(table)) {
      if (channel === 'overlay:simulate' && !import.meta.env.DEV) continue // dev only
      handle(channel, fn)
    }
  }
  startAccountEvents()
  startSniper()
  // the app runs for days: re-check the weekly sources (each downloads only when due)
  setInterval(() => void refreshItemData(), 6 * 60 * 60 * 1000)
  setForegroundCheck(isWarframeForeground)
  setGameEventHandler(onGameEvent)
  // toggle and riven only act while Warframe is the active window
  const inGame = (f: () => void) => (): void => void isWarframeForeground().then((g) => g && f())
  void startHotkeys({
    interact: toggleInteractive,
    toggle: () => (getOverlayState().panel ? hideOverlay() : inGame(showRecommend)()),
    riven: inGame(toggleRivenPanel),
    rewards: inGame(() => void showRewards())
  })
  // after startup
  setTimeout(() => {
    // the overlay window lives only while Warframe runs
    const syncOverlay = (): void => void isWarframeRunning().then(syncOverlayWindow, () => {})
    syncOverlay()
    setInterval(syncOverlay, 5000)
    startScreenWatch() // idle until setupDone
    if (getPrefs().setupDone) void warmEngine()
  }, 5000)
  setTradeHandler((t) => void autoTrackTrade(t))
  void startInventoryAutoRefresh(() => {
    const p = getPrefs()
    if (p.setupDone && !p.manualInventory) void refreshInventory()
  }, notifyGameInfo)
  allBrowseIcons()
  void itemData() // item data is read synchronously by other modules
  void loadOrderBook()
  void loadKnownOrders()
  setTimeout(() => void startMarketScan(), 30_000)
  setInterval(() => void startMarketScan(), 6 * 3_600_000)
  setInterval(() => void startLiveLoop(), 60_000)
  setTimeout(() => void undercutRound(), 60_000)
  setInterval(() => void undercutRound(), 10 * 60_000)

  if (import.meta.env.DEV) {
    handle('debug:lzma', async () => {
      const res = await platform().fetch(
        'https://origin.warframe.com/PublicExport/index_en.txt.lzma'
      )
      const txt = lzma.LZMA_WORKER.decompress(new Uint8Array(await res.arrayBuffer()))
      return { status: res.status, firstLine: txt?.split('\n')[0] ?? null }
    })
    handle('debug:wfmTwice', async () => {
      const starts: number[] = []
      const p = platform()
      const orig = p.fetch
      p.fetch = (url, init) => (starts.push(Date.now()), orig(url, init))
      try {
        const res = await Promise.all(
          [0, 1].map(() => wfmFetch('https://api.warframe.market/v2/versions'))
        )
        return { starts, statuses: res.map((r) => r.status), ua: wfmUserAgent() }
      } finally {
        p.fetch = orig
      }
    })
    handle('debug:fs', async () => {
      const p = platform()
      const path = p.dataPath('debug-check.json')
      await writeJsonAtomic(path, { hello: 'tauri' })
      const back = await readJson(path)
      const listed = await p.list('.')
      await p.remove(path)
      return { back, listed, existsAfter: await p.exists(path), sample: p.dataPath('x') }
    })
    handle('debug:ws', (url: string, send?: string) => {
      return new Promise((resolve) => {
        const log: string[] = []
        const s = platform().openSocket(url, {
          protocols: ['wfm'],
          headers: { 'User-Agent': wfmUserAgent() }
        })
        s.onopen = () => {
          log.push('open')
          if (send) s.send(send)
          setTimeout(() => s.close(), 5000)
        }
        s.onmessage = (t) => log.push('msg ' + t.slice(0, 200))
        s.onerror = (e) => log.push('error ' + e)
        s.onclose = () => resolve(log.concat('close'))
      })
    })
    handle('debug:broadcast', (tag: string) => {
      platform().emit('debug:tick', { tag, at: Date.now() })
    })
  }

  // Rust asks before it exits (tray.rs quit_app); it exits anyway after 2 s
  await listen('app:quit', () => {
    void goInvisibleForQuit()
      .catch(() => {})
      .finally(() => void emit('app:quit-done'))
  })
  await startRpcServer()
  await emit('backend:ready')
}

main().catch((e) => console.error('backend failed to start', e))
