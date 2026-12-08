// Finished in-game trades, read from EE.log. Pure (no electron) so it can be tested.
// The game logs the confirm dialog, then a result dialog:
//   ...Dialog::CreateOkCancel(description=Are you sure you want to accept this trade? You are offering:
//   Khora Prime Neuroptics Blueprint
//   and will receive from SomePlayer the following:
//   Platinum x 30, title= leftItem=/Menu/Confirm_Item_Ok, rightItem=/Menu/Confirm_Item_Cancel)
//   ...Dialog::CreateOk(description=The trade was successful!, ...)
// Item lines start with \r; real trades are in tests/fixtures/trades/.

export interface TradeItem {
  name: string
  count: number
  rank?: number // mods: "Rifle Elementalist (UNCOMMON RANK 0)"
}
export interface LoggedTrade {
  user: string
  gave: TradeItem[]
  got: TradeItem[]
}

const START = 'Are you sure you want to accept this trade? You are offering'
const RECEIVE = /^and will receive from (.+?) the following:\s*$/
const END = /leftItem=/
const SUCCESS = /The trade was successful/i
const FAILED = /trade (failed|was cancell?ed)/i

// The game puts private-use glyphs after names: U+E000 (platform icon) after players, one
// U+E0A8 per rank pip after ranked arcanes. shortcut: the rank is dropped, keep it when orders
// need matching by rank.
const clean = (s: string): string => s.replace(/[\uE000-\uF8FF]/g, '').trim()

function item(line: string): TradeItem | null {
  const t = clean(line)
  if (!t) return null
  const m = /^(.*?)\s+x\s*(\d+)$/.exec(t)
  const it = m ? { name: m[1].trim(), count: Number(m[2]) } : { name: t, count: 1 }
  const r = RANKED.exec(it.name)
  return r ? { ...it, name: r[1], rank: Number(r[2]) } : it
}

const RANKED = /^(.*?)\s*\(\w+ RANK (\d+)\)$/i
// Auto-tracked lines saved before 1.0.4 kept the suffix ("Rifle Elementalist (UNCOMMON RANK 0)"),
// which split the mod in Stats: the plain name, for loading old logs.
export const plainTradeName = (name: string): string => RANKED.exec(name)?.[1] ?? name

// the same item on several lines (4 ranked arcanes) is one item with their total count
function add(list: TradeItem[], it: TradeItem): void {
  const same = list.find((x) => x.name === it.name && x.rank === it.rank)
  if (same) same.count += it.count
  else list.push(it)
}

// State carried between reads: a dialog being read, and a confirmed trade waiting for its result.
export interface ScanState {
  reading: { trade: LoggedTrade; side: 'gave' | 'got' } | null
  pending: LoggedTrade | null
}
export const NEW_SCAN: ScanState = { reading: null, pending: null }

// Feeds new log text (whole lines); returns finished trades and the state for the next read.
export function scanTrades(
  text: string,
  state: ScanState
): { done: LoggedTrade[]; state: ScanState } {
  const done: LoggedTrade[] = []
  let { reading, pending } = state
  for (const line of text.split(/\r?\n/)) {
    if (line.includes(START)) {
      reading = { trade: { user: '', gave: [], got: [] }, side: 'gave' }
      // the real log has "You are offering:"; the colon is not an item
      const rest = line.slice(line.indexOf(START) + START.length).replace(/^:/, '')
      const first = item(rest)
      if (first) add(reading.trade.gave, first)
      continue
    }
    if (reading) {
      const rec = RECEIVE.exec(line.trim())
      if (rec) {
        reading.trade.user = clean(rec[1])
        reading.side = 'got'
      } else if (END.test(line)) {
        // the last line ends in ", title= leftItem=..." (older logs: ", leftItem=...")
        const head = item(line.slice(0, line.search(/,\s*title=|,?\s*leftItem=/)))
        if (head) add(reading.trade[reading.side], head)
        pending = reading.trade
        reading = null
      } else {
        const it = item(line)
        if (it) add(reading.trade[reading.side], it)
      }
      continue
    }
    if (SUCCESS.test(line) && pending) {
      done.push(pending)
      pending = null
    } else if (FAILED.test(line)) pending = null
  }
  return { done, state: { reading, pending } }
}

const isPlat = (i: TradeItem): boolean => /^platinum$/i.test(i.name)
export const platOf = (items: TradeItem[]): number =>
  items.filter(isPlat).reduce((n, i) => n + i.count, 0)

export interface OrderLike {
  id: string
  type: string
  itemId: string
  quantity: number
  platinum: number
  rank?: number
}

