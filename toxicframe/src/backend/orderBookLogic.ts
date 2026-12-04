import { onlineBest, untrolled, type Best } from '../renderer/src/marketTools.ts'

// The shared "best online orders per item" cache, without Electron: tests inject fetch and clock.
export const MAX_AGE_MS = 10 * 60 * 1000 // a cached entry counts as fresh for 10 minutes
export const SAMPLE = 5 // the top endpoint returns at most 5 orders per side

export interface BookOrder {
  id: string
  platinum: number
  quantity: number
  user: string
  status: string
  userSlug?: string
}
export interface FullOrder extends BookOrder {
  type: string
  rank?: number
  subtype?: string
}
export interface BookEntry {
  slug: string
  rank: number // unranked items: 0
  sell: BookOrder[] // online / in-game only, cheapest first
  buy: BookOrder[] // online / in-game only, highest first
  fetchedAt: number
}
export interface PriceResult {
  slug: string
  price: number | null // median of the cheapest online sell orders
  lowest?: number | null // the single cheapest online sell order
  sellers: number // how many orders the median is based on
  fetchedAt: number
}

export const bookKey = (slug: string, rank = 0): string => `${slug}#${rank}`
const online = (o: { status: string }): boolean =>
  o.status !== 'offline' && o.status !== 'invisible'

export function topOnline(orders: BookOrder[], side: 'sell' | 'buy'): BookOrder[] {
  return orders
    .filter(online)
    .sort((a, b) => (side === 'sell' ? a.platinum - b.platinum : b.platinum - a.platinum))
    .slice(0, SAMPLE + 1) // one spare: priceFromEntry drops your own order, then keeps SAMPLE
}

// One entry per rank seen in a full order list (rank 0 always, even when empty). Relics: Intact only.
export function deriveFromFull(slug: string, orders: FullOrder[], at: number): BookEntry[] {
  const relic = slug.endsWith('_relic')
  const byRank = new Map<number, FullOrder[]>([[0, []]])
  for (const o of orders) {
    if (relic && o.subtype && o.subtype !== 'intact') continue
    const r = o.rank ?? 0
    if (!byRank.has(r)) byRank.set(r, [])
    byRank.get(r)!.push(o)
  }
  return [...byRank].map(([rank, list]) => ({
    slug,
    rank,
    sell: topOnline(
      list.filter((o) => o.type !== 'buy'),
      'sell'
    ),
    buy: topOnline(
      list.filter((o) => o.type === 'buy'),
      'buy'
    ),
    fetchedAt: at
  }))
}

// Lower median: with an even count take the cheaper middle order, never their average.
function median(sorted: number[]): number | null {
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null
}

// The item price: troll-filtered cheapest online sells, your own order left out.
export function priceFromEntry(
  e: BookEntry,
  slug: string,
  med7 = 0,
  me: string | null = null
): PriceResult {
  const own = (o: BookOrder): boolean => !!me && o.userSlug === me
  const prices = untrolled(
    e.sell.filter((o) => !own(o)).map((o) => o.platinum),
    med7,
    'sell'
  )
    .sort((a, b) => a - b)
    .slice(0, SAMPLE)
  return {
    slug,
    price: median(prices),
    lowest: prices[0] ?? null,
    sellers: prices.length,
    fetchedAt: e.fetchedAt
  }
}

// Market activity's Best for one entry.
export const bestFromEntry = (e: BookEntry, med7 = 0): Best => onlineBest(e, med7)

export interface BookOptions {
  fetchTop: (slug: string, rank: number) => Promise<{ sell: BookOrder[]; buy: BookOrder[] }>
  now?: () => number
  onChange?: (e: BookEntry) => void // every stored entry, fetched or derived
}

export function createBook(opts: BookOptions): {
  get: (slug: string, rank?: number, o?: { force?: boolean; maxAge?: number }) => Promise<BookEntry>
  peek: (slug: string, rank?: number) => BookEntry | undefined
  put: (e: BookEntry) => void
  all: () => BookEntry[]
  load: (list: BookEntry[]) => void
} {
  const now = opts.now ?? Date.now
  const entries = new Map<string, BookEntry>()
  const inFlight = new Map<string, Promise<BookEntry>>()
  const queue: { run: () => Promise<void>; age: number }[] = []
  let pumping = false

  async function pump(): Promise<void> {
    if (pumping) return
    pumping = true
    while (queue.length) {
      // stalest first: never fetched (age 0), then the oldest; forced re-checks (-1) go before all
      let i = 0
      for (let j = 1; j < queue.length; j++) if (queue[j].age < queue[i].age) i = j
      await queue.splice(i, 1)[0].run() // never throws
    }
    pumping = false
  }

  const put = (e: BookEntry): void => {
    entries.set(bookKey(e.slug, e.rank), e)
    opts.onChange?.(e)
  }

  return {
    put,
    peek: (slug, rank = 0) => entries.get(bookKey(slug, rank)),
    all: () => [...entries.values()],
    load: (list) => list.forEach((e) => entries.set(bookKey(e.slug, e.rank), e)),
    get(slug, rank = 0, o = {}) {
      const key = bookKey(slug, rank)
      const cached = entries.get(key)
      if (!o.force && cached && now() - cached.fetchedAt < (o.maxAge ?? MAX_AGE_MS))
        return Promise.resolve(cached)
      const existing = inFlight.get(key)
      if (existing) return existing
      const promise = new Promise<BookEntry>((resolve, reject) => {
        queue.push({
          age: o.force ? -1 : (cached?.fetchedAt ?? 0),
          run: async () => {
            try {
              const top = await opts.fetchTop(slug, rank)
              const e: BookEntry = {
                slug,
                rank,
                sell: topOnline(top.sell, 'sell'),
                buy: topOnline(top.buy, 'buy'),
                fetchedAt: now()
              }
              put(e)
              resolve(e)
            } catch (err) {
              // a failed refresh (rate limit, timeout) keeps the last known orders instead of none
              const last = entries.get(key)
              if (last) resolve(last)
              else reject(err)
            } finally {
              inFlight.delete(key)
            }
          }
        })
      })
      inFlight.set(key, promise)
      void pump()
      return promise
    }
  }
}
