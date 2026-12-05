import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  scanTrades,
  planTrade,
  findTrackedLine,
  NEW_SCAN,
  TRACKED_LINK_MS,
  type OrderLike
} from '../src/backend/tradeParse.ts'

// real trades from 2026-12-04 (players renamed), CRLF and the game's private-use glyphs kept
const log = readFileSync(
  join(import.meta.dirname, 'fixtures', 'trades', 'session-2026-12-04.log'),
  'utf8'
)
const { done } = scanTrades(log, NEW_SCAN)

test('real log: every trade is read with clean names and real platinum', () => {
  assert.equal(done.length, 11)
  assert.deepEqual(done[0], {
    user: 'Trader1',
    gave: [
      { name: 'Khora Prime Chassis Blueprint', count: 1 },
      { name: 'Khora Prime Neuroptics Blueprint', count: 1 },
      { name: 'Khora Prime Systems Blueprint', count: 1 },
      { name: 'Khora Prime Blueprint', count: 1 }
    ],
    got: [{ name: 'Platinum', count: 69 }]
  })
  // four ranked arcanes on four lines, rank glyphs after the name
  assert.deepEqual(done[1].gave, [{ name: 'Arcane Hot Shot', count: 4 }])
  assert.deepEqual(done[2].gave, [{ name: 'Primary Exhilarate', count: 1 }])
  // a purchase: the bought item is the last line
  assert.deepEqual(done[3], {
    user: 'Trader4',
    gave: [{ name: 'Platinum', count: 8 }],
    got: [{ name: 'Ballistica Prime Receiver', count: 1 }]
  })
  for (const t of done)
    for (const i of [...t.gave, ...t.got]) assert.match(i.name, /^[\w' -]+$/, i.name)
})

test('real log: trades close the matching orders', () => {
  const names: Record<string, string> = {
    a: 'Primary Exhilarate',
    g: 'Gauss Prime Set',
    b: 'Ballistica Prime Receiver'
  }
  const orders: OrderLike[] = [
    { id: '1', type: 'sell', itemId: 'a', quantity: 1, platinum: 33 },
    { id: '2', type: 'sell', itemId: 'g', quantity: 1, platinum: 48 },
    { id: '3', type: 'buy', itemId: 'b', quantity: 1, platinum: 8 }
  ]
  const gauss = ['Chassis', 'Neuroptics', 'Systems'].map((p) => ({
    name: `Gauss Prime ${p} Blueprint`,
    count: 1
  }))
  gauss.push({ name: 'Gauss Prime Blueprint', count: 1 })
  const plan = (i: number): ReturnType<typeof planTrade> =>
    planTrade(
      done[i],
      orders,
      (id) => names[id],
      (s) => (s === 'Gauss Prime Set' ? gauss : [])
    )
  assert.deepEqual(
    plan(2)?.closes.map((c) => c.order.id),
    ['1']
  )
  assert.deepEqual(
    plan(7)?.closes.map((c) => c.order.id),
    ['2']
  )
  assert.equal(plan(3)?.type, 'buy')
  assert.deepEqual(
    plan(3)?.closes.map((c) => c.order.id),
    ['3']
  )
})

test('manual Sold links to the auto-tracked line instead of logging the trade twice', () => {
  const now = 10 * TRACKED_LINK_MS
  const log = [
    { at: now - 60_000, type: 'sell', itemId: 'hot', quantity: 4, user: 'T1', closedUnits: 3 },
    { at: now - 50_000, type: 'sell', itemId: 'exh', quantity: 1, user: 'T2', closedUnits: 1 },
    { at: now - 40_000, type: 'sell', itemId: 'swap', quantity: 1, user: 'T3', gave: [] },
    { at: now - 30_000, type: 'sell', itemId: 'manual', quantity: 1 },
    { at: now - TRACKED_LINK_MS - 1, type: 'sell', itemId: 'old', quantity: 1, user: 'T4' }
  ]
  assert.equal(findTrackedLine(log, 'sell', 'hot', now), 0) // one of four units still unmatched
  assert.equal(findTrackedLine(log, 'buy', 'hot', now), -1) // other side
  assert.equal(findTrackedLine(log, 'sell', 'exh', now), -1) // auto-track closed it already
  assert.equal(findTrackedLine(log, 'sell', 'swap', now), -1) // swaps are not sales
  assert.equal(findTrackedLine(log, 'sell', 'manual', now), -1) // an earlier manual Sold
  assert.equal(findTrackedLine(log, 'sell', 'old', now), -1) // older than a day
})
