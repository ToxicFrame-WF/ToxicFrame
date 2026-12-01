import { execFile } from 'child_process'
import { setPlatform } from './platform/platform'
import { electronPlatform } from './platform/electron'
import { allBrowseIcons, onIconsUpdated } from './browseIcons'
import { autoTrackTrade } from './autoTrack'
import { loadTradeLog } from './tradeLog'
import { app, shell, BrowserWindow, ipcMain, dialog, screen } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { resetGameDataImages, findItemName, findItemImage } from './gameData'
import { loadOrderBook } from './orderBook'
import { marketHandlers } from './handlers/market'
import { setWorldItemLookup } from './worldState'
import { worldHandlers } from './handlers/world'
import { getPrefs, loadPrefs, setPrefs } from './appPrefs'
import { logHandlers } from './handlers/log'
import { appHandlers, SEND_ONLY } from './handlers/app'
import { movedUrl, saveSettingsFile } from './movedCheck'
import { notifyGameInfo, refreshInventory } from './inventory'
import { inventoryHandlers } from './handlers/inventory'
import {
  startInventoryAutoRefresh,
  setTradeHandler,
  setForegroundCheck,
  setGameEventHandler,
  stopInventoryAutoRefresh
} from './logWatcher'
import { resetMasteryCache } from './masteryData'
import { itemData } from './itemSources'
import { itemHandlers } from './handlers/items'

import { resetInventoryMetaImages } from './inventoryMeta'
import { resetCraftingCache } from './craftingData'
import { loadStatsHistory } from './statsHistory'
import { startMarketScan } from './marketScan'
import { startLiveLoop, undercutRound } from './marketLive'
import { rivenHandlers } from './handlers/rivens'
import { startSniper } from './rivenSniper'
import { accountHandlers, startAccountEvents } from './handlers/account'
import { loadKnownOrders } from './marketOrders'
import { destroyOverlay, ensureWindow, registerOverlayHotkey } from './overlay'
import { overlayHandlers } from './handlers/overlay'
import { shutdownOcr, warmOcr } from './ocr'
import { isWarframeForeground } from './foreground'
import { onGameEvent, showRecommend, startScreenWatch, toggleRivenPanel } from './overlayFlow'

// One data folder for dev and installed builds: "ToxicFrame", or the pre-rename folder where it already exists
const legacyData = join(app.getPath('appData'), 'warframe-tracker')
app.setPath(
  'userData',
  existsSync(legacyData) ? legacyData : join(app.getPath('appData'), 'ToxicFrame')
)

setWorldItemLookup({ name: findItemName, image: findItemImage })
setPlatform(electronPlatform) // dataPath reads userData per call, so it follows the setPath above

