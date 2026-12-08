import { platform } from './platform/platform.ts'
import { notify } from './notify'
import { getMarketStats } from './marketScan'
import { getItemOrders, getMyOrders } from './marketOrders'
import { getBookEntry, onBookChange, bestOf, peekBook } from './orderBook'
import { publishDelay } from './orderBookLogic'
import { undercutsToTell } from './undercutLogic'
import { getItemMeta } from './itemMeta'
import { getPrefs } from './appPrefs'
import { liveFlip, liveSet, type Best } from '../renderer/src/marketTools'

// Market activity's prices from players online right now: every item of a set that sells at least
// once a day, and every flip candidate (3+ sales a day), checked over and over, oldest first, each
// at most every RECHECK_MS. About 2,000 items at wfmFetch's pace: a full pass takes ~35 minutes.
// Runs only while Market activity is open or deal alerts are on (Settings: dealAlert, 0 = off);
// a deal worth at least that amount raises a notification.
const RECHECK_MS = 5 * 60_000
const SET_VOL = 1 // set sales per day for its parts to be watched
const FLIP_VOL = 3 // same as flips()
const PUBLISH_MS = 20_000 // table refreshes at most this often, however many prices change
const REPEAT_MS = 6 * 3_600_000 // the same deal is announced again only after this long

export interface LiveDeal {
  kind: 'set' | 'flip'
  slug: string
  at: number // its oldest price
  profit: number | null // null: not doable right now
  buy: number
  sell: number
}
export type LivePrice = Best & { at: number }
// The prices live in the shared order cache (orderBook.ts), saved to disk; this derives them.
function livePrices(): Record<string, LivePrice> {
  const out: Record<string, LivePrice> = {}
  for (const s of Object.keys(getMarketStats().items)) {
    const b = bestOf(s)
    if (b) out[s] = b
  }
  return out
}
let deals: Record<string, LiveDeal> = {}
let pageOpen = false
let looping = false
const told = new Map<string, number>() // deal key -> when it was announced

export const getLiveDeals = (): {
  deals: Record<string, LiveDeal>
  prices: Record<string, LivePrice>
} => ({ deals, prices: livePrices() })
export const watchMarket = (open: boolean): void => {
  pageOpen = open
  if (open) void startLiveLoop()
}
const active = (): boolean => pageOpen || getPrefs().dealAlert > 0
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

// set items before flip candidates among the never-checked; after that, oldest first
function due(): string[] {
  const { items, sets } = getMarketStats()
  const setItems = new Set(
    Object.entries(sets)
      .filter(([s, parts]) => parts.length && (items[s]?.vol7 ?? 0) >= SET_VOL)
      .flatMap(([s, parts]) => [s, ...parts.map((p) => p.slug)])
  )
  const flipItems = Object.keys(items).filter((s) => !setItems.has(s) && items[s].vol7 >= FLIP_VOL)
  const now = Date.now()
  const age = (s: string): number => peekBook(s)?.fetchedAt ?? 0
  return [...setItems, ...flipItems] // stable sort: ties keep set items first
    .filter((s) => now - age(s) >= RECHECK_MS)
    .sort((a, b) => age(a) - age(b))
}

export async function startLiveLoop(): Promise<void> {
  if (looping) return
  looping = true
  try {
    while (active()) {
      const list = due()
      if (!list.length) {
        await sleep(30_000)
        continue
      }
      for (const s of list) {
        if (!active()) break
        // a fresh enough cached entry costs no request; trouble: retried next pass
        await getBookEntry(s, RECHECK_MS).catch(() => null)
      }
      await publish()
    }
  } finally {
    looping = false
  }
}

// Any item whose cached orders change (a pass, the Buy / Sell panel) refreshes the table, throttled.
let publishTimer: ReturnType<typeof setTimeout> | null = null
let lastPublish = 0
onBookChange(() => {
  if (publishTimer) return
  publishTimer = setTimeout(
    () => {
      publishTimer = null
      void publish()
    },
    publishDelay(lastPublish, Date.now(), PUBLISH_MS)
  )
})

export const publishNow = (): Promise<void> => publish() // a manual refresh skips the throttle

