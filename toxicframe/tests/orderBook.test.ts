import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createBook,
  deriveFromFull,
  priceFromEntry,
  MAX_AGE_MS,
  publishDelay,
  setSiblings,
  type BookEntry,
  type BookOrder,
  type FullOrder
} from '../src/backend/orderBookLogic.ts'

const o = (platinum: number, status = 'ingame', extra: Partial<FullOrder> = {}): FullOrder => ({
  id: String(Math.random()),
  platinum,
  quantity: 1,
  user: 'u',
  status,
  type: 'sell',
  ...extra
})

test('full list: only in-game orders, ranks separated, sorted per side', () => {
  const list = [
    o(30),
    o(25),
    o(10, 'offline'),
    o(20, 'online'), // only on the website: can't trade now
    o(5, 'invisible'),
    o(90, 'ingame', { rank: 10 }),
    o(7, 'ingame', { type: 'buy' }),
    o(8, 'ingame', { type: 'buy' }),
    o(9, 'online', { type: 'buy' })
  ]
  const [r0, r10] = deriveFromFull('x', list, 1)
  assert.deepEqual(
    r0.sell.map((x) => x.platinum),
    [25, 30]
  )
  assert.deepEqual(
    r0.buy.map((x) => x.platinum),
    [8, 7]
  )
  assert.equal(r10.rank, 10)
  assert.deepEqual(
    r10.sell.map((x) => x.platinum),
    [90]
  )
})

test('full list: relics keep Intact only, rank 0 exists even when empty', () => {
  const [e] = deriveFromFull('a_relic', [o(4, 'ingame', { subtype: 'radiant' }), o(2)], 1)
  assert.deepEqual(
    e.sell.map((x) => x.platinum),
    [2]
  )
  assert.equal(deriveFromFull('m', [o(5, 'ingame', { rank: 3 })], 1)[0].sell.length, 0)
})

test('price: a 1p bait seller does not drag the median, own order is skipped', () => {
  const e: BookEntry = {
    slug: 'x',
    rank: 0,
    fetchedAt: 5,
    buy: [],
    sell: [o(1), o(40, 'ingame', { userSlug: 'me' }), o(50), o(52), o(60)]
  }
  const p = priceFromEntry(e, 'x', 50, 'me')
  assert.equal(p.price, 52)
  assert.equal(p.lowest, 50)
  assert.equal(p.sellers, 3)
})

test('freshness: fresh entry reused, stale refetched, concurrent calls share one fetch', async () => {
  let t = 1000
  let calls = 0
  const book = createBook({
    now: () => t,
    fetchTop: async () => {
      calls++
      return { sell: [o(10) as BookOrder], buy: [] }
    }
  })
  await Promise.all([book.get('a'), book.get('a')])
  assert.equal(calls, 1)
  t += MAX_AGE_MS - 1
  await book.get('a')
  assert.equal(calls, 1)
  await book.get('a', 0, { maxAge: 1000 }) // a caller with a stricter limit
  assert.equal(calls, 2)
  t += MAX_AGE_MS
  await book.get('a')
  assert.equal(calls, 3)
  await book.get('a', 5) // other rank = other entry
  assert.equal(calls, 4)
})

test('urgent requests go before older background ones, also when already waiting', async () => {
  const order: string[] = []
  let release: () => void = () => {}
  const gate = new Promise<void>((r) => (release = r))
  const book = createBook({
    now: () => 10_000,
    fetchTop: async (slug) => {
      if (slug === 'busy') await gate // holds the queue while the others line up
      order.push(slug)
      return { sell: [], buy: [] }
    }
  })
  book.load(
    [5, 6, 7].map((at, i) => ({ slug: 'xyz'[i], rank: 0, sell: [], buy: [], fetchedAt: at }))
  )
  const all = [
    book.get('busy'),
    book.get('old', 0, { maxAge: 0 }), // never fetched: the stalest
    book.get('x', 0, { maxAge: 0 }),
    book.get('z', 0, { maxAge: 0, urgent: true }),
    book.get('y', 0, { maxAge: 0 })
  ]
  void book.get('y', 0, { maxAge: 0, urgent: true }) // already waiting: moves up
  release()
  await Promise.all(all)
  assert.deepEqual(order, ['busy', 'z', 'y', 'old', 'x'])
})

test('failed refetch keeps the last known entry; no entry still rejects', async () => {
  let fail = false
  const book = createBook({
    fetchTop: async () => {
      if (fail) throw new Error('429')
      return { sell: [o(10) as BookOrder], buy: [] }
    }
  })
  const first = await book.get('a')
  fail = true
  assert.equal(await book.get('a', 0, { force: true }), first)
  await assert.rejects(book.get('b'))
})

test('price: own order dropped before the top 5, median still rests on 5 orders', () => {
  const orders = [10, 11, 12, 13, 14, 15].map((p) =>
    o(p, 'ingame', { userSlug: p === 10 ? 'me' : 'u' })
  )
  const [e] = deriveFromFull('x', orders, 1)
  const r = priceFromEntry(e, 'x', 0, 'me')
  assert.equal(r.sellers, 5)
  assert.equal(r.lowest, 11)
})

test('load: saved entries never overwrite newer or equal in-memory ones', async () => {
  const book = createBook({ now: () => 100, fetchTop: async () => ({ sell: [], buy: [] }) })
  const mk = (fetchedAt: number): BookEntry => ({
    slug: 'a',
    rank: 0,
    sell: [],
    buy: [],
    fetchedAt
  })
  const live = mk(100)
  book.put(live)
  book.load([mk(50)])
  assert.equal(book.peek('a'), live)
  book.load([mk(100)])
  assert.equal(book.peek('a'), live)
  const newer = mk(200)
  book.load([newer])
  assert.equal(book.peek('a'), newer)
  book.load([{ ...mk(1), slug: 'b' }])
  assert.equal(book.peek('b')?.fetchedAt, 1)
})

test('setSiblings: from a part or the set itself; none for a loose item', () => {
  const sets = { s_set: [{ slug: 'p1' }, { slug: 'p2' }] }
  assert.deepEqual(setSiblings('p1', sets), ['s_set', 'p2'])
  assert.deepEqual(setSiblings('s_set', sets), ['p1', 'p2'])
  assert.deepEqual(setSiblings('x', sets), [])
})

test('publishDelay: soon after a quiet spell, throttled during a burst', () => {
  assert.equal(publishDelay(0, 100_000, 20_000), 1000)
  assert.equal(publishDelay(95_000, 100_000, 20_000), 15_000)
})
