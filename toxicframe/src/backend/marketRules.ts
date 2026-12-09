// The market decision rules: live prices, resale, flips. Display helpers stay in the renderer
// (src/renderer/src/marketTools.ts).
export interface Stat {
  vol7: number
  vol90: number
  med7: number
  med90: number
  low7?: number | null
  low?: number
  high?: number
}
export type Stats = Record<string, Stat>

const LOWBALL = 0.7 // the best buyer must pay at least this share of the week's median sale
// Your buy order: the low end of this week's real sales, or 1 above the best buyer if higher.
// Undefined: no flip (no low end, or the best buyer is a lowball that never fills).
const buyOrder = (
  low7: number | null | undefined,
  high: number,
  med7: number
): number | undefined =>
  low7 == null || high < LOWBALL * med7 ? undefined : Math.max(Math.round(low7), high + 1)

export interface Flip {
  slug: string
  buy: number // your buy order: the week's low end, or 1 above the best buyer if higher
  sell: number // list 1 below the lowest seller, never above this week's median sale
  margin: number
  vol7: number
}
// Items with room between buy and sell orders that also sell often enough to turn over.
// The lowest listing counts offline sellers and ranked or troll listings (an Ancient Fusion Core
// "sold" at 1949p, median 20p): a resale is capped at what the item actually sells for.
export function flips(st: Stats, minVol = 3, minMargin = 5): Flip[] {
  const out: Flip[] = []
  for (const [slug, s] of Object.entries(st)) {
    if (s.low == null || s.high == null || s.vol7 < minVol || !s.med7) continue
    const buy = buyOrder(s.low7, s.high, s.med7)
    if (buy == null) continue
    const sell = Math.min(s.low - 1, Math.round(s.med7))
    if (sell - buy < minMargin) continue
    out.push({ slug, buy, sell, margin: sell - buy, vol7: s.vol7 })
  }
  return out.sort((a, b) => b.margin * Math.min(b.vol7, 20) - a.margin * Math.min(a.vol7, 20))
}

// ---- live checks: the best orders of players who are online right now ----
export interface Best {
  low?: number // cheapest online seller
  high?: number // best online buyer
  sellers: number // online sellers among the top orders
}
type TopList = { platinum: number; status: string }[]
// only players in game can trade now; website-only sellers made "lowest" and "Match X" wrong
const online = (o: { status: string }): boolean => o.status === 'ingame'
const TROLL_SELL = 0.6 // a sell order under 60% of the reference is bait
const TROLL_BUY = 1.5 // a buy order over 150% of the reference is a troll
const GAP_SELL = 0.8 // the cheapest seller 20%+ below the next one and the week median is bait
const GAP_BUY = 1.25 // the best buyer 25%+ above the next one and the week median is a troll
const middle = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
// Troll orders: far off the reference, the median of that side's online prices plus this week's
// median sale (it outvotes a troll when only one or two players are online).
export function untrolled(prices: number[], med7: number, side: 'sell' | 'buy'): number[] {
  if (!prices.length) return prices
  const ref = middle(med7 > 0 ? [...prices, med7] : prices)
  const kept = prices.filter((p) =>
    side === 'sell' ? p >= ref * TROLL_SELL : p <= ref * TROLL_BUY
  )
  if (med7 <= 0) return kept
  // A percentage of the price lets big gaps through on expensive items (650 on a 1000p set), so
  // also drop the best order while it stands alone: far from the next one AND the week median.
  const best = (xs: number[]): number => (side === 'sell' ? Math.min(...xs) : Math.max(...xs))
  const out = [...kept]
  while (out.length > 1) {
    const b = best(out)
    const next = best(out.filter((_, i) => i !== out.indexOf(b)))
    const alone =
      side === 'sell'
        ? b <= next * GAP_SELL && b <= med7 * GAP_SELL
        : b >= next * GAP_BUY && b >= med7 * GAP_BUY
    if (!alone) break
    out.splice(out.indexOf(b), 1)
  }
  return out
}
export function onlineBest(o: { sell: TopList; buy: TopList }, med7 = 0): Best {
  const sell = untrolled(
    o.sell.filter(online).map((x) => x.platinum),
    med7,
    'sell'
  )
  const buy = untrolled(
    o.buy.filter(online).map((x) => x.platinum),
    med7,
    'buy'
  )
  return {
    low: sell.length ? Math.min(...sell) : undefined,
    high: buy.length ? Math.max(...buy) : undefined,
    sellers: sell.length
  }
}

export interface Live {
  profit: number | null // null: can't be done right now (nobody online sells a part, or no price)
  buy: number // parts cost (set) or buy order (flip)
  sell: number // set listing or resale listing
}
// What you can sell at now: 1 under the cheapest online seller, never above this week's median sale
// unless an online buyer already pays more (a lone 90p listing on a 30p item is not a price).
// Nobody online sells: that cap. Undefined: no price at all.
export function resale(b: Best | undefined, med7: number): number | undefined {
  const cap = Math.max(Math.round(med7), b?.high ?? 0)
  const sell = b?.low == null ? cap : Math.min(b.low - 1, cap)
  return sell > 0 ? sell : undefined
}
// Set vs parts, live: every part from its cheapest online seller, the set at its resale price.
export function liveSet(
  set: string,
  parts: { slug: string; qty: number }[],
  best: Record<string, Best>,
  setMed7: number
): Live {
  let buy = 0
  for (const p of parts) {
    const low = best[p.slug]?.low
    if (low == null) return { profit: null, buy: 0, sell: 0 }
    buy += low * p.qty
  }
  const sell = resale(best[set], setMed7)
  return sell == null ? { profit: null, buy, sell: 0 } : { profit: sell - buy, buy, sell }
}
// Flip, live: your buy order (see buyOrder), resold at the resale price.
export function liveFlip(b: Best | undefined, med7: number, low7?: number | null): Live {
  const sell = resale(b, med7)
  const buy = b?.high == null ? undefined : buyOrder(low7, b.high, med7)
  if (buy == null || sell == null) return { profit: null, buy: 0, sell: 0 }
  return { profit: sell - buy, buy, sell }
}

// A live price is only "live" while it is younger than this (the main process re-checks
// every 5 min, a full pass takes ~35 min); older ones, e.g. saved before a restart, are estimates.
export const LIVE_FRESH_MS = 60 * 60_000
export const isFresh = (at: number | undefined, now: number): boolean =>
  typeof at === 'number' && now - at <= LIVE_FRESH_MS