async function publish(): Promise<void> {
  lastPublish = Date.now()
  try {
    const { items, sets } = getMarketStats()
    const prices = livePrices()
    const next: Record<string, LiveDeal> = {}
    for (const [s, parts] of Object.entries(sets)) {
      const all = [s, ...parts.map((p) => p.slug)]
      if (!parts.length || !all.every((x) => prices[x])) continue
      const at = Math.min(...all.map((x) => prices[x].at))
      next[`set:${s}`] = {
        kind: 'set',
        slug: s,
        at,
        ...liveSet(s, parts, prices, items[s]?.med7 ?? 0)
      }
    }
    for (const [s, p] of Object.entries(prices))
      if ((items[s]?.vol7 ?? 0) >= FLIP_VOL)
        next[`flip:${s}`] = {
          kind: 'flip',
          slug: s,
          at: p.at,
          ...liveFlip(p, items[s].med7, items[s].low7)
        }
    deals = next
    platform().emit('market:live', { deals, prices })
    await announce(next)
  } catch {
    // a closed window or missing data: the next publish tries again
  }
}

async function announce(deals: Record<string, LiveDeal>): Promise<void> {
  const min = getPrefs().dealAlert
  if (!min) return
  const now = Date.now()
  const fresh = Object.entries(deals)
    .filter(([k, d]) => d.profit != null && d.profit >= min && now - (told.get(k) ?? 0) > REPEAT_MS)
    .sort((a, b) => b[1].profit! - a[1].profit!)
  if (!fresh.length) return
  for (const [k] of fresh) told.set(k, now)
  const meta = await getItemMeta()
  const line = ([, d]: [string, LiveDeal]): string =>
    `${meta[d.slug]?.name ?? d.slug}: +${d.profit} p (${d.kind === 'set' ? 'parts → set' : `buy ${d.buy}, sell ${d.sell}`})`
  notify({
    kind: 'marketDeal',
    title:
      fresh.length === 1
        ? 'Live deal on warframe.market'
        : `${fresh.length} live deals on warframe.market`,
    body:
      fresh.slice(0, 3).map(line).join('\n') +
      (fresh.length > 3 ? `\n+${fresh.length - 3} more` : ''),
    onClick: () => {
      platform().focusMain()
      platform().emit('nav:page', 'analytics-market')
    }
  })
}

// Undercut alerts: every 10 minutes (linked account only) your visible sell orders are compared
// with the cheapest online / in-game seller of the same rank. One request per item, so the
// shared 400 ms gap in wfmFetch spaces them out.
const undercutTold = new Map<string, { low: number; at: number }>()
let undercutRunning = false

export const clearUndercutTold = (): void => undercutTold.clear() // on logout

export async function undercutRound(): Promise<void> {
  if (undercutRunning) return
  undercutRunning = true
  try {
    const mine = await getMyOrders() // ok:false without a linked account
    if (!mine.ok) return
    const meta = await getItemMeta()
    const bySlug = new Map(Object.entries(meta).map(([slug, e]) => [e.id, { slug, name: e.name }]))
    const sells = mine.orders.filter((o) => o.type === 'sell' && o.visible && bySlug.has(o.itemId))
    for (const k of undercutTold.keys()) if (!sells.some((o) => o.id === k)) undercutTold.delete(k)
    const lowest = new Map<string, number | undefined>()
    const checked: typeof sells = [] // orders whose item orders were fetched
    const fetched = new Map<string, Awaited<ReturnType<typeof getItemOrders>>>()
    for (const o of sells) {
      const slug = bySlug.get(o.itemId)!.slug
      if (!fetched.has(slug)) fetched.set(slug, await getItemOrders(slug))
      if (!fetched.get(slug)) continue // failed fetch: keep its told entry, check again next round
      checked.push(o)
      const prices = (fetched.get(slug)?.sell ?? [])
        .filter((x) => x.id !== o.id && x.status === 'ingame')
        .filter((x) => o.rank == null || x.rank === o.rank) // never compare across ranks
        .map((x) => x.platinum)
      lowest.set(o.id, prices.length ? Math.min(...prices) : undefined)
    }
    const fresh = undercutsToTell(checked, lowest, undercutTold, Date.now())
    for (const f of fresh) {
      const o = sells.find((s) => s.id === f.id)!
      notify({
        kind: 'undercut',
        title: `${bySlug.get(o.itemId)!.name} undercut`,
        body: `${bySlug.get(o.itemId)!.name} undercut: someone sells at ${f.low}p, you're at ${o.platinum}p`,
        onClick: () => {
          platform().focusMain()
          platform().emit('nav:page', 'market-orders')
        }
      })
    }
  } catch {
    // network trouble: the next round tries again
  } finally {
    undercutRunning = false
  }
}
