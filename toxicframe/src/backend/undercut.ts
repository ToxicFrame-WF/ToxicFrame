import { untrolled } from './marketRules.ts'
import { undercutTarget } from './undercutPrice.ts'

// The one undercut rule (notification and My orders row): your sell order is undercut when the
// reference lowest is below its price. The undercut % only shapes the suggested price.
export const SAMPLE = 5 // the top endpoint returns at most 5 orders per side

export interface SellOrder {
  platinum: number
  status: string
  rank?: number
  id?: string
  userSlug?: string
}
export interface Own {
  id?: string // your order's id
  me?: string | null // your warframe.market slug
}

// The cheapest of the top SAMPLE in-game, non-troll sellers (cheapest first); `rank` set: same rank
// only; your own orders left out.
export function sampleSells(
  orders: SellOrder[],
  { id, me }: Own = {},
  rank?: number,
  med7 = 0
): number[] {
  const ok = (o: SellOrder): boolean =>
    o.status === 'ingame' &&
    (rank == null || o.rank === rank) &&
    !(id && o.id === id) &&
    !(me && o.userSlug === me)
  return untrolled(
    orders.filter(ok).map((o) => o.platinum),
    med7,
    'sell'
  )
    .sort((a, b) => a - b)
    .slice(0, SAMPLE)
}

export interface Verdict {
  lowest: number | null
  undercut: boolean
  suggested: number | null // null without a lowest
}

export function undercutVerdict(
  price: number,
  lowest: number | null | undefined,
  pct = 0
): Verdict {
  if (lowest == null) return { lowest: null, undercut: false, suggested: null }
  return { lowest, undercut: lowest < price, suggested: undercutTarget(lowest, pct) }
}

// For one of your orders against an item's sell orders (the notification's path).
export function judgeOrder(
  order: { id: string; platinum: number; rank?: number },
  sells: SellOrder[],
  med7 = 0,
  pct = 0
): Verdict {
  const lowest = sampleSells(sells, { id: order.id }, order.rank, med7)[0]
  return undercutVerdict(order.platinum, lowest, pct)
}
