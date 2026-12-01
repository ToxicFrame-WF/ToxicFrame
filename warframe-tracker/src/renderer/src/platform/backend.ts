// Entry of the hidden `backend` window (backend.html): Tauri's replacement for Electron's main process.
import { emit } from '@tauri-apps/api/event'
import { createTauriPlatform } from '../../../main/platform/tauri.ts'
import {
  platform,
  setPlatform,
  readJson,
  writeJsonAtomic
} from '../../../main/platform/platform.ts'
import { handle, startRpcServer } from '../../../main/platform/rpc-server.ts'
import lzma from 'lzma/src/lzma-d-min.js'
import { worldHandlers } from '../../../main/handlers/world.ts'
import { setWorldItemLookup } from '../../../main/worldState.ts'
import { findItemImage, findItemName } from '../../../main/gameData.ts'
import { itemHandlers } from '../../../main/handlers/items.ts'
import { marketHandlers } from '../../../main/handlers/market.ts'
import { getPrefs, loadPrefs } from '../../../main/appPrefs.ts'
import { inventoryHandlers } from '../../../main/handlers/inventory.ts'
import { notifyGameInfo, refreshInventory } from '../../../main/inventory.ts'
import { loadTradeLog } from '../../../main/tradeLog.ts'
import { loadStatsHistory } from '../../../main/statsHistory.ts'
import { loadOrderBook } from '../../../main/orderBook.ts'
import { loadKnownOrders } from '../../../main/marketOrders.ts'
import { itemData } from '../../../main/itemSources.ts'
import { allBrowseIcons } from '../../../main/browseIcons.ts'
import { startMarketScan } from '../../../main/marketScan.ts'
import { startLiveLoop, undercutRound } from '../../../main/marketLive.ts'
import { logHandlers } from '../../../main/handlers/log.ts'
import {
  setForegroundCheck,
  setGameEventHandler,
  setTradeHandler,
  startInventoryAutoRefresh
} from '../../../main/logWatcher.ts'
import { autoTrackTrade } from '../../../main/autoTrack.ts'
import { rivenHandlers } from '../../../main/handlers/rivens.ts'
import { startSniper } from '../../../main/rivenSniper.ts'
import { appHandlers } from '../../../main/handlers/app.ts'
import { overlayHandlers } from '../../../main/handlers/overlay.ts'
import { ensureWindow, registerOverlayHotkey } from '../../../main/overlay.ts'
import {
  onGameEvent,
  showRecommend,
  startScreenWatch,
  toggleRivenPanel
} from '../../../main/overlayFlow.ts'
import { isWarframeForeground } from '../../../main/foreground.ts'
import { warmOcr } from '../../../main/ocr.ts'
import { accountHandlers, startAccountEvents } from '../../../main/handlers/account.ts'
import { wfmFetch, wfmUserAgent } from '../../../main/wfm.ts'

async function main(): Promise<void> {
  setPlatform(await createTauriPlatform())
  setWorldItemLookup({ name: findItemName, image: findItemImage }) // reward names/pictures, as index.ts

  // prefs, trade log and stats history are read before anything uses them (same as Electron's index.ts)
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
  setForegroundCheck(isWarframeForeground)
  setGameEventHandler(onGameEvent)
  registerOverlayHotkey(isWarframeForeground, showRecommend, toggleRivenPanel)
  // after startup, as Electron's index.ts
  setTimeout(() => {
    ensureWindow()
    startScreenWatch() // idle until setupDone
    if (getPrefs().setupDone) warmOcr()
  }, 5000)
  setTradeHandler((t) => void autoTrackTrade(t))
  void startInventoryAutoRefresh(() => {
    const p = getPrefs()
    if (p.setupDone && !p.manualInventory) void refreshInventory() // as Electron's index.ts
  }, notifyGameInfo)
  allBrowseIcons()
  void itemData() // item data is read synchronously by other modules
  void loadOrderBook()
  void loadKnownOrders()
  // same timers as Electron's index.ts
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

  await startRpcServer()
  await emit('backend:ready')
}

main().catch((e) => console.error('backend failed to start', e))
