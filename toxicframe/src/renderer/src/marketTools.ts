// Market activity's four tools, from the scanned statistics (see src/backend/marketMath.ts).
// Prices from "low" / "high" are the best listed orders in the latest hour, online or not,
// so they are a guide: check the live orders before trading.
import { type Stat, type Stats, flips } from '../../backend/marketRules.ts'
export { flips }
export type { Stat }

export interface SetDeal {
  slug: string
  partsCost: number // what the parts sold for this week (median)
  setPrice: number // what the set sold for this week (median)
  profit: number
  vol7: number // set sales per day
}
// What a part costs: this week's median sale. The lowest listing counts offline sellers and
// troll prices, which made every set look cheap to build. No sales this week: no price (no deal).
export const partPrice = (s: Stat | undefined): number | undefined => s?.med7 || undefined
// Parts and set both at this week's median sale, so the two sides compare like for like.
export function setDeals(
  sets: Record<string, { slug: string; qty: number }[]>,
  st: Stats
): SetDeal[] {
  const out: SetDeal[] = []
  for (const [slug, parts] of Object.entries(sets)) {
    const set = st[slug]
    if (!set?.med7 || !parts.length) continue
    let partsCost = 0
    if (!parts.every((p) => partPrice(st[p.slug]))) continue // a part with no price: no deal
    for (const p of parts) partsCost += partPrice(st[p.slug])! * p.qty
    out.push({ slug, partsCost, setPrice: set.med7, profit: set.med7 - partsCost, vol7: set.vol7 })
  }
  return out.sort((a, b) => b.profit - a.profit)
}

export interface Mover {
  slug: string
  med90: number
  med7: number
  change: number // med7 / med90 - 1
  vol7: number
}
// This week's median against the 90-day one, for items that actually trade.
export function movers(st: Stats, minVol = 2, minPrice = 5): Mover[] {
  const out: Mover[] = []
  for (const [slug, s] of Object.entries(st)) {
    if (s.vol7 < minVol || s.med90 < minPrice || !s.med7) continue
    out.push({ slug, med90: s.med90, med7: s.med7, change: s.med7 / s.med90 - 1, vol7: s.vol7 })
  }
  return out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
}

export interface Liquid {
  slug: string
  price: number
  vol7: number
  value: number // platinum changing hands per day
}
export function liquidity(st: Stats): Liquid[] {
  return Object.entries(st)
    .filter(([, s]) => s.vol7 > 0 && s.med7 > 0)
    .map(([slug, s]) => ({ slug, price: s.med7, vol7: s.vol7, value: s.med7 * s.vol7 }))
    .sort((a, b) => b.value - a.value)
}

// complete sets you could build from owned parts: the scarcest part decides
export function buildable(
  parts: { slug: string; qty: number }[],
  owned: Map<string, number>
): number {
  return parts.length
    ? Math.min(...parts.map((p) => Math.floor((owned.get(p.slug) ?? 0) / (p.qty || 1))))
    : 0
}
