import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { wfmFetch } from './wfm'
import { getWfmSlug, loadWfmAccount } from './wfmAccount'
import { getMarketStats } from './marketScan'
import {
  bestFromEntry,
  bookKey,
  createBook,
  deriveFromFull,
  priceFromEntry,
  type BookEntry,
  type BookOrder,
  type FullOrder,
  type PriceResult
} from './orderBookLogic'
import type { Best } from '../renderer/src/marketTools'

export type { PriceResult }

// The one cache of the best online orders per item (slug + rank). Relic prices, Market activity
// and the Buy / Sell panel all read and feed it, so an item is requested once, not three times.
const API = 'https://api.warframe.market/v2'
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const file = (): string => platform().dataPath('orderBook.json')

const mapTop = (list: unknown[] | undefined): BookOrder[] =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((list ?? []) as any[]).map((o) => ({
    id: String(o.id),
    platinum: Number(o.platinum ?? 0),
    quantity: Number(o.quantity ?? 1),
    user: String(o.user?.ingameName ?? o.user?.slug ?? '?'),
    status: String(o.user?.status ?? 'online'),
    userSlug: o.user?.slug ? String(o.user.slug) : undefined
  }))

// unranked (rank=0) unless a rank is given, and Intact relics only: unfiltered, a mod's orders mix
// in max-rank ones and a relic's mix Intact with Radiant
async function fetchTop(
  slug: string,
  rank: number
): Promise<{ sell: BookOrder[]; buy: BookOrder[] }> {
  const q = `?rank=${rank}${slug.endsWith('_relic') ? '&subtype=intact' : ''}`
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await wfmFetch(`${API}/orders/item/${encodeURIComponent(slug)}/top${q}`, {
      headers: { Platform: 'pc', Language: 'en', Accept: 'application/json' }
    })
    if (res.status === 429) {
      await sleep(2000)
      continue
    }
    if (res.status === 404) return { sell: [], buy: [] }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200)
      throw new Error(`warframe.market returned ${res.status}: ${body}`)
    }
    const json = (await res.json()) as { data?: { sell?: unknown[]; buy?: unknown[] } }
    return { sell: mapTop(json.data?.sell), buy: mapTop(json.data?.buy) }
  }
  throw new Error('rate limited by warframe.market')
}

// ---- saving: temp file + rename, a crash mid-write leaves the last good copy ----
let saveTimer: ReturnType<typeof setTimeout> | null = null
function scheduleSave(): void {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    writeJsonAtomic(file(), book.all()).catch(() => {
      // not critical
    })
  }, 2000)
}

// ---- one broadcast per burst of changes ----
const changed = new Map<string, BookEntry>()
let flushTimer: ReturnType<typeof setTimeout> | null = null
const listeners: ((slug: string) => void)[] = []
export const onBookChange = (cb: (slug: string) => void): void => void listeners.push(cb)

async function flush(): Promise<void> {
  flushTimer = null
  const batch = [...changed.values()]
  changed.clear()
  await loadWfmAccount() // own order is left out of the median only once the slug is known
  const out = batch.flatMap(pricesOf)
  platform().emit('prices:update', out)
  for (const slug of new Set(batch.map((e) => e.slug))) listeners.forEach((cb) => cb(slug))
}

const book = createBook({
  fetchTop,
  onChange: (e) => {
    scheduleSave()
    changed.set(bookKey(e.slug, e.rank), e)
    if (!flushTimer) flushTimer = setTimeout(() => void flush(), 500)
  }
})

// The renderer's price keys: "slug" for the default rank, "slug#rank" when a rank was asked for.
function pricesOf(e: BookEntry): PriceResult[] {
  const med7 = getMarketStats().items[e.slug]?.med7 ?? 0
  const p = (key: string): PriceResult => priceFromEntry(e, key, med7, getWfmSlug())
  return e.rank === 0 ? [p(e.slug), p(bookKey(e.slug, 0))] : [p(bookKey(e.slug, e.rank))]
}

export async function loadOrderBook(): Promise<void> {
  try {
    const saved = await readJson<BookEntry[]>(file())
    if (saved) book.load(saved)
  } catch {
    // no cache yet
  }
}

export async function getPrice(slug: string, force = false, rank?: number): Promise<PriceResult> {
  await loadWfmAccount()
  const e = await book.get(slug, rank ?? 0, { force })
  const med7 = getMarketStats().items[slug]?.med7 ?? 0
  return priceFromEntry(e, rank != null ? bookKey(slug, rank) : slug, med7, getWfmSlug())
}

// Every price saved so far, even old ones, so the UI can show them instantly on launch.
export async function getCachedPrices(): Promise<PriceResult[]> {
  await loadWfmAccount()
  return book.all().flatMap(pricesOf)
}

export const getBookEntry = (
  slug: string,
  maxAge?: number,
  rank = 0,
  urgent = false
): Promise<BookEntry> => book.get(slug, rank, { maxAge, urgent })

export const peekBook = (slug: string, rank = 0): BookEntry | undefined => book.peek(slug, rank)

export const bestOf = (slug: string): (Best & { at: number }) | undefined => {
  const e = book.peek(slug)
  return e && { ...bestFromEntry(e, getMarketStats().items[slug]?.med7), at: e.fetchedAt }
}

// The full order list is fresher than any /top answer: feed it into the cache.
export function feedFromFull(slug: string, orders: FullOrder[]): void {
  for (const e of deriveFromFull(slug, orders, Date.now())) book.put(e)
}
