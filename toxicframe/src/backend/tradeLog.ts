import { platform, readJson } from './platform/platform.ts'
import { mergeDays, mergeTrades, parseAlecaFrame, removeImported } from './afImport.ts'
import { getStatsHistory, loadStatsHistory, updateStatsHistory } from './statsHistory.ts'
import { localDay } from './statsMath.ts'
import { findTrackedLine, plainTradeName } from './tradeParse.ts'

// Trades made through the app (the Sold button on My Orders), kept on disk for "Your trading".
// warframe.market has no trade history to download, so this log is the only record.
// Kept in memory after loadTradeLog(); every change is written to disk in order (atomic).
import type { Trade } from './afImport'
export type { Trade }

const file = (): string => platform().dataPath('trade-log.json')
const ordersFile = (): string => platform().dataPath('my-orders.json')
const lastImportFile = (): string => platform().dataPath('last-import.json')

let trades: Trade[] = []
let savedOrders: { at: number; orders: unknown[] } | null = null
let loading: Promise<void> | null = null
let loadError: unknown = null // locked, unreadable or broken: nothing may be saved over the real history
let queue: Promise<unknown> = Promise.resolve()

async function read(): Promise<void> {
  try {
    const t = await readJson<unknown>(file()) // a broken file throws too, so nothing overwrites it
    if (t !== null && !Array.isArray(t)) throw new Error('trade-log.json is not a list')
    trades = ((t as Trade[] | null) ?? []).map((x) =>
      x.name && x.name !== plainTradeName(x.name) ? { ...x, name: plainTradeName(x.name) } : x
    )
    loadError = null
  } catch (e) {
    loadError = e
  }
  try {
    savedOrders = await readJson(ordersFile())
  } catch {
    savedOrders = null
  }
}

// Reads the files once (index.ts awaits this at startup); a failed read is tried again on the next call.
export function loadTradeLog(): Promise<void> {
  if (loadError) loading = null
  loading ??= read()
  return loading
}

export function getTrades(): Trade[] {
  if (loadError) throw loadError
  return trades
}

// Runs fn on the current log, then writes the result; one at a time, after the load.
function updateTrades<R>(fn: (all: Trade[]) => { trades: Trade[]; result: R }): Promise<R> {
  const job = queue.then(async () => {
    await loadTradeLog()
    if (loadError) throw loadError
    const out = fn(trades)
    await platform().writeTextAtomic(file(), JSON.stringify(out.trades))
    trades = out.trades
    platform().emit('trades:changed')
    return out.result
  })
  queue = job.catch(() => {})
  return job
}

// The log file can be briefly locked: retry a few times before giving up.
export async function saveTrade(t: Trade): Promise<boolean> {
  for (let i = 0; i < 4; i++) {
    try {
      await updateTrades((all) => ({ trades: [...all, t], result: null }))
      return true
    } catch (e) {
      console.error('Could not save the trade:', e)
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  return false
}

// A manual close of an order whose trade auto-track already logged: count the units on that
// logged line instead of adding a second entry. False when there is no such line (log it then).
export async function claimTrackedTrade(
  type: 'sell' | 'buy',
  itemId: string,
  quantity: number
): Promise<boolean> {
  return updateTrades((all) => {
    const i = findTrackedLine(all, type, itemId, Date.now())
    if (i < 0) return { trades: all, result: false }
    const t = all[i]
    const next = [...all]
    next[i] = { ...t, closedUnits: Math.min(t.quantity, (t.closedUnits ?? 0) + quantity) }
    return { trades: next, result: true }
  })
}

// Last good copy of your orders, shown at once while the fresh list loads.
export function readSavedOrders<T>(): { at: number; orders: T[] } | null {
  return savedOrders as { at: number; orders: T[] } | null
}
export function saveOrders<T>(orders: T[]): void {
  const next = { at: Date.now(), orders }
  savedOrders = next
  // only a cache; waits for the load so an early save is not overwritten by the old file
  queue = queue
    .then(() => platform().writeTextAtomic(ordersFile(), JSON.stringify(next)))
    .catch(() => {})
}

// AlecaFrame JSON export -> stats history (gaps only) and trade log (new trades only).
// Both files are copied to *.before-import-<time>.json first, so an import can be undone by hand.
export async function importAlecaFrame(text: string): Promise<{ days: number; trades: number }> {
  const parsed = parseAlecaFrame(JSON.parse(text))
  await Promise.all([loadStatsHistory(), loadTradeLog()])
  const p = platform()
  const statsFile = p.dataPath('stats-history.json')
  for (const f of [statsFile, file()]) {
    const cur = await p.readText(f)
    if (cur !== null)
      await p.writeTextAtomic(f.replace(/\.json$/, `.before-import-${Date.now()}.json`), cur)
  }
  const stats = await updateStatsHistory((h) => {
    const m = mergeDays(h, parsed.days, localDay())
    return { history: m.history, result: m.added }
  })
  const added = await updateTrades((all) => {
    const m = mergeTrades(all, parsed.trades)
    return { trades: m.trades, result: m.added }
  })
  // what this import added, so "Undo last import" can take out exactly that
  await p.writeTextAtomic(
    lastImportFile(),
    JSON.stringify({ at: Date.now(), days: stats, trades: added })
  )
  return { days: stats.length, trades: added.length }
}

// Removes what the last import added; days and trades recorded since are kept.
export async function undoLastImport(): Promise<{ days: number; trades: number } | null> {
  const added = await readJson<{ days: string[]; trades: number[] }>(lastImportFile())
  if (!added) return null
  await Promise.all([loadStatsHistory(), loadTradeLog()])
  const removed = await updateTrades((all) => {
    const out = removeImported(getStatsHistory(), all, added)
    return { trades: out.trades, result: { out, before: all.length } }
  })
  await updateStatsHistory(() => ({ history: removed.out.history, result: null }))
  await platform().remove(lastImportFile())
  return { days: added.days.length, trades: removed.before - removed.out.trades.length }
}
