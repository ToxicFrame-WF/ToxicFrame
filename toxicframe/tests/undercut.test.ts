import { test } from 'node:test'
import assert from 'node:assert/strict'
import { judgeOrder, sampleSells, type SellOrder } from '../src/backend/undercut.ts'
import { priceFromEntry } from '../src/backend/orderBookLogic.ts'

const s = (platinum: number, extra: Partial<SellOrder> = {}): SellOrder => ({
  platinum,
  status: 'ingame',
  ...extra
})
const mine = { id: 'mine', platinum: 100 }

test('a troll-priced order is ignored', () => {
  const v = judgeOrder(mine, [s(1), s(90), s(95)], 95)
  assert.equal(v.lowest, 90)
  assert.equal(v.undercut, true)
})

test('a different rank, your own order and offline sellers are ignored', () => {
  const sells = [
    s(50, { rank: 0 }),
    s(60, { id: 'mine', rank: 5 }),
    s(70, { status: 'online', rank: 5 }),
    s(90, { rank: 5 })
  ]
  assert.equal(judgeOrder({ ...mine, rank: 5 }, sells).lowest, 90)
})

test('a lowest equal to your price is not an undercut', () => {
  assert.equal(judgeOrder(mine, [s(100)]).undercut, false)
  assert.equal(judgeOrder(mine, []).undercut, false)
})

test('only the top 5 sellers count', () => {
  assert.equal(sampleSells([1, 2, 3, 4, 5, 6, 7].map((n) => s(n * 10))).length, 5)
})

test('the undercut % changes the suggested price, not the verdict', () => {
  const a = judgeOrder(mine, [s(90)], 0, 0)
  const b = judgeOrder(mine, [s(90)], 0, 10)
  assert.equal(a.undercut, b.undercut)
  assert.equal(a.suggested, 90)
  assert.equal(b.suggested, 81)
  assert.equal(judgeOrder(mine, [s(100)], 0, 10).undercut, false) // tied: not flagged with a %
})

test('the row path (priceFromEntry) and the notification path agree', () => {
  const sells = [s(1), s(90, { userSlug: 'x' }), s(95, { userSlug: 'me' }), s(98)]
  const row = priceFromEntry(
    {
      slug: 'a',
      rank: 0,
      sell: sells.map((o, i) => ({ ...o, id: `${i}`, quantity: 1, user: '' })),
      buy: [],
      fetchedAt: 0
    },
    'a',
    95,
    'me'
  )
  assert.equal(
    row.lowest,
    judgeOrder(
      { id: 'zzz', platinum: 100 },
      sells.filter((o) => o.userSlug !== 'me'),
      95
    ).lowest
  )
})