function createWindow(): void {
  // reopen where it was left, if that spot is still on a connected monitor
  const saved = getPrefs().window
  const onScreen =
    !!saved &&
    screen.getAllDisplays().some((d) => {
      const b = d.workArea
      return (
        saved.x < b.x + b.width - 100 &&
        saved.x + saved.width > b.x + 100 &&
        saved.y >= b.y - 10 &&
        saved.y < b.y + b.height - 50
      )
    })
  const width = onScreen ? saved.width : 1280
  const height = onScreen ? saved.height : 800

  // Optionally open on a secondary monitor (centered there) when there is one.
  const position: { x?: number; y?: number } = onScreen ? { x: saved.x, y: saved.y } : {}
  if (!onScreen && getPrefs().moveToSecondary) {
    const primary = screen.getPrimaryDisplay()
    const other = screen.getAllDisplays().find((d) => d.id !== primary.id)
    if (other) {
      position.x = Math.round(other.bounds.x + (other.bounds.width - width) / 2)
      position.y = Math.round(other.bounds.y + (other.bounds.height - height) / 2)
    }
  }

  const mainWindow = new BrowserWindow({
    width,
    height,
    ...position,
    show: false,
    autoHideMenuBar: true,
    frame: false, // custom title bar in the renderer (see App.tsx header)
    backgroundColor: '#0b0e18',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // dev runs electron.exe, so Windows shows its logo in the taskbar for our app id unless told otherwise
  if (is.dev && process.platform === 'win32')
    mainWindow.setAppDetails({
      appId: 'com.toxicframe.app',
      appIconPath: join(app.getAppPath(), 'build/icon.ico')
    })
  mainWindow.on('closed', destroyOverlay) // the hidden overlay must not keep the app alive
  mainWindow.on('ready-to-show', () => {
    if (onScreen && saved.maximized) mainWindow.maximize()
    mainWindow.show()
  })
  // remember size, place and maximized state for next start (normal bounds, so un-maximizing later
  // goes back to the size you had)
  const remember = (): void => {
    const b = mainWindow.getNormalBounds()
    setPrefs({
      window: { ...b, maximized: mainWindow.isMaximized() || mainWindow.isFullScreen() }
    })
  }

  // Tell the renderer when the maximize state changes, so its button icon can follow.
  const sendMaxState = (): void =>
    mainWindow.webContents.send('window:maximized', mainWindow.isMaximized())
  mainWindow.on('maximize', sendMaxState)
  mainWindow.on('unmaximize', sendMaxState)

  // "Show warning when trying to close the main app window"
  let confirmed = false
  mainWindow.on('close', (e) => {
    if (confirmed || !getPrefs().closeWarning) return remember()
    e.preventDefault()
    dialog
      .showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Close ToxicFrame', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: 'Close ToxicFrame?',
        detail: 'Prices and timers stop updating while the app is closed.'
      })
      .then((r) => {
        if (r.response === 0) {
          remember()
          confirmed = true
          mainWindow.close()
        }
      })
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    // only web pages: file:// or app protocols could start programs
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Linux: XWayland keeps always-on-top, click-through and xdotool working for the overlay.
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11')

// One copy only: two would both watch EE.log and double-close trades.
const gotLock = app.requestSingleInstanceLock()
if (gotLock)
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows().find((x) => !x.isAlwaysOnTop()) // not the overlay
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  })
else app.quit()

// prefs, trade log and stats history are read before anything (window position, handlers, log watcher) uses them
Promise.all([app.whenReady(), loadPrefs(), loadTradeLog(), loadStatsHistory()]).then(() => {
  if (!gotLock) return // quitting: start nothing
  electronApp.setAppUserModelId('com.toxicframe.app') // must match appId in electron-builder.yml, or Windows drops notifications

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Custom window controls (the native frame is disabled).
  ipcMain.on('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  ipcMain.on('window:maximize', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (w) w.isMaximized() ? w.unmaximize() : w.maximize()
  })
  ipcMain.on('window:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())
  ipcMain.handle(
    'window:isMaximized',
    (e) => BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false
  )

  // Electron-only bridge to the Tauri build (settings file, "has moved" notice)
  ipcMain.on('settings:save', (_e, json: unknown) => saveSettingsFile(json))
  ipcMain.handle('moved:check', () => movedUrl())

  // Data for the UI
  for (const [ch, fn] of Object.entries({
    ...worldHandlers,
    ...itemHandlers,
    ...marketHandlers,
    ...accountHandlers,
    ...logHandlers,
    ...inventoryHandlers,
    ...rivenHandlers,
    ...appHandlers,
    ...overlayHandlers
  })) {
    if (ch === 'overlay:simulate' && !is.dev) continue // dev only
    const run = (...a: unknown[]): unknown => (fn as (...x: unknown[]) => unknown)(...a)
    if (SEND_ONLY.has(ch)) ipcMain.on(ch, (_e, ...a) => void run(...a))
    else ipcMain.handle(ch, (_e, ...a) => run(...a))
  }
  onIconsUpdated(() => {
    resetGameDataImages()
    resetMasteryCache()
    resetCraftingCache()
    resetInventoryMetaImages()
  })
  allBrowseIcons() // load the browse.wf picture map (downloads it on first run)
  void itemData() // the overlay, auto-track and world state read item data synchronously
  setForegroundCheck(isWarframeForeground)
  // Re-read the inventory when a loading screen finishes (see logWatcher).
  startInventoryAutoRefresh(() => {
    const p = getPrefs()
    if (p.setupDone && !p.manualInventory) void refreshInventory() // not before setup; manual: Refresh only
  }, notifyGameInfo)
  setTradeHandler((t) => void autoTrackTrade(t))
  setGameEventHandler(onGameEvent)
  registerOverlayHotkey(isWarframeForeground, showRecommend, toggleRivenPanel)
  // after the main window, so they do not slow the start
  setTimeout(() => {
    ensureWindow()
    startScreenWatch() // idle until setupDone
    if (getPrefs().setupDone) warmOcr()
  }, 5000)
  // Windows' own clock setting (Region > Short time), e.g. "HH:mm" = 24-hour; null elsewhere
  ipcMain.handle(
    'system:hour12',
    () =>
      new Promise<boolean | null>((done) => {
        if (process.platform !== 'win32') return done(null)
        execFile(
          'reg',
          ['query', 'HKCU\\Control Panel\\International', '/v', 'sShortTime'],
          (err, out) => {
            const fmt = err ? null : /sShortTime\s+REG_SZ\s+(.+)/.exec(out)?.[1]
            done(fmt ? !fmt.includes('H') : null)
          }
        )
      })
  )
  startSniper()
  startAccountEvents()
  void loadOrderBook()
  void loadKnownOrders()

  createWindow()
  // the market scan starts with the app, after startup's own requests, so Market activity is
  // usually ready by the time it is opened
  setTimeout(() => void startMarketScan(), 30_000)
  setInterval(() => void startMarketScan(), 6 * 3_600_000) // only stale items are fetched again
  // online prices for Market activity: runs while the page is open or deal alerts are on; this
  // starts it within a minute of deal alerts being switched on
  setInterval(() => void startLiveLoop(), 60_000)
  setTimeout(() => void undercutRound(), 60_000)
  setInterval(() => void undercutRound(), 10 * 60_000)

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopInventoryAutoRefresh()
  shutdownOcr()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