// What a finished trade means for you. The side with more platinum paid: if you got more
// platinum than you gave it is a sale of the items you gave, otherwise a purchase of the items you
// got (items on the paying side count as part of the price). Pure swaps (no net platinum) are skipped.
// - closes: the warframe.market orders it completes (sell or buy, by exact item name; a set order
//   when every part of the set is in the trade, as many sets as the scarcest part allows)
// - lines: every traded item for the trade log, including extra copies beyond an order and items
//   you had no order for. The net platinum is split over them by your listed prices (items without
//   an order weigh the average listed price).
export interface TradeLine {
  name: string
  quantity: number
  platinum: number // per unit
  order?: OrderLike
}
export interface TradePlan {
  type: 'sell' | 'buy'
  closes: { order: OrderLike; quantity: number }[]
  lines: TradeLine[]
}

export function planTrade(
  trade: LoggedTrade,
  orders: OrderLike[],
  nameOf: (itemId: string) => string | undefined,
  partsOf: (setName: string) => { name: string; count: number }[] = () => []
): TradePlan | null {
  const net = platOf(trade.got) - platOf(trade.gave)
  if (net === 0) return null
  const type = net > 0 ? 'sell' : 'buy'
  const plat = Math.abs(net)
  // counts left to place, by lower-case name and rank (display name and rank kept for the log)
  const left = new Map<string, number>()
  const display = new Map<string, TradeItem>()
  for (const i of (type === 'sell' ? trade.gave : trade.got).filter((i) => !isPlat(i))) {
    const k = i.rank == null ? i.name.toLowerCase() : `${i.name.toLowerCase()}#${i.rank}`
    left.set(k, (left.get(k) ?? 0) + i.count)
    display.set(k, i)
  }
  if (!left.size) return null
  const closes: TradePlan['closes'] = []
  const raw: { name: string; quantity: number; weight?: number; order?: OrderLike }[] = []
  const open = (o: OrderLike): boolean => o.type === type && o.quantity > 0

  for (const o of orders) {
    const name = nameOf(o.itemId)
    if (!open(o) || !name || !/ set$/i.test(name)) continue
    const parts = partsOf(name).map((p) => ({
      key: p.name.toLowerCase(),
      count: Math.max(1, p.count)
    }))
    if (!parts.length) continue
    const sets = Math.min(
      o.quantity,
      ...parts.map((p) => Math.floor((left.get(p.key) ?? 0) / p.count))
    )
    if (sets <= 0) continue
    for (const p of parts) left.set(p.key, (left.get(p.key) ?? 0) - sets * p.count)
    closes.push({ order: o, quantity: sets })
    raw.push({ name, quantity: sets, weight: o.platinum, order: o })
  }
  for (const [k, count] of left) {
    if (count <= 0) continue
    const { name, rank } = display.get(k)!
    // a rank on both sides must agree; arcanes (rank not in the log) match any order
    const order = orders.find(
      (o) =>
        open(o) &&
        nameOf(o.itemId)?.toLowerCase() === name.toLowerCase() &&
        (o.rank == null || rank == null || o.rank === rank)
    )
    const covered = order ? Math.min(count, order.quantity) : 0
    if (order && covered > 0) {
      closes.push({ order, quantity: covered })
      raw.push({ name, quantity: covered, weight: order.platinum, order })
    }
    if (count > covered) raw.push({ name, quantity: count - covered, weight: order?.platinum })
  }

  const known = raw.filter((r) => r.weight)
  const avg = known.length ? known.reduce((n, r) => n + r.weight!, 0) / known.length : 1
  const total = raw.reduce((n, r) => n + (r.weight || avg) * r.quantity, 0)
  const lines = raw.map((r) => ({
    name: r.name,
    quantity: r.quantity,
    platinum: (plat * (r.weight || avg)) / total,
    order: r.order
  }))
  return { type, closes, lines }
}

// The order line of the "Trade tracked" message. A purchase with no buy order for any bought item
// has nothing to report, so the line is left out; sales always get one.
export function orderNote(plan: TradePlan, closed: string[]): string {
  if (closed.length) return `\nOrders closed: ${closed.join(', ')}`
  if (plan.type === 'buy' && !plan.lines.some((l) => l.order)) return ''
  return '\nNo matching order to close.'
}

// A manual Sold/Bought on My orders for a trade auto-track already logged: the index of that
// logged line (same side and item, from the last day, with units not yet matched to a closed
// order), or -1 when the manual close is a new trade that must be logged.
export const TRACKED_LINK_MS = 24 * 3600_000
export function findTrackedLine(
  trades: {
    at: number
    type: string
    itemId: string
    quantity: number
    user?: string
    gave?: unknown
    closedUnits?: number
  }[],
  type: 'sell' | 'buy',
  itemId: string,
  now: number
): number {
  for (let i = trades.length - 1; i >= 0; i--) {
    const t = trades[i]
    if (now - t.at > TRACKED_LINK_MS) continue
    // auto-tracked lines carry the player and no item lists (those are swaps or imports)
    if (
      t.type === type &&
      t.itemId === itemId &&
      t.user &&
      !t.gave &&
      (t.closedUnits ?? 0) < t.quantity
    )
      return i
  }
  return -1
}
