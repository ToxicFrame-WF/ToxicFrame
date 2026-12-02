import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bestFromEntry, deriveFromFull, type FullOrder } from '../src/backend/orderBookLogic.ts'
import { liveSet, type Best } from '../src/renderer/src/marketTools.ts'

// Real warframe.market orders for Saryn Prime (recorded 2026-11-29): the 12+ cheapest sell and buy
// orders per item, online and offline mixed, as getItemOrders returns them.
const fx = JSON.parse(
  readFileSync(new URL('./fixtures/saryn-prime-listings.json', import.meta.url), 'utf8')
) as { set: string; parts: { slug: string; qty: number }[]; orders: Record<string, FullOrder[]> }
const off = (o: FullOrder): boolean => o.status === 'offline' || o.status === 'invisible'
const cheapest = (l: FullOrder[]): number =>
  Math.min(...l.filter((o) => o.type === 'sell').map((o) => o.platinum))

test('set vs parts: prices come from online sellers only', () => {
  const best: Record<string, Best> = {}
  for (const [slug, orders] of Object.entries(fx.orders))
    best[slug] = bestFromEntry(deriveFromFull(slug, orders, 0)[0], 50)
  assert.equal(best[fx.set].low, 46)
  const lows = fx.parts.map((p) => best[p.slug].low)
  assert.deepEqual(lows, [6, 20, 6, 11])
  // the fixture holds offline sellers cheaper than every online one: counting them would be wrong
  assert.equal(cheapest(fx.orders[fx.set].filter(off)), 45)
  assert.ok(fx.parts.every((p) => cheapest(fx.orders[p.slug].filter(off)) < best[p.slug].low!))
  const partsSum = fx.parts.reduce((n, p) => n + best[p.slug].low! * p.qty, 0)
  assert.equal(partsSum, 43)
  // building (43) beats buying the set (46); selling the set at 1 under the cheapest online seller
  const live = liveSet(fx.set, fx.parts, best, 50)
  assert.deepEqual(live, { profit: 2, buy: 43, sell: 45 })
  assert.ok(partsSum < best[fx.set].low!)
})
