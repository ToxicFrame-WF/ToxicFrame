// One row per day (local time, see localDay). Balances are the last values seen that day; relics
// opened is the sum of every drop in your total relic count between refreshes, minus relics you
// sold or traded away in the trade log since the previous snapshot.
// shortcut: a relic sold through the Sold button is only recognised when the trade carries its name.
export { localDay } from '../renderer/src/localDay.ts'

export interface DayStat {
  platinum: number
  credits: number
  ducats: number
  endo: number
  aya: number
  vitus: number
  steelEssence?: number // optional: days saved before these were tracked have none
  kuva?: number
  relicsOpened: number
  mr?: number // mastery rank that day (from AlecaFrame imports)
  completion?: number // prime completion % that day (from AlecaFrame imports)
}
export interface StatsHistory {
  days: Record<string, DayStat>
  lastRelics?: number // total relic count at the previous snapshot
  lastAt?: number // time of the previous snapshot, to find the trades made since
}

// Relics given away in trades made after `since`.
export function relicsTraded(
  trades: {
    at: number
    name?: string
    quantity?: number
    gave?: { name: string; count: number }[]
  }[],
  since: number
): number {
  let n = 0
  for (const t of trades) {
    if (t.at <= since) continue
    if (t.gave?.length) for (const g of t.gave) n += /relic$/i.test(g.name) ? g.count : 0
    else if (t.name && /relic$/i.test(t.name)) n += t.quantity ?? 1
  }
  return n
}

export function applySnapshot(
  h: StatsHistory,
  day: string,
  balances: Omit<DayStat, 'relicsOpened'>,
  relicTotal: number,
  traded = 0, // relics sold or traded away since the previous snapshot
  at = Date.now()
): StatsHistory {
  const opened = h.lastRelics != null ? Math.max(0, h.lastRelics - relicTotal - traded) : 0
  const prev = h.days[day]
  return {
    days: {
      ...h.days,
      [day]: { ...prev, ...balances, relicsOpened: (prev?.relicsOpened ?? 0) + opened }
    },
    lastRelics: relicTotal,
    lastAt: at
  }
}
