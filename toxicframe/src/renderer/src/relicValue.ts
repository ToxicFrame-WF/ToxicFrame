// Relic expected-value maths shared by the Relic planner page and the in-game overlay.
// Pure: no React, no electron.

// a price as the price store holds it (structural, so this file needs no imports)
export type Get = (slug?: string) => { price: number | null } | 'error' | undefined

export const FORMA = /forma blueprint$/i

export const platOf = (get: Get, slug?: string): number => {
  const p = get(slug)
  return p && p !== 'error' ? (p.price ?? 0) : 0
}

// A reward whose price is still loading or failed: platOf counts it as 0p, so a relic with one
// would rank among the cheap ones. The plat sorts put such relics last instead.
export const unpriced = (get: Get, r: RelicSummary): boolean =>
  tradable(r).some((rw) => {
    const p = get(rw.slug)
    return !p || p === 'error'
  })

export const ducatOf =
  (meta: ItemMeta) =>
  (rw: RelicReward): number =>
    rw.slug ? (meta[rw.slug]?.ducats ?? 0) : 0

// expected value of opening a relic at a given refinement
export const expected = (
  relic: RelicSummary,
  state: string,
  value: (rw: RelicReward) => number
): number =>
  relic.rewards.reduce((sum, rw) => sum + ((rw.chances[state] ?? 0) / 100) * value(rw), 0)

