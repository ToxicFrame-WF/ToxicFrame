import { getPrice, getCachedPrices, getBookEntry } from '../orderBook'
import { setSiblings } from '../orderBookLogic'
import {
  getMyOrders,
  getSavedOrders,
  getTopOrders,
  getItemOrders,
  updateOrder,
  closeOrder,
  createOrder,
  deleteOrder,
  type NewOrder,
  type OrderEdit
} from '../marketOrders'
import {
  getMyContracts,
  getSavedContracts,
  updateContract,
  removeContract,
  setAllContractsVisible,
  createContract
} from '../marketContracts'
import { checkContractChange, checkContractCreate } from '../contractInput'
import {
  loadMarketStats,
  getMarketStats,
  getMarketHistory,
  prioritizeMarketItem,
  startMarketScan
} from '../marketScan'
import { getLiveDeals, watchMarket, publishNow } from '../marketLive'

// Looking at an item in Buy / Sell also warms its set and parts, so a set row stays live.
async function refreshSiblings(slug: string, maxAge = 60_000, withSelf = false): Promise<void> {
  const all = setSiblings(slug, getMarketStats().sets)
  // best effort: one failed item doesn't stop the others
  for (const s of withSelf ? [slug, ...all] : all)
    await getBookEntry(s, maxAge, 0, true).catch(() => null)
}

// Price and order IPC handlers shared by the Electron main process and the Tauri backend webview.
export const marketHandlers: Record<string, (...args: never[]) => unknown> = {
  'prices:get': (slug: string, force?: boolean, rank?: number) => getPrice(slug, force, rank),
  'prices:cached': () => getCachedPrices(),
  'market:myOrders': () => getMyOrders(),
  'market:savedOrders': () => getSavedOrders(),
  'market:myContracts': () => getMyContracts(),
  'market:savedContracts': () => getSavedContracts(),
  'contract:update': (id: string, change: unknown) => {
    const c = checkContractChange(change)
    return c.ok ? updateContract(String(id), c.value) : { ok: false, error: c.error }
  },
  'contract:remove': (id: string) => removeContract(String(id)),
  'contract:allVisible': (visible: boolean) => setAllContractsVisible(!!visible),
  'contract:create': (body: unknown) => {
    const c = checkContractCreate(body)
    return c.ok ? createContract(c.value) : { ok: false, error: c.error }
  },
  'market:updateOrder': (id: string, edit: OrderEdit) => updateOrder(String(id), edit),
  'market:closeOrder': (id: string, qty: number) => closeOrder(String(id), Number(qty)),
  'market:createOrder': (o: NewOrder) => createOrder(o),
  'market:deleteOrder': (id: string) => deleteOrder(String(id)),
  'market:orders': (slug: string) => {
    prioritizeMarketItem(String(slug)) // an item looked at in Buy / Sell gets fresh statistics first
    void refreshSiblings(String(slug))
    return getItemOrders(slug)
  },
  // Market activity's refresh button: re-fetch one row (and its set / parts), then publish at once
  'market:refreshRow': async (slug: string) => {
    await refreshSiblings(String(slug), 10_000, true)
    await publishNow()
  },
  'market:top': (slug: string) => getTopOrders(slug),
  'market:stats': async () => (await loadMarketStats(), getMarketStats()),
  'market:history': async () => (await loadMarketStats(), getMarketHistory()),
  'market:live': () => getLiveDeals(),
  'market:watch': (open: boolean) => watchMarket(Boolean(open)),
  'market:scan': () => {
    void startMarketScan() // runs in the background; progress arrives as market:progress
  }
}
