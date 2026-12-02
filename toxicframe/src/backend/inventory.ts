// Owned inventory from the Rust helper (src-tauri/helper, called via inventory_fetch).
// The helper reads the game's session from memory, asks DE's server for the inventory and
// prints the relevant parts as JSON. It only runs when triggered (Refresh button, later
// loading screens), never on a timer. The session itself never reaches this process.

import { getGameInfo } from './logWatcher'
import { helperErrorMessage } from './helperErrors'
import { platform } from './platform/platform'
import { recordSnapshot } from './statsHistory'
import { toData, relicTotal, type HelperOutput, type InventoryData } from './inventoryData'

export { toData }
export type { InventoryData }

export interface InventoryStatus {
  state: 'none' | 'loading' | 'ok' | 'error'
  error?: string
  data?: InventoryData
  fromCache?: boolean // data was loaded from disk at startup, not refreshed in this session
  accountName?: string
  lastLoadAt?: number
}

let status: InventoryStatus = { state: 'none' }
let running: Promise<InventoryStatus> | null = null
let cacheRead: Promise<void> | null = null

const cacheFile = (): string => platform().dataPath('inventory.json')

const withGame = (s: InventoryStatus): InventoryStatus => ({ ...s, ...getGameInfo() })

function broadcast(): void {
  platform().emit('inventory:updated', withGame(status))
}

// Called when the log reports a login or a finished loading screen.
// Loads the cache first: the startup log replay fires this before any page asked, and a
// broadcast of the empty status would overwrite the cached inventory the pages already got.
export const notifyGameInfo = (): void => void loadCache().then(broadcast)

// Last successful pull, saved so the app shows it after a restart. Every caller waits for the
// same read; returning early while it runs answered a second window with an empty status.
const loadCache = (): Promise<void> => (cacheRead ??= readCache())

async function readCache(): Promise<void> {
  try {
    const text = await platform().readText(cacheFile())
    if (text === null) return
    const saved = JSON.parse(text) as { fetchedAt: number; output: HelperOutput }
    if (status.state === 'none')
      status = { state: 'ok', data: toData(saved.output, saved.fetchedAt), fromCache: true }
  } catch {
    // nothing saved yet
  }
}

export async function getInventory(): Promise<InventoryStatus> {
  await loadCache()
  return withGame(status)
}

// One run at a time; a second click while running gets the same result.
export function refreshInventory(): Promise<InventoryStatus> {
  if (running) return running
  running = (async () => {
    await loadCache()
    status = { ...status, state: 'loading', error: undefined }
    broadcast()
    try {
      const res = await platform().runInventoryHelper()
      if (!res.ok) throw new Error(helperErrorMessage(res.code))
      let output: HelperOutput
      try {
        output = JSON.parse(res.json) as HelperOutput
      } catch {
        throw new Error('The inventory helper returned unreadable data.')
      }
      const fetchedAt = Date.now()
      status = { state: 'ok', data: toData(output, fetchedAt), fromCache: false }
      // Full output kept on disk for later features (mastery helper etc.). It holds no session data.
      await platform()
        .writeTextAtomic(cacheFile(), JSON.stringify({ fetchedAt, output }))
        .catch(() => {})
      recordSnapshot(output.inventory ?? {}, relicTotal(output.relics))
    } catch (e) {
      status = { ...status, state: 'error', error: (e as Error).message }
    }
    broadcast()
    return withGame(status)
  })().finally(() => {
    running = null
  })
  return running
}