// When N players open the same relic, each of you can pick from what the squad rolls. This is the
// expected value of the best of N independent rolls (an estimate: it ignores who picks first).
export function expectedBest(
  relic: RelicSummary,
  state: string,
  value: (rw: RelicReward) => number,
  players: number
): number {
  if (players <= 1) return expected(relic, state, value)
  const items = relic.rewards
    .map((rw) => ({ p: rw.chances[state] ?? 0, v: value(rw) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => a.v - b.v)
  const total = items.reduce((t, x) => t + x.p, 0)
  if (!total) return 0
  let cum = 0
  let out = 0
  for (const x of items) {
    const before = cum / total
    cum += x.p
    out += x.v * (Math.pow(cum / total, players) - Math.pow(before, players))
  }
  return out
}

// tradable rewards (forma and untradable parts excluded)
export const tradable = (r: RelicSummary): RelicReward[] =>
  r.rewards.filter((rw) => rw.slug && !FORMA.test(rw.item))

export const allPartsHeld = (r: RelicSummary, heldBySlug: Map<string, number>): boolean =>
  tradable(r).every((rw) => (heldBySlug.get(rw.slug!) ?? 0) > 0)

export const REFINEMENTS = ['Intact', 'Exceptional', 'Flawless', 'Radiant']

export type SortKey = 'plat' | 'ducat' | 'missing' | 'name' | 'owned' | 'bestPlat' | 'bestDucat'
type Tri = 'any' | 'yes' | 'no'

// the Relic planner's persisted filters (localStorage "ui.RelicList.<field>"); the overlay reads them too
export interface PlanFilters {
  tier: string
  sort: SortKey
  vaulted: Tri
  refinement: string | null
  ownership: 'all' | 'owned' | 'missing'
  copies10: Tri
  favFilter: Tri | 'first'
  players: number
  allParts: Tri
  allItems: Tri
  requiem: Tri // 'no': hide Requiem relics unless the Requiem tier is picked (no one opens them in Omnia)
}
export const DEFAULT_PLAN_FILTERS: PlanFilters = {
  tier: 'All',
  sort: 'plat',
  vaulted: 'any',
  refinement: null,
  ownership: 'all',
  copies10: 'any',
  favFilter: 'any',
  players: 1,
  allParts: 'any',
  allItems: 'any',
  requiem: 'any'
}

export interface PlanCtx {
  counts: (id: string) => Record<string, number> | undefined // game inventory, if loaded
  manual: (id: string) => number // typed count, used without inventory
  favorites: string[]
  needed: Set<string> // lowercase Prime item names you neither own nor have mastered
  heldBySlug: Map<string, number>
  get: Get
  meta: ItemMeta
  cardRefinement: string
}

// "Nyx Prime Neuroptics Blueprint" -> "nyx prime", the item a reward builds
export const rewardItem = (item: string): string =>
  (/^(.* Prime) /.exec(item)?.[1] ?? item).toLowerCase()

// What you would open: the refinement picked in Filters, else the refinements you own, else the
// card setting (relics you don't own, or no inventory data).
export const statesOf = (
  counts: Record<string, number> | undefined,
  refinement: string | null,
  cardRefinement: string
): string[] => {
  if (refinement) return [refinement]
  const own = counts ? REFINEMENTS.filter((s) => (counts[s] ?? 0) > 0) : []
  return own.length ? own : [cardRefinement]
}

export interface Planned {
  relic: RelicSummary
  states: string[] // refinements it is valued at
  score: number // the value it was sorted by
  from?: string // "Best upgrade" sorts: the refinement the upgrade starts from
}

// The one ranking behind the Relic planner and the in-game overlay: filter, then sort.
export function planRelics(
  relics: RelicSummary[],
  f: PlanFilters,
  ctx: PlanCtx,
  query = ''
): Planned[] {
  const { counts, manual, favorites, needed, heldBySlug, get, meta, cardRefinement } = ctx
  const q = query.trim().toLowerCase()
  const ownedOf = (r: RelicSummary): number => {
    const c = counts(r.id)
    return c ? Object.values(c).reduce((a, b) => a + b, 0) : manual(r.id)
  }
  const missingOf = (r: RelicSummary): number =>
    tradable(r).filter((rw) => needed.has(rewardItem(rw.item)) && !(heldBySlug.get(rw.slug!) ?? 0))
      .length
  const allItemsDone = (r: RelicSummary): boolean =>
    tradable(r).every((rw) => !needed.has(rewardItem(rw.item)))
  const list = relics.filter(
    (r) =>
      (f.tier === 'All' || r.tier === f.tier) &&
      (f.requiem === 'any' ||
        f.tier === 'Requiem' ||
        (r.tier === 'Requiem') === (f.requiem === 'yes')) &&
      (f.vaulted === 'any' || r.vaulted === (f.vaulted === 'yes')) &&
      (f.ownership === 'all' || ownedOf(r) > 0 === (f.ownership === 'owned')) &&
      (f.copies10 === 'any' || ownedOf(r) >= 10 === (f.copies10 === 'yes')) &&
      (f.allParts === 'any' || allPartsHeld(r, heldBySlug) === (f.allParts === 'yes')) &&
      (f.allItems === 'any' || allItemsDone(r) === (f.allItems === 'yes')) &&
      (f.favFilter === 'any' ||
        f.favFilter === 'first' ||
        favorites.includes(r.id) === (f.favFilter === 'yes')) &&
      (!q ||
        `${r.tier} ${r.name}`.toLowerCase().includes(q) ||
        r.rewards.some((rw) => rw.item.toLowerCase().includes(q)))
  )
  const states = (r: RelicSummary): string[] => statesOf(counts(r.id), f.refinement, cardRefinement)
  const plat = (r: RelicSummary, s: string): number =>
    expectedBest(r, s, (rw) => platOf(get, rw.slug), f.players)
  const ducat = (r: RelicSummary, s: string): number => expectedBest(r, s, ducatOf(meta), f.players)
  const score: Record<SortKey, (r: RelicSummary) => number> = {
    plat: (r) => (unpriced(get, r) ? -1 : Math.max(...states(r).map((s) => plat(r, s)))),
    ducat: (r) => Math.max(...states(r).map((s) => ducat(r, s))),
    name: () => 0,
    // rewards whose item ("Nyx Prime") you neither own nor have mastered; forma etc. don't count
    missing: missingOf,
    owned: ownedOf,
    // gain from refining up to Radiant, from the refinement you would refine (upFrom);
    // NaN = nothing to refine, dropped below
    bestPlat: (r) => (unpriced(get, r) ? -Infinity : gain(r, plat)),
    bestDucat: (r) => gain(r, ducat)
  }
  // where an upgrade starts: the refinement picked in Filters, else the best one you own below
  // Radiant, else Intact for relics you don't own; owning only Radiant leaves nothing to refine
  const upFrom = (
    r: RelicSummary,
    v: (r: RelicSummary, s: string) => number
  ): string | undefined => {
    if (f.refinement) return f.refinement === 'Radiant' ? undefined : f.refinement
    const c = counts(r.id)
    const own = c ? REFINEMENTS.filter((s) => s !== 'Radiant' && (c[s] ?? 0) > 0) : []
    if (own.length) return own.reduce((a, b) => (v(r, b) > v(r, a) ? b : a))
    return (c?.Radiant ?? 0) > 0 ? undefined : 'Intact'
  }
  const gain = (r: RelicSummary, v: (r: RelicSummary, s: string) => number): number => {
    const s = upFrom(r, v)
    return s ? v(r, 'Radiant') - v(r, s) : NaN
  }
  const upgrade = f.sort === 'bestPlat' || f.sort === 'bestDucat'
  // each relic's value is worked out once, not inside every comparison: with ~3,200 relics the
  // sort compares tens of thousands of times and re-ran on every arriving price, freezing the app
  const planned: Planned[] = list
    .map((relic) => ({
      relic,
      states: states(relic),
      score: f.sort === 'name' ? 0 : score[f.sort](relic),
      ...(upgrade && { from: upFrom(relic, f.sort === 'bestDucat' ? ducat : plat) })
    }))
    .filter((p) => !Number.isNaN(p.score))
  planned.sort((a, b) =>
    f.sort === 'name'
      ? `${a.relic.tier} ${a.relic.name}`.localeCompare(`${b.relic.tier} ${b.relic.name}`)
      : b.score - a.score
  )
  if (f.favFilter !== 'first') return planned
  const fav = (p: Planned): number => (favorites.includes(p.relic.id) ? 0 : 1)
  return planned.sort((a, b) => fav(a) - fav(b)) // stable: favorites first, same order inside each group
}
