// "New items found" after a mission: owned counts are compared with a saved baseline.
// Pure, so it can be tested without the app.

export type Counts = Record<string, number>

// New copies since the baseline: items whose count went up, with how many more.
export function newCopies(baseline: Counts, current: Counts): Counts {
  const out: Counts = {}
  for (const [k, n] of Object.entries(current)) {
    const extra = n - (baseline[k] ?? 0)
    if (extra > 0) out[k] = extra
  }
  return out
}

// Copies sold, traded or used lower the baseline, so a later new copy still shows as new.
// (Raising it is "Mark as seen": the baseline becomes the current counts.)
export function lowerBaseline(baseline: Counts, current: Counts): Counts {
  const out: Counts = {}
  for (const [k, n] of Object.entries(baseline)) {
    // a key still counted (resources are, even at 0) stays, so a later gain from 0 still shows
    if (k in current) out[k] = Math.min(n, current[k])
  }
  return out
}

// Keys added to tracking later (e.g. resources) start at what is owned now, not at 0, so an
// update does not report everything already owned as new.
export function seedBaseline(baseline: Counts, current: Counts, keys: string[]): Counts {
  const missing = keys.filter((k) => !(k in baseline) && k in current)
  return missing.length
    ? { ...baseline, ...Object.fromEntries(missing.map((k) => [k, current[k]])) }
    : baseline
}

// Rivens are tracked per veiled type ("riven:veiled:Rifle" = count) and per unveiled riven
// ("riven:<id>" = 1). Seeded once, marked by RIVEN_MARK: later new ids then count as new.
export const RIVEN_MARK = 'riven:seeded'
export function seedRivens(baseline: Counts, current: Counts): Counts {
  if (RIVEN_MARK in baseline) return baseline
  const keys = Object.keys(current).filter((k) => k.startsWith('riven:'))
  return seedBaseline(baseline, current, keys)
}

// Resources are every entry of the Resources page catalogue, grouped by its wiki type.
export const RESOURCE_TYPES = [
  'Resource',
  'Gem',
  'Ore',
  'Plant',
  'Fish Part',
  'Currency',
  'Conservation',
  'Event',
  'Research',
  'Other'
]

// What the toast reports can be narrowed in Settings > New items: groups and their sub-types.
export const NEW_ITEM_GROUPS: { id: string; label: string; subs: string[] }[] = [
  { id: 'relic', label: 'Relics', subs: ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem'] },
  { id: 'mod', label: 'Mods', subs: ['Common', 'Uncommon', 'Rare', 'Legendary'] },
  { id: 'arcane', label: 'Arcanes', subs: ['Common', 'Uncommon', 'Rare', 'Legendary'] },
  { id: 'part', label: 'Parts', subs: ['Prime', 'Non-Prime'] },
  { id: 'misc', label: 'Misc', subs: ['Ayatan', 'Fish', 'Weapons', 'Other'] },
  { id: 'resource', label: 'Resources', subs: RESOURCE_TYPES },
  { id: 'riven', label: 'Rivens', subs: ['Veiled', 'Unveiled'] },
  {
    id: 'shard',
    label: 'Archon Shards',
    subs: ['Crimson', 'Amber', 'Azure', 'Violet', 'Topaz', 'Emerald', 'Tauforged']
  }
]

// Sub-type of an Archon shard: Tauforged ones count under 'Tauforged', not their colour.
export const shardSub = (color: string, tauforged: boolean): string =>
  tauforged ? 'Tauforged' : color

export const resourceSub = (type?: string): string =>
  type && RESOURCE_TYPES.includes(type) ? type : 'Other'

// Kuva is not in the catalogue (the wiki list has no entry), so it is added here.
export const KUVA_RESOURCE = {
  uniqueName: '/Lotus/Types/Items/MiscItems/Kuva',
  name: 'Kuva',
  image: 'https://wiki.warframe.com/images/Kuva.png',
  type: 'Currency'
}

// Owned counts from the inventory's MiscItems (store-item paths normalised); the Resources page
// uses the same.
export function ownedCounts(misc: unknown): Map<string, number> {
  const m = new Map<string, number>()
  if (Array.isArray(misc))
    for (const e of misc as { ItemType?: string; ItemCount?: number }[])
      if (e.ItemType) m.set(e.ItemType.replace('/Lotus/StoreItems/', '/Lotus/'), e.ItemCount ?? 0)
  return m
}

// Settings "Track only": an empty list tracks every resource.
export const resourceTracked = (only: string[], key: string): boolean =>
  only.length === 0 || only.includes(key)

// Toast line: biggest gains first, at most `max` of them, then "+N more".
export function resourceGainText(list: { name: string; extra: number }[], max = 3): string {
  const sorted = [...list].sort((a, b) => b.extra - a.extra)
  const parts = sorted.slice(0, max).map((x) => `+${x.extra.toLocaleString('en-US')} ${x.name}`)
  if (sorted.length > max) parts.push(`+${sorted.length - max} more`)
  return parts.join(' · ')
}

interface GroupRow {
  kind: string
  name: string
  rarity?: string
  isPrime: boolean
  group?: string
}

// Settings entry for one sub-type ("mod:Common") or a whole group ("mod:*").
export function newItemGroup(row: GroupRow): { group: string; sub: string } {
  const group = row.kind
  if (group === 'relic') return { group, sub: row.name.split(' ')[0] || 'Other' }
  if (group === 'part') return { group, sub: row.isPrime ? 'Prime' : 'Non-Prime' }
  if (group === 'misc' || group === 'riven' || group === 'shard' || group === 'resource')
    return { group, sub: row.group ?? 'Other' }
  return { group, sub: row.rarity ?? 'Other' }
}

export function newItemHidden(hidden: string[], row: GroupRow): boolean {
  const { group, sub } = newItemGroup(row)
  return hidden.includes(`${group}:*`) || hidden.includes(`${group}:${sub}`)
}
