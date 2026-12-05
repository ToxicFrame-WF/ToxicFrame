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

test('set vs parts: prices come from in-game sellers only', () => {
  const best: Record<string, Best> = {}
  for (const [slug, orders] of Object.entries(fx.orders))
    best[slug] = bestFromEntry(deriveFromFull(slug, orders, 0)[0], 50)
  assert.equal(best[fx.set].low, 46)
  const lows = fx.parts.map((p) => best[p.slug].low)
  assert.deepEqual(lows, [6, 20, 7, 11])
  // the third part has a 6p seller who is only on the website: you can't trade with them now
  const third = fx.orders[fx.parts[2].slug].filter((o) => o.type === 'sell')
  assert.equal(Math.min(...third.filter((o) => o.status === 'online').map((o) => o.platinum)), 6)
  // the fixture holds offline sellers cheaper than every online one: counting them would be wrong
  assert.equal(cheapest(fx.orders[fx.set].filter(off)), 45)
  assert.ok(fx.parts.every((p) => cheapest(fx.orders[p.slug].filter(off)) < best[p.slug].low!))
  const partsSum = fx.parts.reduce((n, p) => n + best[p.slug].low! * p.qty, 0)
  assert.equal(partsSum, 44)
  // building (44) beats buying the set (46); selling the set at 1 under the cheapest in-game seller
  const live = liveSet(fx.set, fx.parts, best, 50)
  assert.deepEqual(live, { profit: 1, buy: 44, sell: 45 })
  assert.ok(partsSum < best[fx.set].low!)
})
