// Pure: counts mod/arcane copies per item and per rank from the raw inventory sections.

export interface UpgradeInstance {
  ItemType?: string
  ItemId?: { $oid?: string }
  UpgradeFingerprint?: string
}
export interface UpgradeStack {
  ItemType?: string
  ItemCount?: number
}
export interface UpgradeAgg {
  count: number
  rank: number // highest rank among copies
  equipped: Set<string>
  inUse: number
  byRank: Record<number, number>
  inUseByRank: Record<number, number>
}

export function fingerprintLvl(fp?: string): number {
  if (!fp) return 0
  try {
    return Number((JSON.parse(fp) as { lvl?: number }).lvl) || 0
  } catch {
    return 0
  }
}

// equippedBy: instance oid -> names of the gear it is slotted in
export function aggregateUpgrades(
  rawUpgrades: UpgradeStack[],
  upgrades: UpgradeInstance[],
  equippedBy: Map<string, Set<string>>
): Map<string, UpgradeAgg> {
  const agg = new Map<string, UpgradeAgg>()
  const bump = (type: string): UpgradeAgg => {
    const a = agg.get(type) ?? {
      count: 0,
      rank: 0,
      equipped: new Set(),
      inUse: 0,
      byRank: {},
      inUseByRank: {}
    }
    agg.set(type, a)
    return a
  }
  for (const s of rawUpgrades)
    if (s.ItemType) {
      const a = bump(s.ItemType)
      a.count += s.ItemCount ?? 1
      a.byRank[0] = (a.byRank[0] ?? 0) + (s.ItemCount ?? 1) // unranked stacks
    }
  for (const u of upgrades) {
    if (!u.ItemType) continue
    const a = bump(u.ItemType)
    a.count += 1
    const lvl = fingerprintLvl(u.UpgradeFingerprint)
    a.rank = Math.max(a.rank, lvl)
    a.byRank[lvl] = (a.byRank[lvl] ?? 0) + 1
    const oid = u.ItemId?.$oid
    const gears = oid ? equippedBy.get(oid) : undefined
    if (gears?.size) {
      a.inUse += 1
      a.inUseByRank[lvl] = (a.inUseByRank[lvl] ?? 0) + 1
    }
    for (const gear of gears ?? []) a.equipped.add(gear)
  }
  return agg
}

// One entry per rank: key "type#rank", its own count, rank and slotted copies.
export function splitByRank(
  type: string,
  a: UpgradeAgg
): { key: string; rank: number; count: number; inUse: number }[] {
  return Object.entries(a.byRank)
    .map(([r, count]) => ({
      key: `${type}#${r}`,
      rank: Number(r),
      count,
      inUse: a.inUseByRank[Number(r)] ?? 0
    }))
    .sort((x, y) => x.rank - y.rank)
}
